import { TAG_ID_TO_VALUE, TAGS } from '../data';
import { CourseDataType, CourseType } from '../types';
import { isEmptyFieldValue, normalizeCourseIdForMatch } from './courseUtils';

export const ALLOWED_TAGS = TAGS.map((t) => t.value);

const TAG_ALIASES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    Object.entries(TAG_ID_TO_VALUE).map(([id, value]) => [
      id.toLowerCase(),
      value,
    ])
  ),
  ap: 'Advanced Placement',
  'advanced placement': 'Advanced Placement',
  eng: 'English',
  english: 'English',
  'foreign language': 'Foreign Language',
  'world language': 'Foreign Language',
  'world languages': 'Foreign Language',
  mat: 'Math',
  math: 'Math',
  mathematics: 'Math',
  sci: 'Science',
  science: 'Science',
  soc: 'Social Studies',
  'social studies': 'Social Studies',
  art: 'Art',
  'visual arts': 'Art',
  mus: 'Music',
  music: 'Music',
  pe: 'Health/PE',
  'health/pe': 'Health/PE',
  'health/fitness': 'Health/PE',
  fitness: 'Health/PE',
  health: 'Health/PE',
  ag: 'Agriculture',
  agr: 'Agriculture',
  agriculture: 'Agriculture',
  'agricultural education': 'Agriculture',
  bus: 'Business',
  business: 'Business',
  cs: 'Computer Science',
  csc: 'Computer Science',
  'computer science': 'Computer Science',
  engineering: 'Engineering',
  'design/engineering/materials': 'Engineering',
  'design, engineering, and materials': 'Engineering',
  fcs: 'Family Consumer Sciences',
  'family consumer sciences': 'Family Consumer Sciences',
  'family/consumer sciences': 'Family Consumer Sciences',
  'family and consumer sciences': 'Family Consumer Sciences',
  tag: 'Talented and Gifted',
  'talented and gifted': 'Talented and Gifted',
  venture: 'Venture',
  'venture academics': 'Venture',
  pltw: 'PLTW',
  'project lead the way': 'PLTW',
  kcc: 'Kirkwood',
  kirkwood: 'Kirkwood',
};

const COMPARABLE_FIELDS: ReadonlyArray<keyof CourseType> = [
  'coursename',
  'courseid',
  'credits',
  'length',
  'format',
  'gradelevels',
  'grading',
  'prerequisites',
  'corequisite',
  'subsequent',
  'fees',
  'considerations',
  'courses',
  'description',
  'tags',
];

export interface FieldDiff {
  field: keyof CourseType;
  before: string;
  after: string;
  isMinor: boolean;
}

export interface WordDiffToken {
  type: 'same' | 'removed' | 'added';
  value: string;
}

export interface DiffAddedItem {
  key: string;
  course: CourseType;
}

export interface DiffChangedItem {
  key: string;
  previousKey: string;
  before: CourseType;
  after: CourseType;
  fieldDiffs: FieldDiff[];
  isFormattingOnly: boolean;
}

export interface DiffRemovedItem {
  key: string;
  course: CourseType;
}

export interface CatalogDiff {
  added: DiffAddedItem[];
  changed: DiffChangedItem[];
  substantiveChangedCount: number;
  minorChangedCount: number;
  removed: DiffRemovedItem[];
  unchangedCount: number;
}

/**
 * Produces a Firebase RTDB-safe key from a course name.
 * Strips forbidden characters (., #, $, [, ], /) and collapses punctuation/spaces.
 */
