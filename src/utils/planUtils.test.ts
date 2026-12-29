import {
  FourYearPlan,
  PERIOD_EARLY,
  PERIOD_FLEX_AM,
  PERIOD_FLEX_PM,
  PlannedCourse,
} from '../types';
import {
  computeResizedSlot,
  findFirstOpenSlot,
  findMergePartner,
  findSplitOpenSlots,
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

  test('splitPlannedCourse splits 3-quarter 15-credit course proportionally (5 + 10 -> 5 + 5 + 5)', () => {
    const [q1, sem2] = splitPlannedCourse({
      id: 'ap-world',
      courseKey: 'ap-world',
      courseid: 'SOC520',
      coursename: 'AP World History',
      credits: 15,
      grade: 10,
      startQuarter: 1,
      spanQuarters: 3,
      startPeriod: 1,
      spanPeriods: 2,
    })!;

    expect(q1.spanQuarters).toBe(1);
    expect(q1.credits).toBe(5);
    expect(sem2.spanQuarters).toBe(2);
    expect(sem2.credits).toBe(10);

    const [q2, q3] = splitPlannedCourse(sem2)!;
    expect(q2.credits).toBe(5);
    expect(q3.credits).toBe(5);
  });

  test('findSplitOpenSlots fits multi-quarter courses into non-contiguous open blocks', () => {
    const existing: PlannedCourse[] = [
      {
        id: 'b1',
        courseKey: 'eng',
        courseid: 'ENG200',
        coursename: 'English',
        credits: 20,
        grade: 10,
        startQuarter: 1,
        spanQuarters: 4,
        startPeriod: 1,
        spanPeriods: 2,
      },
      {
        id: 'b2-q1',
        courseKey: 'health',
        courseid: 'HPE250',
        coursename: 'Health',
        credits: 5,
        grade: 10,
        startQuarter: 1,
        spanQuarters: 1,
        startPeriod: 3,
        spanPeriods: 2,
      },
      {
        id: 'b2-s2',
        courseKey: 'span4',
        courseid: 'FOR430',
        coursename: 'Spanish 4',
        credits: 10,
        grade: 10,
        startQuarter: 3,
        spanQuarters: 2,
        startPeriod: 3,
        spanPeriods: 2,
      },
      {
        id: 'b3-s1',
        courseKey: 'span3',
        courseid: 'FOR330',
        coursename: 'Spanish 3',
        credits: 10,
        grade: 10,
        startQuarter: 1,
        spanQuarters: 2,
        startPeriod: 5,
        spanPeriods: 2,
      },
      {
        id: 'b4',
        courseKey: 'cs',
        courseid: 'CSC500',
        coursename: 'AP CSA',
        credits: 20,
        grade: 10,
        startQuarter: 1,
        spanQuarters: 4,
        startPeriod: 7,
        spanPeriods: 2,
      },
    ];

    const slots = findSplitOpenSlots(existing, 10, 3, 2);
    expect(slots).toEqual([
      { startQuarter: 3, spanQuarters: 2, startPeriod: 5 },
      { startQuarter: 2, spanQuarters: 1, startPeriod: 3 },
    ]);
  });

  test('findSplitOpenSlots never stacks two chunks of the same course in the same quarter', () => {
    // Only Q2 is open in both B1 and B2 (2 cells total, but same quarter).
    const existing: PlannedCourse[] = [
      {
        id: 'b1-q1',
        courseKey: 'a',
        courseid: 'A',
        coursename: 'A',
        credits: 5,
        grade: 10,
        startQuarter: 1,
        spanQuarters: 1,
        startPeriod: 1,
        spanPeriods: 2,
      },
      {
        id: 'b1-s2',
        courseKey: 'b',
        courseid: 'B',
        coursename: 'B',
        credits: 10,
        grade: 10,
        startQuarter: 3,
        spanQuarters: 2,
        startPeriod: 1,
        spanPeriods: 2,
      },
      {
        id: 'b2-q1',
        courseKey: 'c',
        courseid: 'C',
        coursename: 'C',
        credits: 5,
        grade: 10,
        startQuarter: 1,
        spanQuarters: 1,
        startPeriod: 3,
        spanPeriods: 2,
      },
      {
        id: 'b2-s2',
        courseKey: 'd',
        courseid: 'D',
        coursename: 'D',
        credits: 10,
        grade: 10,
        startQuarter: 3,
        spanQuarters: 2,
        startPeriod: 3,
        spanPeriods: 2,
      },
      {
        id: 'b3',
        courseKey: 'e',
        courseid: 'E',
        coursename: 'E',
        credits: 20,
        grade: 10,
        startQuarter: 1,
        spanQuarters: 4,
        startPeriod: 5,
        spanPeriods: 2,
      },
      {
        id: 'b4',
        courseKey: 'f',
        courseid: 'F',
        coursename: 'F',
        credits: 20,
        grade: 10,
        startQuarter: 1,
        spanQuarters: 4,
        startPeriod: 7,
        spanPeriods: 2,
      },
    ];

    expect(findSplitOpenSlots(existing, 10, 2, 2)).toBeNull();
    expect(inferSpanQuarters('2 semester only', 'Block')).toBe(2);
    expect(inferSpanQuarters('2 Semesters', 'Block')).toBe(4);
  });

  test('snaps Block and SuperBlock start periods to valid aligned pairs', () => {
    expect(getValidStartPeriods(2)).toEqual([1, 3, 5, 7]);
    expect(getValidStartPeriods(4)).toEqual([1, 3, 5]);
    expect(snapStartPeriod(2, 2)).toBe(1);
    expect(snapStartPeriod(4, 2)).toBe(3);
    expect(snapStartPeriod(6, 2)).toBe(5);
    expect(snapStartPeriod(8, 2)).toBe(7);
    expect(snapStartPeriod(3, 4)).toBe(3);
    expect(snapStartPeriod(7, 4)).toBe(5);
    expect(snapStartPeriod(4, 1)).toBe(4);
  });

  test('findFirstOpenSlot prefers full-semester starts (Q1, Q3) over Q2 for 2-quarter courses', () => {
    const q1Occupied: PlannedCourse = {
      id: 'q1-block',
      courseKey: 'q1-block',
      courseid: 'HPE100',
      coursename: 'Health',
      credits: 5,
      grade: 10,
      startQuarter: 1,
      spanQuarters: 1,
      startPeriod: 1,
      spanPeriods: 2,
    };
    // B1 has Q2-Q3 and Q3-Q4 open; should pick Q3-Q4 (full S2), not Q2-Q3.
    const slot = findFirstOpenSlot([q1Occupied], 10, 2, 2);
    expect(slot).toEqual({ startQuarter: 3, startPeriod: 1 });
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
    expect(
      parseQuarterSegments('2 Quarters during second semester')
    ).toBeNull();
    expect(parseQuarterSegments('2 Quarters (1st or 2nd semester)')).toBeNull();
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

  test('findMergePartner returns adjacent same-row same-course segment only', () => {
    const base: PlannedCourse = {
      id: 'stat-1',
      courseKey: 'ap-statistics',
      courseid: 'MAT520',
      coursename: 'AP Statistics',
      credits: 5,
      grade: 12,
      startQuarter: 1,
      spanQuarters: 2,
      startPeriod: 5,
      spanPeriods: 1,
    };
    const adjacent: PlannedCourse = {
      ...base,
      id: 'stat-2',
      startQuarter: 3,
      spanQuarters: 2,
    };
    const wrongPeriod: PlannedCourse = {
      ...adjacent,
      id: 'stat-3',
      startPeriod: 2,
    };
    const nonAdjacent: PlannedCourse = {
      ...base,
      id: 'stat-4',
      startQuarter: 4,
      spanQuarters: 1,
    };
    const wrongCourse: PlannedCourse = {
      ...adjacent,
      id: 'calc-1',
      courseKey: 'ap-calc',
    };

    expect(findMergePartner([base, adjacent], base)).toEqual(adjacent);
    expect(findMergePartner([base, adjacent], adjacent)).toEqual(base);
    expect(findMergePartner([base, wrongPeriod], base)).toBeNull();
    expect(findMergePartner([base, nonAdjacent], base)).toBeNull();
    expect(findMergePartner([base, wrongCourse], base)).toBeNull();
  });

  test('computeResizedSlot anchors opposite edges and snaps block spans', () => {
    const item: PlannedCourse = {
      id: 'bio',
      courseKey: 'bio',
      courseid: 'SCI210',
      coursename: 'Biology',
      credits: 10,
      grade: 9,
      startQuarter: 2,
      spanQuarters: 2,
      startPeriod: 3,
      spanPeriods: 2,
    };

    // East edge extends to Q4
    expect(computeResizedSlot(item, 'e', 4, 5)).toEqual({
      startQuarter: 2,
      spanQuarters: 3,
      startPeriod: 3,
      spanPeriods: 2,
    });

    // West edge extends to Q1 (keeps Q3 end anchored)
    expect(computeResizedSlot(item, 'w', 1, 5)).toEqual({
      startQuarter: 1,
      spanQuarters: 3,
      startPeriod: 3,
      spanPeriods: 2,
    });

    // Southeast corner dragged from P3-P4 to P6 (row index 7):
    // aligns cleanly to middle-of-day SuperBlock B2-B3 (P3-P6).
    expect(computeResizedSlot(item, 'se', 4, 7)).toEqual({
      startQuarter: 2,
      spanQuarters: 3,
      startPeriod: 3,
      spanPeriods: 4,
    });

    // P2 skinny dragged down to P3 (row index 4):
    // snapping P2-P3 to P1-P2 would drop P3, so keep P2 skinny.
    const skinnyP2: PlannedCourse = {
      ...item,
      startPeriod: 2,
      spanPeriods: 1,
    };
    expect(computeResizedSlot(skinnyP2, 's', 2, 4)).toEqual({
      startQuarter: 2,
      spanQuarters: 2,
      startPeriod: 2,
      spanPeriods: 1,
    });

    // P2 skinny dragged down to P4 (row index 5):
    // raw span is 3 (disallowed) -> promotes to aligned 4-period SuperBlock P1-P4 covering both P2 and P4.
    expect(computeResizedSlot(skinnyP2, 's', 2, 5)).toEqual({
      startQuarter: 2,
      spanQuarters: 2,
      startPeriod: 1,
      spanPeriods: 4,
    });

    // Dragging past the 4-period limit caps at SuperBlock instead of canceling.
    const blockB1: PlannedCourse = { ...item, startPeriod: 1, spanPeriods: 2 };
    expect(computeResizedSlot(blockB1, 's', 2, 6)).toEqual({
      startQuarter: 2,
      spanQuarters: 2,
      startPeriod: 1,
      spanPeriods: 4,
    });
    const blockB4: PlannedCourse = { ...item, startPeriod: 7, spanPeriods: 2 };
    expect(computeResizedSlot(blockB4, 'n', 2, 5)).toEqual({
      startQuarter: 2,
      spanQuarters: 2,
      startPeriod: 5,
      spanPeriods: 4,
    });

    // Northwest corner shrinks/expands cleanly
    expect(computeResizedSlot(item, 'nw', 1, 4)).toEqual({
      startQuarter: 1,
      spanQuarters: 3,
      startPeriod: 3,
      spanPeriods: 2,
    });
  });

  test('findSplitOpenSlots uses a 3-quarter chunk when Q2-Q4 is open', () => {
    const existing: PlannedCourse[] = [
      {
        id: 'p1-q1',
        courseKey: 'a',
        courseid: 'A',
        coursename: 'A',
        credits: 2.5,
        grade: 10,
        startQuarter: 1,
        spanQuarters: 1,
        startPeriod: 1,
        spanPeriods: 1,
      },
      // Fill Q1 on P2-P8 so a 4-quarter skinny must split into 3 + 1
      ...[2, 3, 4, 5, 6, 7, 8].map((p) => ({
        id: `p${p}-full`,
        courseKey: `k${p}`,
        courseid: `C${p}`,
        coursename: `C${p}`,
        credits: 10,
        grade: 10 as const,
        startQuarter: 1 as const,
        spanQuarters: 4 as const,
        startPeriod: p,
        spanPeriods: 1 as const,
      })),
    ];

    expect(findSplitOpenSlots(existing, 10, 4, 1)).toBeNull();
    const threeQuarterSlots = findSplitOpenSlots(existing, 10, 3, 1);
    expect(threeQuarterSlots).toEqual([
      { startQuarter: 2, spanQuarters: 3, startPeriod: 1 },
    ]);
  });
});
