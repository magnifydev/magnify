import { app, firebaseConfig, getAiModelName } from '../config';
import { CourseDataType, CourseType } from '../types';
import { ALLOWED_TAGS, normalizeParsedCourse } from '../utils/catalogDiff';
import {
  extractExactCourseIds,
  normalizeCourseIdForMatch,
} from '../utils/courseUtils';
import {
  batchCoursePages,
  cleanPageText,
  detectSchoolYearFromText,
  extractDeclaredCourseIds,
  ExtractedPage,
  inferTagsFromCourseId,
  isCourseDescriptionPage,
  orderPageItems,
  TextItemLike,
} from '../utils/pdfTextExtractor';
import type { PDFDocument as PDFDocumentType } from 'pdf-lib';

// Since we slice the PDF client-side per department before uploading to Gemini,
// large source PDFs are split into tiny chunks well under Gemini's 20 MB inline limit.
export const MAX_PDF_BYTES = 50 * 1024 * 1024;
// Keep each visual fallback call small so dense 2-column course pages are never truncated or skipped.
export const MAX_PAGES_PER_CHUNK = 4;
// Overlap adjacent chunks by 1 page so courses spanning a page break are seen whole in at least one chunk.
export const CHUNK_OVERLAP_PAGES = 1;
// Use smaller batches on Flash-Lite (500 RPD) so it never drops mid-batch courses;
// keep larger batches on heavier models (20 RPD) to stay within daily quotas.
export const MAX_CHARS_PER_TEXT_BATCH = 36_000;
const getMaxCharsPerBatch = (model: string): number =>
  model.toLowerCase().includes('flash-lite')
    ? 12_000
    : MAX_CHARS_PER_TEXT_BATCH;
// Pace requests cleanly under free-tier RPM limits (15 RPM for Flash-Lite, 5 RPM for heavier models).
const getMinRequestIntervalMs = (model: string): number =>
  model.toLowerCase().includes('flash-lite') ? 4_500 : 13_000;

export interface PdfSection {
  name: string;
  startPage: number;
  endPage: number;
  defaultTags: string[];
}

export interface SectionResult {
  name: string;
  startPage: number;
  endPage: number;
  status: 'pending' | 'parsing' | 'done' | 'error';
  count: number;
  liveCount?: number;
  error?: string;
}

export interface ParseLogEntry {
  time: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface ParseProgress {
  phase: 'reading' | 'toc' | 'sections' | 'done';
  modelName: string;
  currentIndex: number;
  completedSections: number;
  totalSections: number;
  currentSection: string;
  coursesFound: number;
  inFlightCourses: number;
  inFlightChars: number;
  liveStatus: 'loading' | 'thinking' | 'streaming' | 'retrying' | 'done';
  liveThought?: string;
  lastCourseName?: string;
  startedAt: number;
  avgSectionMs?: number;
  sections: SectionResult[];
  warnings: string[];
  logs: ParseLogEntry[];
}

export interface ParseCatalogResult {
  courses: CourseDataType;
  schoolYear?: string;
  warnings: string[];
  logs: ParseLogEntry[];
  sections: SectionResult[];
  totalPages: number;
  skippedPages?: number[];
  modelName: string;
  extractionMode?: 'text' | 'visual';
}

/**
 * Deterministically splits large PDF sections into fixed-size page chunks with
 * 1-page overlap so courses spanning a page break are captured completely.
 */
export const splitSectionsIntoChunks = (
  sections: PdfSection[],
  totalPages: number,
  maxPagesPerChunk = MAX_PAGES_PER_CHUNK,
  overlapPages = CHUNK_OVERLAP_PAGES
): PdfSection[] => {
  const safeMax = Math.max(1, maxPagesPerChunk);
  const safeOverlap = Math.max(0, Math.min(overlapPages, safeMax - 1));
  const stride = Math.max(1, safeMax - safeOverlap);
  const result: PdfSection[] = [];

  for (const section of sections) {
    const start = Math.max(1, Math.min(section.startPage, totalPages));
    const end = Math.max(start, Math.min(section.endPage, totalPages));
    const name = section.name?.trim();
    if (!name || end < start) continue;

    const span = end - start + 1;
    if (span <= safeMax) {
      result.push({
        name,
        startPage: start,
        endPage: end,
        defaultTags: section.defaultTags ?? [],
      });
      continue;
    }

    const ranges: Array<[number, number]> = [];
    for (let page = start; page <= end; page += stride) {
      const chunkEnd = Math.min(page + safeMax - 1, end);
      ranges.push([page, chunkEnd]);
      if (chunkEnd >= end) break;
    }

    ranges.forEach(([rStart, rEnd], idx) => {
      result.push({
        name: `${name} (${idx + 1}/${ranges.length})`,
        startPage: rStart,
        endPage: rEnd,
        defaultTags: section.defaultTags ?? [],
      });
    });
  }

  return result;
};

const courseRichnessScore = (course: CourseType): number => {
  let score = course.description ? course.description.length : 0;
  if (course.credits) score += 200;
  if (course.length) score += 200;
  if (course.format) score += 80;
  if (course.gradelevels) score += 60;
  if (course.considerations) score += 60;
  if (course.prerequisites) score += 40;
  return score;
};

const areCourseNamesCompatible = (a: string, b: string): boolean => {
  const stopWords = new Set([
    'and',
    'the',
    'for',
    'of',
    'in',
    'to',
    'with',
    'a',
    'an',
    'or',
    'ap',
    'advanced',
    'placement',
    'course',
    'strand',
    'venture',
    'kcc',
    'kirkwood',
    'pltw',
  ]);
  const tokens = (name: string) =>
    new Set(
      name
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 0 && !stopWords.has(t))
    );
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.size === 0 || tb.size === 0) return false;
  let shared = 0;
  ta.forEach((t) => {
    if (tb.has(t)) shared += 1;
  });
  const smaller = Math.min(ta.size, tb.size);
  // Require strong overlap so a school typo reusing BUS440 on two unrelated courses
  // ("Work-Based Internship Career Immersion" vs "ProStart Internship") never merges them.
  return shared / smaller >= 0.6;
};