export const toFirebaseCourseKey = (coursename: string): string =>
  coursename
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, 'and')
    .replace(/[/.#$[\]:,;()'"’“”–—]/g, ' ')
    .replace(/[^a-z0-9\s-]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');

export const normalizeTags = (rawTags?: string[]): string[] => {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set<string>();
  const allowedSet = new Set<string>(ALLOWED_TAGS);

  for (const tag of rawTags) {
    if (typeof tag !== 'string') continue;
    const trimmed = tag.trim();
    if (!trimmed) continue;
    const mapped = TAG_ALIASES[trimmed.toLowerCase()];
    if (mapped) {
      seen.add(mapped);
    } else if (allowedSet.has(trimmed)) {
      seen.add(trimmed);
    }
  }

  return Array.from(seen).sort();
};

const cleanString = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim();
};

/**
 * Normalizes and validates a raw course object parsed by AI.
 * Returns null if required fields are missing.
 */
export const normalizeParsedCourse = (
  raw: Partial<CourseType>
): { key: string; course: CourseType } | null => {
  const coursename = cleanString(raw.coursename);
  const courseid = cleanString(raw.courseid);
  const credits = cleanString(raw.credits);
  const length = cleanString(raw.length);
  const gradelevels = cleanString(raw.gradelevels);
  const description = cleanString(raw.description);

  if (!coursename || !courseid || !description) {
    return null;
  }

  // Reject flowchart/table stubs that lack both credits & length and have no real description
  if (!credits && !length && description.length < 60) {
    return null;
  }

  const key = toFirebaseCourseKey(coursename);
  if (!key) return null;

  const course: CourseType = {
    coursename,
    courseid,
    credits,
    length,
    gradelevels,
    description,
  };

  const optionalStringFields: ReadonlyArray<keyof CourseType> = [
    'format',
    'grading',
    'prerequisites',
    'corequisite',
    'subsequent',
    'fees',
    'considerations',
    'courses',
  ];

  for (const field of optionalStringFields) {
    const cleaned = cleanString(raw[field]);
    if (cleaned) {
      (course as unknown as Record<string, string>)[field] = cleaned;
    }
  }

  const tags = normalizeTags(raw.tags);
  if (tags.length > 0) {
    course.tags = tags;
  }

  return { key, course };
};

/**
 * Normalizes punctuation, quotes, dashes, whitespace, and casing so we can
 * distinguish real content edits from trivial formatting noise.
 */
const normalizeForComparison = (value: string): string => {
  if (isEmptyFieldValue(value)) return '';
  return value
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[.,;:]+$/g, '')
    .trim();
};

const formatFieldValue = (
  course: CourseType,
  field: keyof CourseType
): string => {
  const val = course[field];
  if (Array.isArray(val)) return [...val].sort().join(', ');
  return typeof val === 'string' ? val.trim() : '';
};

const computeFieldDiffs = (
  before: CourseType,
  after: CourseType
): FieldDiff[] => {
  const diffs: FieldDiff[] = [];
  for (const field of COMPARABLE_FIELDS) {
    const b = formatFieldValue(before, field);
    const a = formatFieldValue(after, field);
    if (b === a) continue;

    const isMinor =
      field !== 'courseid' &&
      normalizeForComparison(b) === normalizeForComparison(a);
    diffs.push({ field, before: b, after: a, isMinor });
  }
  return diffs;
};

/**
 * Computes a compact word-level diff (LCS-based) for highlighting exactly what
 * changed inside longer strings like course descriptions.
 */
export const computeWordDiff = (
  before: string,
  after: string
): WordDiffToken[] => {
  const tokenize = (str: string) => str.trim().split(/(\s+)/).filter(Boolean);
  const a = tokenize(before);
  const b = tokenize(after);

  // Guard against huge inputs staying quadratic
  if (a.length * b.length > 120_000) {
    return [
      { type: 'removed', value: before },
      { type: 'added', value: after },
    ];
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint16Array[] = Array.from(
    { length: m + 1 },
    () => new Uint16Array(n + 1)
  );

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const raw: WordDiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'same', value: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'removed', value: a[i] });
      i += 1;
    } else {
      raw.push({ type: 'added', value: b[j] });
      j += 1;
    }
  }
  while (i < m) raw.push({ type: 'removed', value: a[i++] });
  while (j < n) raw.push({ type: 'added', value: b[j++] });

  // Collapse adjacent tokens of the same type for clean rendering
  const merged: WordDiffToken[] = [];
  for (const token of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === token.type) {
      prev.value += token.value;
    } else {
      merged.push({ ...token });
    }
  }
  return merged;
};

/**
 * Compares the currently published catalog against a freshly parsed catalog.
 * Matches courses by key first, then normalized slug/name, then primary course ID
 * so renamed/re-slugged courses appear as "changed" rather than remove+add.
 */
