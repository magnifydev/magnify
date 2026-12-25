import { db } from '../config';
import localCourseData from '../data/coursedata.json';
import { CourseDataType, CourseType } from '../types';
import { buildCourseIndex } from '../utils';
import { toFirebaseCourseKey } from '../utils/catalogDiff';
import { child, get, push, ref, remove, set, update } from 'firebase/database';
import { useCallback, useEffect, useMemo, useState } from 'react';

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

  useEffect(() => {
    let settled = false;

    const finish = (data: CourseDataType) => {
      if (settled) return;
      settled = true;
      setCourseData(data);
    };

    const timeoutId = window.setTimeout(() => {
      finish(fallbackCourseData);
    }, 3500);

    get(ref(db, 'courses'))
      .then((snapshot) => {
        if (snapshot.exists()) {
          const remote = snapshot.val() as CourseDataType;
          if (
            remote &&
            typeof remote === 'object' &&
            Object.keys(remote).length > 0
          ) {
            finish(remote);
            return;
          }
        }
        finish(fallbackCourseData);
      })
      .catch(() => {
        finish(fallbackCourseData);
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
      });

    return () => {
      settled = true;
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
      setCourseData((prev) => ({ ...(prev ?? {}), [key]: cleaned }));
      return key;
    },
    [courseData]
  );

  const deleteCourse = useCallback(async (courseKey: string): Promise<void> => {
    await remove(child(ref(db, 'courses'), courseKey));
    setCourseData((prev) => {
      if (!prev) return prev;
      const next = { ...prev };
      delete next[courseKey];
      return next;
    });
  }, []);

  const createBackup = useCallback(
    async (
      coursesSnapshot: CourseDataType,
      schoolYear: string,
      createdBy: string,
      label?: string
    ) => {
      const record: CatalogBackupRecord = {
        createdAt: new Date().toISOString(),
        schoolYear,
        courseCount: Object.keys(coursesSnapshot).length,
        createdBy,
        label: label || `Catalog snapshot (${schoolYear})`,
        courses: coursesSnapshot,
      };
      const pushedRef = await push(ref(db, 'backups'), record);

      // Prune older backups beyond MAX_BACKUPS_TO_KEEP
      try {
        const snapshot = await get(ref(db, 'backups'));
        if (snapshot.exists()) {
          const all = snapshot.val() as Record<string, CatalogBackupRecord>;
          const sortedIds = Object.entries(all)
            .sort(([, a], [, b]) =>
              (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
            )
            .map(([id]) => id);
          for (const oldId of sortedIds.slice(MAX_BACKUPS_TO_KEEP)) {
            await remove(child(ref(db, 'backups'), oldId));
          }
        }
      } catch {
        // Non-fatal if pruning fails
      }
      return pushedRef.key;
    },
    []
  );

  const publishCatalog = useCallback(
    async (
      nextCourses: CourseDataType,
      options: { schoolYear: string; createdBy: string; label?: string }
    ): Promise<void> => {
      // Seed the initial catalog if no backup exists yet.
      if (courseData && Object.keys(courseData).length > 0) {
        try {
          const existingBackups = await get(ref(db, 'backups'));
          if (!existingBackups.exists()) {
            await createBackup(
              courseData,
              options.schoolYear,
              options.createdBy,
              'Initial catalog'
            );
          }
        } catch {
          // Non-fatal if checking initial backup fails
        }
      }
      await set(ref(db, 'courses'), nextCourses);
      setCourseData(nextCourses);
      const newBackupId = await createBackup(
        nextCourses,
        options.schoolYear,
        options.createdBy,
        options.label
      );
      if (newBackupId) {
        await set(ref(db, 'config/activeBackupId'), newBackupId);
      }
    },
    [courseData, createBackup]
  );

  const listBackups = useCallback(async (): Promise<CatalogBackupMeta[]> => {
    const [snapshot, activeSnap] = await Promise.all([
      get(ref(db, 'backups')),
      get(ref(db, 'config/activeBackupId')).catch(() => null),
    ]);
    if (!snapshot.exists()) return [];
    const activeBackupId = activeSnap?.exists()
      ? String(activeSnap.val())
      : null;
    const raw = snapshot.val() as Record<string, CatalogBackupRecord>;
    return Object.entries(raw)
      .map(([id, rec]) => ({
        id,
        createdAt: rec.createdAt,
        schoolYear: rec.schoolYear,
        courseCount: rec.courseCount ?? Object.keys(rec.courses ?? {}).length,
        createdBy: rec.createdBy || 'Admin',
        label: rec.label,
        isCurrent: id === activeBackupId,
      }))
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  }, []);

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
      setCourseData(record.courses);
      await set(ref(db, 'config/activeBackupId'), backupId);
      return Object.keys(record.courses).length;
    },
    []
  );

  return {
    courseData,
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
