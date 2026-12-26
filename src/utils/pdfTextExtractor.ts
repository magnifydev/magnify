import { TAG_ID_TO_VALUE } from '../data';
import { extractCourseIds } from './courseUtils';

export interface TextItemLike {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface TextBatch {
  label: string;
  startPage: number;
  endPage: number;
  pages: ExtractedPage[];
  text: string;
}

/**
 * Infers canonical department tags from a course ID's 3-letter prefix
 * using the single source of truth in src/data/tags.ts.
 */
export const inferTagsFromCourseId = (courseId: string): string[] => {
  const tags = new Set<string>();
  const ids = extractCourseIds(courseId);
  for (const id of ids) {
    const prefix = id.slice(0, 3);
    const mapped = TAG_ID_TO_VALUE[prefix];
    if (mapped) tags.add(mapped);
  }
  return Array.from(tags);
};

/**
 * Formats a sorted list of 1-indexed page numbers into compact ranges,
 * e.g. [1, 2, 3, 5, 7, 8] -> "1–3, 5, 7–8".
 */
export const formatPageRanges = (pages: number[]): string => {
  if (pages.length === 0) return 'none';
  const sorted = Array.from(new Set(pages)).sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let end = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      ranges.push(start === end ? `${start}` : `${start}–${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  ranges.push(start === end ? `${start}` : `${start}–${end}`);
  return ranges.join(', ');
};

const groupItemsIntoLines = (items: TextItemLike[]): string[] => {
  if (items.length === 0) return [];
  // Sort top-to-bottom (PDF Y grows upward), then left-to-right
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(a.y - b.y) > 3.5) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: Array<{ y: number; parts: TextItemLike[] }> = [];
  for (const item of sorted) {
    const text = item.str;
    if (!text) continue;
    const prev = lines[lines.length - 1];
    if (prev && Math.abs(prev.y - item.y) <= 3.5) {
      prev.parts.push(item);
    } else {
      lines.push({ y: item.y, parts: [item] });
    }
  }

  return lines
    .map((line) => {
      line.parts.sort((a, b) => a.x - b.x);
      let out = '';
      let prevEnd = -Infinity;
      for (const part of line.parts) {
        const piece = part.str;
        if (!piece) continue;
        const gap = part.x - prevEnd;
        if (out && !out.endsWith(' ') && !piece.startsWith(' ') && gap > 1.5) {
          out += ' ';
        }
        out += piece;
        prevEnd = part.x + Math.max(part.width, 0);
      }
      return out.replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean);
};

/**
 * Reconstructs clean reading order from pdf.js text items, automatically
 * detecting two-column course catalog pages so left and right columns never interleave.
 */
export const orderPageItems = (
  items: TextItemLike[],
  pageWidth: number
): string => {
  const nonEmpty = items.filter(
    (item) => item.str && item.str.trim().length > 0
  );
  if (nonEmpty.length === 0) return '';

  const mid = pageWidth / 2;
  let leftOnly = 0;
  let rightOnly = 0;
  let crossing = 0;

  for (const item of nonEmpty) {
    const endX = item.x + Math.max(item.width, 0);
    if (endX <= mid + 8) leftOnly += 1;
    else if (item.x >= mid - 8) rightOnly += 1;
    else crossing += 1;
  }

  const isTwoColumn =
    leftOnly >= 6 &&
    rightOnly >= 6 &&
    crossing < Math.min(leftOnly, rightOnly) * 0.5;

  if (!isTwoColumn) {
    return groupItemsIntoLines(nonEmpty).join('\n');
  }

  // Keep full-width header/footer lines separate from column bodies
  const topHeaders: TextItemLike[] = [];
  const leftCol: TextItemLike[] = [];
  const rightCol: TextItemLike[] = [];

  // Find topmost crossing items (running header / section title).
  // In PDF coordinates Y grows upward, so high Y values sit near the top.
  const crossingItems = nonEmpty.filter(
    (it) => it.x < mid - 8 && it.x + Math.max(it.width, 0) > mid + 8
  );
  const nonCrossingMaxY = nonEmpty
    .filter((it) => !(it.x < mid - 8 && it.x + Math.max(it.width, 0) > mid + 8))
    .reduce((max, it) => Math.max(max, it.y), -Infinity);
  const headerCutoffY =
    crossingItems.length > 0 && Number.isFinite(nonCrossingMaxY)
      ? nonCrossingMaxY - 2
      : crossingItems.length > 0
      ? Math.max(...crossingItems.map((it) => it.y)) - 24
      : Infinity;

  for (const item of nonEmpty) {
    if (
      item.x < mid - 8 &&
      item.x + Math.max(item.width, 0) > mid + 8 &&
      item.y >= headerCutoffY
    ) {
      topHeaders.push(item);
    } else if (item.x < mid - 2) {
      leftCol.push(item);
    } else {
      rightCol.push(item);
    }
  }

  const sections = [
    groupItemsIntoLines(topHeaders),
    groupItemsIntoLines(leftCol),
    groupItemsIntoLines(rightCol),
  ].filter((lines) => lines.length > 0);

  return sections.map((lines) => lines.join('\n')).join('\n\n');
};

/**
 * Strips repeating headers, divider underscores, and standalone page numbers
 * while preserving exact course wording and punctuation.
 */
export const cleanPageText = (raw: string): string =>
  raw
    .replace(/Linn-Mar(?:\s+High\s+School)?\s+Program\s+of\s+Studies/gi, '')
    .replace(/Course\s*#/gi, 'Course #')
    .replace(/_{4,}/g, '')
    // Rejoin hyphenated words split across PDF line wraps (e.g. "evidence-\nbased" -> "evidence-based")
    .replace(/([a-zA-Z])-\s*\n\s*([a-zA-Z])/g, '$1-$2')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0 && !/^\d{1,3}$/.test(line))
    .join('\n');

/**
 * Identifies pages that contain actual individual course descriptions
 * (skipping cover, TOC, policies, graduation tables, and visual flowcharts).
 */
export const isCourseDescriptionPage = (text: string): boolean => {
  if (!text || text.length < 100) return false;
  // Matches "Course #:", "Course#:", "Course #" (no colon, e.g. Art p.57 / MAT325), "Course Number:", and "Course:"
  const hasCourseMarker = /\bcourse\s*(?:#|number\b)\s*:?|\bcourse\s*:/i.test(
    text
  );
  const hasMetaMarker =
    /credits?\s*:?|credit\s*hours\s*:?|length\s*:?|grade\s*(?:level)?\s*:?/i.test(
      text
    );
  const hasDescriptionMarker =
    /course\s*description/i.test(text) || text.length > 450;
  return hasCourseMarker && hasMetaMarker && hasDescriptionMarker;
};

/**
 * Extracts normalized base course IDs (e.g. "ART410", "MAT220PS", "MUS230")
 * that are explicitly declared after a "Course #", "Course #:", or "Course:" label.
 * Used to verify Gemini didn't silently drop any course inside a batch.
 */
export const extractDeclaredCourseIds = (text: string): string[] => {
  const found = new Set<string>();
  // Require "#", "number:", or ":" so ordinary prose containing "course" never triggers false IDs
  const lineRegex = /\bcourse\s*(?:#\s*:?|number\s*:|:)\s*([^\n]{2,40})/gi;
  let lineMatch: RegExpExecArray | null;
  while ((lineMatch = lineRegex.exec(text)) !== null) {
    const snippet = lineMatch[1];
    // Stop before next label if on same line
    const clipped = snippet.split(/\b(?:grade|credits?|length|format)\b/i)[0];
    const idRegex = /\b([A-Z]{3}\d{3}[A-Z0-9-]*)\b/g;
    let idMatch: RegExpExecArray | null;
    while ((idMatch = idRegex.exec(clipped)) !== null) {
      found.add(idMatch[1].toUpperCase());
    }
  }
  return Array.from(found);
};

/**
 * Attempts to detect a school year (e.g. "2027-2028") from the first few pages
 * without spending an AI call.
 */
export const detectSchoolYearFromText = (
  pages: ExtractedPage[]
): string | undefined => {
  const sample = pages
    .slice(0, 4)
    .map((p) => p.text)
    .join('\n');
  const match = sample.match(/\b(20\d{2})\s*[-–]\s*(20\d{2}|\d{2})\b/);
  if (!match) return undefined;
  const start = match[1];
  const end = match[2].length === 2 ? `20${match[2]}` : match[2];
  return `${start}-${end}`;
};

/**
 * Packs filtered course-description pages into token-efficient text batches
 * with a 1-page overlap between consecutive batches so courses split across
 * a page break are always seen intact in at least one batch.
 */
export const batchCoursePages = (
  pages: ExtractedPage[],
  maxCharsPerBatch = 20_000,
  overlapPages = 1
): TextBatch[] => {
  if (pages.length === 0) return [];
  const safeOverlap = Math.max(0, overlapPages);
  const batches: TextBatch[] = [];
  let startIdx = 0;

  while (startIdx < pages.length) {
    let endIdx = startIdx;
    let charTotal = 0;

    while (endIdx < pages.length) {
      const formattedLen = pages[endIdx].text.length + 24;
      if (endIdx > startIdx && charTotal + formattedLen > maxCharsPerBatch) {
        break;
      }
      charTotal += formattedLen;
      endIdx += 1;
    }

    const slice = pages.slice(startIdx, endIdx);
    const startPage = slice[0].pageNumber;
    const endPage = slice[slice.length - 1].pageNumber;
    const text = slice
      .map((p) => `=== PAGE ${p.pageNumber} ===\n${p.text}`)
      .join('\n\n');

    batches.push({
      label: `Pages ${startPage}–${endPage} (${slice.length} course page${
        slice.length === 1 ? '' : 's'
      })`,
      startPage,
      endPage,
      pages: slice,
      text,
    });

    if (endIdx >= pages.length) break;
    startIdx = Math.max(startIdx + 1, endIdx - safeOverlap);
  }

  return batches;
};
