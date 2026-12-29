import {
  CourseType,
  FourYearPlan,
  GRADE_YEARS,
  GradeYear,
  isSpecialPeriod,
  PERIOD_COUNT,
  PERIOD_EARLY,
  PERIOD_FLEX_AM,
  PERIOD_FLEX_PM,
  PlannedCourse,
  PLANNER_ROWS,
  Quarter,
} from '../types';

export interface DeptPalette {
  bg: string;
  border: string;
  ink: string;
}

const DEFAULT_PALETTE: DeptPalette = {
  bg: '#f5f5f5',
  border: '#d6d6d6',
  ink: '#252525',
};

/**
 * Department color palettes for course blocks in the planner and .xlsx export.
 */
export const DEPT_PALETTES: Readonly<Record<string, DeptPalette>> = {
  English: { bg: '#edf5ff', border: '#9cc2f5', ink: '#173b6e' },
  Math: { bg: '#fff0f2', border: '#e8a2ad', ink: '#6e1a27' },
  Science: { bg: '#edf9f0', border: '#97d4a8', ink: '#164b27' },
  'Social Studies': { bg: '#fff8e6', border: '#e7c572', ink: '#5c4106' },
  'Foreign Language': { bg: '#fff2e8', border: '#eab38a', ink: '#63300d' },
  Art: { bg: '#f7f0ff', border: '#c5a5ee', ink: '#3d1c6e' },
  Music: { bg: '#fdf0f8', border: '#e3a6cb', ink: '#661a4b' },
  'Health/PE': { bg: '#ecfafa', border: '#8fd2d2', ink: '#14494a' },
  Agriculture: { bg: '#f1f8e9', border: '#aed08a', ink: '#2d4a11' },
  Business: { bg: '#fef6ea', border: '#e3be88', ink: '#593b0e' },
  'Computer Science': { bg: '#eef1ff', border: '#a3b3f0', ink: '#1f2f70' },
  Engineering: { bg: '#eff5f8', border: '#9ec0cf', ink: '#1e3e4d' },
  'Family Consumer Sciences': {
    bg: '#fff3f0',
    border: '#e5aca0',
    ink: '#63261b',
  },
  'Talented and Gifted': { bg: '#f6f1fe', border: '#bea8e6', ink: '#3d2469' },
  Venture: { bg: '#fee8e8', border: '#d98a93', ink: '#7a1220' },
  'Advanced Placement': { bg: '#fdf0f1', border: '#d89aa1', ink: '#6f1421' },
  PLTW: { bg: '#eef6fb', border: '#99c4e0', ink: '#17405c' },
  Kirkwood: { bg: '#eef3ff', border: '#9db4ec', ink: '#1d346b' },
};

export const getCoursePalette = (primaryTag?: string): DeptPalette =>
  (primaryTag && DEPT_PALETTES[primaryTag]) || DEFAULT_PALETTE;

export const pickPrimaryTag = (tags?: string[]): string | undefined => {
  if (!tags || tags.length === 0) return undefined;
  // Prefer a concrete department tag over secondary badges like AP/PLTW/Kirkwood
  const secondary = new Set(['Advanced Placement', 'PLTW', 'Kirkwood']);
  return tags.find((t) => !secondary.has(t)) ?? tags[0];
};

/**
 * Extracts numeric credits from strings like "10", "2.5", or "20 (10 Bio, ...)".
 */
export const parseCourseCredits = (creditsStr?: string): number => {
  if (!creditsStr) return 0;
  const match = creditsStr.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
};

/**
 * Returns true when a course has a different format in Semester 1 vs Semester 2
 * (e.g. AP Calc BC: "Skinny, 1st semester Block, 2nd semester").
 */
export const isMixedSemesterFormat = (formatStr?: string): boolean => {
  const lower = (formatStr ?? '').toLowerCase();
  return (
    lower.includes('skinny') &&
    lower.includes('block') &&
    lower.includes('1st') &&
    lower.includes('2nd')
  );
};

/**
 * Maps Linn-Mar course length strings to quarter spans (1..4).
 * When a course offers both Block and Skinny options (e.g. Spanish),
 * defaults to 1 Semester (2 quarters) Block.
 */
