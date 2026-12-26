import {
  FourYearPlan,
  getRowIndex,
  GRADE_LABELS,
  GRADE_YEARS,
  GradeYear,
  isSpecialPeriod,
  PLANNER_ROWS,
  PlannedCourse,
  QUARTERS,
} from '../types';
import { DEPT_PALETTES, getCoursePalette, sumCredits } from './planUtils';

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

const escapeXml = (str: string): string => {
  let clean = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || code >= 0x20) {
      clean += str[i];
    }
  }
  return clean
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
};

const toArgb = (hex: string): string =>
  `FF${hex.replace('#', '').toUpperCase()}`;

export const formatPlanOwnerTitle = (ownerName?: string): string => {
  const trimmed = ownerName?.trim();
  if (!trimmed) return 'Linn-Mar 4-Year Plan';
  const possessive = /s$/i.test(trimmed) ? `${trimmed}'` : `${trimmed}'s`;
  return `${possessive} 4-Year Plan`;
};

const colLetter = (col1Based: number): string => {
  let n = col1Based;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};

const cellRef = (col1Based: number, row1Based: number): string =>
  `${colLetter(col1Based)}${row1Based}`;

// Standard CRC-32 table for ZIP generation
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

/**
 * Builds an uncompressed (STORE) ZIP archive in memory.
 */
export const buildZip = (entries: ZipEntry[]): Uint8Array => {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, entry.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + endRecord.length;
  const result = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of localParts) {
    result.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    result.set(part, cursor);
    cursor += part.length;
  }
  result.set(endRecord, cursor);
  return result;
};

interface StyleRegistry {
  fonts: string[];
  fills: string[];
  borders: string[];
  xfs: string[];
  paletteStyleMap: Map<string, number>;
}

