export {
  buildCourseIndex,
  COURSE_ID_REGEX,
  COURSE_ID_REGEX_SINGLE,
  distributeIntoColumns,
  estimateCourseHeight,
  EXACT_COURSE_ID_REGEX,
  extractCourseIds,
  extractExactCourseIds,
  getColumnCountForWidth,
  isEmptyFieldValue,
  normalizeCourseIdForMatch,
  normalizeQuery,
  scrollToCourseHash,
} from './courseUtils';
export type { IndexedCourse } from './courseUtils';
export { buildSearchDocument, scoreCourseSearch } from './searchCourses';
export type { SearchDocument } from './searchCourses';
export { scrollToTop } from './scrollToTop';