export const inferSpanQuarters = (
  lengthStr?: string,
  formatStr?: string
): 1 | 2 | 3 | 4 => {
  const fmt = (formatStr ?? '').toLowerCase();
  const isBlockOrSkinnyOption =
    fmt.includes('block') &&
    fmt.includes('skinny') &&
    !isMixedSemesterFormat(formatStr);
  if (isBlockOrSkinnyOption) return 2;

  const lower = (lengthStr ?? '').toLowerCase();
  if (
    (lower.includes('2 semester') && !lower.includes('semester only')) ||
    lower.includes('4 quarter')
  ) {
    return 4;
  }
  if (lower.includes('full year') || lower.includes('year')) return 4;
  if (lower.includes('3 quarter')) return 3;
  if (lower.includes('2 quarter') || lower.includes('semester')) return 2;
  return 1;
};

/**
 * Maps Linn-Mar course format strings to period spans (1..4).
 */
export const inferSpanPeriods = (formatStr?: string): 1 | 2 | 3 | 4 => {
  const lower = (formatStr ?? '').toLowerCase();
  if (lower.includes('superblock') || lower.includes('2 block')) return 4;
  if (lower.includes('block')) return 2;
  return 1;
};

export const isFlexCourse = (formatStr?: string, lengthStr?: string): boolean =>
  /\bflex\b/i.test(`${formatStr ?? ''} ${lengthStr ?? ''}`);

export const isEarlyPeriodCourse = (
  formatStr?: string,
  lengthStr?: string
): boolean =>
  /\bearly\s*(?:period|bird)?\b|\bbefore\s*school\b|\bzero\s*hour\b|\b7:50\b/i.test(
    `${formatStr ?? ''} ${lengthStr ?? ''}`
  );

const WORD_TO_QUARTER: Readonly<Record<string, number>> = {
  '1': 1,
  first: 1,
  '2': 2,
  second: 2,
  '3': 3,
  third: 3,
  '4': 4,
  fourth: 4,
};

const extractQuarterNumbers = (text: string): number[] => {
  // Remove semester ordinal phrases (e.g. "2nd semester", "1st or 2nd semester")
  // so they are never mistaken for quarter numbers.
  const withoutSemesters = text.replace(
    /\b(?:(?:[1-4](?:st|nd|rd|th)|first|second|third|fourth)(?:\s*(?:or|and|,|&|\/)\s*)?)+\s*semesters?\b/gi,
    ' '
  );
  const found = new Set<number>();
  // Matches "1st", "2nd", "3rd", "4th", "first", "second", "third", "fourth", "q1", "Q3", "quarter 2"
  const re =
    /\b(?:q\s*([1-4])|quarter\s*([1-4])|([1-4])(?:st|nd|rd|th)|(first|second|third|fourth))\b/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(withoutSemesters)) !== null) {
    const raw = (match[1] || match[2] || match[3] || match[4]).toLowerCase();
    const num = WORD_TO_QUARTER[raw];
    if (num) found.add(num);
  }
  return Array.from(found).sort((a, b) => a - b);
};

/**
 * Parses non-contiguous quarter schedules from course length descriptions, e.g.:
 * - "3 quarters (1st quarter, 3rd quarter, 4th quarter, does not meet 2nd quarter)"
 * - "doesn't meet 2nd quarter" / "except Q2" / "1st, 3rd, and 4th quarters"
 * → [{ startQuarter: 1, spanQuarters: 1 }, { startQuarter: 3, spanQuarters: 2 }].
 * Returns null if the course meets in a single contiguous range.
 */