/**
 * Merges a parsed course into the result map. When the same course appears in
 * multiple departments (e.g. PLTW + Engineering, or Social Studies + Business)
 * or once as a shorter flowchart stub and once as a full description, keeps the
 * richer entry's fields and combines their tags instead of dropping either.
 */
export const mergeParsedCourse = (
  target: CourseDataType,
  key: string,
  course: CourseType
): 'added' | 'merged' => {
  // Match by exact slug key first, then by normalized full course ID string
  // ONLY when the course names are actually compatible (guards against PDF ID typos like BUS440).
  let matchedKey: string | undefined = key in target ? key : undefined;
  if (!matchedKey) {
    const incomingId = normalizeCourseIdForMatch(course.courseid);
    if (incomingId) {
      for (const [existingKey, existingCourse] of Object.entries(target)) {
        const existingId = normalizeCourseIdForMatch(existingCourse.courseid);
        if (
          existingId &&
          existingId === incomingId &&
          areCourseNamesCompatible(existingCourse.coursename, course.coursename)
        ) {
          matchedKey = existingKey;
          break;
        }
      }
    }
  }

  if (!matchedKey) {
    target[key] = course;
    return 'added';
  }

  const existing = target[matchedKey];
  const incomingIsRicher =
    courseRichnessScore(course) > courseRichnessScore(existing);
  const primary = incomingIsRicher ? course : existing;
  const secondary = incomingIsRicher ? existing : course;
  const nextKey = incomingIsRicher ? key : matchedKey;

  const mergedTags = Array.from(
    new Set([...(existing.tags ?? []), ...(course.tags ?? [])])
  ).sort();

  const next: CourseType = { ...primary };
  if (mergedTags.length > 0) {
    next.tags = mergedTags;
  }

  const fillFields: ReadonlyArray<keyof CourseType> = [
    'credits',
    'length',
    'gradelevels',
    'format',
    'grading',
    'prerequisites',
    'corequisite',
    'subsequent',
    'fees',
    'considerations',
    'courses',
  ];
  for (const field of fillFields) {
    if (!next[field] && secondary[field]) {
      (next as unknown as Record<string, string>)[field] = secondary[
        field
      ] as string;
    }
  }

  if (nextKey !== matchedKey) {
    delete target[matchedKey];
  }
  target[nextKey] = next;
  return 'merged';
};

export const uint8ToBase64 = (bytes: Uint8Array): string => {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return window.btoa(binary);
};

const slicePdfToPart = async (
  PDFDocument: typeof import('pdf-lib').PDFDocument,
  sourceDoc: PDFDocumentType,
  startPage: number,
  endPage: number
) => {
  const totalPages = sourceDoc.getPageCount();
  const safeStart = Math.max(1, Math.min(startPage, totalPages));
  const safeEnd = Math.max(safeStart, Math.min(endPage, totalPages));

  const indices: number[] = [];
  for (let p = safeStart; p <= safeEnd; p++) {
    indices.push(p - 1);
  }

  const chunkDoc = await PDFDocument.create();
  const copiedPages = await chunkDoc.copyPages(sourceDoc, indices);
  for (const page of copiedPages) {
    chunkDoc.addPage(page);
  }

  const chunkBytes = await chunkDoc.save();
  return {
    type: 'inlineData' as const,
    inlineData: {
      data: uint8ToBase64(chunkBytes),
      mimeType: 'application/pdf',
    },
  };
};

const delay = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Parsing cancelled.'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new Error('Parsing cancelled.'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });

export const extractErrorMessage = (error: unknown): string => {
  const msg = error instanceof Error ? error.message : String(error);
  const lower = msg.toLowerCase();

  if (lower.includes('app check') || lower.includes('appcheck')) {
    return process.env.NODE_ENV === 'development'
      ? `Firebase App Check blocked this request. Check that the debug token UUID in DevTools matches App Check → Manage debug tokens and that "Firebase App Check API" is allowed on your browser API key. (${msg})`
      : 'Firebase App Check blocked this request. Confirm App Check is configured for this domain.';
  }
  if (
    lower.includes('quota') ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('too many requests')
  ) {
    return 'Gemini API free-tier rate limit or daily quota reached (HTTP 429). Wait a minute and try again, or switch the model in Firebase Remote Config (gemini_model_name), e.g. to gemini-3.6-flash or gemini-3.5-flash-lite, for higher free quota.';
  }
  if (
    lower.includes('permission_denied') ||
    lower.includes('permission denied') ||
    lower.includes('access_denied') ||
    lower.includes('not been used') ||
    lower.includes('api has not been enabled') ||
    lower.includes('403')
  ) {
    return `Firebase AI Logic access was denied for project ${firebaseConfig.projectId}. Enable Firebase AI Logic (Gemini Developer API) in Firebase Console → Build → AI Logic, and if your browser API key has API restrictions in Google Cloud Console, allow the Firebase AI Logic API.`;
  }
  if (lower.includes('413') || lower.includes('too large')) {
    return 'A PDF section chunk was too large for inline parsing. Try a compressed PDF.';
  }
  if (msg === 'Parsing cancelled.' || lower.includes('user cancelled')) {
    return 'Parsing cancelled.';
  }
  return msg || 'An unexpected error occurred while parsing the PDF.';
};

