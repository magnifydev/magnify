/**
 * Linn-Mar High School graduation requirements.
 *
 * Main source, 2026-27 Program of Studies (board exhibit 701.1), "Graduation
 * Requirements" plus the English, Math, Science, Social Studies and
 * Fitness/Health pages:
 * https://policy.linnmar.k12.ia.us/sites/policy.linnmar.k12.ia.us/files/exhibit_701.1_progofstudies-final.pdf
 *
 * Board policy 605.3 (revised 9/25) states the same credit totals and the
 * civics test:
 * https://policy.linnmar.k12.ia.us/policy/6053-graduation-requirements
 *
 * Where a rule is unclear, the strict reading is used and noted in a comment.
 * Students can mark a requirement as done by hand.
 */
export type RequirementGroupId =
  | 'english'
  | 'math'
  | 'science'
  | 'social'
  | 'finance'
  | 'fitness'
  | 'electives'
  | 'other';

export type CreditGroupId = Exclude<RequirementGroupId, 'other'>;

/** Planned credits needed from any of these course IDs. */
export interface CoursePart {
  ids: readonly string[];
  credits: number;
}

export interface RequirementRule {
  id: string;
  label: string;
  /** Met when every part of any one option is planned. */
  options: ReadonlyArray<readonly CoursePart[]>;
  /** Only count courses planned in this grade. */
  grade?: 9 | 10 | 11 | 12;
  note?: string;
  /** Marking this done also removes its group's credits, as for an approved waiver. */
  waivesCredits?: boolean;
}

export interface RequirementGroup {
  id: RequirementGroupId;
  label: string;
  shortLabel: string;
  credits: number;
  rules: readonly RequirementRule[];
}

export const TOTAL_CREDITS = 250;

/** First class under the biology, chemistry and physics rule. */
const NEW_SCIENCE_CLASS = 2030;

const one = (credits: number, ...ids: string[]): readonly CoursePart[] => [
  { ids, credits },
];

/** Venture strands that include ENG120 Rhetoric, which is worth 5 English credits. */
const RHETORIC_STRANDS = [
  'BUS701',
  'BUS702',
  'ENG702',
  'HPE702',
  'SCI701',
  'SCI702',
  'SOC701',
  'SOC702',
];

const FITNESS_11_12 = [
  'HPE120',
  'HPE305',
  'HPE320',
  'HPE321',
  'HPE322',
  'HPE323',
  'HPE412',
  'HPE414',
  'HPE415',
  'HPE416',
  'HPE418',
];

const LIFE_SCIENCE: RequirementRule = {
  id: 'science-life',
  label: 'Biology',
  options: [one(10, 'SCI210', 'SCI220'), one(20, 'SCI702')],
};

const SCIENCE_FROM_2030: readonly RequirementRule[] = [
  LIFE_SCIENCE,
  {
    id: 'science-chemistry',
    label: 'Chemistry',
    options: [one(10, 'SCI310', 'SCI320')],
  },
  {
    id: 'science-physics',
    label: 'Physics',
    options: [one(10, 'SCI350', 'SCI365')],
  },
];

// One course can meet two of these disciplines. Its credits still count once.
const SCIENCE_BEFORE_2030: readonly RequirementRule[] = [
  {
    ...LIFE_SCIENCE,
    options: [...LIFE_SCIENCE.options, one(15, 'SCI511', 'SCI512')],
  },
  {
    id: 'science-earth',
    label: 'Earth science',
    options: [
      one(10, 'SCI125', 'SCI340'),
      one(15, 'SCI541', 'SCI542'),
      one(20, 'SCI701'),
    ],
  },
  {
    id: 'science-chemistry',
    label: 'Chemistry',
    options: [one(10, 'SCI310', 'SCI320', 'SCI360')],
  },
  {
    id: 'science-physics',
    label: 'Physics',
    options: [
      one(10, 'SCI340', 'SCI350', 'SCI360', 'SCI365'),
      one(10, 'SCI531', 'SCI532', 'SCI533', 'SCI534', 'SCI535'),
    ],
  },
];

