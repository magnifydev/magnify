import { GradeYear, Quarter, SchoolCalendar } from '../types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SCHOOL_YEAR_RE = /^(\d{4})-(\d{4})$/;

export const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const isDate = (value: string): boolean => {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
};

const isWeekday = (date: string): boolean => {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day !== 0 && day !== 6;
};

export const weekdaysBetween = (start: string, end: string): string[] => {
  const days: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (isWeekday(d)) days.push(d);
  }
  return days;
};

/** Student days from the start of one quarter to the end of another. */
export const getSchoolDays = (
  calendar: SchoolCalendar,
  grade: GradeYear,
  startQuarter: Quarter,
  spanQuarters: number
): string[] => {
  const prevQuarterEnd =
    startQuarter > 1 ? calendar.quarterEnds[startQuarter - 2] : '';
  const start =
    startQuarter === 1
      ? calendar.firstDay[grade === 9 ? 'freshman' : 'upperclass']
      : isDate(prevQuarterEnd)
      ? addDays(prevQuarterEnd, 1)
      : '';
  const end = calendar.quarterEnds[startQuarter + spanQuarters - 2];
  if (!start || !end || !isDate(start) || !isDate(end) || start > end) {
    return [];
  }
  const noSchool = new Set(calendar.noSchool);
  return weekdaysBetween(start, end).filter((d) => !noSchool.has(d));
};

const asRecord = (raw: unknown): Record<string, unknown> =>
  raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

const asText = (raw: unknown): string =>
  typeof raw === 'string' ? raw.trim() : '';

// Firebase drops empty arrays and may return arrays as objects.
const asList = (raw: unknown): unknown[] => Object.values(asRecord(raw));

const asSortedDates = (raw: unknown): string[] =>
  Array.from(new Set(asList(raw).map(asText).filter(Boolean))).sort();

/** Shapes AI or Firebase data into a calendar without judging the dates. */
export const normalizeSchoolCalendar = (raw: unknown): SchoolCalendar => {
  const data = asRecord(raw);
  const firstDay = asRecord(data.firstDay);
  const ends = asList(data.quarterEnds).map(asText);
  const studentDays = Number(data.studentDays);
  return {
    schoolYear: asText(data.schoolYear),
    firstDay: {
      freshman: asText(firstDay.freshman),
      upperclass: asText(firstDay.upperclass),
    },
    quarterEnds: [ends[0] ?? '', ends[1] ?? '', ends[2] ?? '', ends[3] ?? ''],
    // Ranges such as winter break can include weekends
    noSchool: asSortedDates(data.noSchool).filter(
      (d) => !isDate(d) || isWeekday(d)
    ),
    earlyDismissals: asSortedDates(data.earlyDismissals),
    ...(studentDays > 0 ? { studentDays } : {}),
  };
};

/** Problems that would put classes on the wrong day. Empty when usable. */
export const findCalendarProblems = (calendar: SchoolCalendar): string[] => {
  const problems: string[] = [];
  const years = calendar.schoolYear.match(SCHOOL_YEAR_RE);
  if (!years || Number(years[2]) !== Number(years[1]) + 1) {
    problems.push('School year must look like 2027-2028.');
  }
  const { firstDay, quarterEnds, noSchool, earlyDismissals } = calendar;
  const milestones = [firstDay.freshman, firstDay.upperclass, ...quarterEnds];
  if (![...milestones, ...noSchool, ...earlyDismissals].every(isDate)) {
    return [...problems, 'Every date must be real and look like 2027-08-23.'];
  }

  const [startYear, endYear] = calendar.schoolYear.split('-');
  const lastDay = quarterEnds[3];
  if (
    !firstDay.freshman.startsWith(startYear) ||
    !lastDay.startsWith(endYear)
  ) {
    problems.push('The first and last days must match the school year.');
  }
  const inOrder =
    firstDay.freshman <= firstDay.upperclass &&
    [firstDay.upperclass, ...quarterEnds].every(
      (date, i, all) => i === 0 || all[i - 1] < date
    );
  if (!inOrder) {
    problems.push('First days and quarter ends must be in order.');
    return problems;
  }
  const daysOff = new Set(noSchool);
  if (milestones.some((d) => !isWeekday(d) || daysOff.has(d))) {
    problems.push('First days and quarter ends must be school days.');
  }
  const outOfRange = [...noSchool, ...earlyDismissals].filter(
    (d) => d < firstDay.freshman || d > lastDay
  );
  if (outOfRange.length > 0) {
    const unique = Array.from(new Set(outOfRange)).sort();
    problems.push(
      `Days off and early dismissals must be in the school year (${unique.join(
        ', '
      )}).`
    );
  }
  if (earlyDismissals.some((d) => !isWeekday(d) || daysOff.has(d))) {
    problems.push('Early dismissals must be school days.');
  }
  return problems;
};
