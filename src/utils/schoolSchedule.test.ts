import {
  bellSchedule,
  calendar2026,
  calendar2027,
} from '../fixtures/schoolSchedule';
import {
  findBellProblems,
  findCalendarProblems,
  getSchoolDays,
  normalizeBellSchedule,
  normalizeSchoolCalendar,
} from './schoolSchedule';

describe('school calendars', () => {
  it.each([calendar2026, calendar2027])(
    'counts the student days printed on the $schoolYear calendar',
    (calendar) => {
      expect(findCalendarProblems(calendar)).toEqual([]);
      expect(getSchoolDays(calendar, 9, 1, 4)).toHaveLength(174);
    }
  );

  it('starts grades 10-12 one day after freshmen', () => {
    expect(getSchoolDays(calendar2026, 9, 1, 1)[0]).toBe('2026-08-24');
    expect(getSchoolDays(calendar2026, 10, 1, 1)[0]).toBe('2026-08-25');
  });

  it('survives Firebase dropping empty lists and returning objects', () => {
    const { earlyDismissals, ...rest } = calendar2027;
    const stored = {
      ...rest,
      quarterEnds: Object.fromEntries(rest.quarterEnds.entries()),
    };
    expect(normalizeSchoolCalendar(stored)).toEqual({
      ...calendar2027,
      earlyDismissals: [],
    });
    expect(earlyDismissals).toHaveLength(6);
  });

  it('drops weekends, repeats and bad types from parsed days off', () => {
    const parsed = normalizeSchoolCalendar({
      ...calendar2027,
      noSchool: ['2027-12-25', '2027-12-24', '2027-12-24', null, 7],
    });
    expect(parsed.noSchool).toEqual(['2027-12-24']);
  });

  it.each([
    ['a made-up date', { noSchool: ['2027-02-30'] }],
    ['a missing date', { quarterEnds: ['2027-10-21', '', '', ''] }],
    [
      'quarters out of order',
      {
        quarterEnds: ['2028-01-07', '2027-10-21', '2028-03-23', '2028-05-25'],
      },
    ],
    ['a quarter ending on a day off', { noSchool: ['2027-10-21'] }],
    ['a day off outside the year', { noSchool: ['2028-06-19'] }],
    ['an early dismissal on a weekend', { earlyDismissals: ['2027-10-23'] }],
    ['the wrong school year', { schoolYear: '2026-2027' }],
    ['an unreadable school year', { schoolYear: '2027' }],
  ])('rejects %s', (_label, change) => {
    const calendar = normalizeSchoolCalendar({ ...calendar2027, ...change });
    expect(findCalendarProblems(calendar)).not.toEqual([]);
  });
});

describe('bell schedules', () => {
  it('accepts the published schedule', () => {
    expect(findBellProblems(normalizeBellSchedule(bellSchedule))).toEqual([]);
  });

  it('rejects missing, backward and overlapping periods', () => {
    const withTime = (period: number, start: string, end: string) =>
      normalizeBellSchedule({
        ...bellSchedule,
        times: bellSchedule.times.map((t) =>
          t.period === period ? { period, start, end } : t
        ),
      });
    expect(findBellProblems(withTime(4, '', ''))).not.toEqual([]);
    expect(findBellProblems(withTime(4, '12:00', '11:20'))).not.toEqual([]);
    expect(findBellProblems(withTime(4, '11:00', '12:00'))).not.toEqual([]);
  });
});
