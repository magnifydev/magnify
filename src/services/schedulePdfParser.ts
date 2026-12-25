import { app, getAiModelName } from '../config';
import { BellSchedule, SchoolCalendar } from '../types';
import {
  normalizeBellSchedule,
  normalizeSchoolCalendar,
} from '../utils/schoolSchedule';
import { extractErrorMessage, runWithRetry, uint8ToBase64 } from './pdfParser';
import type { Schema as SchemaType } from 'firebase/ai';

// These are one-page PDFs. The cap keeps the whole file under Gemini's inline limit.
const MAX_SCHEDULE_PDF_BYTES = 10 * 1024 * 1024;

const CALENDAR_PROMPT = `Read this Linn-Mar school district calendar. Use the dated list of events, not the colors in the month grids.
- firstDay.freshman is the first day for the grade range that includes 9th. firstDay.upperclass is the first day for 10th-12th.
- quarterEnds are the days marked "End of First/Second/Third Quarter" and the last day of school, in order.
- noSchool lists every date students have no school between the first and last day: holidays, breaks, professional days, workdays and comp days. Write out every weekday in a range.
- earlyDismissals lists every "2-Hour Early Dismissal" date that applies to high school, including the last day of school if it is one.
- studentDays is the printed "Student Days" total, not "Total Days".
- Leave out conferences, graduation, and dates before the first day or after the last day.
Write dates as YYYY-MM-DD and schoolYear as YYYY-YYYY. Use an empty string for anything that is not printed. Never guess.`;

const BELL_PROMPT = `Read this Linn-Mar High School daily class schedule. Return the start and end of each period on a regular day.
- period is 1 to 8 for Periods 1 to 8, 0 for Early Period, 9 for Morning FLEX, and 10 for Afternoon FLEX.
- Ignore blocks, lunches, buses and notes about other buildings.
Write times as 24-hour HH:MM and schoolYear as YYYY-YYYY. Leave out a period that is not printed. Never guess.`;

const readPdf = async (
  file: File,
  prompt: string,
  buildSchema: (Schema: typeof SchemaType) => SchemaType,
  signal: AbortSignal
): Promise<unknown> => {
  if (
    file.type !== 'application/pdf' &&
    !file.name.toLowerCase().endsWith('.pdf')
  ) {
    throw new Error('Please select a PDF file.');
  }
  if (file.size > MAX_SCHEDULE_PDF_BYTES) {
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
          responseSchema: buildSchema(ai.Schema),
          temperature: 0,
        },
      }
    );
    const text = await runWithRetry(async () => {
      const result = await model.generateContent([
        prompt,
        {
          type: 'inlineData',
          inlineData: {
            data: uint8ToBase64(new Uint8Array(buffer)),
            mimeType: 'application/pdf',
          },
        },
      ]);
      return result.response.text();
    }, signal);
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('The PDF could not be read. Please try again.');
    }
    throw new Error(extractErrorMessage(error));
  }
};

export const parseCalendarPdf = async (
  file: File,
  signal: AbortSignal
): Promise<SchoolCalendar> =>
  normalizeSchoolCalendar(
    await readPdf(
      file,
      CALENDAR_PROMPT,
      (Schema) =>
        Schema.object({
          properties: {
            schoolYear: Schema.string(),
            firstDay: Schema.object({
              properties: {
                freshman: Schema.string(),
                upperclass: Schema.string(),
              },
            }),
            quarterEnds: Schema.array({ items: Schema.string() }),
            noSchool: Schema.array({ items: Schema.string() }),
            earlyDismissals: Schema.array({ items: Schema.string() }),
            studentDays: Schema.integer(),
          },
          optionalProperties: ['studentDays'],
        }),
      signal
    )
  );

export const parseBellSchedulePdf = async (
  file: File,
  signal: AbortSignal
): Promise<BellSchedule> =>
  normalizeBellSchedule(
    await readPdf(
      file,
      BELL_PROMPT,
      (Schema) =>
        Schema.object({
          properties: {
            schoolYear: Schema.string(),
            times: Schema.array({
              items: Schema.object({
                properties: {
                  period: Schema.integer(),
                  start: Schema.string(),
                  end: Schema.string(),
                },
              }),
            }),
          },
        }),
      signal
    )
  );
