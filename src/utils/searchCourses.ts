import { CourseType } from '../types';

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'by',
  'for',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
]);

/**
 * Common student abbreviations and Roman/Arabic numeral equivalents.
 * Each entry expands a query token to additional exact phrases/tokens to match.
 */
const ALIASES: Readonly<Record<string, readonly string[]>> = {
  ap: ['advanced placement'],
  apush: ['advanced placement us history', 'us history'],
  ag: ['agriculture', 'agricultural'],
  agri: ['agriculture', 'agricultural'],
  alg: ['algebra'],
  bio: ['biology', 'biomedical'],
  biz: ['business'],
  bus: ['business'],
  calc: ['calculus'],
  chem: ['chemistry'],
  com: ['communication', 'communications'],
  comp: ['composition', 'computer'],
  cs: ['computer science'],
  csc: ['computer science'],
  econ: ['economics', 'macroeconomics', 'microeconomics'],
  eng: ['english', 'engineering'],
  env: ['environmental'],
  enviro: ['environmental'],
  fcs: ['family consumer sciences'],
  geo: ['geometry', 'geography'],
  geom: ['geometry'],
  gov: ['government', 'civics'],
  govt: ['government', 'civics'],
  gym: ['health/pe', 'fitness', 'physical education'],
  hist: ['history'],
  kcc: ['kirkwood'],
  lang: ['language'],
  lit: ['literature'],
  math: ['mathematics'],
  mus: ['music'],
  pe: ['health/pe', 'fitness', 'physical education'],
  phys: ['physics', 'physiology'],
  pltw: ['project lead the way', 'pltw'],
  precalc: ['pre-calculus', 'precalculus'],
  psych: ['psychology'],
  sci: ['science'],
  soc: ['social studies', 'sociology'],
  stat: ['statistics'],
  stats: ['statistics'],
  tag: ['talented and gifted'],
  trig: ['trigonometry'],
  us: ['united states', 'u.s.'],
  usa: ['united states', 'u.s.'],
  '1': ['i'],
  '2': ['ii'],
  '3': ['iii'],
  '4': ['iv'],
  i: ['1'],
  ii: ['2'],
  iii: ['3'],
  iv: ['4'],
};

const MULTI_WORD_PHRASES: ReadonlyArray<[string, string[]]> = [
  ['comp sci', ['computer science']],
  ['us hist', ['us history']],
  ['pre calc', ['pre-calculus', 'precalculus']],
  ['phys ed', ['health/pe', 'fitness']],
  ['ap lit', ['advanced placement', 'literature']],
  ['ap lang', ['advanced placement', 'language']],
  ['ap bio', ['advanced placement', 'biology']],
  ['ap chem', ['advanced placement', 'chemistry']],
  ['ap calc', ['advanced placement', 'calculus']],
  ['ap gov', ['advanced placement', 'government']],
  ['ap psych', ['advanced placement', 'psychology']],
  ['ap stat', ['advanced placement', 'statistics']],
  ['ap stats', ['advanced placement', 'statistics']],
];

export interface SearchDocument {
  title: string;
  titleTokens: string[];
  acronym: string;
  idText: string;
  idCompact: string;
  tagsText: string;
  tagsTokens: string[];
  metaText: string;
  bodyText: string;
  bodyTokens: string[];
  keyText: string;
}

const cleanText = (input: string): string =>
  input
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9/+\s-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokenize = (input: string): string[] => {
  const cleaned = cleanText(input).replace(/[-/]+/g, ' ');
  return cleaned ? cleaned.split(/\s+/).filter(Boolean) : [];
};

/**
 * Tokenizes document text while also indexing de-hyphenated compound forms
 * (e.g. "3-D" -> ["3", "d", "3d"], "Pre-Calculus" -> ["pre", "calculus", "precalculus"]).
 */