export const getRequirementGroups = (
  gradYear: number
): readonly RequirementGroup[] => [
  {
    id: 'english',
    label: 'English',
    shortLabel: 'English',
    credits: 40,
    rules: [
      {
        id: 'english-1',
        label: 'English I',
        options: [one(10, 'ENG110', 'ENG130')],
      },
      {
        id: 'english-2',
        label: 'English II',
        options: [one(10, 'ENG210', 'ENG215')],
        note: 'You may skip this with 90% or higher in Advanced English I.',
      },
      {
        id: 'english-3',
        label: 'English III',
        options: [one(10, 'ENG315', 'ENG325')],
      },
      {
        id: 'english-speech',
        label: 'Public speaking',
        options: [
          one(5, 'ENG120', 'ENG310', 'ENG370', 'ENG390'),
          one(20, ...RHETORIC_STRANDS),
        ],
        note: 'Venture Rhetoric counts with a grade of 90% or higher.',
      },
    ],
  },
  {
    id: 'math',
    label: 'Math',
    shortLabel: 'Math',
    credits: 30,
    rules: [
      {
        id: 'math-algebra',
        label: 'Algebra 1',
        // Compass lists its MAT150 and MAT155 sections at 5 credits
        options: [
          one(10, 'MAT170', 'MAT175'),
          [
            { ids: ['MAT150'], credits: 5 },
            { ids: ['MAT155'], credits: 5 },
          ],
        ],
        note: 'Algebra 1A and 1B together also count.',
      },
    ],
  },
  {
    id: 'science',
    label: 'Science',
    shortLabel: 'Science',
    credits: 30,
    rules:
      gradYear >= NEW_SCIENCE_CLASS ? SCIENCE_FROM_2030 : SCIENCE_BEFORE_2030,
  },
  {
    id: 'social',
    label: 'Social studies',
    shortLabel: 'Social',
    credits: 30,
    rules: [
      {
        id: 'social-us',
        label: 'US History',
        options: [one(10, 'SOC110', 'SOC130'), one(15, 'SOC521', 'SOC522')],
      },
      {
        id: 'social-world',
        label: 'World History',
        options: [one(10, 'SOC270'), one(15, 'SOC541', 'SOC542')],
      },
      {
        id: 'social-government',
        label: 'Government',
        options: [one(5, 'SOC400'), one(10, 'SOC500'), one(20, 'SOC701')],
      },
      {
        // The counseling site also lists AP Psychology. The Program of
        // Studies does not, so it isn't counted here.
        id: 'social-behavioral',
        label: 'Psychology or Sociology',
        options: [one(5, 'SOC330', 'SOC340'), one(20, 'SOC702')],
      },
    ],
  },
  {
    id: 'finance',
    label: 'Personal finance',
    shortLabel: 'Finance',
    credits: 5,
    rules: [
      {
        id: 'finance-course',
        label: 'Personal Finance',
        options: [one(5, 'BUS110')],
        note: 'An approved online course also counts.',
        waivesCredits: true,
      },
    ],
  },
  {
    id: 'fitness',
    label: 'Health and fitness',
    shortLabel: 'Fitness',
    credits: 20,
    rules: [
      { id: 'fitness-health', label: 'Health I', options: [one(5, 'HPE250')] },
      {
        id: 'fitness-9',
        label: '9th grade fitness',
        options: [one(5, 'HPE110'), one(2.5, 'HPE120')],
        grade: 9,
      },
      {
        id: 'fitness-10',
        label: '10th grade fitness',
        options: [one(5, 'HPE110'), one(2.5, 'HPE120')],
        grade: 10,
      },
      {
        id: 'fitness-11',
        label: '11th grade fitness',
        options: [one(2.5, ...FITNESS_11_12)],
        grade: 11,
      },
      {
        id: 'fitness-12',
        label: '12th grade fitness',
        options: [one(2.5, ...FITNESS_11_12)],
        grade: 12,
      },
    ],
  },
  {
    // 250 total credits less the 155 required above
    id: 'electives',
    label: 'Electives',
    shortLabel: 'Electives',
    credits: 95,
    rules: [],
  },
  {
    id: 'other',
    label: 'Other requirements',
    shortLabel: 'Other',
    credits: 0,
    rules: [
      {
        id: 'other-civics',
        label: 'Iowa civics exam',
        options: [],
        note: 'Pass with 60% or higher.',
      },
      {
        // CPR units are part of these fitness courses
        id: 'other-cpr',
        label: 'CPR',
        options: [one(2.5, ...FITNESS_11_12.filter((id) => id !== 'HPE120'))],
        note: 'Included in 11th and 12th grade fitness.',
      },
    ],
  },
];

/**
 * How a full strand's credits divide between groups. Unlisted courses put all
 * their credits in one group. The Program of Studies gives ENG702 as both 5
 * and 10 Creative Writing credits, so it uses the 5-credit course value.
 */
export const CREDIT_SPLITS: Readonly<
  Record<string, Partial<Record<CreditGroupId, number>>>
> = {
  BUS701: { english: 5, electives: 15 },
  BUS702: { english: 5, electives: 15 },
  ENG702: { english: 10, electives: 10 },
  HPE702: { english: 5, electives: 15 },
  SCI701: { science: 10, english: 5, electives: 5 },
  SCI702: { science: 10, english: 5, electives: 5 },
  SOC701: { social: 10, english: 5, electives: 5 },
  SOC702: { social: 10, english: 5, electives: 5 },
};
