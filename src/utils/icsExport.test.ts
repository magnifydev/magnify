import {
  bellSchedule,
  calendar2026,
  calendar2027,
} from '../fixtures/schoolSchedule';
import { FourYearPlan, PlannedCourse } from '../types';
import { buildPlanIcs } from './icsExport';

const NOW = new Date('2026-12-25T12:00:00.000Z');

const course = (overrides: Partial<PlannedCourse> = {}): PlannedCourse => ({
  id: 'geometry-9-1-1-abc',
  courseKey: 'geometry',
  courseid: 'MAT220',
  coursename: 'Geometry',
  credits: 10,
  grade: 9,
  startQuarter: 1,
  spanQuarters: 4,
  startPeriod: 1,
  spanPeriods: 1,
  ...overrides,
});

const planOf = (...items: PlannedCourse[]): FourYearPlan => ({
  updatedAt: '',
  notes: '',
  items,
});

const unfold = (ics: string) => ics.replace(/\r\n /g, '');

describe('buildPlanIcs', () => {
  it('uses bell times and ends on the last regular day of the quarter', () => {
    const ics = unfold(
      buildPlanIcs(
        planOf(course({ startQuarter: 2, spanQuarters: 1, spanPeriods: 2 })),
        9,
        calendar2026,
        bellSchedule,
        NOW
      )
    );
    expect(ics).toContain('DTSTART;TZID=America/Chicago:20261026T090000');
    expect(ics).toContain('DTEND;TZID=America/Chicago:20261026T103000');
    expect(ics).toContain('UNTIL=20270109T045959Z');
    expect(ics).toContain('MAT220 · P1–P2 · 10 credits');
  });

  it('skips days off and early dismissals, and notes early dismissals', () => {
    const ics = unfold(
      buildPlanIcs(planOf(course()), 9, calendar2026, bellSchedule, NOW)
    );
    const exdates = ics.match(/EXDATE[^\r]*/)?.[0] ?? '';
    expect(exdates).toContain('20260907T090000');
    expect(exdates).toContain('20261224T090000');
    expect(exdates).toContain('20261218T090000');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261218');
  });

  it('treats flex as one period', () => {
    const ics = unfold(
      buildPlanIcs(
        planOf(course({ startPeriod: 9, spanPeriods: 2 })),
        9,
        calendar2027,
        bellSchedule,
        NOW
      )
    );
    expect(ics).toContain('DTSTART;TZID=America/Chicago:20270823T081500');
    expect(ics).toContain('DTEND;TZID=America/Chicago:20270823T084500');
  });

  it('exports only the chosen grade', () => {
    const ics = buildPlanIcs(
      planOf(course(), course({ id: 'b', grade: 10, coursename: 'Biology' })),
      10,
      calendar2026,
      bellSchedule,
      NOW
    );
    expect(ics).toContain('SUMMARY:Biology');
    expect(ics).not.toContain('SUMMARY:Geometry');
  });

  it('escapes text and folds lines at 75 octets', () => {
    const ics = buildPlanIcs(
      planOf(
        course({
          coursename:
            'Français, Culture; and Conversation — Advanced Placement Language Year Four',
        })
      ),
      9,
      calendar2026,
      bellSchedule,
      NOW
    );
    for (const line of ics.split('\r\n')) {
      expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
    }
    expect(unfold(ics)).toContain('Français\\, Culture\\; and Conversation');
  });
});
