import { BELL_TIMES, SchoolCalendar } from '../data/schoolCalendar';
import {
  FourYearPlan,
  GradeYear,
  isSpecialPeriod,
  PlannedCourse,
  PLANNER_ROWS,
  Quarter,
} from '../types';

const TIME_ZONE = 'America/Chicago';
const MAX_LINE_OCTETS = 75;

const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const isWeekday = (date: string): boolean => {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day !== 0 && day !== 6;
};

const weekdaysBetween = (start: string, end: string): string[] => {
  const days: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (isWeekday(d)) days.push(d);
  }
  return days;
};

const getNoSchoolDays = (calendar: SchoolCalendar): Set<string> =>
  new Set(
    calendar.noSchool.flatMap((entry) =>
      typeof entry === 'string' ? [entry] : weekdaysBetween(entry[0], entry[1])
    )
  );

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
  const noSchool = getNoSchoolDays(calendar);
  return weekdaysBetween(start, end).filter((d) => !noSchool.has(d));
};

const escapeText = (text: string): string =>
  text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');

const utf8Length = (char: string): number => {
  const code = char.codePointAt(0) ?? 0;
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  return code < 0x10000 ? 3 : 4;
};

/** Wraps a content line at 75 octets without splitting a character (RFC 5545 3.1). */
const foldLine = (line: string): string => {
  let out = '';
  let octets = 0;
  for (const char of Array.from(line)) {
    const size = utf8Length(char);
    if (octets + size > MAX_LINE_OCTETS) {
      out += '\r\n ';
      octets = 1;
    }
    out += char;
    octets += size;
  }
  return out;
};

const toIcsDate = (date: string): string => date.replace(/-/g, '');

const toLocalDateTime = (date: string, time: string): string =>
  `${toIcsDate(date)}T${time}00`;

const getEndPeriod = (item: PlannedCourse): number =>
  isSpecialPeriod(item.startPeriod)
    ? item.startPeriod
    : item.startPeriod + item.spanPeriods - 1;

const describePeriods = (item: PlannedCourse): string => {
  const label = (period: number) =>
    PLANNER_ROWS.find((row) => row.period === period)?.label ?? `P${period}`;
  const end = getEndPeriod(item);
  return end === item.startPeriod
    ? label(item.startPeriod)
    : `${label(item.startPeriod)}–${label(end)}`;
};

const buildCourseEvent = (
  item: PlannedCourse,
  calendar: SchoolCalendar,
  stamp: string
): string[] => {
  const earlyDismissals = new Set(calendar.earlyDismissals);
  const classDays = getSchoolDays(
    calendar,
    item.grade,
    item.startQuarter,
    item.spanQuarters
  ).filter((d) => !earlyDismissals.has(d));
  const firstDay = classDays[0];
  const lastDay = classDays[classDays.length - 1];
  const startTime = BELL_TIMES[item.startPeriod][0];
  const endTime = BELL_TIMES[getEndPeriod(item)][1];

  const meets = new Set(classDays);
  const skipped = weekdaysBetween(firstDay, lastDay).filter(
    (d) => !meets.has(d)
  );

  return [
    'BEGIN:VEVENT',
    `UID:${encodeURIComponent(item.id)}-${calendar.schoolYear}@magnify`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=${TIME_ZONE}:${toLocalDateTime(firstDay, startTime)}`,
    `DTEND;TZID=${TIME_ZONE}:${toLocalDateTime(firstDay, endTime)}`,
    // UNTIL must be UTC. 04:59:59Z is late evening in Chicago on the last day.
    `RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=${toIcsDate(
      addDays(lastDay, 1)
    )}T045959Z`,
    ...(skipped.length > 0
      ? [
          `EXDATE;TZID=${TIME_ZONE}:${skipped
            .map((d) => toLocalDateTime(d, startTime))
            .join(',')}`,
        ]
      : []),
    `SUMMARY:${escapeText(item.coursename)}`,
    `DESCRIPTION:${escapeText(
      `${item.courseid} · ${describePeriods(item)} · ${item.credits} credits`
    )}`,
    'END:VEVENT',
  ];
};

const buildEarlyDismissalEvent = (date: string, stamp: string): string[] => [
  'BEGIN:VEVENT',
  `UID:early-dismissal-${date}@magnify`,
  `DTSTAMP:${stamp}`,
  `DTSTART;VALUE=DATE:${toIcsDate(date)}`,
  `DTEND;VALUE=DATE:${toIcsDate(addDays(date, 1))}`,
  'SUMMARY:2-hour early dismissal',
  'DESCRIPTION:Classes meet on a shortened bell schedule.',
  'TRANSP:TRANSPARENT',
  'END:VEVENT',
];

const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TIME_ZONE}`,
  'BEGIN:DAYLIGHT',
  'DTSTART:20070311T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'TZOFFSETFROM:-0600',
  'TZOFFSETTO:-0500',
  'TZNAME:CDT',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'DTSTART:20071104T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0600',
  'TZNAME:CST',
  'END:STANDARD',
  'END:VTIMEZONE',
];

/**
 * Builds an iCalendar file for one grade of the plan, placed on a published
 * school calendar. Each course is a weekday event that skips days off.
 * Early dismissals become all-day notes because class times change those days.
 */
export const buildPlanIcs = (
  plan: FourYearPlan,
  grade: GradeYear,
  calendar: SchoolCalendar,
  now: Date = new Date()
): string => {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const items = plan.items.filter((item) => item.grade === grade);
  const plannedDays = new Set(
    items.flatMap((item) =>
      getSchoolDays(calendar, grade, item.startQuarter, item.spanQuarters)
    )
  );

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Linn-Mar Magnify//4-Year Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:Grade ${grade} Schedule ${calendar.schoolYear}`,
    `X-WR-TIMEZONE:${TIME_ZONE}`,
    ...VTIMEZONE,
    ...items.flatMap((item) => buildCourseEvent(item, calendar, stamp)),
    ...calendar.earlyDismissals
      .filter((date) => plannedDays.has(date))
      .flatMap((date) => buildEarlyDismissalEvent(date, stamp)),
    'END:VCALENDAR',
  ];
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
};
