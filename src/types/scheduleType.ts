/** One school year's student days. Dates are local, in YYYY-MM-DD form. */
export interface SchoolCalendar {
  schoolYear: string;
  /** Freshmen usually start one day before grades 10-12. */
  firstDay: { freshman: string; upperclass: string };
  /** Last student day of Q1, Q2, Q3 and Q4. */
  quarterEnds: [string, string, string, string];
  /** Weekdays without classes. */
  noSchool: string[];
  /** Two-hour early dismissals, which use a different bell schedule. */
  earlyDismissals: string[];
  /** Student day total printed on the calendar, used to check the dates. */
  studentDays?: number;
}

export interface BellTime {
  /** Planner period: 1-8, 0 Early, 9 Flex AM, 10 Flex PM. */
  period: number;
  /** 24-hour HH:MM. */
  start: string;
  end: string;
}

export interface BellSchedule {
  schoolYear: string;
  times: BellTime[];
}