export const runWithRetry = async <T>(
  fn: () => Promise<T>,
  signal: AbortSignal,
  onRetry?: (
    attempt: number,
    waitSeconds: number,
    isRateLimit: boolean
  ) => void,
  retries = 2
): Promise<T> => {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal.aborted) throw new Error('Parsing cancelled.');
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (signal.aborted) throw new Error('Parsing cancelled.');
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (
        msg.includes('permission_denied') ||
        msg.includes('permission denied') ||
        msg.includes('access_denied') ||
        msg.includes('app check') ||
        msg.includes('not been enabled')
      ) {
        throw error;
      }
      if (attempt < retries) {
        const isRateLimit =
          msg.includes('429') ||
          msg.includes('quota') ||
          msg.includes('resource_exhausted');
        const waitMs = isRateLimit
          ? 15000 * (attempt + 1)
          : 1500 * (attempt + 1);
        onRetry?.(attempt + 2, Math.round(waitMs / 1000), isRateLimit);
        await delay(waitMs, signal);
      }
    }
  }
  throw lastError;
};

/**
 * Calls Gemini via non-streaming `generateContent`.
 */
const generateModelText = async (
  model: {
    generateContent: (
      request: Array<
        | string
        | { type: 'inlineData'; inlineData: { data: string; mimeType: string } }
      >
    ) => Promise<{ response: { text: () => string } }>;
  },
  parts: Array<
    | string
    | { type: 'inlineData'; inlineData: { data: string; mimeType: string } }
  >,
  signal: AbortSignal
): Promise<string> => {
  if (signal.aborted) {
    throw new Error('Parsing cancelled.');
  }
  let onAbort: (() => void) | null = null;
  const abortPromise = new Promise<never>((_, reject) => {
    onAbort = () => reject(new Error('Parsing cancelled.'));
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    const result = await Promise.race([
      model.generateContent(parts),
      abortPromise,
    ]);
    if (signal.aborted) {
      throw new Error('Parsing cancelled.');
    }
    return result.response.text();
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
};

const extractPagesWithPdfJs = async (
  arrayBuffer: ArrayBuffer,
  signal: AbortSignal,
  onPageProgress?: (page: number, total: number) => void
): Promise<{
  totalPages: number;
  allPages: ExtractedPage[];
  coursePages: ExtractedPage[];
  totalChars: number;
}> => {
  const pdfjs = await import('pdfjs-dist');
  const publicUrl = process.env.PUBLIC_URL || '';
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = `${publicUrl}/pdf.worker.min.js`;
  }

  // Clone buffer because pdf.js transfers/detaches the underlying ArrayBuffer to its worker
  const copy = arrayBuffer.slice(0);
  const loadingTask = pdfjs.getDocument({ data: copy });
  const doc = await loadingTask.promise;
  const totalPages = doc.numPages;
  const allPages: ExtractedPage[] = [];
  const coursePages: ExtractedPage[] = [];
  let totalChars = 0;

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      if (signal.aborted) throw new Error('Parsing cancelled.');
      const page = await doc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();

      const items: TextItemLike[] = [];
      for (const raw of textContent.items) {
        if (!('str' in raw) || typeof raw.str !== 'string') continue;
        const transform = Array.isArray(raw.transform) ? raw.transform : [];
        items.push({
          str: raw.str,
          x: typeof transform[4] === 'number' ? transform[4] : 0,
          y: typeof transform[5] === 'number' ? transform[5] : 0,
          width: typeof raw.width === 'number' ? raw.width : 0,
          height: typeof raw.height === 'number' ? raw.height : 0,
        });
      }

      const ordered = orderPageItems(items, viewport.width);
      const cleaned = cleanPageText(ordered);
      totalChars += cleaned.length;
      const entry: ExtractedPage = { pageNumber: pageNum, text: cleaned };
      allPages.push(entry);

      if (isCourseDescriptionPage(cleaned)) {
        coursePages.push(entry);
      }

      if (pageNum === 1 || pageNum % 10 === 0 || pageNum === totalPages) {
        onPageProgress?.(pageNum, totalPages);
      }
    }
  } finally {
    await doc.destroy?.();
  }

  return { totalPages, allPages, coursePages, totalChars };
};

const withInferredPrefixTags = (course: CourseType): CourseType => {
  const inferred = inferTagsFromCourseId(course.courseid);
  if (inferred.length === 0) return course;
  const merged = Array.from(
    new Set([...(course.tags ?? []), ...inferred])
  ).sort();
  return { ...course, tags: merged };
};

const COURSE_EXTRACTION_INSTRUCTIONS = (defaultTagsHint: string) =>
  `Extract EVERY SINGLE individual course description printed below. Read every course from top to bottom without skipping any. Skip any flowchart fragments, pathway headers, graduation-requirement notes, or repeating footers. ONLY extract courses that have a real course block with a Course # (or Course:), Credits (or Credit Hours), Length, Grade Level, and a Course Description paragraph. Never guess or fill in Credits, Length, or Format if not explicitly printed. Preserve full multi-line course titles completely (for example, if "Advanced Placement (AP)" sits on the line above "Music Theory", keep the full title "Advanced Placement (AP) Music Theory"). Preserve exact wording and spelling from the PDF for course names, course IDs, credits, length, format, grade levels, prerequisites, corequisites, subsequent courses, fees, considerations (including phase-out notes), bundled courses text (only populate the "courses" field for Venture/bundled strands that explicitly list "Courses:"), and full descriptions. Assign tags strictly from: ${ALLOWED_TAGS.join(
    ', '
  )}.${
    defaultTagsHint
      ? ` Default department tag(s) for this section: ${defaultTagsHint}.`
      : ''
  } For the main department tag, trust ONLY the course ID prefix / PDF department section (e.g. AGR = Agriculture, SCI = Science, BUS = Business)—do NOT add extra department tags like "Science" or "Business" just because those words appear in a course title (for example, "Aquaculture Science" AGR225 is Agriculture only, NOT Science). Only add secondary tags when explicitly indicated: "Advanced Placement" for AP courses, "Venture" for Venture strands, "PLTW" for PLTW courses, and "Kirkwood" for Kirkwood/KCC dual-credit courses. Preserve explicitly printed values (including "None") for optional fields; return an empty string only when a field is absent.`;