export const buildCatalogDiff = (
  currentData: CourseDataType,
  parsedData: CourseDataType
): CatalogDiff => {
  const added: DiffAddedItem[] = [];
  const changed: DiffChangedItem[] = [];
  const removed: DiffRemovedItem[] = [];
  let unchangedCount = 0;
  let substantiveChangedCount = 0;
  let minorChangedCount = 0;

  const matchedCurrentKeys = new Set<string>();
  const currentEntries = Object.entries(currentData);

  const nameToCurrentKey = new Map<string, string>();
  const slugToCurrentKey = new Map<string, string>();
  const idToCurrentKeys = new Map<string, string[]>();
  for (const [key, course] of currentEntries) {
    nameToCurrentKey.set(course.coursename.trim().toLowerCase(), key);
    slugToCurrentKey.set(toFirebaseCourseKey(course.coursename), key);
    const normId = normalizeCourseIdForMatch(course.courseid);
    if (normId) {
      const list = idToCurrentKeys.get(normId) ?? [];
      list.push(key);
      idToCurrentKeys.set(normId, list);
    }
  }

  const parsedEntries = Object.entries(parsedData).sort(([, a], [, b]) =>
    a.coursename.localeCompare(b.coursename)
  );

  for (const [parsedKey, parsedCourse] of parsedEntries) {
    let matchedKey: string | undefined;

    if (parsedKey in currentData && !matchedCurrentKeys.has(parsedKey)) {
      matchedKey = parsedKey;
    } else {
      const byName = nameToCurrentKey.get(
        parsedCourse.coursename.trim().toLowerCase()
      );
      const bySlug = slugToCurrentKey.get(
        toFirebaseCourseKey(parsedCourse.coursename)
      );
      if (byName && !matchedCurrentKeys.has(byName)) {
        matchedKey = byName;
      } else if (bySlug && !matchedCurrentKeys.has(bySlug)) {
        matchedKey = bySlug;
      } else {
        const normId = normalizeCourseIdForMatch(parsedCourse.courseid);
        if (normId) {
          const candidates = idToCurrentKeys.get(normId) ?? [];
          const available = candidates.filter(
            (k) => !matchedCurrentKeys.has(k)
          );
          if (available.length === 1) {
            matchedKey = available[0];
          }
        }
      }
    }

    if (!matchedKey) {
      added.push({ key: parsedKey, course: parsedCourse });
      continue;
    }

    matchedCurrentKeys.add(matchedKey);
    const prevCourse = currentData[matchedKey];
    const fieldDiffs = computeFieldDiffs(prevCourse, parsedCourse);

    if (fieldDiffs.length > 0) {
      const isFormattingOnly = fieldDiffs.every((fd) => fd.isMinor);
      if (isFormattingOnly) {
        minorChangedCount += 1;
      } else {
        substantiveChangedCount += 1;
      }
      changed.push({
        key: parsedKey,
        previousKey: matchedKey,
        before: prevCourse,
        after: parsedCourse,
        fieldDiffs,
        isFormattingOnly,
      });
    } else if (matchedKey !== parsedKey) {
      // Only the DB slug changed (e.g. old URL-encoded key): treat as minor.
      minorChangedCount += 1;
      changed.push({
        key: parsedKey,
        previousKey: matchedKey,
        before: prevCourse,
        after: parsedCourse,
        fieldDiffs: [],
        isFormattingOnly: true,
      });
    } else {
      unchangedCount += 1;
    }
  }

  for (const [key, course] of currentEntries) {
    if (!matchedCurrentKeys.has(key)) {
      removed.push({ key, course });
    }
  }

  removed.sort((a, b) =>
    a.course.coursename.localeCompare(b.course.coursename)
  );

  // Sort substantive changes first so real updates appear at the top
  changed.sort((a, b) => {
    if (a.isFormattingOnly !== b.isFormattingOnly) {
      return a.isFormattingOnly ? 1 : -1;
    }
    return a.after.coursename.localeCompare(b.after.coursename);
  });

  return {
    added,
    changed,
    substantiveChangedCount,
    minorChangedCount,
    removed,
    unchangedCount,
  };
};

export const applyCatalogDiff = (
  currentData: CourseDataType,
  diff: CatalogDiff,
  selectedAdded: Set<string>,
  selectedChanged: Set<string>,
  selectedRemoved: Set<string>
): CourseDataType => {
  const next: CourseDataType = { ...currentData };

  for (const item of diff.removed) {
    if (selectedRemoved.has(item.key)) {
      delete next[item.key];
    }
  }

  for (const item of diff.changed) {
    if (selectedChanged.has(item.key) && item.previousKey !== item.key) {
      delete next[item.previousKey];
    }
  }

  for (const item of diff.changed) {
    if (selectedChanged.has(item.key)) {
      next[item.key] = item.after;
    }
  }

  for (const item of diff.added) {
    if (selectedAdded.has(item.key)) {
      next[item.key] = item.course;
    }
  }

  return next;
};
