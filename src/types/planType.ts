export type GradeYear = 9 | 10 | 11 | 12;
export type Quarter = 1 | 2 | 3 | 4;

export interface PlannedCourse {
  id: string;
  courseKey: string;
  courseid: string;
  coursename: string;
  credits: number;
  grade: GradeYear;
  startQuarter: Quarter;
  spanQuarters: 1 | 2 | 3 | 4;
  /**
   * 1..8 for regular Periods P1–P8,
   * 0 for Early Period (7:50–8:30),
   * 9 for Flex AM (8:15–8:45),
   * 10 for Flex PM (3:30–4:00).
   */
  startPeriod: number;
  spanPeriods: 1 | 2 | 3 | 4;
  format?: string;
  length?: string;
  primaryTag?: string;
}

export interface FourYearPlan {
  updatedAt: string;
  notes: string;
  items: PlannedCourse[];
  /** Class of, which decides the graduation requirements. */
  gradYear?: number;
  /** Requirement IDs the student marked as done outside the plan. */
  completedRequirements?: string[];
}

export const GRADE_YEARS: readonly GradeYear[] = [9, 10, 11, 12];
export const GRADE_LABELS: Readonly<Record<GradeYear, string>> = {
  9: 'Freshman · 9th',
  10: 'Sophomore · 10th',
  11: 'Junior · 11th',
  12: 'Senior · 12th',
};
export const QUARTERS: readonly Quarter[] = [1, 2, 3, 4];
export const PERIOD_COUNT = 8;

export const PERIOD_EARLY = 0;
export const PERIOD_FLEX_AM = 9;
export const PERIOD_FLEX_PM = 10;

export type PlannerRowKind = 'early' | 'flex' | 'regular';

export interface PlannerRowDef {
  period: number;
  label: string;
  kind: PlannerRowKind;
  block: number | null;
  /** Bell times on a regular day, as 24-hour HH:MM. */
  start: string;
  end: string;
}

/** School year of the daily class schedule that the bell times come from. */
export const BELL_SCHEDULE_YEAR = '2025-2026';

/**
 * Visual row order matching Linn-Mar's Daily Class Schedule:
 * Early → Flex AM → B1 (P1–P2) → B2 (P3–P4) → B3 (P5–P6) → B4 (P7–P8) → Flex PM
 * Bell times: https://www.linnmar.k12.ia.us/wp-content/uploads/2025/09/LMHS-Daily-Class-Schedule-2025-26.pdf
 */
export const PLANNER_ROWS: readonly PlannerRowDef[] = [
  {
    period: PERIOD_EARLY,
    label: 'Early',
    kind: 'early',
    block: null,
    start: '07:50',
    end: '08:30',
  },
  {
    period: PERIOD_FLEX_AM,
    label: 'Flex AM',
    kind: 'flex',
    block: null,
    start: '08:15',
    end: '08:45',
  },
  {
    period: 1,
    label: 'P1',
    kind: 'regular',
    block: 1,
    start: '09:00',
    end: '09:45',
  },
  {
    period: 2,
    label: 'P2',
    kind: 'regular',
    block: 1,
    start: '09:50',
    end: '10:30',
  },
  {
    period: 3,
    label: 'P3',
    kind: 'regular',
    block: 2,
    start: '10:35',
    end: '11:15',
  },
  {
    period: 4,
    label: 'P4',
    kind: 'regular',
    block: 2,
    start: '11:20',
    end: '12:00',
  },
  {
    period: 5,
    label: 'P5',
    kind: 'regular',
    block: 3,
    start: '12:05',
    end: '12:45',
  },
  {
    period: 6,
    label: 'P6',
    kind: 'regular',
    block: 3,
    start: '13:15',
    end: '13:55',
  },
  {
    period: 7,
    label: 'P7',
    kind: 'regular',
    block: 4,
    start: '14:00',
    end: '14:40',
  },
  {
    period: 8,
    label: 'P8',
    kind: 'regular',
    block: 4,
    start: '14:45',
    end: '15:25',
  },
  {
    period: PERIOD_FLEX_PM,
    label: 'Flex PM',
    kind: 'flex',
    block: null,
    start: '15:30',
    end: '16:00',
  },
];

export const isSpecialPeriod = (period: number): boolean =>
  period === PERIOD_EARLY ||
  period === PERIOD_FLEX_AM ||
  period === PERIOD_FLEX_PM;

export const isFlexPeriod = (period: number): boolean =>
  period === PERIOD_FLEX_AM || period === PERIOD_FLEX_PM;

export const getRowIndex = (period: number): number => {
  const idx = PLANNER_ROWS.findIndex((r) => r.period === period);
  return idx >= 0 ? idx : 0;
};
