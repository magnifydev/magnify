import {
  CREDIT_SPLITS,
  CreditGroupId,
  getRequirementGroups,
  RequirementGroup,
  RequirementGroupId,
  RequirementRule,
} from '../data/gradRequirements';
import { FourYearPlan, PlannedCourse } from '../types';
import { extractCourseIds, IndexedCourse } from './courseUtils';

export interface RuleProgress {
  rule: RequirementRule;
  met: boolean;
  /** Marked done by the student instead of met by planned courses. */
  markedDone: boolean;
  courseNames: string[];
}

export interface GroupProgress {
  group: RequirementGroup;
  /** Credits counted toward this group. Extra credits move to electives. */
  planned: number;
  needed: number;
  met: boolean;
  rules: RuleProgress[];
  /** Courses that add credits here without meeting a listed rule. */
  otherCourseNames: string[];
}

export interface GradProgress {
  groups: GroupProgress[];
  met: boolean;
}

/** A set of courses to show in the course list. */
export interface CourseTarget {
  id: string;
  label: string;
  matches: (courseid: string) => boolean;
}

const PREFIX_GROUPS: Readonly<Record<string, CreditGroupId>> = {
  ENG: 'english',
  ELL: 'english',
  MAT: 'math',
  SOC: 'social',
};

const round = (value: number): number => Math.round(value * 100) / 100;

const getRuleIds = (rules: readonly RequirementRule[]): Set<string> =>
  new Set(
    rules.flatMap((rule) =>
      rule.options.flatMap((parts) => parts.flatMap((part) => part.ids))
    )
  );

const getGroupRules = (groups: readonly RequirementGroup[], id: string) =>
  groups.find((g) => g.id === id)?.rules ?? [];

/**
 * Divides a full course between groups as shares that add up to 1. Science and
 * fitness only take listed courses, because the Program of Studies says
 * elective science credits don't count toward the science requirement.
 */
const getCreditShares = (
  courseid: string,
  groups: readonly RequirementGroup[]
): Partial<Record<CreditGroupId, number>> => {
  const ids = extractCourseIds(courseid);
  const strandId = ids.find((id) => CREDIT_SPLITS[id]);
  const scienceIds = getRuleIds(getGroupRules(groups, 'science'));

  if (strandId) {
    const split = { ...CREDIT_SPLITS[strandId] };
    if (split.science && !scienceIds.has(strandId)) {
      split.electives = (split.electives ?? 0) + split.science;
      delete split.science;
    }
    const total = Object.values(split).reduce((sum, n) => sum + n, 0);
    return Object.fromEntries(
      Object.entries(split).map(([id, credits]) => [id, credits / total])
    );
  }

  const fitnessIds = getRuleIds(getGroupRules(groups, 'fitness'));
  if (ids.some((id) => scienceIds.has(id))) return { science: 1 };
  if (ids.some((id) => fitnessIds.has(id))) return { fitness: 1 };
  if (ids.includes('BUS110')) return { finance: 1 };
  // Priority Standards classes don't count toward the math requirement
  if (/^MAT\d{3}PS/i.test(courseid.trim())) return { electives: 1 };

  const group = ids.map((id) => PREFIX_GROUPS[id.slice(0, 3)]).find(Boolean);
  return { [group ?? 'electives']: 1 };
};

const getRuleCourses = (
  rule: RequirementRule,
  items: readonly PlannedCourse[]
): PlannedCourse[] | null => {
  const eligible = items.filter(
    (item) => rule.grade === undefined || item.grade === rule.grade
  );
  for (const parts of rule.options) {
    const matched = parts.map((part) =>
      eligible.filter((item) =>
        extractCourseIds(item.courseid).some((id) => part.ids.includes(id))
      )
    );
    const isPlanned = parts.every(
      (part, i) =>
        round(matched[i].reduce((sum, item) => sum + item.credits, 0)) >=
        part.credits
    );
    if (isPlanned) return matched.flat();
  }
  return null;
};

const uniqueNames = (items: readonly PlannedCourse[]): string[] =>
  Array.from(new Set(items.map((item) => item.coursename)));

/**
 * Checks a plan against the graduation requirements for a class. Each credit
 * counts once. Credits beyond a group's requirement count as electives.
 */
export const getGradProgress = (
  plan: FourYearPlan,
  gradYear: number
): GradProgress => {
  const groups = getRequirementGroups(gradYear);
  const doneIds = new Set(plan.completedRequirements ?? []);
  const credits: Record<CreditGroupId, number> = {
    english: 0,
    math: 0,
    science: 0,
    social: 0,
    finance: 0,
    fitness: 0,
    electives: 0,
  };
  const contributors = new Map<RequirementGroupId, PlannedCourse[]>();

  for (const item of plan.items) {
    const shares = getCreditShares(item.courseid, groups);
    for (const [id, share] of Object.entries(shares)) {
      const groupId = id as CreditGroupId;
      credits[groupId] += item.credits * share;
      contributors.set(groupId, [...(contributors.get(groupId) ?? []), item]);
    }
  }

  for (const group of groups) {
    if (group.id === 'electives' || group.id === 'other') continue;
    const extra = credits[group.id] - group.credits;
    if (extra > 0) {
      credits[group.id] = group.credits;
      credits.electives += extra;
    }
  }

  let waivedCredits = 0;
  const progress = groups.map((group): GroupProgress => {
    const used = new Set<PlannedCourse>();
    let isWaived = false;
    const rules = group.rules.map((rule): RuleProgress => {
      const courses = getRuleCourses(rule, plan.items);
      courses?.forEach((item) => used.add(item));
      const markedDone = !courses && doneIds.has(rule.id);
      if (markedDone && rule.waivesCredits) isWaived = true;
      return {
        rule,
        met: Boolean(courses) || markedDone,
        markedDone,
        courseNames: uniqueNames(courses ?? []),
      };
    });

    const planned = group.id === 'other' ? 0 : round(credits[group.id]);
    if (isWaived) waivedCredits += group.credits - planned;
    // The 250-credit total still applies, so waived credits become electives
    const needed =
      group.id === 'electives'
        ? group.credits + waivedCredits
        : isWaived
        ? planned
        : group.credits;

    return {
      group,
      planned,
      needed,
      met: planned >= needed && rules.every((r) => r.met),
      rules,
      otherCourseNames: uniqueNames(
        (contributors.get(group.id) ?? []).filter((item) => !used.has(item))
      ),
    };
  });

  return { groups: progress, met: progress.every((g) => g.met) };
};

export const getRuleTarget = (rule: RequirementRule): CourseTarget => {
  const ids = getRuleIds([rule]);
  return {
    id: rule.id,
    label: rule.label,
    matches: (courseid) => extractCourseIds(courseid).some((id) => ids.has(id)),
  };
};

export const getGroupTarget = (
  group: RequirementGroup,
  gradYear: number
): CourseTarget => {
  const groups = getRequirementGroups(gradYear);
  return {
    id: group.id,
    label: group.label,
    matches: (courseid) =>
      group.id !== 'other' &&
      (getCreditShares(courseid, groups)[group.id] ?? 0) > 0,
  };
};

export const filterByTarget = (
  entries: IndexedCourse[],
  target: CourseTarget
): IndexedCourse[] => entries.filter((e) => target.matches(e.course.courseid));

/** The class that starts 9th grade in a school year such as "2027-2028". */
export const getFreshmanGradYear = (schoolYear?: string): number => {
  const start = Number(schoolYear?.match(/^\d{4}/)?.[0]);
  return (start || new Date().getFullYear()) + 4;
};