/**
 * Parses a Linn-Mar Program of Studies PDF in the browser using client-side
 * text extraction (pdfjs-dist) and batched Gemini calls via Firebase AI Logic.
 * Falls back to visual pdf-lib slicing for scanned/image-only PDFs.
 */
export const parseProgramOfStudiesPdf = async (
  file: File,
  onProgress: (progress: ParseProgress) => void,
  signal: AbortSignal
): Promise<ParseCatalogResult> => {
  if (
    file.type !== 'application/pdf' &&
    !file.name.toLowerCase().endsWith('.pdf')
  ) {
    throw new Error('Please select a PDF file.');
  }
  if (file.size > MAX_PDF_BYTES) {
    throw new Error(
      `This PDF is ${(file.size / (1024 * 1024)).toFixed(
        1
      )} MB. Please choose a PDF under 50 MB.`
    );
  }

  const warnings: string[] = [];
  const logs: ParseLogEntry[] = [];
  const startedAt = Date.now();
  let modelName = '';
  let completedSections = 0;
  let totalCompletedDurationMs = 0;

  const pushLog = (level: ParseLogEntry['level'], message: string) => {
    const elapsedSec = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
    const mins = Math.floor(elapsedSec / 60);
    const secs = String(elapsedSec % 60).padStart(2, '0');
    logs.push({ time: `${mins}:${secs}`, level, message });
    if (logs.length > 80) logs.shift();
  };

  const emit = (
    partial: Omit<
      ParseProgress,
      | 'warnings'
      | 'logs'
      | 'modelName'
      | 'startedAt'
      | 'completedSections'
      | 'avgSectionMs'
    >
  ) => {
    const avgSectionMs =
      completedSections > 0
        ? Math.round(totalCompletedDurationMs / completedSections)
        : undefined;
    onProgress({
      ...partial,
      modelName,
      startedAt,
      completedSections,
      avgSectionMs,
      warnings: [...warnings],
      logs: [...logs],
    });
  };

  try {
    emit({
      phase: 'reading',
      currentIndex: 0,
      totalSections: 0,
      currentSection: 'Reading PDF text locally…',
      coursesFound: 0,
      inFlightCourses: 0,
      inFlightChars: 0,
      liveStatus: 'loading',
      sections: [],
    });

    const [arrayBuffer, resolvedModel, aiModule] = await Promise.all([
      file.arrayBuffer(),
      getAiModelName(),
      import('firebase/ai'),
    ]);
    modelName = resolvedModel;

    if (signal.aborted) throw new Error('Parsing cancelled.');

    const {
      getAI,
      getGenerativeModel,
      GoogleAIBackend,
      Schema,
      ThinkingLevel,
    } = aiModule;
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    const thinkingConfig = /^gemini-2\./.test(modelName)
      ? undefined
      : { thinkingLevel: ThinkingLevel.LOW };

    const courseSchema = Schema.object({
      properties: {
        courses: Schema.array({
          items: Schema.object({
            properties: {
              coursename: Schema.string(),
              courseid: Schema.string({
                description:
                  'Course number/code exactly as printed (e.g. "SCI210" or "SCI511 & SCI512")',
              }),
              credits: Schema.string({
                description: 'Credit number string (e.g. "5", "10", "15")',
              }),
              length: Schema.string({
                description: 'e.g. "1 Quarter", "2 Quarters", "1 Semester"',
              }),
              format: Schema.string({
                description:
                  'e.g. "Block", "Skinny", "SuperBlock" (empty string if omitted)',
              }),
              gradelevels: Schema.string({
                description: 'e.g. "9-12", "10-12", "11-12"',
              }),
              grading: Schema.string({
                description:
                  'Only if explicitly specified (e.g. "Credit/No Credit"), else empty string',
              }),
              prerequisites: Schema.string({
                description: 'Empty string if absent',
              }),
              corequisite: Schema.string({
                description: 'Empty string if absent',
              }),
              subsequent: Schema.string({
                description: 'Empty string if absent',
              }),
              fees: Schema.string({
                description: 'Empty string if absent',
              }),
              considerations: Schema.string({
                description:
                  'Any considerations or special notes (empty string if absent)',
              }),
              courses: Schema.string({
                description:
                  'For Venture/bundled strands listing included course IDs, else empty string',
              }),
              description: Schema.string(),
              tags: Schema.array({
                items: Schema.string(),
                description: `Choose strictly from: ${ALLOWED_TAGS.join(', ')}`,
              }),
            },
          }),
        }),
      },
    });

    const courseModel = getGenerativeModel(ai, {
      model: modelName,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: courseSchema,
        temperature: 0,
        ...(thinkingConfig ? { thinkingConfig } : {}),
      },
    });

    // Extract selectable text locally via pdf.js
    let extracted: Awaited<ReturnType<typeof extractPagesWithPdfJs>> | null =
      null;
    try {
      extracted = await extractPagesWithPdfJs(
        arrayBuffer,
        signal,
        (page, total) => {
          emit({
            phase: 'reading',
            currentIndex: 0,
            totalSections: 0,
            currentSection: `Extracting text (page ${page} of ${total})…`,
            coursesFound: 0,
            inFlightCourses: 0,
            inFlightChars: 0,
            liveStatus: 'loading',
            sections: [],
          });
        }
      );
    } catch (err) {
      if (signal.aborted) throw err;
      if (process.env.NODE_ENV === 'development') {
        console.warn(
          '[pdfParser] pdf.js extraction failed, using fallback:',
          err
        );
      }
    }

    const parsedCourses: CourseDataType = {};

    // Primary path: native digital PDF → send compact filtered plain-text batches (~6–8 API calls total)
    if (extracted && extracted.coursePages.length > 0) {
      const { totalPages, allPages, coursePages } = extracted;
      const coursePageSet = new Set(coursePages.map((p) => p.pageNumber));
      const skippedPages = allPages
        .filter((p) => !coursePageSet.has(p.pageNumber))
        .map((p) => p.pageNumber);

      // Warn if any page inside the course catalog range has almost no selectable text (possible pasted screenshot/image)
      const firstCoursePage = coursePages[0].pageNumber;
      const lastCoursePage = coursePages[coursePages.length - 1].pageNumber;
      const imageOnlyPages = allPages
        .filter(
          (p) =>
            p.pageNumber > firstCoursePage &&
            p.pageNumber < lastCoursePage &&
            p.text.length < 30
        )
        .map((p) => p.pageNumber);
      if (imageOnlyPages.length > 0) {
        warnings.push(
          `Page(s) ${imageOnlyPages.join(
            ', '
          )} had almost no selectable text (possible image/scanned page). Double-check them manually.`
        );
      }

      const schoolYear = detectSchoolYearFromText(allPages);
      const batches = batchCoursePages(
        coursePages,
        getMaxCharsPerBatch(modelName),
        CHUNK_OVERLAP_PAGES
      );

      if (process.env.NODE_ENV === 'development') {
        console.info(
          `[pdfParser] Text mode: ${coursePages.length}/${totalPages} course pages → ${batches.length} batches`
        );
      }
      pushLog(
        'info',
        `Extracted ${coursePages.length}/${totalPages} course pages → ${batches.length} text batches (${modelName}).`
      );

      const sectionStates: SectionResult[] = batches.map((b) => ({
        name: b.label,
        startPage: b.startPage,
        endPage: b.endPage,
        status: 'pending',
        count: 0,
      }));

      const requestPace = { lastStartedAt: 0 };
      const minRequestIntervalMs = getMinRequestIntervalMs(modelName);

      for (let i = 0; i < batches.length; i++) {
        if (signal.aborted) throw new Error('Parsing cancelled.');
        const batch = batches[i];
        const batchStartedAt = Date.now();
        sectionStates[i].status = 'parsing';
        sectionStates[i].liveCount = 0;

        if (i > 0 && requestPace.lastStartedAt > 0) {
          const waitRemainingMs =
            minRequestIntervalMs - (Date.now() - requestPace.lastStartedAt);
          if (waitRemainingMs > 0) {
            emit({
              phase: 'sections',
              currentIndex: i + 1,
              totalSections: batches.length,
              currentSection: `Pacing ${Math.ceil(
                waitRemainingMs / 1000
              )}s before ${batch.label}…`,
              coursesFound: Object.keys(parsedCourses).length,
              inFlightCourses: 0,
              inFlightChars: 0,
              liveStatus: 'loading',
              sections: [...sectionStates],
            });
            await delay(waitRemainingMs, signal);
          }
        }
        requestPace.lastStartedAt = Date.now();

        emit({
          phase: 'sections',
          currentIndex: i + 1,
          totalSections: batches.length,
          currentSection: batch.label,
          coursesFound: Object.keys(parsedCourses).length,
          inFlightCourses: 0,
          inFlightChars: 0,
          liveStatus: 'thinking',
          sections: [...sectionStates],
        });

        try {
          const parseTextBatch = async (
            pagesSlice: ExtractedPage[],
            label: string
          ): Promise<Array<Partial<CourseType>>> => {
            const payload = pagesSlice
              .map((p) => `=== PAGE ${p.pageNumber} ===\n${p.text}`)
              .join('\n\n');

            try {
              return await runWithRetry(
                async () => {
                  const text = await generateModelText(
                    courseModel,
                    [
                      `${COURSE_EXTRACTION_INSTRUCTIONS(
                        ''
                      )}\n\n---\n${payload}`,
                    ],
                    signal
                  );
                  const parsed = JSON.parse(text) as {
                    courses?: Array<Partial<CourseType>>;
                  };
                  return parsed.courses ?? [];
                },
                signal,
                (attempt, waitSeconds, isRateLimit) => {
                  pushLog(
                    'warn',
                    isRateLimit
                      ? `${label}: rate limited (429), retrying in ${waitSeconds}s (${attempt}/3)`
                      : `${label}: retrying in ${waitSeconds}s (${attempt}/3)`
                  );
                  emit({
                    phase: 'sections',
                    currentIndex: i + 1,
                    totalSections: batches.length,
                    currentSection: isRateLimit
                      ? `Rate limited: retrying ${label} in ${waitSeconds}s (attempt ${attempt}/3)…`
                      : `Retrying ${label} in ${waitSeconds}s (attempt ${attempt}/3)…`,
                    coursesFound: Object.keys(parsedCourses).length,
                    inFlightCourses: 0,
                    inFlightChars: 0,
                    liveStatus: 'retrying',
                    sections: [...sectionStates],
                  });
                }
              );
            } catch (err) {
              if (signal.aborted) throw err;
              // Never recursively split on hard rate-limit/quota/permission errors
              const lower = (
                err instanceof Error ? err.message : String(err)
              ).toLowerCase();
              const isHardApiError =
                lower.includes('429') ||
                lower.includes('quota') ||
                lower.includes('resource_exhausted') ||
                lower.includes('permission') ||
                lower.includes('403') ||
                lower.includes('app check');
              if (!isHardApiError && pagesSlice.length > 1) {
                const mid = Math.ceil(pagesSlice.length / 2);
                const firstPages = pagesSlice.slice(0, mid);
                const secondPages = pagesSlice.slice(
                  pagesSlice.length >= 3 ? mid - 1 : mid
                );
                const waitFirst =
                  minRequestIntervalMs -
                  (Date.now() - requestPace.lastStartedAt);
                if (waitFirst > 0) await delay(waitFirst, signal);
                requestPace.lastStartedAt = Date.now();
                const firstHalf = await parseTextBatch(
                  firstPages,
                  `Pages ${firstPages[0].pageNumber}–${
                    firstPages[firstPages.length - 1].pageNumber
                  }`
                );
                const waitSecond =
                  minRequestIntervalMs -
                  (Date.now() - requestPace.lastStartedAt);
                if (waitSecond > 0) await delay(waitSecond, signal);
                requestPace.lastStartedAt = Date.now();
                const secondHalf = await parseTextBatch(
                  secondPages,
                  `Pages ${secondPages[0].pageNumber}–${
                    secondPages[secondPages.length - 1].pageNumber
                  }`
                );
                return [...firstHalf, ...secondHalf];
              }
              throw err;
            }
          };

          const rawList = await parseTextBatch(batch.pages, batch.label);

          // Completeness audit: check every "Course #" ID declared on these pages (exact match)
          const collectReturnedIds = (list: Array<Partial<CourseType>>) => {
            const set = new Set<string>();
            for (const c of list) {
              for (const exact of extractExactCourseIds(c.courseid)) {
                set.add(exact);
              }
            }
            return set;
          };

          const expectedIds = extractDeclaredCourseIds(batch.text);
          const returnedIds = collectReturnedIds(rawList);
          const missingIds = expectedIds.filter((id) => !returnedIds.has(id));

          if (missingIds.length > 0 && !signal.aborted) {
            if (process.env.NODE_ENV === 'development') {
              console.info(
                `[pdfParser] ${batch.label} missing IDs, running recovery:`,
                missingIds
              );
            }
            pushLog(
              'warn',
              `${batch.label}: missing declared ID(s) ${missingIds.join(
                ', '
              )}: running targeted recovery…`
            );
            emit({
              phase: 'sections',
              currentIndex: i + 1,
              totalSections: batches.length,
              currentSection: `Recovering ${missingIds.length} missed course${
                missingIds.length === 1 ? '' : 's'
              } in ${batch.label}…`,
              coursesFound: Object.keys(parsedCourses).length,
              inFlightCourses: 0,
              inFlightChars: 0,
              liveStatus: 'thinking',
              sections: [...sectionStates],
            });
            try {
              const waitMs =
                minRequestIntervalMs - (Date.now() - requestPace.lastStartedAt);
              if (waitMs > 0) await delay(waitMs, signal);
              requestPace.lastStartedAt = Date.now();
              const recoveryText = await runWithRetry(
                () =>
                  generateModelText(
                    courseModel,
                    [
                      `${COURSE_EXTRACTION_INSTRUCTIONS(
                        ''
                      )}\n\nIMPORTANT: Specifically extract ONLY these missed courses (if they have full course descriptions below): ${missingIds.join(
                        ', '
                      )}.\n\n---\n${batch.text}`,
                    ],
                    signal
                  ),
                signal
              );
              const recoveryParsed = JSON.parse(recoveryText) as {
                courses?: Array<Partial<CourseType>>;
              };
              if (recoveryParsed.courses?.length) {
                rawList.push(...recoveryParsed.courses);
                pushLog(
                  'info',
                  `${batch.label}: recovery returned ${recoveryParsed.courses.length} course(s).`
                );
              }
            } catch (recErr) {
              const recMsg =
                recErr instanceof Error ? recErr.message : String(recErr);
              pushLog('error', `${batch.label}: recovery failed (${recMsg}).`);
            }

            const afterIds = collectReturnedIds(rawList);
            const stillMissing = expectedIds.filter((id) => !afterIds.has(id));
            if (stillMissing.length > 0) {
              warnings.push(
                `May have missed course ID(s) in ${
                  batch.label
                }: ${stillMissing.join(', ')}`
              );
            }
          }

          let batchAddedCount = 0;
          for (const raw of rawList) {
            const normalized = normalizeParsedCourse(raw);
            if (!normalized) continue;
            const enriched = withInferredPrefixTags(normalized.course);
            const outcome = mergeParsedCourse(
              parsedCourses,
              normalized.key,
              enriched
            );
            if (outcome === 'added') {
              batchAddedCount += 1;
            }
          }

          sectionStates[i].status = 'done';
          sectionStates[i].count = batchAddedCount;
          sectionStates[i].liveCount = undefined;
          pushLog(
            'info',
            batchAddedCount === rawList.length
              ? `${batch.label}: done (${rawList.length} extracted).`
              : `${batch.label}: done (${rawList.length} extracted, ${batchAddedCount} unique).`
          );
          if (rawList.length === 0) {
            warnings.push(
              `No courses extracted from "${batch.label}". Check those pages manually.`
            );
          }
        } catch (err) {
          if (signal.aborted) throw err;
          sectionStates[i].status = 'error';
          sectionStates[i].liveCount = undefined;
          sectionStates[i].error = extractErrorMessage(err);
          pushLog('error', `${batch.label}: ${sectionStates[i].error}`);
          warnings.push(`Failed "${batch.label}": ${sectionStates[i].error}`);
        } finally {
          completedSections += 1;
          totalCompletedDurationMs += Date.now() - batchStartedAt;
        }
      }

      const totalFound = Object.keys(parsedCourses).length;
      if (totalFound === 0) {
        throw new Error(
          warnings[0] ||
            'No courses could be extracted from the PDF text. Please check the file and try again.'
        );
      }

      emit({
        phase: 'done',
        currentIndex: batches.length,
        totalSections: batches.length,
        currentSection: 'Complete',
        coursesFound: totalFound,
        inFlightCourses: 0,
        inFlightChars: 0,
        liveStatus: 'done',
        sections: [...sectionStates],
      });

      return {
        courses: parsedCourses,
        schoolYear,
        warnings,
        logs,
        sections: sectionStates,
        totalPages,
        skippedPages,
        modelName,
        extractionMode: 'text',
      };
    }

    // Fallback path: scanned / image-only PDF → slice visually with pdf-lib
    warnings.push(
      'No selectable course text detected; fell back to visual PDF page parsing (slower and uses more quota).'
    );
    const pdfLib = await import('pdf-lib');
    const { PDFDocument } = pdfLib;
    const sourceDoc = await PDFDocument.load(arrayBuffer, {
      ignoreEncryption: true,
    });
    const totalPages = sourceDoc.getPageCount();

    // Step 1: Slice just the cover + Table of Contents pages (first 4 pages max)
    const tocEndPage = Math.min(4, totalPages);
    emit({
      phase: 'toc',
      currentIndex: 0,
      totalSections: 0,
      currentSection: `Slicing Table of Contents (pp. 1–${tocEndPage})…`,
      coursesFound: 0,
      inFlightCourses: 0,
      inFlightChars: 0,
      liveStatus: 'loading',
      sections: [],
    });

    const tocPart = await slicePdfToPart(PDFDocument, sourceDoc, 1, tocEndPage);
    if (process.env.NODE_ENV === 'development') {
      console.info(
        `[pdfParser] TOC slice pp. 1–${tocEndPage}: ${(
          (tocPart.inlineData.data.length * 0.75) /
          (1024 * 1024)
        ).toFixed(2)} MB`
      );
    }

    emit({
      phase: 'toc',
      currentIndex: 0,
      totalSections: 0,
      currentSection: `Reading Table of Contents (pp. 1–${tocEndPage} of ${totalPages})…`,
      coursesFound: 0,
      inFlightCourses: 0,
      inFlightChars: 0,
      liveStatus: 'thinking',
      sections: [],
    });

    const tocSchema = Schema.object({
      properties: {
        schoolYear: Schema.string({
          description:
            'School year shown in the PDF title/cover if visible (e.g. "2027-2028"). Empty string if unsure.',
        }),
        sections: Schema.array({
          description:
            'Each academic department or program section that contains individual course descriptions (skip policy/guidelines/TOC/overview-only pages).',
          items: Schema.object({
            properties: {
              name: Schema.string({
                description: 'Department or program section name',
              }),
              startPage: Schema.integer({
                description:
                  '1-indexed PDF page number where this section starts',
              }),
              endPage: Schema.integer({
                description:
                  '1-indexed PDF page number where this section ends (inclusive)',
              }),
              defaultTags: Schema.array({
                items: Schema.string(),
                description: `Matching tags chosen strictly from: ${ALLOWED_TAGS.join(
                  ', '
                )}`,
              }),
            },
          }),
        }),
      },
    });

    const tocModel = getGenerativeModel(ai, {
      model: modelName,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: tocSchema,
        temperature: 0,
        ...(thinkingConfig ? { thinkingConfig } : {}),
      },
    });

    const tocData = await runWithRetry(
      async () => {
        const text = await generateModelText(
          tocModel,
          [
            tocPart,
            `These are the first pages (cover and Table of Contents) of a ${totalPages}-page Linn-Mar High School Program of Studies PDF. Extract the school year and every academic department or program section that contains individual course descriptions (e.g. English, Foreign Language, Mathematics, Science, Social Studies, Visual Arts, Music, Fitness/Health, Agricultural Education, Business, Computer Science, Design/Engineering/Materials, Family/Consumer Sciences, PLTW, Venture Academics, Talented and Gifted). Return accurate 1-indexed PDF page ranges (between 1 and ${totalPages}) — each section's endPage should be the page right before the next section starts (or the last page of course descriptions). Start each section on the first page with actual course descriptions (skip leading flowchart/diagram/graduation-requirement pages if the TOC separates them). Do NOT skip trailing pages of a section and do NOT split sections yourself. Skip non-course overview/policy/early-college/pathway pages.`,
          ],
          signal
        );
        return JSON.parse(text) as {
          schoolYear?: string;
          sections?: PdfSection[];
        };
      },
      signal,
      (attempt, waitSeconds, isRateLimit) => {
        emit({
          phase: 'toc',
          currentIndex: 0,
          totalSections: 0,
          currentSection: isRateLimit
            ? `Rate limited: retrying Table of Contents in ${waitSeconds}s (attempt ${attempt}/3)…`
            : `Retrying Table of Contents in ${waitSeconds}s (attempt ${attempt}/3)…`,
          coursesFound: 0,
          inFlightCourses: 0,
          inFlightChars: 0,
          liveStatus: 'retrying',
          sections: [],
        });
      }
    );

    const sections = splitSectionsIntoChunks(
      tocData.sections ?? [],
      totalPages,
      MAX_PAGES_PER_CHUNK
    );

    if (sections.length === 0) {
      throw new Error(
        'Could not detect course sections in the PDF Table of Contents.'
      );
    }

    const sectionStates: SectionResult[] = sections.map((s) => ({
      name: `${s.name} (pp. ${s.startPage}-${s.endPage})`,
      startPage: s.startPage,
      endPage: s.endPage,
      status: 'pending',
      count: 0,
    }));

    // Step 2: Slice and extract each department section independently
    const minVisualIntervalMs = getMinRequestIntervalMs(modelName);
    const visualPace = { lastStartedAt: 0 };
    for (let i = 0; i < sections.length; i++) {
      if (signal.aborted) throw new Error('Parsing cancelled.');
      const section = sections[i];
      const sectionStartedAt = Date.now();
      sectionStates[i].status = 'parsing';
      sectionStates[i].liveCount = 0;

      emit({
        phase: 'sections',
        currentIndex: i + 1,
        totalSections: sections.length,
        currentSection: sectionStates[i].name,
        coursesFound: Object.keys(parsedCourses).length,
        inFlightCourses: 0,
        inFlightChars: 0,
        liveStatus: 'thinking',
        sections: [...sectionStates],
      });

      try {
        const defaultTagsHint = section.defaultTags?.length
          ? section.defaultTags.join(', ')
          : '';

        const parseChunk = async (
          startPage: number,
          endPage: number,
          label: string
        ): Promise<Array<Partial<CourseType>>> => {
          const sectionPart = await slicePdfToPart(
            PDFDocument,
            sourceDoc,
            startPage,
            endPage
          );
          if (process.env.NODE_ENV === 'development') {
            console.info(
              `[pdfParser] ${label}: ${(
                (sectionPart.inlineData.data.length * 0.75) /
                (1024 * 1024)
              ).toFixed(2)} MB`
            );
          }

          try {
            return await runWithRetry(
              async () => {
                const waitMs =
                  minVisualIntervalMs - (Date.now() - visualPace.lastStartedAt);
                if (waitMs > 0) await delay(waitMs, signal);
                visualPace.lastStartedAt = Date.now();
                const text = await generateModelText(
                  courseModel,
                  [
                    sectionPart,
                    `Extract EVERY SINGLE individual course description printed in this attached PDF excerpt (pages ${startPage}–${endPage} of the Linn-Mar High School Program of Studies, section: "${
                      section.name
                    }"). Do NOT skip any course on any page — read both left and right columns from top to bottom. COMPLETELY SKIP flowchart pages, pathway diagrams, graduation-requirement tables, and course grids (even if boxes show course names, course numbers, or "PR:"). ONLY extract courses that have a full printed block with Course #, Grade Level, Credits, Length, and a Course Description paragraph. Never guess or fill in Credits, Length, or Format if not explicitly printed. Preserve exact wording and spelling from the PDF for course names, course IDs, credits, length, format, grade levels, prerequisites, corequisites, subsequent courses, fees, considerations (including phase-out notes), bundled courses text (only populate the "courses" field for Venture/bundled strands that explicitly list "Courses:"), and full descriptions. Assign tags strictly from: ${ALLOWED_TAGS.join(
                      ', '
                    )}.${
                      defaultTagsHint
                        ? ` Default department tag(s) for this section: ${defaultTagsHint}.`
                        : ''
                    } Also include "Advanced Placement" for AP courses, "Venture" for Venture strands, "PLTW" for PLTW courses, and "Kirkwood" for Kirkwood/KCC courses. Preserve explicitly printed values (including "None") for optional fields; return an empty string only when a field is absent from the PDF.`,
                  ],
                  signal
                );
                const parsed = JSON.parse(text) as {
                  courses?: Array<Partial<CourseType>>;
                };
                return parsed.courses ?? [];
              },
              signal,
              (attempt, waitSeconds, isRateLimit) => {
                emit({
                  phase: 'sections',
                  currentIndex: i + 1,
                  totalSections: sections.length,
                  currentSection: isRateLimit
                    ? `Rate limited: retrying ${label} in ${waitSeconds}s (attempt ${attempt}/3)…`
                    : `Retrying ${label} in ${waitSeconds}s (attempt ${attempt}/3)…`,
                  coursesFound: Object.keys(parsedCourses).length,
                  inFlightCourses: 0,
                  inFlightChars: 0,
                  liveStatus: 'retrying',
                  sections: [...sectionStates],
                });
              }
            );
          } catch (err) {
            if (signal.aborted) throw err;
            const lower = (
              err instanceof Error ? err.message : String(err)
            ).toLowerCase();
            const isHardApiError =
              lower.includes('429') ||
              lower.includes('quota') ||
              lower.includes('resource_exhausted') ||
              lower.includes('permission') ||
              lower.includes('403') ||
              lower.includes('app check');
            // If a multi-page chunk fails (e.g. truncated JSON), retry by halving with 1-page overlap
            if (!isHardApiError && endPage > startPage) {
              const mid = Math.floor((startPage + endPage) / 2);
              const firstEnd = mid;
              const secondStart = endPage - startPage >= 2 ? mid : mid + 1;
              const firstHalf = await parseChunk(
                startPage,
                firstEnd,
                `${section.name} (pp. ${startPage}-${firstEnd})`
              );
              const secondHalf = await parseChunk(
                secondStart,
                endPage,
                `${section.name} (pp. ${secondStart}-${endPage})`
              );
              return [...firstHalf, ...secondHalf];
            }
            throw err;
          }
        };

        const rawList = await parseChunk(
          section.startPage,
          section.endPage,
          sectionStates[i].name
        );

        let sectionCount = 0;
        for (const raw of rawList) {
          const normalized = normalizeParsedCourse(raw);
          if (!normalized) continue;
          const taggedCourse = withInferredPrefixTags(normalized.course);
          const outcome = mergeParsedCourse(
            parsedCourses,
            normalized.key,
            taggedCourse
          );
          if (outcome === 'added') {
            sectionCount += 1;
          }
        }

        sectionStates[i].status = 'done';
        sectionStates[i].count = sectionCount;
        sectionStates[i].liveCount = undefined;
        if (rawList.length === 0) {
          warnings.push(
            `No courses extracted from "${sectionStates[i].name}". Check those PDF pages manually.`
          );
        }
      } catch (err) {
        if (signal.aborted) throw err;
        sectionStates[i].status = 'error';
        sectionStates[i].liveCount = undefined;
        sectionStates[i].error = extractErrorMessage(err);
        warnings.push(
          `Failed "${sectionStates[i].name}": ${sectionStates[i].error}`
        );
      } finally {
        completedSections += 1;
        totalCompletedDurationMs += Date.now() - sectionStartedAt;
      }
    }

    const totalFound = Object.keys(parsedCourses).length;
    if (totalFound === 0) {
      throw new Error(
        warnings[0] ||
          'No courses could be extracted from the PDF. Please check the file and Firebase AI Logic configuration.'
      );
    }

    emit({
      phase: 'done',
      currentIndex: sections.length,
      totalSections: sections.length,
      currentSection: 'Complete',
      coursesFound: totalFound,
      inFlightCourses: 0,
      inFlightChars: 0,
      liveStatus: 'done',
      sections: [...sectionStates],
    });

    return {
      courses: parsedCourses,
      schoolYear: tocData.schoolYear?.trim() || undefined,
      warnings,
      logs,
      sections: sectionStates,
      totalPages,
      modelName,
      extractionMode: 'visual',
    };
  } catch (error) {
    throw new Error(extractErrorMessage(error));
  }
};
