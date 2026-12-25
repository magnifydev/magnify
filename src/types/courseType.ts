export interface CourseType {
  considerations?: string;
  corequisite?: string;
  courseid: string;
  coursename: string;
  courses?: string;
  credits: string;
  description: string;
  fees?: string;
  format?: string;
  gradelevels: string;
  grading?: string;
  length: string;
  prerequisites?: string;
  subsequent?: string;
  tags?: string[];
}

export interface CourseEntry {
  key: string;
  course: CourseType;
}
