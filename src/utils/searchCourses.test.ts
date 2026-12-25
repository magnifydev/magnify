import localCourseData from '../data/coursedata.json';
import { CourseDataType } from '../types';
import { buildCourseIndex } from './courseUtils';
import { scoreCourseSearch } from './searchCourses';

const { entries } = buildCourseIndex(localCourseData as CourseDataType);

const runSearch = (query: string) =>
  entries
    .map((entry) => ({
      name: entry.course.coursename,
      id: entry.course.courseid,
      tags: entry.course.tags ?? [],
      score: scoreCourseSearch(entry.searchDoc, query),
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

describe('ranked course search', () => {
  test('searching "AP" finds all Advanced Placement courses', () => {
    const results = runSearch('AP');
    const apTagged = entries.filter((e) =>
      e.tagSet.has('Advanced Placement')
    ).length;
    const matchedAp = results.filter((r) =>
      r.tags.includes('Advanced Placement')
    ).length;
    expect(matchedAp).toBe(apTagged);
  });

  test('searching "AP Bio" ranks AP Biology first', () => {
    const results = runSearch('AP Bio');
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].name).toBe('Advanced Placement Biology 1 & 2');
  });

  test('searching "APUSH" finds AP US History', () => {
    const results = runSearch('APUSH');
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].name).toContain('US History');
  });

  test('searching "FCS" finds all Family Consumer Sciences courses', () => {
    const results = runSearch('FCS');
    const matched = results.filter((r) =>
      r.tags.includes('Family Consumer Sciences')
    );
    expect(matched.length).toBe(12);
  });

  test('searching "comp sci" and "CS" finds Computer Science courses', () => {
    const compSci = runSearch('comp sci');
    const cs = runSearch('CS');
    expect(compSci.some((r) => r.tags.includes('Computer Science'))).toBe(true);
    expect(cs.some((r) => r.tags.includes('Computer Science'))).toBe(true);
  });

  test('searching "alg 2" finds Algebra 2 courses', () => {
    const results = runSearch('alg 2');
    expect(results.some((r) => r.name.includes('Algebra 2'))).toBe(true);
  });

  test('tolerates realistic typos like "biolgy" and "calulus"', () => {
    const bio = runSearch('biolgy');
    const calc = runSearch('calulus');
    expect(bio.some((r) => r.name.includes('Biology'))).toBe(true);
    expect(calc.some((r) => r.name.includes('Calculus'))).toBe(true);
  });

  test('ranks exact course ID match first', () => {
    const results = runSearch('SCI210');
    expect(results[0].id).toContain('SCI210');
  });

  test('finds courses via description keywords', () => {
    const results = runSearch('sculpture');
    expect(results.length).toBeGreaterThan(0);
  });

  test('multi-token queries narrow results rather than unioning', () => {
    const allAp = runSearch('AP').length;
    const apChem = runSearch('AP Chem').length;
    expect(apChem).toBeGreaterThan(0);
    expect(apChem).toBeLessThan(allAp);
  });

  test('gibberish returns no results', () => {
    expect(runSearch('zzzzqqqqxxxx')).toHaveLength(0);
  });

  test('matches hyphenated compounds like "3D" <-> "3-D" and "2D" <-> "2-D"', () => {
    const threeD = runSearch('3D');
    const threeDHyphen = runSearch('3-D');
    const twoD = runSearch('2D');
    expect(threeD.some((r) => r.name.includes('3-D'))).toBe(true);
    expect(threeDHyphen.some((r) => r.name.includes('3-D'))).toBe(true);
    expect(twoD.some((r) => r.name.includes('2-D'))).toBe(true);
  });
});
