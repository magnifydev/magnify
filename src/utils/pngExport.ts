import {
  FourYearPlan,
  getRowIndex,
  GRADE_LABELS,
  GRADE_YEARS,
  GradeYear,
  isSpecialPeriod,
  PERIOD_EARLY,
  PERIOD_FLEX_AM,
  PERIOD_FLEX_PM,
  PLANNER_ROWS,
  PlannedCourse,
  QUARTERS,
} from '../types';
import { getCoursePalette, sumCredits } from './planUtils';
import { formatPlanOwnerTitle } from './xlsxExport';

export interface BuildPlanPngOptions {
  ownerName?: string;
  grades?: readonly GradeYear[];
  scale?: number;
}

const DEFAULT_FONT =
  "'Ubuntu', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

const readCssVar = (name: string, fallback: string): string => {
  if (typeof window === 'undefined' || !document.documentElement) {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
};

const roundRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
};

const wrapText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] => {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length === maxLines - 1) {
        let rest = words.slice(i).join(' ');
        while (
          rest.length > 1 &&
          ctx.measureText(`${rest}…`).width > maxWidth
        ) {
          rest = rest.slice(0, -1).trimEnd();
        }
        lines.push(ctx.measureText(rest).width <= maxWidth ? rest : `${rest}…`);
        return lines;
      }
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
};

const drawCourseBlock = (
  ctx: CanvasRenderingContext2D,
  item: PlannedCourse,
  x: number,
  y: number,
  w: number,
  h: number,
  fontFamily: string
) => {
  const palette = getCoursePalette(item.primaryTag);
  ctx.save();
  roundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = palette.bg;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.clip();
  const padX = 10;
  const maxTextW = Math.max(20, w - padX * 2);
  const idLineH = 13;
  const nameLineH = 15;
  const gapY = 2;

  const showId = h >= 42;
  ctx.font = `700 12.5px ${fontFamily}`;
  const availableNameH = h - 10 - (showId ? idLineH + gapY : 0);
  const maxLines = Math.max(
    1,
    Math.min(3, Math.floor(availableNameH / nameLineH))
  );
  const lines = wrapText(ctx, item.coursename, maxTextW, maxLines);

  const totalTextH = (showId ? idLineH + gapY : 0) + lines.length * nameLineH;
  let textY = y + (h - totalTextH) / 2;

  ctx.textBaseline = 'middle';
  if (showId) {
    ctx.font = `700 10.5px ${fontFamily}`;
    ctx.fillStyle = palette.ink;
    ctx.globalAlpha = 0.78;
    ctx.fillText(item.courseid, x + padX, textY + idLineH / 2, maxTextW);
    ctx.globalAlpha = 1;
    textY += idLineH + gapY;
  }

  ctx.font = `700 12.5px ${fontFamily}`;
  ctx.fillStyle = palette.ink;
  for (let i = 0; i < lines.length; i += 1) {
    ctx.fillText(
      lines[i],
      x + padX,
      textY + i * nameLineH + nameLineH / 2,
      maxTextW
    );
  }
  ctx.restore();
};

/**
 * Renders the 4-year plan (or selected grade years) to a high-DPI PNG Blob
 * using the app's CSS custom properties and real grid proportions.
 */
