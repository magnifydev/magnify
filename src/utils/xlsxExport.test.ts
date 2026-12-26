import { FourYearPlan } from '../types';
import { buildPlanXlsx, formatPlanOwnerTitle } from './xlsxExport';
import { TextDecoder, TextEncoder } from 'util';

Object.assign(global, { TextDecoder, TextEncoder });

describe('formatPlanOwnerTitle', () => {
  it('formats possessive titles cleanly', () => {
    expect(formatPlanOwnerTitle('Erich Nguyen')).toBe(
      "Erich Nguyen's 4-Year Plan"
    );
    expect(formatPlanOwnerTitle('Chris')).toBe("Chris' 4-Year Plan");
    expect(formatPlanOwnerTitle('')).toBe('Linn-Mar 4-Year Plan');
    expect(formatPlanOwnerTitle(undefined)).toBe('Linn-Mar 4-Year Plan');
  });
});

describe('buildPlanXlsx', () => {
  it('builds a valid ZIP/.xlsx archive with merged cells, owner title, and hidden gridlines', () => {
    const plan: FourYearPlan = {
      notes: 'Calculus 3 at Coe College',
      updatedAt: '2026-12-25T00:00:00.000Z',
      items: [
        {
          id: 'item-1',
          courseKey: 'ap-calculus-bc',
          courseid: 'MAT511',
          coursename: 'AP Calculus BC',
          credits: 10,
          grade: 12,
          startQuarter: 1,
          startPeriod: 1,
          spanQuarters: 2,
          spanPeriods: 2,
          primaryTag: 'Math',
        },
        {
          id: 'item-2',
          courseKey: 'geometry',
          courseid: 'MAT220',
          coursename: 'Geometry',
          credits: 10,
          grade: 9,
          startQuarter: 1,
          startPeriod: 1,
          spanQuarters: 4,
          spanPeriods: 1,
          primaryTag: 'Math',
        },
      ],
    };

    const bytes = buildPlanXlsx(plan, { ownerName: 'Erich Nguyen' });
    // ZIP local file header magic "PK\x03\x04"
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    // Since ZIP entries use STORE (uncompressed), XML strings are directly inspectable
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('xl/worksheets/sheet1.xml');
    expect(text).toContain('xl/styles.xml');
    expect(text).toContain('showGridLines="0"');
    expect(text).toContain('Erich Nguyen&apos;s 4-Year Plan');
    expect(text).toContain('<mergeCells');
    expect(text).toContain('S1');
    expect(text).toContain('S2');
    expect(text).toContain('B1');
    expect(text).toContain('B4');
    expect(text).toContain('Early');
    expect(text).toContain('Flex AM');
    expect(text).toContain('Flex PM');
    expect(text).toContain('AP Calculus BC');
    expect(text).toContain('MAT511 · 10 cr');
    expect(text).not.toContain('cr · Block');
    expect(text).toContain('Geometry');
    expect(text).toContain('MAT220 · 10 cr');
    expect(text).not.toContain('cr · Skinny');
    expect(text).toContain('Calculus 3 at Coe College');
  });
});
