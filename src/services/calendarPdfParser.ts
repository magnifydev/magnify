import { app, getAiModelName } from '../config';
import { SchoolCalendar } from '../types';
import { isDate, normalizeSchoolCalendar } from '../utils/schoolSchedule';
import { extractErrorMessage, runWithRetry, uint8ToBase64 } from './pdfParser';

// The calendar is a one-page PDF. The cap keeps the whole file under Gemini's inline limit.
const MAX_CALENDAR_PDF_BYTES = 10 * 1024 * 1024;

const CALENDAR_PROMPT = `Read this Linn-Mar school district calendar. Use the dated list of events, not the colors in the month grids.
- firstDay.freshman is the first day for the grade range that includes 9th. firstDay.upperclass is the first day for 10th-12th.
- quarterEnds are the days marked "End of First/Second/Third Quarter" and the last day of school, in order.
- noSchool lists every date students have no school between the first and last day: holidays, breaks, professional days, workdays and comp days. Write out every weekday in a range.
- earlyDismissals lists every "2-Hour Early Dismissal" date that applies to high school, including the last day of school if it is one.
- studentDays is the printed "Student Days" total, not "Total Days".
- Leave out conferences, graduation, and dates before the first day or after the last day.
Write dates as YYYY-MM-DD and schoolYear as YYYY-YYYY. Use an empty string for anything that is not printed. Never guess.`;

/** Reads a district calendar PDF with Gemini. An admin reviews the result. */
export const parseCalendarPdf = async (
  file: File,
  signal: AbortSignal
): Promise<SchoolCalendar> => {
  if (
    file.type !== 'application/pdf' &&
    !file.name.toLowerCase().endsWith('.pdf')
  ) {
    throw new Error('Please select a PDF file.');
  }
  if (file.size > MAX_CALENDAR_PDF_BYTES) {
    throw new Error('Please choose a PDF under 10 MB.');
  }

  try {
    const [buffer, modelName, ai] = await Promise.all([
      file.arrayBuffer(),
      getAiModelName(),
      import('firebase/ai'),
    ]);
    const model = ai.getGenerativeModel(
      ai.getAI(app, { backend: new ai.GoogleAIBackend() }),
      {
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: ai.Schema.object({
            properties: {
              schoolYear: ai.Schema.string(),
              firstDay: ai.Schema.object({
                properties: {
                  freshman: ai.Schema.string(),
                  upperclass: ai.Schema.string(),
                },
              }),
              quarterEnds: ai.Schema.array({ items: ai.Schema.string() }),
              noSchool: ai.Schema.array({ items: ai.Schema.string() }),
              earlyDismissals: ai.Schema.array({ items: ai.Schema.string() }),
              studentDays: ai.Schema.integer(),
            },
            optionalProperties: ['studentDays'],
          }),
          temperature: 0,
        },
      }
    );
    const text = await runWithRetry(async () => {
      if (signal.aborted) throw new Error('Parsing cancelled.');
      let onAbort: (() => void) | null = null;
      const abortPromise = new Promise<never>((_, reject) => {
        onAbort = () => reject(new Error('Parsing cancelled.'));
        signal.addEventListener('abort', onAbort, { once: true });
      });
      try {
        const result = await Promise.race([
          model.generateContent([
            CALENDAR_PROMPT,
            {
              type: 'inlineData',
              inlineData: {
                data: uint8ToBase64(new Uint8Array(buffer)),
                mimeType: 'application/pdf',
              },
            },
          ]),
          abortPromise,
        ]);
        if (signal.aborted) throw new Error('Parsing cancelled.');
        return result.response.text();
      } finally {
        if (onAbort) signal.removeEventListener('abort', onAbort);
      }
    }, signal);
    const parsed = normalizeSchoolCalendar(JSON.parse(text));
    const start = parsed.firstDay.freshman;
    const end = parsed.quarterEnds[3];
    if (isDate(start) && isDate(end) && start <= end) {
      const inRange = (d: string) => d >= start && d <= end;
      return {
        ...parsed,
        noSchool: parsed.noSchool.filter(inRange),
        earlyDismissals: parsed.earlyDismissals.filter(inRange),
      };
    }
    return parsed;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('The PDF could not be read. Please try again.');
    }
    throw new Error(extractErrorMessage(error));
  }
};
