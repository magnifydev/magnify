/**
 * Linn-Mar High School calendar and bell times used by the planner's .ics
 * export. Dates are local (America/Chicago) in YYYY-MM-DD form.
 *
 * Sources:
 * - 2026-27, updates approved 1/12/26:
 *   https://www.linnmar.k12.ia.us/wp-content/uploads/2023/12/2026-27-School-Calendar-Updated-Approved-Jan-2026_01.pdf
 * - 2027-28, approved 1/12/26:
 *   https://www.linnmar.k12.ia.us/wp-content/uploads/2026/01/2027-28-Final-Approved-1-12-26.pdf
 * - 2025-26 daily class schedule:
 *   https://www.linnmar.k12.ia.us/wp-content/uploads/2025/09/LMHS-Daily-Class-Schedule-2025-26.pdf
 */
export interface SchoolCalendar {
  schoolYear: string;
  /** Freshmen start one day before grades 10-12. */
  firstDay: { freshman: string; upperclass: string };
  /** Last student day of Q1, Q2, Q3 and Q4. */
  quarterEnds: readonly [string, string, string, string];
  /** Weekdays without classes, as single days or inclusive ranges. */
  noSchool: ReadonlyArray<string | readonly [string, string]>;
  /** Two-hour early dismissals, which use a different bell schedule. */
  earlyDismissals: readonly string[];
}

export const SCHOOL_CALENDARS: readonly SchoolCalendar[] = [
  {
    schoolYear: '2026-2027',
    firstDay: { freshman: '2026-08-24', upperclass: '2026-08-25' },
    quarterEnds: ['2026-10-22', '2027-01-08', '2027-03-25', '2027-06-02'],
    noSchool: [
      '2026-09-07',
      '2026-09-28',
      '2026-10-23',
      ['2026-11-02', '2026-11-03'],
      ['2026-11-25', '2026-11-27'],
      ['2026-12-21', '2027-01-01'],
      '2027-01-11',
      '2027-01-18',
      '2027-02-26',
      ['2027-03-15', '2027-03-19'],
      '2027-03-26',
      '2027-04-23',
      '2027-05-31',
    ],
    earlyDismissals: [
      '2026-10-20',
      '2026-10-22',
      '2026-12-18',
      '2027-02-23',
      '2027-02-25',
      '2027-06-02',
    ],
  },
  {
    schoolYear: '2027-2028',
    firstDay: { freshman: '2027-08-23', upperclass: '2027-08-24' },
    quarterEnds: ['2027-10-21', '2028-01-07', '2028-03-23', '2028-05-25'],
    noSchool: [
      '2027-09-06',
      '2027-09-27',
      '2027-10-22',
      ['2027-11-01', '2027-11-02'],
      ['2027-11-24', '2027-11-26'],
      ['2027-12-23', '2027-12-31'],
      '2028-01-10',
      '2028-01-17',
      '2028-02-25',
      ['2028-03-13', '2028-03-17'],
      '2028-03-24',
      '2028-04-14',
    ],
    earlyDismissals: [
      '2027-10-19',
      '2027-10-21',
      '2027-12-22',
      '2028-02-22',
      '2028-02-24',
      '2028-05-25',
    ],
  },
];

export const BELL_SCHEDULE_YEAR = '2025-2026';

/** Start and end time (HHMM) by planner period: 0 Early, 9 Flex AM, 10 Flex PM. */
export const BELL_TIMES: Readonly<Record<number, readonly [string, string]>> = {
  0: ['0750', '0830'],
  9: ['0815', '0845'],
  1: ['0900', '0945'],
  2: ['0950', '1030'],
  3: ['1035', '1115'],
  4: ['1120', '1200'],
  5: ['1205', '1245'],
  6: ['1315', '1355'],
  7: ['1400', '1440'],
  8: ['1445', '1525'],
  10: ['1530', '1600'],
};