export const parseQuarterSegments = (
  lengthStr?: string
): Array<{ startQuarter: Quarter; spanQuarters: 1 | 2 | 3 | 4 }> | null => {
  if (!lengthStr) return null;
  const lower = lengthStr.toLowerCase();

  // Check for exclusion clauses: "does not meet", "doesn't meet", "not meet", "won't meet",
  // "except", "excluding", "skipping", "no Xth quarter"
  const excluded = new Set<number>();
  const exclusionRe =
    /(?:(?:does\s+not|doesn't|do\s+not|don't|will\s+not|won't|not)\s+meet|except(?:\s+for)?|excluding|skipping|\bno\b)[^.;)]*/g;
  const exclusionMatches = lower.match(exclusionRe);
  if (exclusionMatches) {
    for (const clause of exclusionMatches) {
      for (const q of extractQuarterNumbers(clause)) {
        excluded.add(q);
      }
    }
  }

  let activeQuarters: number[] = [];
  if (excluded.size > 0) {
    activeQuarters = [1, 2, 3, 4].filter((q) => !excluded.has(q));
  } else if (/\b(?:quarters?|qtrs?|q\s*[1-4])\b/.test(lower)) {
    // Only interpret explicit lists when the string actually talks about quarters
    const stripped = lower.replace(/\b[1-4]\s*quarters?\b/g, '');
    const explicit = extractQuarterNumbers(stripped);
    if (explicit.length >= 2) {
      activeQuarters = explicit;
    }
  }

  if (activeQuarters.length < 2) return null;

  // Group contiguous quarter numbers into segments
  const segments: Array<{
    startQuarter: Quarter;
    spanQuarters: 1 | 2 | 3 | 4;
  }> = [];
  let start = activeQuarters[0];
  let end = activeQuarters[0];
  for (let i = 1; i < activeQuarters.length; i++) {
    const q = activeQuarters[i];
    if (q === end + 1) {
      end = q;
    } else {
      segments.push({
        startQuarter: start as Quarter,
        spanQuarters: (end - start + 1) as 1 | 2 | 3 | 4,
      });
      start = q;
      end = q;
    }
  }
  segments.push({
    startQuarter: start as Quarter,
    spanQuarters: (end - start + 1) as 1 | 2 | 3 | 4,
  });

  return segments.length >= 2 ? segments : null;
};

export const hasSlotConflict = (
  items: PlannedCourse[],
  candidate: Pick<
    PlannedCourse,
    'grade' | 'startQuarter' | 'spanQuarters' | 'startPeriod' | 'spanPeriods'
  >,
  ignoreId?: string
): boolean => {
  const cQEnd = candidate.startQuarter + candidate.spanQuarters - 1;
  if (candidate.startQuarter < 1 || cQEnd > 4) return true;

  const cSpecial = isSpecialPeriod(candidate.startPeriod);
  if (!cSpecial) {
    const cPEnd = candidate.startPeriod + candidate.spanPeriods - 1;
    if (candidate.startPeriod < 1 || cPEnd > PERIOD_COUNT) return true;
  }

  for (const item of items) {
    if (ignoreId && item.id === ignoreId) continue;
    if (item.grade !== candidate.grade) continue;

    const iQEnd = item.startQuarter + item.spanQuarters - 1;
    const qOverlap =
      item.startQuarter <= cQEnd && iQEnd >= candidate.startQuarter;
    if (!qOverlap) continue;

    const iSpecial = isSpecialPeriod(item.startPeriod);
    if (cSpecial || iSpecial) {
      if (candidate.startPeriod === item.startPeriod) return true;
      continue;
    }

    const cPEnd = candidate.startPeriod + candidate.spanPeriods - 1;
    const iPEnd = item.startPeriod + item.spanPeriods - 1;
    if (item.startPeriod <= cPEnd && iPEnd >= candidate.startPeriod) {
      return true;
    }
  }

  return false;
};

/**
 * Snaps a starting period to valid Linn-Mar block boundaries:
 * - Special rows (Early=0, Flex AM=9, Flex PM=10): single row only
 * - Block (2 periods): P1-P2, P3-P4, P5-P6, P7-P8
 * - SuperBlock (4 periods): P1-P4, P3-P6, P5-P8
 * - Skinny (1 period): any period 1..8
 */
export const snapStartPeriod = (
  startPeriod: number,
  spanPeriods: 1 | 2 | 3 | 4
): number => {
  if (isSpecialPeriod(startPeriod)) {
    return startPeriod;
  }
  const clamped = Math.max(1, Math.min(startPeriod, PERIOD_COUNT));
  if (spanPeriods === 2) {
    return Math.floor((clamped - 1) / 2) * 2 + 1;
  }
  if (spanPeriods === 4) {
    return Math.min(Math.floor((clamped - 1) / 2) * 2 + 1, 5);
  }
  return Math.min(clamped, PERIOD_COUNT - spanPeriods + 1);
};

export const getValidStartPeriods = (spanPeriods: 1 | 2 | 3 | 4): number[] => {
  if (spanPeriods === 2) return [1, 3, 5, 7];
  if (spanPeriods === 4) return [1, 3, 5];
  const maxStart = PERIOD_COUNT - spanPeriods + 1;
  return Array.from({ length: maxStart }, (_, i) => i + 1);
};

export const findFirstOpenSlot = (
  items: PlannedCourse[],
  grade: GradeYear,
  spanQuarters: 1 | 2 | 3 | 4,
  spanPeriods: 1 | 2 | 3 | 4,
  preferredPeriods?: number[],
  allowedQuarters?: readonly Quarter[]
): { startQuarter: Quarter; startPeriod: number } | null => {
  const candidates = preferredPeriods ?? getValidStartPeriods(spanPeriods);
  // For 2-quarter (1-semester) courses, check full-semester starts (Q1, Q3)
  // across all blocks before falling back to Q2-Q3.
  const passes: (readonly Quarter[])[] = allowedQuarters
    ? [allowedQuarters]
    : spanQuarters === 2
    ? [[1, 3], [2]]
    : [
        Array.from(
          { length: 4 - spanQuarters + 1 },
          (_, i) => i + 1
        ) as Quarter[],
      ];

  for (const quarterStarts of passes) {
    for (const p of candidates) {
      for (const startQuarter of quarterStarts) {
        if (
          !hasSlotConflict(items, {
            grade,
            startQuarter,
            spanQuarters,
            startPeriod: p,
            spanPeriods: isSpecialPeriod(p) ? 1 : spanPeriods,
          })
        ) {
          return { startQuarter, startPeriod: p };
        }
      }
    }
  }
  return null;
};

/**
 * Finds non-contiguous open slots in the same grade when a multi-quarter course
 * does not fit in a single contiguous block (e.g. 3 quarters split into 2 + 1).
 */
export const findSplitOpenSlots = (
  items: PlannedCourse[],
  grade: GradeYear,
  spanQuarters: 1 | 2 | 3 | 4,
  spanPeriods: 1 | 2 | 3 | 4,
  preferredPeriods?: number[]
): Array<{
  startQuarter: Quarter;
  spanQuarters: 1 | 2 | 3 | 4;
  startPeriod: number;
}> | null => {
  if (spanQuarters < 2) return null;
  const candidates = preferredPeriods ?? getValidStartPeriods(spanPeriods);
  const tempItems = [...items];
  const usedQuarters = new Set<number>();
  const chosen: Array<{
    startQuarter: Quarter;
    spanQuarters: 1 | 2 | 3 | 4;
    startPeriod: number;
  }> = [];
  let remaining = spanQuarters;

  // Greedily fit largest contiguous chunks first (e.g. 2 then 1, or 1+1+1),
  // never placing two chunks of the same course in the same quarter.
  while (remaining > 0) {
    let placed: {
      startQuarter: Quarter;
      spanQuarters: 1 | 2 | 3 | 4;
      startPeriod: number;
    } | null = null;

    for (let trySpan = Math.min(remaining, 3); trySpan >= 1; trySpan--) {
      for (const p of candidates) {
        const effPeriods = isSpecialPeriod(p) ? 1 : spanPeriods;
        for (let q = 1; q <= 4 - trySpan + 1; q++) {
          let overlapsUsedQuarter = false;
          for (let offset = 0; offset < trySpan; offset++) {
            if (usedQuarters.has(q + offset)) {
              overlapsUsedQuarter = true;
              break;
            }
          }
          if (overlapsUsedQuarter) continue;

          const startQuarter = q as Quarter;
          if (
            !hasSlotConflict(tempItems, {
              grade,
              startQuarter,
              spanQuarters: trySpan as 1 | 2 | 3 | 4,
              startPeriod: p,
              spanPeriods: effPeriods,
            })
          ) {
            placed = {
              startQuarter,
              spanQuarters: trySpan as 1 | 2 | 3 | 4,
              startPeriod: p,
            };
            for (let offset = 0; offset < trySpan; offset++) {
              usedQuarters.add(q + offset);
            }
            tempItems.push({
              id: `__tmp-${chosen.length}`,
              courseKey: '__tmp',
              courseid: '',
              coursename: '',
              credits: 0,
              grade,
              startQuarter,
              spanQuarters: trySpan as 1 | 2 | 3 | 4,
              startPeriod: p,
              spanPeriods: effPeriods,
            });
            break;
          }
        }
        if (placed) break;
      }
      if (placed) break;
    }

    if (!placed) return null;
    chosen.push(placed);
    remaining -= placed.spanQuarters;
  }

  return chosen;
};

export const getSpecialPeriodsForCourse = (
  formatStr?: string,
  lengthStr?: string
): number[] => {
  const list: number[] = [];
  if (isEarlyPeriodCourse(formatStr, lengthStr)) list.push(PERIOD_EARLY);
  if (isFlexCourse(formatStr, lengthStr)) {
    list.push(PERIOD_FLEX_AM, PERIOD_FLEX_PM);
  }
  return list;
};

export const buildPlannedCourse = (
  courseKey: string,
  course: CourseType,
  grade: GradeYear,
  startQuarter: Quarter,
  startPeriod: number
): PlannedCourse => {
  const spanQuarters = inferSpanQuarters(course.length, course.format);
  const rawSpanPeriods = inferSpanPeriods(course.format);
  const spanPeriods: 1 | 2 | 3 | 4 = isSpecialPeriod(startPeriod)
    ? 1
    : rawSpanPeriods;
  return {
    id: `${courseKey}-${grade}-${startQuarter}-${startPeriod}-${Date.now().toString(
      36
    )}`,
    courseKey,
    courseid: course.courseid,
    coursename: course.coursename,
    credits: parseCourseCredits(course.credits),
    grade,
    startQuarter,
    spanQuarters,
    startPeriod,
    spanPeriods,
    format: course.format,
    length: course.length,
    primaryTag: pickPrimaryTag(course.tags),
  };
};

/**
 * Splits a course into two independent schedule blocks so students can put
 * Semester 1 and Semester 2 in different periods (e.g. AP Stat P5 then P2).
 */
export const splitPlannedCourse = (
  item: PlannedCourse
): [PlannedCourse, PlannedCourse] | null => {
  if (item.spanQuarters < 2) return null;
  const firstSpan = Math.floor(item.spanQuarters / 2) as 1 | 2;
  const secondSpan = (item.spanQuarters - firstSpan) as 1 | 2;
  const firstCredits =
    Math.round(item.credits * (firstSpan / item.spanQuarters) * 100) / 100;
  const secondCredits = Math.round((item.credits - firstCredits) * 100) / 100;
  const stamp = Date.now().toString(36);

  return [
    {
      ...item,
      id: `${item.id}-a-${stamp}`,
      spanQuarters: firstSpan,
      credits: firstCredits,
    },
    {
      ...item,
      id: `${item.id}-b-${stamp}`,
      startQuarter: (item.startQuarter + firstSpan) as Quarter,
      spanQuarters: secondSpan,
      credits: secondCredits,
    },
  ];
};

/**
 * Finds an adjacent segment of the same course on the same grade/period row
 * whose combined quarter span fits within 4 quarters.
 */
export const findMergePartner = (
  items: PlannedCourse[],
  item: PlannedCourse
): PlannedCourse | null => {
  const itemEnd = item.startQuarter + item.spanQuarters - 1;
  for (const other of items) {
    if (other.id === item.id) continue;
    if (other.courseKey !== item.courseKey) continue;
    if (other.grade !== item.grade) continue;
    if (other.startPeriod !== item.startPeriod) continue;
    if (other.spanPeriods !== item.spanPeriods) continue;
    if (item.spanQuarters + other.spanQuarters > 4) continue;
    const otherEnd = other.startQuarter + other.spanQuarters - 1;
    if (
      other.startQuarter === itemEnd + 1 ||
      item.startQuarter === otherEnd + 1
    ) {
      return other;
    }
  }
  return null;
};

export type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/**
 * Computes a snapped target slot when resizing a course block from any edge or corner.
 * Anchors the opposite edge and keeps Block/SuperBlock alignment consistent with moveCourseInPlan.
 */
export const computeResizedSlot = (
  item: PlannedCourse,
  dir: ResizeDir,
  targetQuarter: Quarter,
  targetRowIndex: number
): {
  startQuarter: Quarter;
  spanQuarters: 1 | 2 | 3 | 4;
  startPeriod: number;
  spanPeriods: 1 | 2 | 3 | 4;
} => {
  let startQ: number = item.startQuarter;
  let endQ = item.startQuarter + item.spanQuarters - 1;

  if (dir.includes('w')) {
    startQ = Math.min(Math.max(targetQuarter, 1), endQ);
  }
  if (dir.includes('e')) {
    endQ = Math.max(Math.min(targetQuarter, 4), startQ);
  }
  const spanQuarters = (endQ - startQ + 1) as 1 | 2 | 3 | 4;

  let startPeriod = item.startPeriod;
  let spanPeriods = item.spanPeriods;

  if (
    !isSpecialPeriod(item.startPeriod) &&
    (dir.includes('n') || dir.includes('s'))
  ) {
    const rowDef =
      PLANNER_ROWS[
        Math.min(Math.max(targetRowIndex, 0), PLANNER_ROWS.length - 1)
      ];
    const clampedTargetPeriod =
      rowDef.kind === 'regular'
        ? rowDef.period
        : rowDef.period === PERIOD_FLEX_PM
        ? PERIOD_COUNT
        : 1;

    const origStartP = item.startPeriod;
    const origEndP = item.startPeriod + item.spanPeriods - 1;
    let startP = origStartP;
    let endP = origEndP;
    const anchorP = dir.includes('n') ? origEndP : origStartP;

    if (dir.includes('n')) {
      startP = Math.min(Math.max(clampedTargetPeriod, 1), endP);
      if (endP - startP + 1 > 4) {
        startP = endP - 3;
      }
    }
    if (dir.includes('s')) {
      endP = Math.max(Math.min(clampedTargetPeriod, PERIOD_COUNT), startP);
      if (endP - startP + 1 > 4) {
        endP = startP + 3;
      }
    }

    const rawSpan = endP - startP + 1;
    // Only Skinny (1), Block (2), and SuperBlock (4) are valid sizes.
    const nextSpanPeriods: 1 | 2 | 4 = rawSpan <= 1 ? 1 : rawSpan === 2 ? 2 : 4;
    const snappedStart = snapStartPeriod(startP, nextSpanPeriods);
    const snappedEnd = snappedStart + nextSpanPeriods - 1;
    const coversAnchor = snappedStart <= anchorP && snappedEnd >= anchorP;
    const cappedTarget = dir.includes('n') ? startP : endP;
    const coversTarget =
      snappedStart <= cappedTarget && snappedEnd >= cappedTarget;

    // Keep the original vertical slot if block snapping would shift away from the anchor or target.
    if (coversAnchor && coversTarget) {
      spanPeriods = nextSpanPeriods;
      startPeriod = snappedStart;
    }
  }

  return {
    startQuarter: startQ as Quarter,
    spanQuarters,
    startPeriod,
    spanPeriods,
  };
};

export const sumCredits = (
  items: PlannedCourse[],
  grade?: GradeYear
): number => {
  const total = items
    .filter((i) => (grade === undefined ? true : i.grade === grade))
    .reduce((sum, item) => sum + (Number(item.credits) || 0), 0);
  return Math.round(total * 100) / 100;
};

const csvEscape = (value: string | number): string => {
  const str = String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/**
 * Exports the 4-year plan in the same Period 1-8 × Quarter 1-4 grid format
 * as the planner UI and traditional high school spreadsheet schedules.
 */
export const formatPlanAsCsv = (plan: FourYearPlan): string => {
  const rows: string[] = [];

  for (const grade of GRADE_YEARS) {
    const yearItems = plan.items.filter((i) => i.grade === grade);
    const yearCredits = sumCredits(yearItems);

    rows.push(
      [
        `Grade ${grade}`,
        'Period',
        'Quarter 1',
        'Quarter 2',
        'Quarter 3',
        'Quarter 4',
      ]
        .map(csvEscape)
        .join(',')
    );

    for (const rowDef of PLANNER_ROWS) {
      const cells: string[] = [
        '',
        rowDef.kind === 'regular' ? `Period ${rowDef.period}` : rowDef.label,
      ];
      for (let quarter = 1; quarter <= 4; quarter++) {
        const match = yearItems.find((item) => {
          if (
            quarter < item.startQuarter ||
            quarter > item.startQuarter + item.spanQuarters - 1
          ) {
            return false;
          }
          if (rowDef.kind !== 'regular') {
            return item.startPeriod === rowDef.period;
          }
          if (isSpecialPeriod(item.startPeriod)) return false;
          return (
            rowDef.period >= item.startPeriod &&
            rowDef.period <= item.startPeriod + item.spanPeriods - 1
          );
        });
        cells.push(match ? `${match.coursename} (${match.courseid})` : '');
      }
      rows.push(cells.map(csvEscape).join(','));
    }

    rows.push(['', 'Year Credits', yearCredits].map(csvEscape).join(','));
    rows.push('');
  }

  rows.push(['Total Credits', sumCredits(plan.items)].map(csvEscape).join(','));

  if (plan.notes.trim()) {
    rows.push(['Notes', plan.notes.trim()].map(csvEscape).join(','));
  }

  return rows.join('\n');
};
