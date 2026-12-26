export interface TagDefinition {
  id: string;
  label: string;
  value: string;
}

export const TAGS: readonly TagDefinition[] = [
  { id: 'ADP', label: 'Advanced Placement', value: 'Advanced Placement' },
  { id: 'ENG', label: 'English', value: 'English' },
  { id: 'FOR', label: 'Foreign Language', value: 'Foreign Language' },
  { id: 'MAT', label: 'Math', value: 'Math' },
  { id: 'SCI', label: 'Science', value: 'Science' },
  { id: 'SOC', label: 'Social Studies', value: 'Social Studies' },
  { id: 'ART', label: 'Art', value: 'Art' },
  { id: 'MUS', label: 'Music', value: 'Music' },
  { id: 'HPE', label: 'Health/PE', value: 'Health/PE' },
  { id: 'AGR', label: 'Agriculture', value: 'Agriculture' },
  { id: 'BUS', label: 'Business', value: 'Business' },
  { id: 'CSC', label: 'Computer Science', value: 'Computer Science' },
  { id: 'IND', label: 'Engineering', value: 'Engineering' },
  { id: 'FAM', label: 'FCS', value: 'Family Consumer Sciences' },
  { id: 'TAG', label: 'TAG', value: 'Talented and Gifted' },
  { id: 'VEN', label: 'Venture', value: 'Venture' },
  { id: 'PLTW', label: 'PLTW', value: 'PLTW' },
  { id: 'KCC', label: 'Kirkwood', value: 'Kirkwood' },
];

export const TAG_ID_TO_VALUE: Readonly<Record<string, string>> =
  Object.fromEntries(TAGS.map((tag) => [tag.id, tag.value]));
