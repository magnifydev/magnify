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
}

/**
 * Visual row order matching Linn-Mar's Daily Class Schedule:
 * Early → Flex AM → B1 (P1–P2) → B2 (P3–P4) → B3 (P5–P6) → B4 (P7–P8) → Flex PM
 */
export const PLANNER_ROWS: readonly PlannerRowDef[] = [
  { period: PERIOD_EARLY, label: 'Early', kind: 'early', block: null },
  { period: PERIOD_FLEX_AM, label: 'Flex AM', kind: 'flex', block: null },
  { period: 1, label: 'P1', kind: 'regular', block: 1 },
  { period: 2, label: 'P2', kind: 'regular', block: 1 },
  { period: 3, label: 'P3', kind: 'regular', block: 2 },
  { period: 4, label: 'P4', kind: 'regular', block: 2 },
  { period: 5, label: 'P5', kind: 'regular', block: 3 },
  { period: 6, label: 'P6', kind: 'regular', block: 3 },
  { period: 7, label: 'P7', kind: 'regular', block: 4 },
  { period: 8, label: 'P8', kind: 'regular', block: 4 },
  { period: PERIOD_FLEX_PM, label: 'Flex PM', kind: 'flex', block: null },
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