const readCssVar = (name: string, fallback: string): string => {
  if (typeof window === 'undefined' || !document.documentElement) {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
};

const createStyles = (): StyleRegistry => {
  const fontFamily = 'Calibri';
  const ink = toArgb(readCssVar('--ink', '#000000'));
  const red = toArgb(readCssVar('--red', '#cb2036'));
  const redDark = toArgb(readCssVar('--red-dark', '#8d1625'));
  const surface = toArgb(readCssVar('--surface', '#ffffff'));
  const surfaceMuted = toArgb(readCssVar('--surface-muted', '#f6f7f9'));
  const line = toArgb(readCssVar('--line', '#ececec'));
  const lineStrong = toArgb(readCssVar('--line-strong', '#d6d6d6'));
  const subtitleInk = 'FF707070';

  // Fonts:
  // 0: body dark (--ink)
  // 1: title bold large (--ink, 16pt)
  // 2: subtitle muted (10pt)
  // 3: year header bold dark (--ink, 12pt)
  // 4: year credits crimson bold (--red-dark, 10pt)
  // 5: column/period header bold dark (--ink, 9.5pt)
  const fonts = [
    `<font><sz val="10"/><color rgb="${ink}"/><name val="${fontFamily}"/></font>`,
    `<font><b/><sz val="16"/><color rgb="${ink}"/><name val="${fontFamily}"/></font>`,
    `<font><sz val="10"/><color rgb="${subtitleInk}"/><name val="${fontFamily}"/></font>`,
    `<font><b/><sz val="12"/><color rgb="${ink}"/><name val="${fontFamily}"/></font>`,
    `<font><b/><sz val="10"/><color rgb="${redDark}"/><name val="${fontFamily}"/></font>`,
    `<font><b/><sz val="9.5"/><color rgb="${ink}"/><name val="${fontFamily}"/></font>`,
  ];

  // Required first two fills in OOXML: none & gray125
  // 2: --surface (#FFFFFF)
  // 3: --surface-muted (#F6F7F9)
  // 4: --surface-muted (#F6F7F9)
  const fills = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
    `<fill><patternFill patternType="solid"><fgColor rgb="${surface}"/></patternFill></fill>`,
    `<fill><patternFill patternType="solid"><fgColor rgb="${surfaceMuted}"/></patternFill></fill>`,
    `<fill><patternFill patternType="solid"><fgColor rgb="${surfaceMuted}"/></patternFill></fill>`,
  ];

  // Borders:
  // 0: none
  // 1: title bottom crimson accent border (--red)
  // 2: year header bottom crimson border (--red)
  // 3: column header hairline (--line / --line-strong)
  // 4: empty slot subtle border (--line)
  // 5: notes card border (--line-strong)
  const borders = [
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    `<border><left/><right/><top/><bottom style="medium"><color rgb="${red}"/></bottom><diagonal/></border>`,
    `<border><left/><right/><top/><bottom style="thin"><color rgb="${red}"/></bottom><diagonal/></border>`,
    `<border><left style="thin"><color rgb="${line}"/></left><right style="thin"><color rgb="${line}"/></right><top style="thin"><color rgb="${line}"/></top><bottom style="thin"><color rgb="${lineStrong}"/></bottom><diagonal/></border>`,
    `<border><left style="thin"><color rgb="${line}"/></left><right style="thin"><color rgb="${line}"/></right><top style="thin"><color rgb="${line}"/></top><bottom style="thin"><color rgb="${line}"/></bottom><diagonal/></border>`,
    `<border><left style="thin"><color rgb="${lineStrong}"/></left><right style="thin"><color rgb="${lineStrong}"/></right><top style="thin"><color rgb="${lineStrong}"/></top><bottom style="thin"><color rgb="${lineStrong}"/></bottom><diagonal/></border>`,
  ];

  // cellXfs:
  // 0: default
  // 1: title row (16pt bold, crimson bottom rule)
  // 2: subtitle row (muted gray)
  // 3: year header left (bold dark on #F4F5F7, crimson bottom rule)
  // 4: year credits right (bold crimson on #F4F5F7, crimson bottom rule)
  // 5: col/row header (bold muted on #F9FAFB, centered)
  // 6: empty slot (pure white, subtle border)
  // 7: notes header (left-aligned, bold muted on #F4F5F7)
  // 8: notes body (white, top-left wrapped, subtle border)
  const xfs = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>',
    '<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>',
    '<xf numFmtId="0" fontId="3" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>',
    '<xf numFmtId="0" fontId="4" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" indent="1"/></xf>',
    '<xf numFmtId="0" fontId="5" fillId="4" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
    '<xf numFmtId="0" fontId="0" fillId="2" borderId="4" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
    '<xf numFmtId="0" fontId="5" fillId="3" borderId="5" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>',
    '<xf numFmtId="0" fontId="0" fillId="2" borderId="5" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1" indent="1"/></xf>',
  ];

  const paletteStyleMap = new Map<string, number>();

  const addPaletteStyle = (
    key: string,
    bg: string,
    border: string,
    ink: string
  ) => {
    const fontIdx = fonts.length;
    fonts.push(
      `<font><b/><sz val="10"/><color rgb="${toArgb(
        ink
      )}"/><name val="${fontFamily}"/></font>`
    );

    const fillIdx = fills.length;
    fills.push(
      `<fill><patternFill patternType="solid"><fgColor rgb="${toArgb(
        bg
      )}"/></patternFill></fill>`
    );

    const borderIdx = borders.length;
    const borderRgb = toArgb(border);
    borders.push(
      `<border><left style="thin"><color rgb="${borderRgb}"/></left><right style="thin"><color rgb="${borderRgb}"/></right><top style="thin"><color rgb="${borderRgb}"/></top><bottom style="thin"><color rgb="${borderRgb}"/></bottom><diagonal/></border>`
    );

    const xfIdx = xfs.length;
    xfs.push(
      `<xf numFmtId="0" fontId="${fontIdx}" fillId="${fillIdx}" borderId="${borderIdx}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`
    );
    paletteStyleMap.set(key, xfIdx);
  };

  for (const [dept, palette] of Object.entries(DEPT_PALETTES)) {
    addPaletteStyle(dept, palette.bg, palette.border, palette.ink);
  }
  const fallback = getCoursePalette(undefined);
  addPaletteStyle('__default__', fallback.bg, fallback.border, fallback.ink);

  return { fonts, fills, borders, xfs, paletteStyleMap };
};

