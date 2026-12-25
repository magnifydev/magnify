import { db } from '../config';
import {
  CourseType,
  FourYearPlan,
  GradeYear,
  isSpecialPeriod,
  PlannedCourse,
  Quarter,
} from '../types';
import {
  buildPlannedCourse,
  findFirstOpenSlot,
  getSpecialPeriodsForCourse,
  getValidStartPeriods,
  hasSlotConflict,
  inferSpanPeriods,
  inferSpanQuarters,
  isMixedSemesterFormat,
  parseCourseCredits,
  parseQuarterSegments,
  pickPrimaryTag,
  snapStartPeriod,
  splitPlannedCourse,
} from '../utils/planUtils';
import { get, ref, set } from 'firebase/database';
import { useCallback, useEffect, useRef, useState } from 'react';

const GUEST_STORAGE_KEY = 'magnify_plan_v1_guest';
const userStorageKey = (uid: string) => `magnify_plan_v1_${uid}`;
const SYNC_DEBOUNCE_MS = 1200;

export type PlanSyncStatus =
  | 'local'
  | 'loading'
  | 'saving'
  | 'synced'
  | 'error';

const EMPTY_PLAN: FourYearPlan = {
  updatedAt: '',
  notes: '',
  items: [],
};

/** Leaves out empty fields, because Firebase rejects undefined values. */
const readGraduationFields = (
  raw: Partial<FourYearPlan>
): Pick<FourYearPlan, 'gradYear' | 'completedRequirements'> => ({
  ...(typeof raw.gradYear === 'number' ? { gradYear: raw.gradYear } : {}),
  ...(Array.isArray(raw.completedRequirements)
    ? { completedRequirements: raw.completedRequirements }
    : {}),
});

const readLocalPlan = (key: string): FourYearPlan => {
  if (typeof window === 'undefined') return EMPTY_PLAN;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return EMPTY_PLAN;
    const parsed = JSON.parse(raw) as Partial<FourYearPlan>;
    return {
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      notes: typeof parsed.notes === 'string' ? parsed.notes : '',
      items: Array.isArray(parsed.items) ? parsed.items : [],
      ...readGraduationFields(parsed),
    };
  } catch {
    return EMPTY_PLAN;
  }
};

const writeLocalPlan = (key: string, plan: FourYearPlan) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(plan));
  } catch {
    // Ignore storage quota / private-browsing failures
  }
};

/**
 * Manages a student's 4-year course plan.
 * - Guests save instantly in localStorage.
 * - Signed-in users use one-time get() on sign-in and debounced set() on edits
 *   (no persistent onValue listener, keeping Firebase RTDB Spark connections minimal).
 */
