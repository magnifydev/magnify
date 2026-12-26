import localCourseData from '../data/coursedata.json';
import { TAG_ID_TO_VALUE, TAGS } from '../data/tags';
import { CourseDataType } from '../types';
import {
  buildCourseIndex,
  distributeIntoColumns,
  extractCourseIds,
  getColumnCountForWidth,
  normalizeQuery,
} from './courseUtils';

const courseData = localCourseData as CourseDataType;

describe('courseUtils', () => {
  test('extractCourseIds returns unique course IDs', () => {
    expect(extractCourseIds('SCI511 & SCI512 & SCI511')).toEqual([
      'SCI511',
      'SCI512',
    ]);
    expect(extractCourseIds('no ids here')).toEqual([]);
    expect(extractCourseIds(undefined)).toEqual([]);
  });

  test('buildCourseIndex preserves exact DB keys including URL-encoded keys', () => {
    const { entries, idToEntry } = buildCourseIndex(courseData);
    expect(entries.length).toBe(Object.keys(courseData).length);

    const apBio = idToEntry.get('SCI511');
    expect(apBio?.key).toBe('advanced-placement-biology-1-%26-2');
    expect(apBio?.course.coursename).toBe('Advanced Placement Biology 1 & 2');

    const bizLaw = entries.find((e) => e.key === 'business%2Fconsumer-law');
    expect(bizLaw).toBeDefined();
    expect(bizLaw?.searchText).toContain('business/consumer law');
  });

  test('every tag in TAGS matches at least one course in coursedata.json', () => {
    const { entries } = buildCourseIndex(courseData);
    TAGS.forEach((tag) => {
      const canonical = TAG_ID_TO_VALUE[tag.id];
      const matches = entries.filter((entry) => entry.tagSet.has(canonical));
      expect(matches.length).toBeGreaterThan(0);
    });
  });

  test('FCS and TAG filters match Family Consumer Sciences and Talented and Gifted', () => {
    const { entries } = buildCourseIndex(courseData);
    const fcsMatches = entries.filter((e) => e.tagSet.has(TAG_ID_TO_VALUE.FAM));
    const tagMatches = entries.filter((e) => e.tagSet.has(TAG_ID_TO_VALUE.TAG));
    expect(fcsMatches.length).toBe(12);
    expect(tagMatches.length).toBe(2);
  });

  test('distributeIntoColumns preserves every item and balances columns', () => {
    const { entries } = buildCourseIndex(courseData);
    for (const cols of [1, 2, 3, 4]) {
      const buckets = distributeIntoColumns(entries, cols);
      expect(buckets).toHaveLength(cols);
      const flattened = buckets.flat();
      expect(flattened).toHaveLength(entries.length);
      expect(new Set(flattened.map((i) => i.key)).size).toBe(entries.length);
    }
  });

  test('getColumnCountForWidth matches expected responsive breakpoints', () => {
    expect(getColumnCountForWidth(500)).toBe(1);
    expect(getColumnCountForWidth(800)).toBe(1);
    expect(getColumnCountForWidth(801)).toBe(2);
    expect(getColumnCountForWidth(1100)).toBe(2);
    expect(getColumnCountForWidth(1101)).toBe(3);
    expect(getColumnCountForWidth(1400)).toBe(3);
    expect(getColumnCountForWidth(1401)).toBe(4);
  });

  test('normalizeQuery trims and lowercases input', () => {
    expect(normalizeQuery('  SCI210  ')).toBe('sci210');
  });
});