const renderStylesXml = (reg: StyleRegistry): string =>
  `${XML_HEADER}
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="${reg.fonts.length}">${reg.fonts.join('')}</fonts>
  <fills count="${reg.fills.length}">${reg.fills.join('')}</fills>
  <borders count="${reg.borders.length}">${reg.borders.join('')}</borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="${reg.xfs.length}">${reg.xfs.join('')}</cellXfs>
</styleSheet>`;

interface RichRun {
  text: string;
  bold?: boolean;
  size?: number;
  color?: string;
}

interface CellSpec {
  col: number;
  row: number;
  style: number;
  text?: string;
  richRuns?: RichRun[];
}

const buildCourseRuns = (item: PlannedCourse): RichRun[] => {
  const palette = getCoursePalette(item.primaryTag);
  return [
    { text: item.coursename, bold: true, size: 10, color: palette.ink },
    {
      text: `\n${item.courseid} · ${item.credits} cr`,
      bold: false,
      size: 9,
      color: palette.ink,
    },
  ];
};

export interface BuildPlanXlsxOptions {
  ownerName?: string;
  grades?: readonly GradeYear[];
}

/**
 * Generates an .xlsx workbook (Uint8Array) of the 4-year plan (or selected grade years)
 * with merged cells, department fills, hidden raw gridlines, and landscape print setup.
 */
