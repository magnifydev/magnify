import {
  BellSchedule,
  GradeYear,
  PLANNER_ROWS,
  Quarter,
  SchoolCalendar,
} from '../types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SCHOOL_YEAR_RE = /^(\d{4})-(\d{4})$/;

export const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const isDate = (value: string): boolean => {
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
  const start =
    startQuarter === 1
      ? calendar.firstDay[grade === 9 ? 'freshman' : 'upperclass']
      : addDays(calendar.quarterEnds[startQuarter - 2], 1);
  const end = calendar.quarterEnds[startQuarter + spanQuarters - 2];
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

export const normalizeBellSchedule = (raw: unknown): BellSchedule => {
  const data = asRecord(raw);
  const times = asList(data.times).map(asRecord);
  return {
    schoolYear: asText(data.schoolYear),
    times: PLANNER_ROWS.map(({ period }) => {
      const match = times.find((t) => Number(t.period) === period);
      return { period, start: asText(match?.start), end: asText(match?.end) };
    }),
  };
};

const checkSchoolYear = (schoolYear: string): string[] => {
  const match = schoolYear.match(SCHOOL_YEAR_RE);
  return match && Number(match[2]) === Number(match[1]) + 1
    ? []
    : ['School year must look like 2027-2028.'];
};

/** Problems that would put classes on the wrong day. Empty when usable. */
export const findCalendarProblems = (calendar: SchoolCalendar): string[] => {
  const problems = checkSchoolYear(calendar.schoolYear);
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
  if (
    [...noSchool, ...earlyDismissals].some(
      (d) => d < firstDay.freshman || d > lastDay
    )
  ) {
    problems.push('Days off and early dismissals must be in the school year.');
  }
  if (earlyDismissals.some((d) => !isWeekday(d) || daysOff.has(d))) {
    problems.push('Early dismissals must be school days.');
  }
  return problems;
};

export const findBellProblems = (schedule: BellSchedule): string[] => {
  const problems = checkSchoolYear(schedule.schoolYear);
  const { times } = schedule;
  if (
    times.length !== PLANNER_ROWS.length ||
    !times.every((t) => TIME_RE.test(t.start) && TIME_RE.test(t.end))
  ) {
    return [...problems, 'Every period needs a start and end time.'];
  }
  if (times.some((t) => t.start >= t.end)) {
    problems.push('Each period must end after it starts.');
  }
  const regular = times
    .filter((t) => t.period >= 1 && t.period <= 8)
    .sort((a, b) => a.period - b.period);
  if (regular.some((t, i) => i > 0 && regular[i - 1].end > t.start)) {
    problems.push('Periods 1 to 8 must be in order and not overlap.');
  }
  return problems;
};
