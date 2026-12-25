import {
  batchCoursePages,
  cleanPageText,
  detectSchoolYearFromText,
  extractDeclaredCourseIds,
  formatPageRanges,
  inferTagsFromCourseId,
  isCourseDescriptionPage,
  orderPageItems,
} from './pdfTextExtractor';

describe('pdfTextExtractor', () => {
  test('orderPageItems reads left column before right column on two-column pages', () => {
    const pageWidth = 612;
    const items = [
      // Left column (x ~ 40)
      { str: 'Biology', x: 40, y: 700, width: 50, height: 12 },
      { str: 'Course #: SCI210', x: 40, y: 684, width: 80, height: 10 },
      { str: 'Credits: 10', x: 40, y: 668, width: 60, height: 10 },
      { str: 'Length: 2 Quarters', x: 40, y: 652, width: 90, height: 10 },
      { str: 'Format: Block', x: 40, y: 636, width: 70, height: 10 },
      { str: 'Course Description:', x: 40, y: 620, width: 100, height: 10 },
      // Right column (x ~ 320)
      { str: 'Chemistry', x: 320, y: 700, width: 55, height: 12 },
      { str: 'Course #: SCI320', x: 320, y: 684, width: 80, height: 10 },
      { str: 'Credits: 10', x: 320, y: 668, width: 60, height: 10 },
      { str: 'Length: 2 Quarters', x: 320, y: 652, width: 90, height: 10 },
      { str: 'Format: Block', x: 320, y: 636, width: 70, height: 10 },
      { str: 'Course Description:', x: 320, y: 620, width: 100, height: 10 },
    ];

    const ordered = orderPageItems(items, pageWidth);
    const bioIndex = ordered.indexOf('Biology');
    const bioDescIndex = ordered.indexOf('Course #: SCI210');
    const chemIndex = ordered.indexOf('Chemistry');

    expect(bioIndex).toBeGreaterThanOrEqual(0);
    expect(bioDescIndex).toBeGreaterThan(bioIndex);
    expect(chemIndex).toBeGreaterThan(bioDescIndex);
  });

  test('cleanPageText strips headers, standalone page numbers, and underscore rules', () => {
    const raw = [
      'Linn-Mar High School Program of Studies',
      '46',
      'Course#: SCI521',
      '________________________________________',
      'Credits: 15',
    ].join('\n');

    expect(cleanPageText(raw)).toBe('Course #: SCI521\nCredits: 15');
  });

  test('isCourseDescriptionPage keeps real course pages and skips flowcharts', () => {
    const flowchart = [
      'Science',
      'Graduation Requirements',
      'AP Chemistry 1&2 SCI521 & SCI522 PR: Algebra & Chemistry',
      'Anatomy & Physiology SCI410 PR: Biology',
    ].join('\n');

    const realPage = [
      'Accounting',
      'Course #: BUS330',
      'Grade Level: 10-12',
      'Credits: 10',
      'Length: 2 Quarters',
      'Course Description: Students will learn double-entry accounting.',
    ].join('\n');

    const noHashPage = [
      'Work-Based Learning',
      'Course: BUS450',
      'Grade Level: 12',
      'Credits: 10',
      'Length: 2 Semesters',
      'Course Description: Career exploration and workplace skills.',
    ].join('\n');

    const noColonArtPage = [
      'Beginning Graphics',
      'Course # ART410',
      'Grade Level: 9 -12',
      'Credits: 5',
      'Length 1 Quarter',
      'Format Block',
      'Course Description: Express creativity using Adobe Illustrator.',
    ].join('\n');

    expect(isCourseDescriptionPage(flowchart)).toBe(false);
    expect(isCourseDescriptionPage(realPage)).toBe(true);
    expect(isCourseDescriptionPage(noHashPage)).toBe(true);
    expect(isCourseDescriptionPage(noColonArtPage)).toBe(true);
  });

  test('extractDeclaredCourseIds finds IDs across colon and non-colon formats', () => {
    const sample = [
      'Beginning Graphics',
      'Course # ART410',
      'Geometry Priority Standards',
      'Course #: MAT220PS',
      'Sinfonietta',
      'Course #: MUS230-2',
      'AP Biology 1 & 2',
      'Course #: SCI511 & SCI512',
      'Work-Based Learning',
      'Course: BUS450',
      'This course recommends prior completion of ENG120.',
    ].join('\n');

    expect(extractDeclaredCourseIds(sample)).toEqual([
      'ART410',
      'MAT220PS',
      'MUS230-2',
      'SCI511',
      'SCI512',
      'BUS450',
    ]);
  });

  test('inferTagsFromCourseId maps known department prefixes', () => {
    expect(inferTagsFromCourseId('SCI521 & SCI522')).toEqual(['Science']);
    expect(inferTagsFromCourseId('CSC360')).toEqual(['Computer Science']);
    expect(inferTagsFromCourseId('BUS701')).toEqual(['Business']);
    expect(inferTagsFromCourseId('ENG120')).toEqual(['English']);
  });

  test('detectSchoolYearFromText extracts year range from cover text', () => {
    expect(
      detectSchoolYearFromText([
        {
          pageNumber: 1,
          text: 'Linn-Mar High School Program of Studies 2027-2028',
        },
      ])
    ).toBe('2027-2028');
  });

  test('batchCoursePages creates overlapping text batches', () => {
    const pages = [1, 2, 3, 4, 5].map((n) => ({
      pageNumber: n,
      text: `Page ${n} `.repeat(20),
    }));
    const batches = batchCoursePages(pages, 380, 1);
    expect(batches.length).toBeGreaterThan(1);
    // Adjacent batches overlap by 1 page
    for (let i = 0; i < batches.length - 1; i++) {
      expect(batches[i + 1].startPage).toBe(batches[i].endPage);
    }
    expect(batches[batches.length - 1].endPage).toBe(5);
  });

  test('formatPageRanges collapses consecutive page numbers cleanly', () => {
    expect(formatPageRanges([])).toBe('none');
    expect(formatPageRanges([1, 2, 3, 5, 7, 8, 9, 12])).toBe('1–3, 5, 7–9, 12');
  });
});
