import { FourYearPlan, GradeYear, PlannedCourse } from '../types';
import {
  getFreshmanGradYear,
  getGradProgress,
  getGroupTarget,
  getRuleTarget,
} from './gradProgress';
import { splitPlannedCourse } from './planUtils';

let nextId = 0;
const course = (
  courseid: string,
  credits: number,
  grade: GradeYear = 9
): PlannedCourse => ({
  id: String(nextId++),
  courseKey: courseid,
  courseid,
  coursename: courseid,
  credits,
  grade,
  startQuarter: 1,
  spanQuarters: 2,
  startPeriod: 1,
  spanPeriods: 2,
});

const planOf = (
  items: PlannedCourse[],
  completedRequirements?: string[]
): FourYearPlan => ({ updatedAt: '', notes: '', items, completedRequirements });

const check = (plan: FourYearPlan, gradYear = 2031) => {
  const progress = getGradProgress(plan, gradYear);
  const group = (id: string) => {
    const found = progress.groups.find((g) => g.group.id === id);
    if (!found) throw new Error(`No group ${id}`);
    return found;
  };
  const rule = (id: string) => {
    const found = progress.groups
      .flatMap((g) => g.rules)
      .find((r) => r.rule.id === id);
    if (!found) throw new Error(`No rule ${id}`);
    return found;
  };
  return { progress, group, rule };
};

const finishedItems = () => [
  course('ENG110', 10),
  course('ENG210', 10, 10),
  course('ENG315J', 10, 11),
  course('ENG310', 5, 11),
  course('ENG410', 5, 12),
  course('MAT170', 10),
  course('MAT220', 10, 10),
  course('MAT315', 10, 11),
  course('SCI210', 10),
  course('SCI320', 10, 10),
  course('SCI350', 10, 11),
  course('SOC110', 10),
  course('SOC270', 10, 10),
  course('SOC340', 5, 11),
  course('SOC400', 5, 12),
  course('BUS110 or BUS110E', 5, 11),
  course('HPE250', 5, 10),
  course('HPE110', 5, 9),
  course('HPE110', 5, 10),
  course('HPE305', 2.5, 11),
  course('HPE305', 2.5, 12),
  ...Array.from({ length: 9 }, () => course('MUS110', 10)),
  course('ART110', 5),
];

describe('getGradProgress', () => {
  it('needs 250 credits and meets nothing for an empty plan', () => {
    const { progress } = check(planOf([]));
    expect(progress.groups.reduce((sum, g) => sum + g.needed, 0)).toBe(250);
    expect(progress.groups.some((g) => g.met)).toBe(false);
  });

  it('meets everything for a finished plan once the civics exam is done', () => {
    expect(check(planOf(finishedItems())).progress.met).toBe(false);
    const { progress } = check(planOf(finishedItems(), ['other-civics']));
    expect(progress.groups.filter((g) => !g.met)).toEqual([]);
    expect(progress.met).toBe(true);
  });

  it('moves extra credits to electives and counts each credit once', () => {
    const items = [
      ...['MAT170', 'MAT220', 'MAT315', 'MAT420'].map((id) => course(id, 10)),
      course('SCI702', 20),
    ];
    const { progress, group } = check(planOf(items));
    expect(group('math').planned).toBe(30);
    expect(group('science').planned).toBe(10);
    expect(group('english').planned).toBe(5);
    expect(group('electives').planned).toBe(15);
    expect(progress.groups.reduce((sum, g) => sum + g.planned, 0)).toBe(60);
  });

  it('meets a rule only when both halves of a split course are planned', () => {
    const halves = splitPlannedCourse(course('SCI702', 20));
    if (!halves) throw new Error('Expected a split');
    expect(check(planOf([halves[0]])).rule('science-life').met).toBe(false);
    expect(check(planOf([halves[0]])).group('science').planned).toBe(5);
    const both = check(planOf(halves));
    expect(both.rule('science-life').met).toBe(true);
    expect(both.rule('english-speech').met).toBe(true);
    expect(both.group('science').planned).toBe(10);
  });

  it('uses the science rules for each class', () => {
    const plan = planOf([course('SCI340', 10), course('SCI410', 10)]);
    const before = check(plan, 2029);
    expect(before.rule('science-earth').met).toBe(true);
    expect(before.rule('science-physics').met).toBe(true);
    // One course, two disciplines, 10 credits. Anatomy is an elective.
    expect(before.group('science').planned).toBe(10);
    const after = check(plan, 2030);
    expect(after.rule('science-physics').met).toBe(false);
    expect(after.group('science').planned).toBe(0);
    expect(after.group('electives').planned).toBe(20);
  });

  it('accepts Algebra 1A and 1B only together', () => {
    const a = course('MAT150', 10);
    expect(check(planOf([a])).rule('math-algebra').met).toBe(false);
    expect(
      check(planOf([a, course('MAT155', 10, 10)])).rule('math-algebra').met
    ).toBe(true);
  });

  it('leaves Priority Standards classes out of math', () => {
    const { group } = check(planOf([course('MAT220PS', 2.5)]));
    expect(group('math').planned).toBe(0);
    expect(group('electives').planned).toBe(2.5);
  });

  it('checks fitness in each grade', () => {
    const { rule } = check(planOf([course('HPE110', 5, 9)]));
    expect(rule('fitness-9').met).toBe(true);
    expect(rule('fitness-10').met).toBe(false);
  });

  it('counts the combined Aqua Fit course for fitness and CPR', () => {
    const { rule } = check(planOf([course('HPE320', 2.5, 11)]));
    expect(rule('fitness-11').met).toBe(true);
    expect(rule('other-cpr').met).toBe(true);
  });

  it('keeps the 250-credit total when Personal Finance is waived', () => {
    const { progress, group } = check(planOf([], ['finance-course']));
    expect(group('finance').met).toBe(true);
    expect(group('electives').needed).toBe(100);
    expect(progress.groups.reduce((sum, g) => sum + g.needed, 0)).toBe(250);
  });

  it('marks a rule done without adding credits', () => {
    const { rule, group } = check(planOf([], ['math-algebra']));
    expect(rule('math-algebra')).toMatchObject({ met: true, markedDone: true });
    expect(group('math').planned).toBe(0);
    expect(group('math').met).toBe(false);
  });
});

describe('course targets', () => {
  it('finds courses for a rule and for a group', () => {
    const { rule, group } = check(planOf([]));
    const speech = getRuleTarget(rule('english-speech').rule);
    expect(speech.matches('ENG310')).toBe(true);
    expect(speech.matches('SCI702')).toBe(true);
    expect(speech.matches('ENG110')).toBe(false);
    const science = getGroupTarget(group('science').group, 2031);
    expect(science.matches('SCI350')).toBe(true);
    expect(science.matches('SCI410')).toBe(false);
  });
});

it('finds the graduating class for freshmen', () => {
  expect(getFreshmanGradYear('2027-2028')).toBe(2031);
});
