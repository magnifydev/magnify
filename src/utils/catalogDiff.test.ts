import {
  mergeParsedCourse,
  splitSectionsIntoChunks,
} from '../services/pdfParser';
import { CourseDataType } from '../types';
import {
  applyCatalogDiff,
  buildCatalogDiff,
  computeWordDiff,
  normalizeParsedCourse,
  normalizeTags,
  toFirebaseCourseKey,
} from './catalogDiff';

describe('catalogDiff', () => {
  test('toFirebaseCourseKey produces Firebase-safe slugs', () => {
    expect(toFirebaseCourseKey('Advanced Placement Biology 1 & 2')).toBe(
      'advanced-placement-biology-1-and-2'
    );
    expect(toFirebaseCourseKey('Business/Consumer Law')).toBe(
      'business-consumer-law'
    );
    expect(toFirebaseCourseKey('Metals: Materials and Processes')).toBe(
      'metals-materials-and-processes'
    );
    expect(toFirebaseCourseKey("Teacher's Assistant")).toBe(
      'teacher-s-assistant'
    );
  });

  test('normalizeTags maps abbreviations and removes duplicates/invalid tags', () => {
    expect(
      normalizeTags([
        'AP',
        'Advanced Placement',
        'FCS',
        'TAG',
        'Science',
        'Bogus',
      ])
    ).toEqual([
      'Advanced Placement',
      'Family Consumer Sciences',
      'Science',
      'Talented and Gifted',
    ]);
  });

  test('normalizeParsedCourse preserves printed "None" values and omits blank fields', () => {
    expect(normalizeParsedCourse({ coursename: 'Empty' })).toBeNull();

    const result = normalizeParsedCourse({
      coursename: '  Intro to Biology  ',
      courseid: 'SCI100',
      credits: '10',
      length: '2 Quarters',
      gradelevels: '9-12',
      prerequisites: 'None',
      fees: '',
      description: '  Learn   biology. ',
      tags: ['Science', 'ap'],
    });
    expect(result).not.toBeNull();
    expect(result?.key).toBe('intro-to-biology');
    expect(result?.course.prerequisites).toBe('None');
    expect(result?.course.fees).toBeUndefined();
    expect(result?.course.description).toBe('Learn biology.');
    expect(result?.course.tags).toEqual(['Advanced Placement', 'Science']);
  });

  test('buildCatalogDiff classifies added, changed, removed, and unchanged accurately', () => {
    const current: CourseDataType = {
      biology: {
        coursename: 'Biology',
        courseid: 'SCI210',
        credits: '10',
        length: '2 Quarters',
        gradelevels: '9-12',
        description: 'Old bio description',
        tags: ['Science'],
      },
      'old-class': {
        coursename: 'Old Class',
        courseid: 'OLD100',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '10-12',
        description: 'Retiring',
      },
      accounting: {
        coursename: 'Accounting',
        courseid: 'BUS200',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '10-12',
        description: 'Same',
        tags: ['Business'],
      },
    };

    const parsed: CourseDataType = {
      biology: {
        coursename: 'Biology',
        courseid: 'SCI210',
        credits: '10',
        length: '2 Quarters',
        gradelevels: '9-12',
        description: 'New bio description',
        tags: ['Science'],
      },
      accounting: {
        coursename: 'Accounting',
        courseid: 'BUS200',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '10-12',
        description: 'Same',
        tags: ['Business'],
      },
      'cybersecurity-ii': {
        coursename: 'Cybersecurity II',
        courseid: 'CSC360',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '10-12',
        description: 'New course',
        tags: ['Computer Science'],
      },
    };

    const diff = buildCatalogDiff(current, parsed);
    expect(diff.unchangedCount).toBe(1);
    expect(diff.added.map((a) => a.key)).toEqual(['cybersecurity-ii']);
    expect(diff.removed.map((r) => r.key)).toEqual(['old-class']);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].fieldDiffs).toEqual([
      {
        field: 'description',
        before: 'Old bio description',
        after: 'New bio description',
        isMinor: false,
      },
    ]);

    const applied = applyCatalogDiff(
      current,
      diff,
      new Set(['cybersecurity-ii']),
      new Set(['biology']),
      new Set() // keep old-class unchecked
    );
    expect(applied.biology.description).toBe('New bio description');
    expect(applied['cybersecurity-ii']).toBeDefined();
    expect(applied['old-class']).toBeDefined();
  });

  test('buildCatalogDiff matches renamed course by primary course ID', () => {
    const current: CourseDataType = {
      '3-d-mixed-media': {
        coursename: '3-D Mixed Media',
        courseid: 'ART145',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '10-12',
        description: 'Sculpture',
        tags: ['Art'],
      },
    };
    const parsed: CourseDataType = {
      '3-d-art': {
        coursename: '3-D Art',
        courseid: 'ART145',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '10-12',
        description: 'Sculpture',
        tags: ['Art'],
      },
    };

    const diff = buildCatalogDiff(current, parsed);
    expect(diff.added).toHaveLength(0);
    expect(diff.removed).toHaveLength(0);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].previousKey).toBe('3-d-mixed-media');
    expect(diff.changed[0].key).toBe('3-d-art');
  });

  test('buildCatalogDiff ignores "None" vs omitted and flags case-only diffs as minor', () => {
    const current: CourseDataType = {
      accounting: {
        coursename: 'Accounting',
        courseid: 'BUS330',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '10-12',
        prerequisites: 'None',
        considerations: 'None',
        description: 'Debits and credits.',
        tags: ['Business'],
      },
      'academic-literacy-i': {
        coursename: 'Academic Literacy I',
        courseid: 'ENG105',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '9-12',
        prerequisites: 'approval',
        description: 'Reading skills.',
        tags: ['English'],
      },
      'advanced-algebra-1': {
        coursename: 'Advanced Algebra 1',
        courseid: 'MAT175',
        credits: '10',
        length: '2 Quarters',
        gradelevels: '9-12',
        description: 'Algebra.',
        tags: ['Math'],
      },
    };

    const parsed: CourseDataType = {
      accounting: {
        coursename: 'Accounting',
        courseid: 'BUS330',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '10-12',
        prerequisites: 'None',
        considerations: 'None',
        description: 'Debits and credits.',
        tags: ['Business'],
      },
      'academic-literacy-i': {
        coursename: 'Academic Literacy I',
        courseid: 'ENG105',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '9-12',
        prerequisites: 'Approval',
        description: 'Reading skills.',
        tags: ['English'],
      },
      'advanced-algebra-1': {
        coursename: 'Advanced Algebra 1',
        courseid: 'MAT175',
        credits: '10',
        length: '2 Quarters',
        gradelevels: '8-12',
        description: 'Algebra.',
        tags: ['Math'],
      },
    };

    const diff = buildCatalogDiff(current, parsed);
    expect(diff.unchangedCount).toBe(1); // Accounting matches PDF verbatim ("None" === "None")
    expect(diff.substantiveChangedCount).toBe(1); // Only Advanced Algebra 1
    expect(diff.minorChangedCount).toBe(1); // Academic Literacy I (case)
    expect(diff.changed[0].key).toBe('advanced-algebra-1');
    expect(diff.changed[0].isFormattingOnly).toBe(false);
    expect(diff.changed[1].key).toBe('academic-literacy-i');
    expect(diff.changed[1].isFormattingOnly).toBe(true);
  });

  test('buildCatalogDiff classifies omitted vs "None" as minor formatting change', () => {
    const current: CourseDataType = {
      accounting: {
        coursename: 'Accounting',
        courseid: 'BUS330',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '10-12',
        prerequisites: 'None',
        description: 'Debits and credits.',
        tags: ['Business'],
      },
    };
    const parsed: CourseDataType = {
      accounting: {
        coursename: 'Accounting',
        courseid: 'BUS330',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '10-12',
        description: 'Debits and credits.',
        tags: ['Business'],
      },
    };
    const diff = buildCatalogDiff(current, parsed);
    expect(diff.substantiveChangedCount).toBe(0);
    expect(diff.minorChangedCount).toBe(1);
    expect(diff.changed[0].isFormattingOnly).toBe(true);
  });

  test('computeWordDiff highlights only changed words', () => {
    const tokens = computeWordDiff(
      'sculptures, mobiles, and installations.',
      'sculptures, molies and installations.'
    );
    expect(
      tokens.some((t) => t.type === 'removed' && t.value === 'mobiles,')
    ).toBe(true);
    expect(tokens.some((t) => t.type === 'added' && t.value === 'molies')).toBe(
      true
    );
  });

  test('splitSectionsIntoChunks splits large sections into overlapping 4-page chunks', () => {
    const chunks = splitSectionsIntoChunks(
      [
        {
          name: 'English',
          startPage: 14,
          endPage: 24,
          defaultTags: ['English'],
        },
      ],
      135,
      4
    );
    expect(chunks.map((c) => [c.startPage, c.endPage])).toEqual([
      [14, 17],
      [17, 20],
      [20, 23],
      [23, 24],
    ]);
    expect(chunks.map((c) => c.name)).toEqual([
      'English (1/4)',
      'English (2/4)',
      'English (3/4)',
      'English (4/4)',
    ]);
  });

  test('mergeParsedCourse combines tags for cross-listed duplicates', () => {
    const catalog: CourseDataType = {};
    expect(
      mergeParsedCourse(catalog, 'intro-to-engineering-design', {
        coursename: 'Intro to Engineering Design',
        courseid: 'IND600',
        credits: '10',
        length: '2 Quarters',
        gradelevels: '9-12',
        description: '3D CAD',
        tags: ['Engineering'],
      })
    ).toBe('added');
    expect(
      mergeParsedCourse(catalog, 'intro-to-engineering-design', {
        coursename: 'Intro to Engineering Design',
        courseid: 'IND600',
        credits: '10',
        length: '2 Quarters',
        gradelevels: '9-12',
        description: '3D CAD and modeling',
        tags: ['PLTW', 'Kirkwood'],
      })
    ).toBe('merged');
    expect(catalog['intro-to-engineering-design'].tags).toEqual([
      'Engineering',
      'Kirkwood',
      'PLTW',
    ]);
    expect(catalog['intro-to-engineering-design'].description).toBe(
      '3D CAD and modeling'
    );
  });

  test('mergeParsedCourse lets a full course description replace a flowchart stub matched by course ID', () => {
    const catalog: CourseDataType = {};
    // Flowchart stub comes first (shorter name, missing credits/length/format/considerations)
    mergeParsedCourse(catalog, 'ap-chemistry-1and2', {
      coursename: 'AP Chemistry 1&2',
      courseid: 'SCI521 & SCI522',
      credits: '',
      length: '',
      gradelevels: '',
      prerequisites: 'Algebra & Chemistry',
      description: 'College level chemistry.',
      tags: ['Science'],
    });
    // Real page 46 entry comes second
    expect(
      mergeParsedCourse(catalog, 'advanced-placement-ap-chemistry-1-and-2', {
        coursename: 'Advanced Placement (AP) Chemistry 1 & 2',
        courseid: 'SCI521 & SCI522',
        credits: '15',
        length: '3 Quarters',
        format: 'Block',
        gradelevels: '10-12',
        prerequisites: 'Chemistry and Algebra 2',
        considerations: 'Students MUST sign up for both sections listed above.',
        description:
          'This course is designed to cover the basics of chemistry at the college level. Areas of emphasis include atomic structure, molecular bonding, thermochemistry, kinetics, and chemical equilibria.',
        tags: ['Science', 'Advanced Placement'],
      })
    ).toBe('merged');

    expect(Object.keys(catalog)).toEqual([
      'advanced-placement-ap-chemistry-1-and-2',
    ]);
    const saved = catalog['advanced-placement-ap-chemistry-1-and-2'];
    expect(saved.credits).toBe('15');
    expect(saved.length).toBe('3 Quarters');
    expect(saved.format).toBe('Block');
    expect(saved.prerequisites).toBe('Chemistry and Algebra 2');
    expect(saved.considerations).toContain('MUST sign up');
    expect(saved.tags).toEqual(['Advanced Placement', 'Science']);
  });

  test('normalizeParsedCourse rejects flowchart stubs with no credits, length, or description', () => {
    expect(
      normalizeParsedCourse({
        coursename: 'AP Chemistry 1&2',
        courseid: 'SCI521 & SCI522',
        credits: '',
        length: '',
        description: 'PR: Algebra & Chemistry',
      })
    ).toBeNull();
  });

  test('mergeParsedCourse does not collide courses that share a 6-char ID prefix', () => {
    const catalog: CourseDataType = {};
    const add = (key: string, coursename: string, courseid: string) =>
      mergeParsedCourse(catalog, key, {
        coursename,
        courseid,
        credits: '10',
        length: '2 Quarters',
        gradelevels: '10-12',
        description: `${coursename} full course description.`,
      });

    expect(add('chemistry', 'Chemistry', 'SCI320')).toBe('added');
    expect(add('advanced-chemistry', 'Advanced Chemistry', 'SCI320A')).toBe(
      'added'
    );
    expect(add('chamber-singers', 'Chamber Singers', 'MUS210A')).toBe('added');
    expect(add('concert-chorale', 'Concert Chorale', 'MUS210B')).toBe('added');
    expect(add('bella-voce', 'Bella Voce', 'MUS210D')).toBe('added');
    expect(add('cantemus', 'Cantemus', 'MUS210E')).toBe('added');
    expect(add('linn-mar-singers', 'Linn-Mar Singers', 'MUS210AA')).toBe(
      'added'
    );
    expect(add('concert-orchestra', 'Concert Orchestra', 'MUS230-1')).toBe(
      'added'
    );
    expect(add('sinfonietta', 'Sinfonietta', 'MUS230-2')).toBe('added');
    expect(add('geometry', 'Geometry', 'MAT220')).toBe('added');
    expect(
      add(
        'geometry-priority-standards',
        'Geometry Priority Standards',
        'MAT220PS'
      )
    ).toBe('added');

    expect(Object.keys(catalog)).toHaveLength(11);
  });

  test('mergeParsedCourse handles multi-ID ordering, non-standard prefixes, and TBD safely', () => {
    const catalog: CourseDataType = {};
    mergeParsedCourse(catalog, 'ap-bio-1-and-2', {
      coursename: 'AP Biology 1 & 2',
      courseid: 'SCI511 & SCI512',
      credits: '15',
      length: '3 Quarters',
      gradelevels: '10-12',
      description: 'College level biology.',
      tags: ['Science'],
    });
    expect(
      mergeParsedCourse(catalog, 'advanced-placement-biology', {
        coursename: 'Advanced Placement Biology',
        courseid: 'SCI512, SCI511',
        credits: '15',
        length: '3 Quarters',
        gradelevels: '10-12',
        description: 'College level biology with lab.',
        tags: ['Advanced Placement'],
      })
    ).toBe('merged');
    expect(Object.keys(catalog)).toHaveLength(1);

    // Two distinct TBD courses must never collide
    expect(
      mergeParsedCourse(catalog, 'new-course-a', {
        coursename: 'New Course A',
        courseid: 'TBD',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '9-12',
        description: 'First brand new course.',
      })
    ).toBe('added');
    expect(
      mergeParsedCourse(catalog, 'new-course-b', {
        coursename: 'New Course B',
        courseid: 'TBD',
        credits: '5',
        length: '1 Quarter',
        gradelevels: '9-12',
        description: 'Second brand new course.',
      })
    ).toBe('added');
    expect(Object.keys(catalog)).toHaveLength(3);
  });

  test('mergeParsedCourse keeps unrelated courses separate when PDF reuses a course ID typo (BUS440)', () => {
    const catalog: CourseDataType = {};
    expect(
      mergeParsedCourse(catalog, 'work-based-internship-career-immersion', {
        coursename: 'Work-Based Internship Career Immersion',
        courseid: 'BUS440',
        credits: '20',
        length: '2 Semesters',
        gradelevels: '12',
        description:
          'Work-Based Internship will provide substantial, meaningful career-related work experience.',
        tags: ['Business'],
      })
    ).toBe('added');

    expect(
      mergeParsedCourse(catalog, 'prostart-internship', {
        coursename: 'ProStart Internship',
        courseid: 'BUS440',
        credits: '20',
        length: '1 Semester',
        gradelevels: '10-12',
        description:
          'Should be taken between ProStart One and ProStart Two. Must be taken if interested in Kirkwood Community College credit. Students must have a minimum of 400 hours of paid work experience.',
        tags: ['Family Consumer Sciences', 'Kirkwood'],
      })
    ).toBe('added');

    expect(Object.keys(catalog)).toEqual([
      'work-based-internship-career-immersion',
      'prostart-internship',
    ]);
  });
});