const tokenizeDocument = (input: string): string[] => {
  const base = tokenize(input);
  const joinedText = cleanText(input).replace(/-/g, '');
  const joinedTokens = joinedText
    ? joinedText.replace(/[/]+/g, ' ').split(/\s+/).filter(Boolean)
    : [];
  return Array.from(new Set([...base, ...joinedTokens]));
};

const buildAcronym = (title: string): string => {
  const words = tokenize(title).filter(
    (word) => !STOP_WORDS.has(word) && /^[a-z]/.test(word)
  );
  return words.map((w) => w[0]).join('');
};

export const buildSearchDocument = (
  key: string,
  course: CourseType
): SearchDocument => {
  const title = cleanText(course.coursename);
  const tags = course.tags ?? [];
  const tagsText = cleanText(tags.join(' '));
  const idText = cleanText(course.courseid);
  const metaText = cleanText(
    [
      course.gradelevels,
      course.format ?? '',
      course.length,
      course.grading ?? '',
      course.prerequisites ?? '',
      course.corequisite ?? '',
      course.subsequent ?? '',
    ].join(' ')
  );
  const bodyText = cleanText(
    [
      course.description,
      course.considerations ?? '',
      course.courses ?? '',
      course.fees ?? '',
    ].join(' ')
  );

  return {
    title,
    titleTokens: tokenizeDocument(course.coursename),
    acronym: buildAcronym(course.coursename),
    idText,
    idCompact: idText.replace(/[^a-z0-9]/g, ''),
    tagsText,
    tagsTokens: tokenize(tags.join(' ')),
    metaText,
    bodyText,
    bodyTokens: Array.from(new Set(tokenize(`${metaText} ${bodyText}`))),
    keyText: cleanText(
      (() => {
        try {
          return decodeURIComponent(key);
        } catch {
          return key;
        }
      })().replaceAll('-', ' ')
    ),
  };
};

/**
 * Bounded Damerau–Levenshtein distance with early exit once > maxDist.
 * Handles insertions, deletions, substitutions, and adjacent transpositions.
 */
const boundedEditDistance = (a: string, b: string, maxDist: number): number => {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }

  return dp[m][n];
};

const maxTyposForToken = (token: string): number => {
  if (token.length >= 7) return 2;
  if (token.length >= 4) return 1;
  return 0;
};

const scoreExactToken = (doc: SearchDocument, token: string): number => {
  if (!token) return 0;

  // Course ID matching (highest precision)
  if (doc.idCompact === token) return 140;
  if (doc.idText.includes(token)) {
    return doc.idText.startsWith(token) ? 120 : 95;
  }

  // Title exact / prefix / substring
  if (doc.titleTokens.includes(token)) return 100;
  if (doc.titleTokens.some((w) => w.startsWith(token))) return 78;
  if (token.length >= 3 && doc.title.includes(token)) return 52;

  // Acronym match (e.g. "ap", "csa", "afnr")
  if (
    token.length >= 2 &&
    (doc.acronym === token || doc.acronym.startsWith(token))
  ) {
    return 72;
  }

  // Department tag match
  if (doc.tagsTokens.includes(token)) return 64;
  if (doc.tagsTokens.some((w) => w.startsWith(token))) return 48;
  if (token.length >= 3 && doc.tagsText.includes(token)) return 38;

  // Key match (e.g. URL slug wording)
  if (token.length >= 3 && doc.keyText.includes(token)) return 32;

  // Metadata / prerequisites / format / grade levels
  if (doc.metaText.includes(token)) {
    return token.length >= 2 ? 22 : 0;
  }

  // Course description (lower weight so direct title/ID matches rank first)
  if (token.length >= 3 && doc.bodyText.includes(token)) return 14;

  return 0;
};

const scoreAliasMatch = (doc: SearchDocument, phrase: string): number => {
  const cleanPhrase = cleanText(phrase);
  if (!cleanPhrase) return 0;

  if (doc.title.includes(cleanPhrase)) return 76;
  if (doc.tagsText.includes(cleanPhrase)) return 62;
  if (doc.metaText.includes(cleanPhrase)) return 24;
  if (cleanPhrase.length >= 4 && doc.bodyText.includes(cleanPhrase)) return 12;

  return 0;
};

