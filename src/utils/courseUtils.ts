import { CourseDataType, CourseEntry } from '../types';
import { buildSearchDocument, SearchDocument } from './searchCourses';

export const COURSE_ID_REGEX = /[A-Z]{3}[0-9]{3}/g;
export const COURSE_ID_REGEX_SINGLE = /[A-Z]{3}[0-9]{3}/;
export const EXACT_COURSE_ID_REGEX = /\b[A-Z]{3}[0-9]{3}[A-Z0-9-]*\b/g;

const EMPTY_FIELD_VALUES = new Set(['', 'none', 'none.', 'n/a', 'na', 'null']);

export const isEmptyFieldValue = (value: string | undefined): boolean =>
  !value || EMPTY_FIELD_VALUES.has(value.trim().toLowerCase());

export interface IndexedCourse extends CourseEntry {
  primaryId: string;
  searchDoc: SearchDocument;
  searchText: string;
  tagSet: Set<string>;
  estimatedHeight: number;
}

export const extractCourseIds = (text: string | undefined): string[] => {
  if (!text) return [];
  const matches = text.match(COURSE_ID_REGEX);
  return matches ? Array.from(new Set(matches)) : [];
};

/**
 * Extracts full course IDs including section/variant suffixes (e.g. "SCI320A",
 * "MUS210AA", "MUS230-2", "MAT220PS") so distinct courses that share a 6-char
 * prefix never collide during parsing or catalog diffing.
 */
export const extractExactCourseIds = (text: string | undefined): string[] => {
  if (!text) return [];
  const matches = text.toUpperCase().match(EXACT_COURSE_ID_REGEX);
  return matches ? Array.from(new Set(matches)) : [];
};

/**
 * Normalizes a course ID string for exact matching without assuming a rigid
 * 3-letter/3-digit format. Preserves suffixes (A/B/AA/PS/-1/-2), handles any
 * multi-ID separator (&, and, or, comma, slash), and sorts tokens so order
 * differences match cleanly. Returns "" for blanks and placeholders like "TBD".
 */
export const normalizeCourseIdForMatch = (
  courseid: string | undefined
): string => {
  if (!courseid) return '';
  const cleaned = courseid
    .toUpperCase()
    .replace(/\b(?:AND|OR)\b/g, ' ')
    .replace(/[^A-Z0-9-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || /^(?:TBD|N\s?A|NONE|NEW)$/.test(cleaned)) return '';
  return cleaned.split(' ').filter(Boolean).sort().join('|');
};

export const normalizeQuery = (value: string): string =>
  value.trim().toLowerCase();

export const estimateCourseHeight = (course: CourseEntry['course']): number => {
  let score = 200;
  if (!isEmptyFieldValue(course.prerequisites)) score += 36;
  if (!isEmptyFieldValue(course.fees)) score += 24;
  if (!isEmptyFieldValue(course.corequisite)) score += 32;
  if (!isEmptyFieldValue(course.subsequent)) score += 32;
  if (!isEmptyFieldValue(course.considerations)) {
    score += 36 + Math.ceil((course.considerations?.length ?? 0) / 60) * 14;
  }
  if (!isEmptyFieldValue(course.grading)) score += 24;
  if (!isEmptyFieldValue(course.courses)) {
    const nestedCount = extractCourseIds(course.courses).length;
    score += 48 + nestedCount * 240;
  }
  return score;
};

export const buildCourseIndex = (
  courseData: CourseDataType
): {
  entries: IndexedCourse[];
  idToEntry: Map<string, CourseEntry>;
} => {
  const entries: IndexedCourse[] = [];
  const idToEntry = new Map<string, CourseEntry>();

  const keys = Object.keys(courseData);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const course = courseData[key];
    if (!course) continue;

    const entry: CourseEntry = { key, course };
    const ids = extractCourseIds(course.courseid);
    for (let j = 0; j < ids.length; j++) {
      const id = ids[j];
      if (!idToEntry.has(id)) {
        idToEntry.set(id, entry);
      }
    }

    const tags = course.tags ?? [];
    const searchText = [course.coursename, course.courseid, key, tags.join(' ')]
      .join(' ')
      .toLowerCase();

    const exactIds = extractExactCourseIds(course.courseid);
    entries.push({
      key,
      course,
      primaryId: exactIds[0] || ids[0] || course.courseid || key,
      searchDoc: buildSearchDocument(key, course),
      searchText,
      tagSet: new Set(tags),
      estimatedHeight: estimateCourseHeight(course),
    });
  }

  entries.sort((a, b) =>
    a.course.coursename.localeCompare(b.course.coursename)
  );

  return { entries, idToEntry };
};

export const distributeIntoColumns = (
  items: IndexedCourse[],
  numColumns: number
): IndexedCourse[][] => {
  if (numColumns <= 1) return [items];

  const columns: IndexedCourse[][] = Array.from(
    { length: numColumns },
    () => []
  );
  const heights = new Array<number>(numColumns).fill(0);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let shortestCol = 0;
    let minHeight = heights[0];
    for (let c = 1; c < numColumns; c++) {
      if (heights[c] < minHeight) {
        minHeight = heights[c];
        shortestCol = c;
      }
    }
    columns[shortestCol].push(item);
    heights[shortestCol] += item.estimatedHeight;
  }

  return columns;
};

export const getColumnCountForWidth = (width: number): number => {
  if (width > 1400) return 4;
  if (width > 1100) return 3;
  if (width > 800) return 2;
  return 1;
};

export const scrollToCourseHash = (
  rawHash: string,
  behavior: ScrollBehavior = 'smooth'
): boolean => {
  if (!rawHash || rawHash === '#') return false;
  let targetId = rawHash.slice(1);
  try {
    targetId = decodeURIComponent(targetId);
  } catch {
    return false;
  }
  if (!targetId) return false;
  const el =
    document.getElementById(targetId) ||
    document.querySelector(`[data-course-ids~="${CSS.escape(targetId)}"]`);
  if (!el) return false;

  // Compute exact target scroll position accounting for sticky top bar + floating badge
  const topbar = document.querySelector('.topbar') as HTMLElement | null;
  const offset = (topbar?.offsetHeight ?? 66) + 28;
  const rect = el.getBoundingClientRect();
  if (Math.abs(rect.top - offset) <= 6) return true;

  const targetY = Math.max(0, window.scrollY + rect.top - offset);
  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({
    top: targetY,
    behavior: prefersReduced ? 'auto' : behavior,
  });
  return true;
};