export const buildPlanXlsx = (
  plan: FourYearPlan,
  options: BuildPlanXlsxOptions = {}
): Uint8Array => {
  const targetGrades: readonly GradeYear[] =
    options.grades && options.grades.length > 0 ? options.grades : GRADE_YEARS;
  const styles = createStyles();
  const rowsXml: string[] = [];
  const merges: string[] = [];

  let currentRow = 1;

  const pushRow = (height: number, cells: CellSpec[]) => {
    const cellTags = cells
      .sort((a, b) => a.col - b.col)
      .map((c) => {
        const ref = cellRef(c.col, c.row);
        if (c.richRuns && c.richRuns.length > 0) {
          const runsXml = c.richRuns
            .map((run) => {
              const rPr = [
                '<rFont val="Calibri"/>',
                run.bold ? '<b/>' : '',
                run.color ? `<color rgb="${toArgb(run.color)}"/>` : '',
                run.size ? `<sz val="${run.size}"/>` : '',
              ]
                .filter(Boolean)
                .join('');
              return `<r><rPr>${rPr}</rPr><t xml:space="preserve">${escapeXml(
                run.text
              )}</t></r>`;
            })
            .join('');
          return `<c r="${ref}" t="inlineStr" s="${c.style}"><is>${runsXml}</is></c>`;
        }
        if (c.text !== undefined) {
          return `<c r="${ref}" t="inlineStr" s="${
            c.style
          }"><is><t xml:space="preserve">${escapeXml(c.text)}</t></is></c>`;
        }
        return `<c r="${ref}" s="${c.style}"/>`;
      })
      .join('');
    rowsXml.push(
      `<row r="${currentRow}" ht="${height}" customHeight="1">${cellTags}</row>`
    );
    currentRow += 1;
  };

  const baseTitle = formatPlanOwnerTitle(options.ownerName);
  const titleText =
    targetGrades.length === 1
      ? `${baseTitle} (${GRADE_LABELS[targetGrades[0]]})`
      : baseTitle;
  const totalCredits = sumCredits(
    plan.items.filter((i) => targetGrades.includes(i.grade))
  );
  const exportDate = new Date().toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  // Title banner
  const titleRow = currentRow;
  pushRow(32, [
    { col: 1, row: titleRow, style: 1, text: titleText },
    { col: 2, row: titleRow, style: 1 },
    { col: 3, row: titleRow, style: 1 },
    { col: 4, row: titleRow, style: 1 },
    { col: 5, row: titleRow, style: 1 },
    { col: 6, row: titleRow, style: 1 },
  ]);
  merges.push(`A${titleRow}:F${titleRow}`);

  // Subtitle row
  const subtitleRow = currentRow;
  pushRow(20, [
    {
      col: 1,
      row: subtitleRow,
      style: 2,
      text: `${totalCredits} total ${
        totalCredits === 1 ? 'credit' : 'credits'
      }  ·  Linn-Mar High School  ·  Exported ${exportDate}`,
    },
    { col: 2, row: subtitleRow, style: 2 },
    { col: 3, row: subtitleRow, style: 2 },
    { col: 4, row: subtitleRow, style: 2 },
    { col: 5, row: subtitleRow, style: 2 },
    { col: 6, row: subtitleRow, style: 2 },
  ]);
  merges.push(`A${subtitleRow}:F${subtitleRow}`);

  // Blank spacer
  currentRow += 1;

  for (const grade of targetGrades) {
    const yearItems = plan.items.filter((i) => i.grade === grade);
    const yearCredits = sumCredits(yearItems);

    // Year header banner (title left-aligned A:E, credits right-aligned F)
    const bannerRow = currentRow;
    pushRow(26, [
      { col: 1, row: bannerRow, style: 3, text: GRADE_LABELS[grade] },
      { col: 2, row: bannerRow, style: 3 },
      { col: 3, row: bannerRow, style: 3 },
      { col: 4, row: bannerRow, style: 3 },
      { col: 5, row: bannerRow, style: 3 },
      {
        col: 6,
        row: bannerRow,
        style: 4,
        text: `${yearCredits} ${yearCredits === 1 ? 'credit' : 'credits'}`,
      },
    ]);
    merges.push(`A${bannerRow}:E${bannerRow}`);

    // Semester header row
    const semHeadRow = currentRow;
    pushRow(20, [
      { col: 1, row: semHeadRow, style: 5, text: '' },
      { col: 2, row: semHeadRow, style: 5 },
      { col: 3, row: semHeadRow, style: 5, text: 'S1' },
      { col: 4, row: semHeadRow, style: 5 },
      { col: 5, row: semHeadRow, style: 5, text: 'S2' },
      { col: 6, row: semHeadRow, style: 5 },
    ]);
    merges.push(`A${semHeadRow}:B${semHeadRow}`);
    merges.push(`C${semHeadRow}:D${semHeadRow}`);
    merges.push(`E${semHeadRow}:F${semHeadRow}`);

    // Quarter column headers
    const qHeadRow = currentRow;
    pushRow(22, [
      { col: 1, row: qHeadRow, style: 5, text: 'B' },
      { col: 2, row: qHeadRow, style: 5, text: 'P' },
      ...QUARTERS.map((q, idx) => ({
        col: idx + 3,
        row: qHeadRow,
        style: 5,
        text: `Q${q}`,
      })),
    ]);

    // Map covered cells for this year's rows (Early, Flex AM, P1–P8, Flex PM) × 4 quarters
    const gridStartRow = currentRow;
    const cellMap = new Map<string, CellSpec>();

    for (const item of yearItems) {
      const styleIdx =
        (item.primaryTag && styles.paletteStyleMap.get(item.primaryTag)) ||
        styles.paletteStyleMap.get('__default__') ||
        6;

      const r1 = gridStartRow + getRowIndex(item.startPeriod);
      const effectiveSpanPeriods = isSpecialPeriod(item.startPeriod)
        ? 1
        : item.spanPeriods;
      const r2 = r1 + effectiveSpanPeriods - 1;
      const c1 = 2 + item.startQuarter;
      const c2 = c1 + item.spanQuarters - 1;

      if (r2 > r1 || c2 > c1) {
        merges.push(`${cellRef(c1, r1)}:${cellRef(c2, r2)}`);
      }

      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          cellMap.set(`${c},${r}`, {
            col: c,
            row: r,
            style: styleIdx,
            richRuns: r === r1 && c === c1 ? buildCourseRuns(item) : undefined,
          });
        }
      }
    }

    for (const rowDef of PLANNER_ROWS) {
      const r = currentRow;
      let rowCells: CellSpec[];
      if (rowDef.kind !== 'regular') {
        merges.push(`A${r}:B${r}`);
        rowCells = [
          { col: 1, row: r, style: 5, text: rowDef.label },
          { col: 2, row: r, style: 5 },
        ];
      } else {
        const isBlockStart = rowDef.period % 2 === 1;
        if (isBlockStart) {
          merges.push(`A${r}:A${r + 1}`);
        }
        rowCells = [
          isBlockStart
            ? {
                col: 1,
                row: r,
                style: 5,
                text: `B${rowDef.block}`,
              }
            : { col: 1, row: r, style: 5 },
          { col: 2, row: r, style: 5, text: rowDef.label },
        ];
      }
      for (const q of QUARTERS) {
        const c = 2 + q;
        const placed = cellMap.get(`${c},${r}`);
        rowCells.push(placed ?? { col: c, row: r, style: 6 });
      }
      pushRow(40, rowCells);
    }

    // Blank spacer between years
    currentRow += 1;
  }

  // Notes section
  const notesTitleRow = currentRow;
  pushRow(24, [
    { col: 1, row: notesTitleRow, style: 7, text: 'Notes' },
    { col: 2, row: notesTitleRow, style: 7 },
    { col: 3, row: notesTitleRow, style: 7 },
    { col: 4, row: notesTitleRow, style: 7 },
    { col: 5, row: notesTitleRow, style: 7 },
    { col: 6, row: notesTitleRow, style: 7 },
  ]);
  merges.push(`A${notesTitleRow}:F${notesTitleRow}`);

  const notesBodyRow = currentRow;
  pushRow(72, [
    { col: 1, row: notesBodyRow, style: 8, text: plan.notes || '' },
    { col: 2, row: notesBodyRow, style: 8 },
    { col: 3, row: notesBodyRow, style: 8 },
    { col: 4, row: notesBodyRow, style: 8 },
    { col: 5, row: notesBodyRow, style: 8 },
    { col: 6, row: notesBodyRow, style: 8 },
  ]);
  merges.push(`A${notesBodyRow}:F${notesBodyRow}`);

  const mergeXml =
    merges.length > 0
      ? `<mergeCells count="${merges.length}">${merges
          .map((m) => `<mergeCell ref="${m}"/>`)
          .join('')}</mergeCells>`
      : '';

  const sheetXml = `${XML_HEADER}
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0" showGridLines="0"/>
  </sheetViews>
  <cols>
    <col min="1" max="1" width="11" customWidth="1"/>
    <col min="2" max="2" width="8" customWidth="1"/>
    <col min="3" max="6" width="28" customWidth="1"/>
  </cols>
  <sheetData>${rowsXml.join('')}</sheetData>
  ${mergeXml}
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
  <pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;

  const contentTypesXml = `${XML_HEADER}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `${XML_HEADER}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `${XML_HEADER}
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="4-Year Plan" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `${XML_HEADER}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const encoder = new TextEncoder();
  return buildZip([
    { name: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { name: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbookXml) },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: encoder.encode(workbookRelsXml),
    },
    { name: 'xl/styles.xml', data: encoder.encode(renderStylesXml(styles)) },
    { name: 'xl/worksheets/sheet1.xml', data: encoder.encode(sheetXml) },
  ]);
};