const scoreFuzzyToken = (doc: SearchDocument, token: string): number => {
  const maxDist = maxTyposForToken(token);
  if (maxDist === 0) return 0;

  let best = 0;
  for (const word of doc.titleTokens) {
    if (word.length < 3) continue;
    const dist = boundedEditDistance(token, word, maxDist);
    if (dist <= maxDist) {
      best = Math.max(best, dist === 1 ? 46 : 30);
    }
  }
  if (best > 0) return best;

  for (const word of doc.tagsTokens) {
    if (word.length < 3) continue;
    const dist = boundedEditDistance(token, word, maxDist);
    if (dist <= maxDist) {
      best = Math.max(best, dist === 1 ? 34 : 22);
    }
  }
  if (best > 0) return best;

  if (token.length >= 5) {
    for (const word of doc.bodyTokens) {
      if (word.length < 4) continue;
      const dist = boundedEditDistance(token, word, 1);
      if (dist <= 1) return 10;
    }
  }

  return 0;
};

const scoreToken = (doc: SearchDocument, token: string): number => {
  let best = scoreExactToken(doc, token);

  const expansions = ALIASES[token];
  if (expansions) {
    for (const phrase of expansions) {
      const aliasScore = scoreAliasMatch(doc, phrase);
      if (aliasScore > best) best = aliasScore;
    }
  }

  if (best === 0) {
    best = scoreFuzzyToken(doc, token);
  }

  return best;
};

/**
 * Returns a relevance score (> 0 if matched, 0 if no match).
 * Supports multi-word phrases, acronyms, aliases, numerals, multi-field
 * weighting, and typo-tolerant fuzzy matching.
 */
export const scoreCourseSearch = (
  doc: SearchDocument,
  rawQuery: string
): number => {
  const scoreSingle = (queryVariant: string): number => {
    const cleaned = cleanText(queryVariant);
    if (!cleaned) return 1;

    // Phrase boost when the entire query appears verbatim in title or ID
    let bonus = 0;
    const titleNoHyphens = doc.title.replace(/-/g, '');
    const cleanedNoHyphens = cleaned.replace(/-/g, '');
    if (doc.title === cleaned || titleNoHyphens === cleanedNoHyphens) {
      bonus += 200;
    } else if (
      doc.title.startsWith(cleaned) ||
      titleNoHyphens.startsWith(cleanedNoHyphens)
    ) {
      bonus += 90;
    } else if (
      cleaned.length >= 3 &&
      (doc.title.includes(cleaned) || titleNoHyphens.includes(cleanedNoHyphens))
    ) {
      bonus += 45;
    }
    if (doc.idCompact === cleaned.replace(/\s+/g, '')) bonus += 160;

    // Check multi-word shorthand phrases (e.g. "comp sci", "ap bio") against title/tags only
    for (const [shorthand, targets] of MULTI_WORD_PHRASES) {
      if (cleaned === shorthand) {
        const titleOrTags = {
          ...doc,
          metaText: '',
          bodyText: '',
          bodyTokens: [],
        };
        const allMatch = targets.every(
          (t) => scoreAliasMatch(titleOrTags, t) > 0
        );
        if (allMatch) {
          return bonus + 160;
        }
      }
    }

    const tokens = tokenize(queryVariant);
    if (tokens.length === 0) return 1;

    let total = bonus;
    for (const token of tokens) {
      const tokenScore = scoreToken(doc, token);
      if (tokenScore === 0) return 0; // All tokens must match
      total += tokenScore;
    }

    return total;
  };

  const baseScore = scoreSingle(rawQuery);
  if (!rawQuery.includes('-')) return baseScore;
  return Math.max(baseScore, scoreSingle(rawQuery.replace(/-/g, '')));
};
