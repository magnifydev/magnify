import { db, firebaseConfig } from '../config';
import localCourseData from '../data/coursedata.json';
import { CourseDataType, CourseType } from '../types';
import { buildCourseIndex } from '../utils';
import { toFirebaseCourseKey } from '../utils/catalogDiff';
import { child, get, push, ref, remove, set, update } from 'firebase/database';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const fallbackCourseData = localCourseData as CourseDataType;

const MAX_BACKUPS_TO_KEEP = 10;

const OPTIONAL_FIELDS: ReadonlyArray<keyof CourseType> = [
  'prerequisites',
  'fees',
  'corequisite',
  'subsequent',
  'considerations',
  'grading',
  'courses',
  'format',
];

export interface CatalogBackupMeta {
  id: string;
  createdAt: string;
  schoolYear: string;
  courseCount: number;
  createdBy: string;
  label?: string;
  isCurrent?: boolean;
}

interface CatalogBackupRecord extends Omit<CatalogBackupMeta, 'id'> {
  courses: CourseDataType;
}

export const useCourses = () => {
  // Wait for live Firebase data before rendering the catalog so courses never
  // visibly swap/jump from stale local data (local data differs from live DB).
  // Falls back cleanly to bundled local data on error/offline or timeout.
  const [courseData, setCourseData] = useState<CourseDataType | null>(null);
  const [usingFallback, setUsingFallback] = useState(false);
  const hasLocalMutationRef = useRef(false);

  useEffect(() => {
    let unmounted = false;
    let resolvedRemote = false;
    const controller = new AbortController();

    const timeoutId = window.setTimeout(() => {
      if (unmounted || resolvedRemote || hasLocalMutationRef.current) return;
      controller.abort();
      setUsingFallback(true);
      setCourseData((prev) => prev ?? fallbackCourseData);
    }, 3500);

    const baseUrl = firebaseConfig.databaseURL.replace(/\/+$/, '');
    fetch(`${baseUrl}/courses.json`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as CourseDataType | null;
      })
      .then((remote) => {
        if (unmounted) return;
        if (
          remote &&
          typeof remote === 'object' &&
          !Array.isArray(remote) &&
          Object.keys(remote).length > 0
        ) {
          resolvedRemote = true;
          if (!hasLocalMutationRef.current) {
            setUsingFallback(false);
            setCourseData(remote);
          }
          return;
        }
        if (!hasLocalMutationRef.current) {
          setUsingFallback(true);
          setCourseData((prev) => prev ?? fallbackCourseData);
        }
      })
      .catch(() => {
        if (unmounted || hasLocalMutationRef.current) return;
        setUsingFallback(true);
        setCourseData((prev) => prev ?? fallbackCourseData);
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
      });

    return () => {
      unmounted = true;
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, []);

  const { entries, idToEntry } = useMemo(
    () =>
      courseData
        ? buildCourseIndex(courseData)
        : { entries: [], idToEntry: new Map() },
    [courseData]
  );

  const updateCourse = useCallback(
    async (courseKey: string, updatedCourse: CourseType): Promise<void> => {
      const firebasePatch: Record<string, string | string[] | null> = {};
      const nextCourse: CourseType = { ...updatedCourse };

      (Object.keys(updatedCourse) as Array<keyof CourseType>).forEach(
        (field) => {
          const value = updatedCourse[field];
          if (Array.isArray(value)) {
            firebasePatch[field] = value.length > 0 ? value : null;
            if (value.length === 0) {
              delete nextCourse[field];
            }
            return;
          }
          if (typeof value === 'string') {
            const trimmed = value.trim();
            if (!trimmed && OPTIONAL_FIELDS.includes(field)) {
              firebasePatch[field] = null;
              delete nextCourse[field];
            } else {
              firebasePatch[field] = trimmed;
              (nextCourse as unknown as Record<string, string>)[field] =
                trimmed;
            }
          }
        }
      );

      await update(child(ref(db, 'courses'), courseKey), firebasePatch);
      remove(ref(db, 'config/activeBackupId')).catch(() => {});
      hasLocalMutationRef.current = true;

      setCourseData((prev) =>
        prev
          ? {
              ...prev,
              [courseKey]: nextCourse,
            }
          : prev
      );
    },
    []
  );

  const createCourse = useCallback(
    async (newCourse: CourseType): Promise<string> => {
      const cleaned: CourseType = {
        coursename: newCourse.coursename.trim(),
        courseid: newCourse.courseid.trim(),
        credits: newCourse.credits.trim(),
        length: newCourse.length.trim(),
        gradelevels: newCourse.gradelevels.trim(),
        description: newCourse.description.trim(),
      };
      for (const field of OPTIONAL_FIELDS) {
        const val = newCourse[field];
        if (typeof val === 'string' && val.trim()) {
          (cleaned as unknown as Record<string, string>)[field] = val.trim();
        }
      }
      if (newCourse.tags && newCourse.tags.length > 0) {
        cleaned.tags = [...newCourse.tags].sort();
      }

      const baseKey = toFirebaseCourseKey(cleaned.coursename) || 'course';
      let key = baseKey;
      let suffix = 2;
      while (courseData && key in courseData) {
        key = `${baseKey}-${suffix}`;
        suffix += 1;
      }

      await set(child(ref(db, 'courses'), key), cleaned);
      remove(ref(db, 'config/activeBackupId')).catch(() => {});
      hasLocalMutationRef.current = true;
      setCourseData((prev) => ({ ...(prev ?? {}), [key]: cleaned }));
      return key;
    },
    [courseData]
  );

  const deleteCourse = useCallback(async (courseKey: string): Promise<void> => {
    await remove(child(ref(db, 'courses'), courseKey));
    remove(ref(db, 'config/activeBackupId')).catch(() => {});
    hasLocalMutationRef.current = true;
    setCourseData((prev) => {
      if (!prev) return prev;
      const next = { ...prev };
      delete next[courseKey];
      return next;
    });
  }, []);

  const loadMergedBackupMeta = useCallback(async () => {
    let metaError: unknown = null;
    const metaSnap = await get(ref(db, 'backupMeta')).catch((err) => {
      metaError = err;
      return null;
    });
    if (metaSnap?.exists()) {
      return metaSnap.val() as Record<string, Partial<CatalogBackupRecord>>;
    }

    // Only fetch full /backups (~1.9 MB) when backupMeta is missing/empty (legacy backfill).
    // Let errors propagate here so the Backups tab displays an error instead of an empty list.
    const backupsSnap = await get(ref(db, 'backups')).catch((err) => {
      throw metaError ?? err;
    });
    const merged: Record<string, Partial<CatalogBackupRecord>> = {};
    if (backupsSnap.exists()) {
      const allBackups = backupsSnap.val() as Record<
        string,
        Partial<CatalogBackupRecord>
      >;
      for (const [id, rec] of Object.entries(allBackups)) {
        const entry: Omit<CatalogBackupMeta, 'id' | 'isCurrent'> = {
          createdAt: rec.createdAt ?? '',
          schoolYear: rec.schoolYear ?? '',
          courseCount: rec.courseCount ?? Object.keys(rec.courses ?? {}).length,
          createdBy: rec.createdBy || 'Admin',
          label: rec.label,
        };
        merged[id] = entry;
        set(child(ref(db, 'backupMeta'), id), entry).catch(() => {});
      }
    }
    return merged;
  }, []);

  const createBackup = useCallback(
    async (
      coursesSnapshot: CourseDataType,
      schoolYear: string,
      createdBy: string,
      label?: string
    ) => {
      // Ensure any pre-existing legacy backups are indexed in backupMeta before adding a new one.
      const existingMeta = await loadMergedBackupMeta().catch(() => ({}));
      const meta: Omit<CatalogBackupMeta, 'id' | 'isCurrent'> = {
        createdAt: new Date().toISOString(),
        schoolYear,
        courseCount: Object.keys(coursesSnapshot).length,
        createdBy,
        label: label || `Catalog snapshot (${schoolYear})`,
      };
      const record: CatalogBackupRecord = {
        ...meta,
        courses: coursesSnapshot,
      };
      const pushedRef = await push(ref(db, 'backups'), record);
      if (pushedRef.key) {
        await set(child(ref(db, 'backupMeta'), pushedRef.key), meta).catch(
          () => {}
        );
      }

      // Prune older backups beyond MAX_BACKUPS_TO_KEEP
      try {
        const all: Record<string, Partial<CatalogBackupRecord>> = {
          ...existingMeta,
          ...(pushedRef.key ? { [pushedRef.key]: meta } : {}),
        };
        const sortedIds = Object.entries(all)
          .sort(([, a], [, b]) =>
            (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
          )
          .map(([id]) => id);
        for (const oldId of sortedIds.slice(MAX_BACKUPS_TO_KEEP)) {
          await Promise.all([
            remove(child(ref(db, 'backups'), oldId)),
            remove(child(ref(db, 'backupMeta'), oldId)).catch(() => {}),
          ]);
        }
      } catch {
        // Non-fatal if pruning fails
      }
      return pushedRef.key;
    },
    [loadMergedBackupMeta]
  );

  const publishCatalog = useCallback(
    async (
      nextCourses: CourseDataType,
      options: {
        schoolYear: string;
        previousSchoolYear?: string;
        createdBy: string;
        label?: string;
      }
    ): Promise<void> => {
      // Seed the initial catalog if no backup exists yet (using lightweight metadata).
      if (courseData && Object.keys(courseData).length > 0) {
        try {
          const existingMeta = await loadMergedBackupMeta();
          if (Object.keys(existingMeta).length === 0) {
            await createBackup(
              courseData,
              options.previousSchoolYear || options.schoolYear,
              options.createdBy,
              'Initial catalog'
            );
          }
        } catch {
          // Non-fatal if checking initial backup fails
        }
      }
      await set(ref(db, 'courses'), nextCourses);
      hasLocalMutationRef.current = true;
      setCourseData(nextCourses);
      try {
        const newBackupId = await createBackup(
          nextCourses,
          options.schoolYear,
          options.createdBy,
          options.label
        );
        if (newBackupId) {
          await set(ref(db, 'config/activeBackupId'), newBackupId);
        } else {
          await remove(ref(db, 'config/activeBackupId')).catch(() => {});
        }
      } catch {
        // Clear stale activeBackupId if the new snapshot failed to save
        await remove(ref(db, 'config/activeBackupId')).catch(() => {});
      }
    },
    [courseData, createBackup, loadMergedBackupMeta]
  );

  const listBackups = useCallback(async (): Promise<CatalogBackupMeta[]> => {
    const [raw, activeSnap] = await Promise.all([
      loadMergedBackupMeta(),
      get(ref(db, 'config/activeBackupId')).catch(() => null),
    ]);
    const activeBackupId = activeSnap?.exists()
      ? String(activeSnap.val())
      : null;
    return Object.entries(raw)
      .map(([id, rec]) => ({
        id,
        createdAt: rec.createdAt ?? '',
        schoolYear: rec.schoolYear ?? '',
        courseCount: rec.courseCount ?? Object.keys(rec.courses ?? {}).length,
        createdBy: rec.createdBy || 'Admin',
        label: rec.label,
        isCurrent: id === activeBackupId,
      }))
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  }, [loadMergedBackupMeta]);

  const restoreBackup = useCallback(
    async (backupId: string): Promise<number> => {
      const snapshot = await get(child(ref(db, 'backups'), backupId));
      if (!snapshot.exists()) {
        throw new Error('Backup not found.');
      }
      const record = snapshot.val() as CatalogBackupRecord;
      if (!record.courses || Object.keys(record.courses).length === 0) {
        throw new Error('This backup does not contain any courses.');
      }
      await set(ref(db, 'courses'), record.courses);
      hasLocalMutationRef.current = true;
      setUsingFallback(false);
      setCourseData(record.courses);
      await set(ref(db, 'config/activeBackupId'), backupId);
      return Object.keys(record.courses).length;
    },
    []
  );

  return {
    courseData,
    usingFallback,
    entries,
    idToEntry,
    isLoading: courseData === null,
    updateCourse,
    createCourse,
    deleteCourse,
    publishCatalog,
    listBackups,
    restoreBackup,
  };
};
