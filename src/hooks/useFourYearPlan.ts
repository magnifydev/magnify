import { db, ENABLE_PLAN_SYNC } from '../config';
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
  findMergePartner,
  findSplitOpenSlots,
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
  const syncUid = ENABLE_PLAN_SYNC ? uid : undefined;
  const storageKey = syncUid ? userStorageKey(syncUid) : GUEST_STORAGE_KEY;
  const [plan, setPlan] = useState<FourYearPlan>(() =>
    readLocalPlan(storageKey)
  );
  const [syncStatus, setSyncStatus] = useState<PlanSyncStatus>(
    syncUid ? 'loading' : 'local'
  );
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<{ uid: string; plan: FourYearPlan } | null>(
    null
  );
  const editVersionRef = useRef(0);
  const remoteLoadedRef = useRef(false);
  const activeUidRef = useRef<string | null | undefined>(syncUid);
  const planRef = useRef<FourYearPlan>(plan);
  const historyRef = useRef<FourYearPlan[]>([]);
  const redoRef = useRef<FourYearPlan[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  activeUidRef.current = syncUid;
  planRef.current = plan;

  // Load local immediately, then do one-time remote fetch when signed in
  useEffect(() => {
    // Flush any pending debounced write for the previous account before switching
    if (saveTimerRef.current !== null && pendingSaveRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      const pending = pendingSaveRef.current;
      pendingSaveRef.current = null;
      set(
        ref(db, `plans/${pending.uid}`),
        JSON.parse(JSON.stringify(pending.plan))
      ).catch(() => {});
    }

    const loadVersion = editVersionRef.current;
    remoteLoadedRef.current = false;
    historyRef.current = [];
    redoRef.current = [];
    setCanUndo(false);
    setCanRedo(false);
    const local = readLocalPlan(storageKey);
    setPlan(local);

    if (!syncUid) {
      setSyncStatus('local');
      return;
    }

    let cancelled = false;
    setSyncStatus('loading');

    const loadTimeoutId = window.setTimeout(() => {
      if (!cancelled && !remoteLoadedRef.current) {
        // Offline or unreachable Firebase: unlock status without allowing cloud overwrites
        setSyncStatus('local');
      }
    }, 4000);

    get(ref(db, `plans/${syncUid}`))
      .then((snapshot) => {
        window.clearTimeout(loadTimeoutId);
        if (cancelled) return;
        remoteLoadedRef.current = true;
        const editedDuringLoad = editVersionRef.current !== loadVersion;
        if (snapshot.exists()) {
          const remote = snapshot.val() as Partial<FourYearPlan>;
          const normalized: FourYearPlan = {
            updatedAt:
              typeof remote.updatedAt === 'string' ? remote.updatedAt : '',
            notes: typeof remote.notes === 'string' ? remote.notes : '',
            items: Array.isArray(remote.items) ? remote.items : [],
          };
          if (editedDuringLoad) {
            // Merge non-conflicting edits made while loading into the remote plan
            const initialIds = new Set(local.items.map((i) => i.id));
            const addedDuringLoad = planRef.current.items.filter(
              (i) => !initialIds.has(i.id)
            );
            const mergedItems = [...normalized.items];
            for (const item of addedDuringLoad) {
              if (!hasSlotConflict(mergedItems, item)) {
                mergedItems.push(item);
              }
            }
            const merged: FourYearPlan = {
              updatedAt: new Date().toISOString(),
              notes: planRef.current.notes || normalized.notes,
              items: mergedItems,
            };
            planRef.current = merged;
            setPlan(merged);
            writeLocalPlan(storageKey, merged);
            setSyncStatus('saving');
            set(ref(db, `plans/${syncUid}`), JSON.parse(JSON.stringify(merged)))
              .then(() => {
                if (!cancelled) setSyncStatus('synced');
              })
              .catch(() => {
                if (!cancelled) setSyncStatus('error');
              });
            return;
          }
          // Prefer whichever snapshot is newer if both exist
          if (
            !local.updatedAt ||
            (normalized.updatedAt && normalized.updatedAt >= local.updatedAt)
          ) {
            planRef.current = normalized;
            setPlan(normalized);
            writeLocalPlan(storageKey, normalized);
            setSyncStatus('synced');
          } else {
            // Push newer unsynced local edits to cloud and reflect actual write status
            setSyncStatus('saving');
            set(ref(db, `plans/${syncUid}`), JSON.parse(JSON.stringify(local)))
              .then(() => {
                if (!cancelled) setSyncStatus('synced');
              })
              .catch(() => {
                if (!cancelled) setSyncStatus('error');
              });
          }
        } else if (editedDuringLoad) {
          const current = planRef.current;
          setSyncStatus('saving');
          set(ref(db, `plans/${syncUid}`), JSON.parse(JSON.stringify(current)))
            .then(() => {
              if (!cancelled) setSyncStatus('synced');
            })
            .catch(() => {
              if (!cancelled) setSyncStatus('error');
            });
        } else if (local.items.length > 0 || local.notes.trim()) {
          // Seed cloud copy on first sign-in with an existing local draft.
          setSyncStatus('saving');
          set(ref(db, `plans/${syncUid}`), JSON.parse(JSON.stringify(local)))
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
            planRef.current = guest;
            setPlan(guest);
            writeLocalPlan(storageKey, guest);
            setSyncStatus('saving');
            set(ref(db, `plans/${syncUid}`), JSON.parse(JSON.stringify(guest)))
              .then(() => {
                if (typeof window !== 'undefined') {
                  try {
                    window.localStorage.removeItem(GUEST_STORAGE_KEY);
                  } catch {
                    // Ignore storage removal errors
                  }
                }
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
        window.clearTimeout(loadTimeoutId);
        if (!cancelled) setSyncStatus('error');
      });

    return () => {
      cancelled = true;
      window.clearTimeout(loadTimeoutId);
    };
  }, [storageKey, syncUid]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null && pendingSaveRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        const pending = pendingSaveRef.current;
        pendingSaveRef.current = null;
        set(
          ref(db, `plans/${pending.uid}`),
          JSON.parse(JSON.stringify(pending.plan))
        ).catch(() => {});
      }
    };
  }, []);

  // Sync edits made in other open tabs via localStorage without extra Firebase writes.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== storageKey || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue) as Partial<FourYearPlan>;
        const normalized: FourYearPlan = {
          updatedAt:
            typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
          notes: typeof parsed.notes === 'string' ? parsed.notes : '',
          items: Array.isArray(parsed.items) ? parsed.items : [],
        };
        if (
          !planRef.current.updatedAt ||
          (normalized.updatedAt &&
            normalized.updatedAt > planRef.current.updatedAt)
        ) {
          const itemsChanged =
            JSON.stringify(normalized.items) !==
            JSON.stringify(planRef.current.items);
          if (itemsChanged) {
            historyRef.current = [];
            redoRef.current = [];
            setCanUndo(false);
            setCanRedo(false);
          }
          planRef.current = normalized;
          setPlan(normalized);
        }
      } catch {
        // Ignore malformed storage entries from other tabs
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [storageKey]);

  const persistPlan = useCallback(
    (next: FourYearPlan) => {
      writeLocalPlan(storageKey, next);

      const targetUid = activeUidRef.current;
      // Hold back cloud writes until the initial remote load finishes so offline/early
      // local edits never overwrite the student's existing cloud plan.
      if (targetUid && remoteLoadedRef.current) {
        setSyncStatus('saving');
        pendingSaveRef.current = { uid: targetUid, plan: next };
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
        }
        saveTimerRef.current = window.setTimeout(() => {
          saveTimerRef.current = null;
          pendingSaveRef.current = null;
          const sanitized = JSON.parse(JSON.stringify(next));
          set(ref(db, `plans/${targetUid}`), sanitized)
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
    },
    [storageKey]
  );

  const commitPlan = useCallback(
    (updater: (prev: FourYearPlan) => FourYearPlan, recordHistory = true) => {
      editVersionRef.current += 1;
      const prev = planRef.current;
      if (recordHistory) {
        historyRef.current = [...historyRef.current.slice(-19), prev];
        redoRef.current = [];
        setCanUndo(true);
        setCanRedo(false);
      }
      const next: FourYearPlan = {
        ...updater(prev),
        updatedAt: new Date().toISOString(),
      };
      planRef.current = next;
      setPlan(next);
      persistPlan(next);
    },
    [persistPlan]
  );

  const undoPlan = useCallback(() => {
    const prevSnapshot = historyRef.current.pop();
    if (!prevSnapshot) return false;
    redoRef.current = [...redoRef.current.slice(-19), planRef.current];
    setCanUndo(historyRef.current.length > 0);
    setCanRedo(true);
    const restored: FourYearPlan = {
      ...prevSnapshot,
      notes: planRef.current.notes,
      updatedAt: new Date().toISOString(),
    };
    planRef.current = restored;
    setPlan(restored);
    persistPlan(restored);
    return true;
  }, [persistPlan]);

  const redoPlan = useCallback(() => {
    const nextSnapshot = redoRef.current.pop();
    if (!nextSnapshot) return false;
    historyRef.current = [...historyRef.current.slice(-19), planRef.current];
    setCanUndo(true);
    setCanRedo(redoRef.current.length > 0);
    const restored: FourYearPlan = {
      ...nextSnapshot,
      notes: planRef.current.notes,
      updatedAt: new Date().toISOString(),
    };
    planRef.current = restored;
    setPlan(restored);
    persistPlan(restored);
    return true;
  }, [persistPlan]);

  const addCourseToPlan = useCallback(
    (
      courseKey: string,
      course: CourseType,
      grade: GradeYear,
      preferredSlot?: { startQuarter: Quarter; startPeriod: number }
    ): { ok: boolean; reason?: string; splitCount?: number } => {
      const currentItems = planRef.current.items;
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
          const sem2Start = blockStart;
          const sem1Start = sem1IsSkinny ? blockStart + 1 : blockStart;
          const ok1 = !hasSlotConflict(currentItems, {
            grade,
            startQuarter: 1,
            spanQuarters: 2,
            startPeriod: sem1Start,
            spanPeriods: sem1Periods,
          });
          const ok2 = !hasSlotConflict(currentItems, {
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
          : findFirstOpenSlot(currentItems, grade, 2, sem1Periods, undefined, [
              1,
            ]);
        if (!slot1) {
          return {
            ok: false,
            reason: `No open 1st semester slot for ${course.coursename} in ${grade}th.`,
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

        const tempItems = [...currentItems, firstPart];
        const slot2 = pair
          ? { startQuarter: 3 as Quarter, startPeriod: pair.p2 }
          : findFirstOpenSlot(tempItems, grade, 2, sem2Periods, undefined, [3]);
        if (!slot2) {
          return {
            ok: false,
            reason: `No open ${
              sem2Periods === 2 ? 'Block' : 'Skinny'
            } slot for 2nd semester of ${course.coursename} in ${grade}th.`,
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
              !hasSlotConflict(currentItems, {
                grade,
                startQuarter: seg.startQuarter,
                spanQuarters: seg.spanQuarters,
                startPeriod: p,
                spanPeriods: pSpan,
              })
          );
        });

        if (chosenPeriod !== undefined) {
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

        return {
          ok: false,
          reason: `No open period fits all required quarters for ${course.coursename} in ${grade}th.`,
        };
      }

      let slot = preferredSlot ?? null;
      const effectiveSpanForSlot: 1 | 2 | 3 | 4 =
        slot && isSpecialPeriod(slot.startPeriod) ? 1 : spanPeriods;

      if (
        slot &&
        hasSlotConflict(currentItems, {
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
            currentItems,
            grade,
            spanQuarters,
            1,
            specialPeriods
          );
        }
        if (!slot) {
          slot = findFirstOpenSlot(
            currentItems,
            grade,
            spanQuarters,
            spanPeriods
          );
        }
      }

      if (!slot) {
        // Split multi-quarter courses across non-contiguous open slots when available
        const splitSlots =
          (specialPeriods.length > 0
            ? findSplitOpenSlots(
                currentItems,
                grade,
                spanQuarters,
                1,
                specialPeriods
              )
            : null) ??
          findSplitOpenSlots(currentItems, grade, spanQuarters, spanPeriods);
        if (splitSlots && splitSlots.length > 0) {
          const totalCredits = parseCourseCredits(course.credits);
          const stamp = Date.now().toString(36);
          let allocated = 0;
          const splitParts: PlannedCourse[] = splitSlots.map((seg, idx) => {
            const isLast = idx === splitSlots.length - 1;
            const partCredits = isLast
              ? Math.round((totalCredits - allocated) * 100) / 100
              : Math.round(
                  totalCredits * (seg.spanQuarters / spanQuarters) * 100
                ) / 100;
            allocated += partCredits;
            return {
              id: `${courseKey}-${grade}-split${idx + 1}-${stamp}`,
              courseKey,
              courseid: course.courseid,
              coursename: course.coursename,
              credits: partCredits,
              grade,
              startQuarter: seg.startQuarter,
              spanQuarters: seg.spanQuarters,
              startPeriod: seg.startPeriod,
              spanPeriods: isSpecialPeriod(seg.startPeriod) ? 1 : spanPeriods,
              format: course.format,
              length: course.length,
              primaryTag: pickPrimaryTag(course.tags),
            };
          });

          commitPlan((prev) => ({
            ...prev,
            items: [...prev.items, ...splitParts],
          }));
          return { ok: true, splitCount: splitParts.length };
        }

        const formatLabel =
          spanPeriods === 4
            ? 'SuperBlock'
            : spanPeriods === 2
            ? 'Block'
            : 'Skinny';
        const lengthLabel =
          spanQuarters === 4
            ? 'full-year'
            : spanQuarters === 3
            ? '3-quarter'
            : spanQuarters === 2
            ? '1-semester'
            : '1-quarter';
        return {
          ok: false,
          reason: `No open ${lengthLabel} ${formatLabel} slot left in ${grade}th.`,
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
    [commitPlan]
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
        credits?: number;
      }
    ): { ok: boolean; reason?: string } => {
      const currentItems = planRef.current.items;
      const existing = currentItems.find((i) => i.id === itemId);
      if (!existing) return { ok: false, reason: 'Course not found.' };

      const nextSpanPeriods = next.spanPeriods ?? existing.spanPeriods;
      const snappedPeriod = snapStartPeriod(next.startPeriod, nextSpanPeriods);
      const nextCredits =
        next.credits !== undefined &&
        Number.isFinite(next.credits) &&
        next.credits >= 0
          ? Math.round(next.credits * 100) / 100
          : existing.credits;
      const candidate: PlannedCourse = {
        ...existing,
        grade: next.grade,
        startQuarter: next.startQuarter,
        startPeriod: snappedPeriod,
        spanQuarters: next.spanQuarters ?? existing.spanQuarters,
        spanPeriods: nextSpanPeriods,
        credits: nextCredits,
      };

      if (hasSlotConflict(currentItems, candidate, itemId)) {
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
    [commitPlan]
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
      commitPlan((prev) => ({ ...prev, notes }), false);
    },
    [commitPlan]
  );

  const splitCourseInPlan = useCallback(
    (itemId: string): { ok: boolean; reason?: string } => {
      const existing = planRef.current.items.find((i) => i.id === itemId);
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
    [commitPlan]
  );

  const mergeCourseInPlan = useCallback(
    (itemId: string): { ok: boolean; reason?: string } => {
      const currentItems = planRef.current.items;
      const existing = currentItems.find((i) => i.id === itemId);
      if (!existing) return { ok: false, reason: 'Course not found.' };
      const partner = findMergePartner(currentItems, existing);
      if (!partner) {
        return {
          ok: false,
          reason: 'No adjacent matching course block to merge with.',
        };
      }
      const startQuarter = Math.min(
        existing.startQuarter,
        partner.startQuarter
      ) as Quarter;
      const spanQuarters = (existing.spanQuarters + partner.spanQuarters) as
        | 1
        | 2
        | 3
        | 4;
      const credits =
        Math.round((existing.credits + partner.credits) * 100) / 100;
      const merged: PlannedCourse = {
        ...existing,
        startQuarter,
        spanQuarters,
        credits,
      };
      commitPlan((prev) => ({
        ...prev,
        items: prev.items
          .filter((i) => i.id !== partner.id)
          .map((i) => (i.id === existing.id ? merged : i)),
      }));
      return { ok: true };
    },
    [commitPlan]
  );

  const updateCustomCourseDetails = useCallback(
    (
      itemId: string,
      details: {
        coursename: string;
        courseid: string;
        credits: number;
        primaryTag?: string;
      }
    ): { ok: boolean; reason?: string } => {
      const existing = planRef.current.items.find((i) => i.id === itemId);
      if (!existing) return { ok: false, reason: 'Course not found.' };
      const nextCredits =
        Number.isFinite(details.credits) && details.credits >= 0
          ? Math.round(details.credits * 100) / 100
          : existing.credits;
      commitPlan((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id === itemId) {
            return {
              ...item,
              coursename: details.coursename,
              courseid: details.courseid,
              credits: nextCredits,
              primaryTag: details.primaryTag,
            };
          }
          if (item.courseKey === existing.courseKey) {
            return {
              ...item,
              coursename: details.coursename,
              courseid: details.courseid,
              primaryTag: details.primaryTag,
            };
          }
          return item;
        }),
      }));
      return { ok: true };
    },
    [commitPlan]
  );

  return {
    plan,
    syncStatus,
    canUndo,
    canRedo,
    undoPlan,
    redoPlan,
    addCourseToPlan,
    moveCourseInPlan,
    splitCourseInPlan,
    mergeCourseInPlan,
    updateCustomCourseDetails,
    removeCourseFromPlan,
    clearGrade,
    setNotes,
  };
};