export const buildPlanPng = async (
  plan: FourYearPlan,
  options: BuildPlanPngOptions = {}
): Promise<Blob> => {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const targetGrades: readonly GradeYear[] =
    options.grades && options.grades.length > 0 ? options.grades : GRADE_YEARS;
  // Use 2x for 4-year exports (~14.7M px) to stay under older iOS Safari canvas limits.
  const scale = options.scale ?? (targetGrades.length === 1 ? 3 : 2);

  const bg = readCssVar('--bg', '#ffffff');
  const surface = readCssVar('--surface', '#ffffff');
  const surfaceMuted = readCssVar('--surface-muted', '#f6f7f9');
  const ink = readCssVar('--ink', '#000000');
  const inkSecondary = readCssVar('--ink-secondary', '#000000');
  const inkTertiary = readCssVar('--ink-tertiary', '#000000');
  const redSoft = readCssVar('--red-soft', '#fee8e8');
  const redDark = readCssVar('--red-dark', '#8d1625');
  const fontFamily = readCssVar('--font-sans', DEFAULT_FONT);

  const pagePad = 24;
  const headerH = 50;
  const cardGap = 16;
  const cardPad = 16;
  const cardHeadH = 38;
  const semH = 24;
  const qHeadH = 24;
  const gap = 6;
  const blockColW = 36;
  const periodColW = 32;
  const qColW = 220;
  const rowH = 58;

  const gridW = blockColW + gap + periodColW + gap + qColW * 4 + gap * 3;
  const gridH =
    semH +
    gap +
    qHeadH +
    gap +
    PLANNER_ROWS.length * rowH +
    (PLANNER_ROWS.length - 1) * gap;
  const cardW = gridW + cardPad * 2;
  const cardH = cardPad * 2 + cardHeadH + gridH;

  const totalW = cardW + pagePad * 2;
  const totalH =
    pagePad * 2 +
    headerH +
    targetGrades.length * cardH +
    (targetGrades.length - 1) * cardGap +
    22;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(totalW * scale);
  canvas.height = Math.round(totalH * scale);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas context.');
  }

  ctx.scale(scale, scale);

  // Page background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, totalW, totalH);

  const baseTitle = formatPlanOwnerTitle(options.ownerName);
  const titleText =
    targetGrades.length === 1
      ? `${baseTitle} · ${GRADE_LABELS[targetGrades[0]]}`
      : baseTitle;
  const totalCredits = sumCredits(
    plan.items.filter((i) => targetGrades.includes(i.grade))
  );

  // Top title
  ctx.textBaseline = 'middle';
  ctx.font = `700 22px ${fontFamily}`;
  ctx.fillStyle = ink;
  ctx.fillText(titleText, pagePad, pagePad + 16);

  // Total credits pill on top right (--shadow-soft)
  const creditLabel = `${totalCredits} total ${
    totalCredits === 1 ? 'credit' : 'credits'
  }`;
  ctx.font = `700 12.8px ${fontFamily}`;
  const pillW = ctx.measureText(creditLabel).width + 24;
  const pillH = 28;
  const pillX = totalW - pagePad - pillW;
  const pillY = pagePad + 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.05)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  roundRect(ctx, pillX, pillY, pillW, pillH, 999);
  ctx.fillStyle = surface;
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.fillText(creditLabel, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
  ctx.textAlign = 'left';

  let cursorY = pagePad + headerH;

  for (const grade of targetGrades) {
    const yearItems = plan.items.filter((i) => i.grade === grade);
    const yearCredits = sumCredits(yearItems);

    // Year card surface (--r-lg: 25px, --shadow-card)
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.05)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    roundRect(ctx, pagePad, cursorY, cardW, cardH, 25);
    ctx.fillStyle = surface;
    ctx.fill();
    ctx.restore();

    roundRect(ctx, pagePad, cursorY, cardW, cardH, 25);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.05)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Year header
    const headY = cursorY + cardPad + 12;
    ctx.font = `700 18px ${fontFamily}`;
    ctx.fillStyle = ink;
    ctx.fillText(GRADE_LABELS[grade], pagePad + cardPad, headY);

    const yearTitleW = ctx.measureText(GRADE_LABELS[grade]).width;
    const yrPillText = `${yearCredits} ${
      yearCredits === 1 ? 'credit' : 'credits'
    }`;
    ctx.font = `700 12.16px ${fontFamily}`;
    const yrPillW = ctx.measureText(yrPillText).width + 20;
    const yrPillH = 22;
    const yrPillX = pagePad + cardPad + yearTitleW + 10;
    const yrPillY = headY - yrPillH / 2;
    roundRect(ctx, yrPillX, yrPillY, yrPillW, yrPillH, 999);
    ctx.fillStyle = redSoft;
    ctx.fill();
    ctx.fillStyle = redDark;
    ctx.textAlign = 'center';
    ctx.fillText(
      yrPillText,
      yrPillX + yrPillW / 2,
      yrPillY + yrPillH / 2 + 0.5
    );
    ctx.textAlign = 'left';

    const gridX = pagePad + cardPad;
    const gridY = cursorY + cardPad + cardHeadH;
    const qStartX = gridX + blockColW + gap + periodColW + gap;

    // Semester headers (S1 / S2) — matches .planner-sem-head
    for (let s = 0; s < 2; s += 1) {
      const sx = qStartX + s * 2 * (qColW + gap);
      const sw = qColW * 2 + gap;
      roundRect(ctx, sx, gridY, sw, semH, 10);
      ctx.fillStyle = surfaceMuted;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
      ctx.stroke();
      ctx.font = `700 11.5px ${fontFamily}`;
      ctx.fillStyle = inkSecondary;
      ctx.textAlign = 'center';
      ctx.fillText(`S${s + 1}`, sx + sw / 2, gridY + semH / 2 + 0.5);
    }

    // Quarter headers (Q1..Q4) — matches .planner-col-head
    const qRowY = gridY + semH + gap;
    QUARTERS.forEach((q, idx) => {
      const qx = qStartX + idx * (qColW + gap);
      roundRect(ctx, qx, qRowY, qColW, qHeadH, 10);
      ctx.fillStyle = surfaceMuted;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
      ctx.stroke();
      ctx.font = `700 11.8px ${fontFamily}`;
      ctx.fillStyle = inkTertiary;
      ctx.textAlign = 'center';
      ctx.fillText(`Q${q}`, qx + qColW / 2, qRowY + qHeadH / 2 + 0.5);
    });
    ctx.textAlign = 'left';

    const rowsStartY = qRowY + qHeadH + gap;

    // Row labels + empty slot outlines
    PLANNER_ROWS.forEach((rowDef, rIdx) => {
      const ry = rowsStartY + rIdx * (rowH + gap);
      const isSpecial = isSpecialPeriod(rowDef.period);

      if (isSpecial) {
        const label =
          rowDef.period === PERIOD_EARLY
            ? 'Early'
            : rowDef.period === PERIOD_FLEX_AM
            ? 'Flex AM'
            : rowDef.period === PERIOD_FLEX_PM
            ? 'Flex PM'
            : rowDef.label;
        const specialW = blockColW + gap + periodColW;
        roundRect(ctx, gridX, ry, specialW, rowH, 10);
        ctx.fillStyle = 'rgba(203, 32, 54, 0.06)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(203, 32, 54, 0.16)';
        ctx.stroke();
        ctx.font = `700 10.9px ${fontFamily}`;
        ctx.fillStyle = redDark;
        ctx.textAlign = 'center';
        ctx.fillText(label, gridX + specialW / 2, ry + rowH / 2 + 0.5);
      } else {
        // Draw Block label on the odd period of each pair (P1, P3, P5, P7)
        if (rowDef.period % 2 === 1) {
          const bH = rowH * 2 + gap;
          roundRect(ctx, gridX, ry, blockColW, bH, 10);
          ctx.fillStyle = surfaceMuted;
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
          ctx.stroke();
          ctx.font = `700 11.5px ${fontFamily}`;
          ctx.fillStyle = inkSecondary;
          ctx.textAlign = 'center';
          ctx.fillText(
            `B${Math.ceil(rowDef.period / 2)}`,
            gridX + blockColW / 2,
            ry + bH / 2 + 0.5
          );
        }

        const px = gridX + blockColW + gap;
        roundRect(ctx, px, ry, periodColW, rowH, 10);
        ctx.fillStyle = surfaceMuted;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
        ctx.stroke();
        ctx.font = `700 11.5px ${fontFamily}`;
        ctx.fillStyle = inkTertiary;
        ctx.textAlign = 'center';
        ctx.fillText(
          `P${rowDef.period}`,
          px + periodColW / 2,
          ry + rowH / 2 + 0.5
        );
      }
      ctx.textAlign = 'left';

      // Empty dashed cell backgrounds
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = isSpecial
        ? 'rgba(203, 32, 54, 0.14)'
        : 'rgba(0, 0, 0, 0.08)';
      ctx.fillStyle = isSpecial ? 'rgba(203, 32, 54, 0.03)' : surfaceMuted;
      QUARTERS.forEach((_, qIdx) => {
        const cx = qStartX + qIdx * (qColW + gap);
        roundRect(ctx, cx, ry, qColW, rowH, 10);
        ctx.fill();
        ctx.stroke();
      });
      ctx.restore();
    });

    // Placed course blocks
    yearItems.forEach((item) => {
      const rIdx = getRowIndex(item.startPeriod);
      const effSpanPeriods = isSpecialPeriod(item.startPeriod)
        ? 1
        : item.spanPeriods;
      const bx = qStartX + (item.startQuarter - 1) * (qColW + gap);
      const by = rowsStartY + rIdx * (rowH + gap);
      const bw = item.spanQuarters * qColW + (item.spanQuarters - 1) * gap;
      const bh = effSpanPeriods * rowH + (effSpanPeriods - 1) * gap;
      drawCourseBlock(ctx, item, bx, by, bw, bh, fontFamily);
    });

    cursorY += cardH + cardGap;
  }

  // Footer note
  ctx.font = `500 11px ${fontFamily}`;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
  ctx.textAlign = 'center';
  ctx.fillText(
    'Linn-Mar Magnify · Mockup for planning only. Actual periods depend on the school schedule.',
    totalW / 2,
    totalH - pagePad / 2 - 4
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not generate PNG image.'));
    }, 'image/png');
  });
};