export const useFourYearPlan = (uid?: string | null) => {
  const storageKey = uid ? userStorageKey(uid) : GUEST_STORAGE_KEY;
  const [plan, setPlan] = useState<FourYearPlan>(() =>
    readLocalPlan(storageKey)
  );
  const [syncStatus, setSyncStatus] = useState<PlanSyncStatus>(
    uid ? 'loading' : 'local'
  );
  const saveTimerRef = useRef<number | null>(null);
  const activeUidRef = useRef<string | null | undefined>(uid);

  activeUidRef.current = uid;

  // Load local immediately, then do one-time remote fetch when signed in
  useEffect(() => {
    const local = readLocalPlan(storageKey);
    setPlan(local);

    if (!uid) {
      setSyncStatus('local');
      return;
    }

    let cancelled = false;
    setSyncStatus('loading');

    get(ref(db, `plans/${uid}`))
      .then((snapshot) => {
        if (cancelled) return;
        if (snapshot.exists()) {
          const remote = snapshot.val() as Partial<FourYearPlan>;
          const normalized: FourYearPlan = {
            updatedAt:
              typeof remote.updatedAt === 'string' ? remote.updatedAt : '',
            notes: typeof remote.notes === 'string' ? remote.notes : '',
            items: Array.isArray(remote.items) ? remote.items : [],
            ...readGraduationFields(remote),
          };
          // Prefer whichever snapshot is newer if both exist
          if (
            !local.updatedAt ||
            (normalized.updatedAt && normalized.updatedAt >= local.updatedAt)
          ) {
            setPlan(normalized);
            writeLocalPlan(storageKey, normalized);
          } else {
            // Push newer unsynced local edits to cloud.
            set(ref(db, `plans/${uid}`), local).catch(() => {});
          }
          setSyncStatus('synced');
        } else if (local.items.length > 0 || local.notes.trim()) {
          // Seed cloud copy on first sign-in with an existing local draft.
          set(ref(db, `plans/${uid}`), local)
            .then(() => {
              if (!cancelled) setSyncStatus('synced');
            })
            .catch(() => {
              if (!cancelled) setSyncStatus('error');
            });
        } else {
          // Check if the user has a guest plan worth migrating
          const guest = readLocalPlan(GUEST_STORAGE_KEY);
          if (guest.items.length > 0 || guest.notes.trim()) {
            setPlan(guest);
            writeLocalPlan(storageKey, guest);
            set(ref(db, `plans/${uid}`), guest)
              .then(() => {
                if (!cancelled) setSyncStatus('synced');
              })
              .catch(() => {
                if (!cancelled) setSyncStatus('error');
              });
          } else {
            setSyncStatus('synced');
          }
        }
      })
      .catch(() => {
        if (!cancelled) setSyncStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [storageKey, uid]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const commitPlan = useCallback(
    (updater: (prev: FourYearPlan) => FourYearPlan) => {
      setPlan((prev) => {
        const next: FourYearPlan = {
          ...updater(prev),
          updatedAt: new Date().toISOString(),
        };
        writeLocalPlan(storageKey, next);

        const targetUid = activeUidRef.current;
        if (targetUid) {
          setSyncStatus('saving');
          if (saveTimerRef.current !== null) {
            window.clearTimeout(saveTimerRef.current);
          }
          saveTimerRef.current = window.setTimeout(() => {
            saveTimerRef.current = null;
            set(ref(db, `plans/${targetUid}`), next)
              .then(() => {
                if (activeUidRef.current === targetUid) {
                  setSyncStatus('synced');
                }
              })
              .catch(() => {
                if (activeUidRef.current === targetUid) {
                  setSyncStatus('error');
                }
              });
          }, SYNC_DEBOUNCE_MS);
        }

        return next;
      });
    },
    [storageKey]
  );

  const addCourseToPlan = useCallback(
    (
      courseKey: string,
      course: CourseType,
      grade: GradeYear,
      preferredSlot?: { startQuarter: Quarter; startPeriod: number }
    ): { ok: boolean; reason?: string } => {
      // Handle mixed semester formats (e.g. AP Calc BC: Skinny Sem 1 + Block Sem 2)
      if (isMixedSemesterFormat(course.format) && !preferredSlot) {
        const lowerFmt = (course.format ?? '').toLowerCase();
        const sem1IsSkinny =
          lowerFmt.indexOf('skinny') < lowerFmt.indexOf('block');
        const sem1Periods: 1 | 2 = sem1IsSkinny ? 1 : 2;
        const sem2Periods: 1 | 2 = sem1IsSkinny ? 2 : 1;
        const totalCredits = parseCourseCredits(course.credits);
        const sem1Credits =
          Math.round(totalCredits * (sem1Periods / 3) * 10) / 10;
        const sem2Credits = Math.round((totalCredits - sem1Credits) * 10) / 10;
        const stamp = Date.now().toString(36);

        // Try pairing them in a valid aligned block band (P1-2, P3-4, P5-6, P7-8)
        let pair: { p1: number; p2: number } | null = null;
        for (const blockStart of [1, 3, 5, 7]) {
          const sem2Start = sem1IsSkinny ? blockStart : blockStart;
          const sem1Start = sem1IsSkinny ? blockStart + 1 : blockStart;
          const ok1 = !hasSlotConflict(plan.items, {
            grade,
            startQuarter: 1,
            spanQuarters: 2,
            startPeriod: sem1Start,
            spanPeriods: sem1Periods,
          });
          const ok2 = !hasSlotConflict(plan.items, {
            grade,
            startQuarter: 3,
            spanQuarters: 2,
            startPeriod: sem2Start,
            spanPeriods: sem2Periods,
          });
          if (ok1 && ok2) {
            pair = { p1: sem1Start, p2: sem2Start };
            break;
          }
        }

        const slot1 = pair
          ? { startQuarter: 1 as Quarter, startPeriod: pair.p1 }
          : findFirstOpenSlot(plan.items, grade, 2, sem1Periods);
        if (!slot1) {
          return {
            ok: false,
            reason: `No open slot for ${course.coursename} in Grade ${grade}.`,
          };
        }

        const firstPart: PlannedCourse = {
          id: `${courseKey}-${grade}-s1-${stamp}`,
          courseKey,
          courseid: course.courseid,
          coursename: course.coursename,
          credits: sem1Credits,
          grade,
          startQuarter: 1,
          spanQuarters: 2,
          startPeriod: slot1.startPeriod,
          spanPeriods: sem1Periods,
          format: sem1IsSkinny ? 'Skinny' : 'Block',
          length: '1st Semester',
          primaryTag: pickPrimaryTag(course.tags),
        };

        const tempItems = [...plan.items, firstPart];
        const slot2 = pair
          ? { startQuarter: 3 as Quarter, startPeriod: pair.p2 }
          : findFirstOpenSlot(tempItems, grade, 2, sem2Periods);
        if (!slot2) {
          return {
            ok: false,
            reason: `No open Block slot for 2nd semester of ${course.coursename} in Grade ${grade}.`,
          };
        }

        const secondPart: PlannedCourse = {
          id: `${courseKey}-${grade}-s2-${stamp}`,
          courseKey,
          courseid: course.courseid,
          coursename: course.coursename,
          credits: sem2Credits,
          grade,
          startQuarter: 3,
          spanQuarters: 2,
          startPeriod: slot2.startPeriod,
          spanPeriods: sem2Periods,
          format: sem1IsSkinny ? 'Block' : 'Skinny',
          length: '2nd Semester',
          primaryTag: pickPrimaryTag(course.tags),
        };

        commitPlan((prev) => ({
          ...prev,
          items: [...prev.items, firstPart, secondPart],
        }));
        return { ok: true };
      }

      const spanQuarters = inferSpanQuarters(course.length, course.format);
      const spanPeriods = inferSpanPeriods(course.format);
      const segments = parseQuarterSegments(course.length);
      const specialPeriods = getSpecialPeriodsForCourse(
        course.format,
        course.length
      );

      // Handle non-contiguous quarter schedules (e.g. Full-Symphony Orchestra: Q1 + Q3–Q4, blank Q2)
      if (segments && !preferredSlot) {
        const candidatePeriods = [
          ...specialPeriods,
          ...getValidStartPeriods(spanPeriods),
        ];
        const totalSegQuarters = segments.reduce(
          (sum, s) => sum + s.spanQuarters,
          0
        );
        const totalCredits = parseCourseCredits(course.credits);
        const chosenPeriod = candidatePeriods.find((p) => {
          const pSpan: 1 | 2 | 3 | 4 = isSpecialPeriod(p) ? 1 : spanPeriods;
          return segments.every(
            (seg) =>
              !hasSlotConflict(plan.items, {
                grade,
                startQuarter: seg.startQuarter,
                spanQuarters: seg.spanQuarters,
                startPeriod: p,
                spanPeriods: pSpan,
              })
          );
        });

        if (chosenPeriod === undefined) {
          return {
            ok: false,
            reason: `No open slot for ${course.coursename} in Grade ${grade}.`,
          };
        }

        const pSpan: 1 | 2 | 3 | 4 = isSpecialPeriod(chosenPeriod)
          ? 1
          : spanPeriods;
        const stamp = Date.now().toString(36);
        let allocated = 0;
        const newParts: PlannedCourse[] = segments.map((seg, idx) => {
          const isLast = idx === segments.length - 1;
          const partCredits = isLast
            ? Math.round((totalCredits - allocated) * 100) / 100
            : Math.round(
                totalCredits * (seg.spanQuarters / totalSegQuarters) * 10
              ) / 10;
          allocated += partCredits;
          return {
            id: `${courseKey}-${grade}-seg${idx + 1}-${stamp}`,
            courseKey,
            courseid: course.courseid,
            coursename: course.coursename,
            credits: partCredits,
            grade,
            startQuarter: seg.startQuarter,
            spanQuarters: seg.spanQuarters,
            startPeriod: chosenPeriod,
            spanPeriods: pSpan,
            format: course.format,
            length: course.length,
            primaryTag: pickPrimaryTag(course.tags),
          };
        });

        commitPlan((prev) => ({
          ...prev,
          items: [...prev.items, ...newParts],
        }));
        return { ok: true };
      }

      let slot = preferredSlot ?? null;
      const effectiveSpanForSlot: 1 | 2 | 3 | 4 =
        slot && isSpecialPeriod(slot.startPeriod) ? 1 : spanPeriods;

      if (
        slot &&
        hasSlotConflict(plan.items, {
          grade,
          startQuarter: slot.startQuarter,
          spanQuarters,
          startPeriod: slot.startPeriod,
          spanPeriods: effectiveSpanForSlot,
        })
      ) {
        return {
          ok: false,
          reason: 'That time slot overlaps another course.',
        };
      }

      if (!slot) {
        if (specialPeriods.length > 0) {
          slot = findFirstOpenSlot(
            plan.items,
            grade,
            spanQuarters,
            1,
            specialPeriods
          );
        }
        if (!slot) {
          slot = findFirstOpenSlot(
            plan.items,
            grade,
            spanQuarters,
            spanPeriods
          );
        }
      }

      if (!slot) {
        return {
          ok: false,
          reason: `No open ${spanPeriods}-period × ${spanQuarters}-quarter slot left in Grade ${grade}.`,
        };
      }

      const item = buildPlannedCourse(
        courseKey,
        course,
        grade,
        slot.startQuarter,
        slot.startPeriod
      );
      commitPlan((prev) => ({
        ...prev,
        items: [...prev.items, item],
      }));
      return { ok: true };
    },
    [commitPlan, plan.items]
  );

  const moveCourseInPlan = useCallback(
    (
      itemId: string,
      next: {
        grade: GradeYear;
        startQuarter: Quarter;
        startPeriod: number;
        spanQuarters?: 1 | 2 | 3 | 4;
        spanPeriods?: 1 | 2 | 3 | 4;
      }
    ): { ok: boolean; reason?: string } => {
      const existing = plan.items.find((i) => i.id === itemId);
      if (!existing) return { ok: false, reason: 'Course not found.' };

      const nextSpanPeriods = next.spanPeriods ?? existing.spanPeriods;
      const snappedPeriod = snapStartPeriod(next.startPeriod, nextSpanPeriods);
      const candidate: PlannedCourse = {
        ...existing,
        grade: next.grade,
        startQuarter: next.startQuarter,
        startPeriod: snappedPeriod,
        spanQuarters: next.spanQuarters ?? existing.spanQuarters,
        spanPeriods: nextSpanPeriods,
      };

      if (hasSlotConflict(plan.items, candidate, itemId)) {
        return {
          ok: false,
          reason: 'That slot overlaps another course or goes out of bounds.',
        };
      }

      commitPlan((prev) => ({
        ...prev,
        items: prev.items.map((i) => (i.id === itemId ? candidate : i)),
      }));
      return { ok: true };
    },
    [commitPlan, plan.items]
  );

  const removeCourseFromPlan = useCallback(
    (itemId: string) => {
      commitPlan((prev) => ({
        ...prev,
        items: prev.items.filter((i) => i.id !== itemId),
      }));
    },
    [commitPlan]
  );

  const clearGrade = useCallback(
    (grade: GradeYear) => {
      commitPlan((prev) => ({
        ...prev,
        items: prev.items.filter((i) => i.grade !== grade),
      }));
    },
    [commitPlan]
  );

  const setNotes = useCallback(
    (notes: string) => {
      commitPlan((prev) => ({ ...prev, notes }));
    },
    [commitPlan]
  );

  const setGradYear = useCallback(
    (gradYear: number) => {
      commitPlan((prev) => ({ ...prev, gradYear }));
    },
    [commitPlan]
  );

  const toggleRequirement = useCallback(
    (requirementId: string) => {
      commitPlan((prev) => {
        const done = prev.completedRequirements ?? [];
        return {
          ...prev,
          completedRequirements: done.includes(requirementId)
            ? done.filter((id) => id !== requirementId)
            : [...done, requirementId],
        };
      });
    },
    [commitPlan]
  );

  const splitCourseInPlan = useCallback(
    (itemId: string): { ok: boolean; reason?: string } => {
      const existing = plan.items.find((i) => i.id === itemId);
      if (!existing) return { ok: false, reason: 'Course not found.' };
      const split = splitPlannedCourse(existing);
      if (!split) {
        return {
          ok: false,
          reason: 'Only courses spanning 2+ quarters can be split.',
        };
      }
      commitPlan((prev) => ({
        ...prev,
        items: prev.items.flatMap((i) => (i.id === itemId ? split : [i])),
      }));
      return { ok: true };
    },
    [commitPlan, plan.items]
  );

  return {
    plan,
    syncStatus,
    addCourseToPlan,
    moveCourseInPlan,
    splitCourseInPlan,
    removeCourseFromPlan,
    clearGrade,
    setNotes,
    setGradYear,
    toggleRequirement,
  };
};
