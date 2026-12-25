import {
  FourYearPlan,
  PERIOD_EARLY,
  PERIOD_FLEX_AM,
  PERIOD_FLEX_PM,
  PlannedCourse,
} from '../types';
import {
  findFirstOpenSlot,
  formatPlanAsCsv,
  getValidStartPeriods,
  hasSlotConflict,
  inferSpanPeriods,
  inferSpanQuarters,
  isEarlyPeriodCourse,
  isFlexCourse,
  isMixedSemesterFormat,
  parseCourseCredits,
  parseQuarterSegments,
  snapStartPeriod,
  splitPlannedCourse,
  sumCredits,
} from './planUtils';

describe('planUtils', () => {
  test('parseCourseCredits handles integers, decimals, and parenthetical notes', () => {
    expect(parseCourseCredits('10')).toBe(10);
    expect(parseCourseCredits('2.5')).toBe(2.5);
    expect(parseCourseCredits('20 (10 Bio, 5 Rhetoric, 5 Venture)')).toBe(20);
    expect(parseCourseCredits('')).toBe(0);
  });

  test('inferSpanQuarters and inferSpanPeriods map Linn-Mar lengths and formats', () => {
    expect(inferSpanQuarters('1 Quarter')).toBe(1);
    expect(inferSpanQuarters('2 Quarters')).toBe(2);
    expect(inferSpanQuarters('1 Semester')).toBe(2);
    expect(inferSpanQuarters('3 Quarters')).toBe(3);
    expect(inferSpanQuarters('2 Semesters')).toBe(4);
    expect(inferSpanPeriods('Skinny')).toBe(1);
    expect(inferSpanPeriods('Block')).toBe(2);
    expect(inferSpanPeriods('SuperBlock (2 Blocks)')).toBe(4);
  });

  test('hasSlotConflict and findFirstOpenSlot prevent overlapping placements', () => {
    const items: PlannedCourse[] = [
      {
        id: 'bio-9',
        courseKey: 'biology',
        courseid: 'SCI210',
        coursename: 'Biology',
        credits: 10,
        grade: 9,
        startQuarter: 1,
        spanQuarters: 2,
        startPeriod: 1,
        spanPeriods: 2,
      },
    ];

    expect(
      hasSlotConflict(items, {
        grade: 9,
        startQuarter: 2,
        spanQuarters: 2,
        startPeriod: 2,
        spanPeriods: 1,
      })
    ).toBe(true);

    // Same slot in Grade 10 is allowed
    expect(
      hasSlotConflict(items, {
        grade: 10,
        startQuarter: 1,
        spanQuarters: 2,
        startPeriod: 1,
        spanPeriods: 2,
      })
    ).toBe(false);

    // First open 2-period × 2-quarter slot in Grade 9 is Q3 P1
    expect(findFirstOpenSlot(items, 9, 2, 2)).toEqual({
      startQuarter: 3,
      startPeriod: 1,
    });
  });

  test('sumCredits and formatPlanAsCsv summarize the 4-year plan cleanly', () => {
    const plan: FourYearPlan = {
      updatedAt: '2026-12-25T12:00:00Z',
      notes: 'Calc 3 at Coe College, fall',
      items: [
        {
          id: 'a',
          courseKey: 'biology',
          courseid: 'SCI210',
          coursename: 'Biology',
          credits: 10,
          grade: 9,
          startQuarter: 1,
          spanQuarters: 2,
          startPeriod: 1,
          spanPeriods: 2,
          length: '2 Quarters',
          format: 'Block',
          primaryTag: 'Science',
        },
        {
          id: 'b',
          courseKey: 'chemistry',
          courseid: 'SCI320',
          coursename: 'Chemistry',
          credits: 10,
          grade: 10,
          startQuarter: 3,
          spanQuarters: 2,
          startPeriod: 1,
          spanPeriods: 2,
          length: '2 Quarters',
          format: 'Block',
          primaryTag: 'Science',
        },
      ],
    };

    expect(sumCredits(plan.items)).toBe(20);
    expect(sumCredits(plan.items, 9)).toBe(10);

    const csv = formatPlanAsCsv(plan);
    expect(csv).toContain(
      'Grade 9,Period,Quarter 1,Quarter 2,Quarter 3,Quarter 4'
    );
    expect(csv).toContain(',Period 1,Biology (SCI210),Biology (SCI210),,');
    expect(csv).toContain(',Period 2,Biology (SCI210),Biology (SCI210),,');
    expect(csv).toContain(',Year Credits,10');
    expect(csv).toContain('Total Credits,20');
    expect(csv).toContain(',Period 1,Biology (SCI210),Biology (SCI210),,');
    expect(csv).toContain(',Period 2,Biology (SCI210),Biology (SCI210),,');
    expect(csv).toContain(',Year Credits,10');
    expect(csv).toContain('Total Credits,20');
    expect(csv).toContain('Notes,"Calc 3 at Coe College, fall"');
  });

  test('detects mixed semester formats (AP Calc BC) and defaults Block/Skinny options to 1-sem Block', () => {
    expect(
      isMixedSemesterFormat('Skinny, 1st semester Block, 2nd semester')
    ).toBe(true);
    expect(isMixedSemesterFormat('Block or Skinny')).toBe(false);
    expect(
      inferSpanQuarters('1 Semester or 2 Semesters', 'Block or Skinny')
    ).toBe(2);
    expect(inferSpanPeriods('Block or Skinny')).toBe(2);
  });

  test('splitPlannedCourse splits full-year course into two draggable semester parts', () => {
    const [sem1, sem2] = splitPlannedCourse({
      id: 'ap-stat',
      courseKey: 'ap-statistics',
      courseid: 'MAT520',
      coursename: 'AP Statistics',
      credits: 10,
      grade: 12,
      startQuarter: 1,
      spanQuarters: 4,
      startPeriod: 5,
      spanPeriods: 1,
    })!;

    expect(sem1.startQuarter).toBe(1);
    expect(sem1.spanQuarters).toBe(2);
    expect(sem1.credits).toBe(5);
    expect(sem2.startQuarter).toBe(3);
    expect(sem2.spanQuarters).toBe(2);
    expect(sem2.credits).toBe(5);
  });

  test('snaps Block and SuperBlock start periods to valid aligned pairs', () => {
    expect(getValidStartPeriods(2)).toEqual([1, 3, 5, 7]);
    expect(getValidStartPeriods(4)).toEqual([1, 5]);
    expect(snapStartPeriod(2, 2)).toBe(1);
    expect(snapStartPeriod(4, 2)).toBe(3);
    expect(snapStartPeriod(6, 2)).toBe(5);
    expect(snapStartPeriod(8, 2)).toBe(7);
    expect(snapStartPeriod(3, 4)).toBe(1);
    expect(snapStartPeriod(7, 4)).toBe(5);
    expect(snapStartPeriod(4, 1)).toBe(4);
  });

  test('parses Full-Symphony Orchestra disjoint quarters across wording variations', () => {
    expect(
      parseQuarterSegments(
        '3 quarters (1st quarter, 3rd quarter, 4th quarter, does not meet 2nd quarter)'
      )
    ).toEqual([
      { startQuarter: 1, spanQuarters: 1 },
      { startQuarter: 3, spanQuarters: 2 },
    ]);
    expect(
      parseQuarterSegments("3 quarters (doesn't meet 2nd quarter)")
    ).toEqual([
      { startQuarter: 1, spanQuarters: 1 },
      { startQuarter: 3, spanQuarters: 2 },
    ]);
    expect(parseQuarterSegments('First, third, and fourth quarters')).toEqual([
      { startQuarter: 1, spanQuarters: 1 },
      { startQuarter: 3, spanQuarters: 2 },
    ]);
    expect(parseQuarterSegments('Q1, Q3, Q4')).toEqual([
      { startQuarter: 1, spanQuarters: 1 },
      { startQuarter: 3, spanQuarters: 2 },
    ]);
    expect(parseQuarterSegments("3 quarters (doesn't meet 2nd quarter)")).toEqual(
      [
        { startQuarter: 1, spanQuarters: 1 },
        { startQuarter: 3, spanQuarters: 2 },
      ]
    );
    expect(parseQuarterSegments('First, third, and fourth quarters')).toEqual([
      { startQuarter: 1, spanQuarters: 1 },
      { startQuarter: 3, spanQuarters: 2 },
    ]);
    expect(parseQuarterSegments('Q1, Q3, Q4')).toEqual([
      { startQuarter: 1, spanQuarters: 1 },
      { startQuarter: 3, spanQuarters: 2 },
    ]);
    expect(parseQuarterSegments('2 Semesters')).toBeNull();
  });

  test('detects Flex and Early Period courses and isolates special row conflicts', () => {
    expect(isFlexCourse('Flex period')).toBe(true);
    expect(isFlexCourse('Block')).toBe(false);
    expect(isEarlyPeriodCourse('Early period')).toBe(true);
    expect(isEarlyPeriodCourse('Skinny')).toBe(false);

    const flexItem: PlannedCourse = {
      id: 'f1',
      courseKey: 'symphony',
      courseid: 'MUS235',
      coursename: 'Full-Symphony Orchestra',
      credits: 8,
      grade: 9,
      startQuarter: 1,
      spanQuarters: 1,
      startPeriod: PERIOD_FLEX_AM,
      spanPeriods: 1,
      format: 'Flex period',
    };

    // Overlaps in Flex AM Q1
    expect(
      hasSlotConflict([flexItem], {
        grade: 9,
        startQuarter: 1,
        spanQuarters: 1,
        startPeriod: PERIOD_FLEX_AM,
        spanPeriods: 1,
      })
    ).toBe(true);
    // Does NOT overlap Flex PM or Early or P1
    expect(
      hasSlotConflict([flexItem], {
        grade: 9,
        startQuarter: 1,
        spanQuarters: 1,
        startPeriod: PERIOD_FLEX_PM,
        spanPeriods: 1,
      })
    ).toBe(false);
    expect(
      hasSlotConflict([flexItem], {
        grade: 9,
        startQuarter: 1,
        spanQuarters: 1,
        startPeriod: PERIOD_EARLY,
        spanPeriods: 1,
      })
    ).toBe(false);
    expect(
      hasSlotConflict([flexItem], {
        grade: 9,
        startQuarter: 1,
        spanQuarters: 1,
        startPeriod: 1,
        spanPeriods: 1,
      })
    ).toBe(false);
  });
});
