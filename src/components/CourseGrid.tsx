import { CourseEntry } from '../types';
import {
  distributeIntoColumns,
  extractCourseIds,
  extractExactCourseIds,
  IndexedCourse,
} from '../utils';
import { ClearFilter } from './ClearFilter';
import { Course } from './Course';
import { FC, memo, useMemo } from 'react';

interface CourseGridProps {
  items: IndexedCourse[];
  numColumns: number;
  authLevel: number;
  idToEntry: Map<string, CourseEntry>;
  highlightedId: string | null;
  onEditCourse: (entry: CourseEntry) => void;
  onHighlightCourse: (id: string) => void;
  onNotify: (message: string, isError?: boolean) => void;
  onClearFilters: () => void;
}

const CourseGridComponent: FC<CourseGridProps> = ({
  items,
  numColumns,
  authLevel,
  idToEntry,
  highlightedId,
  onEditCourse,
  onHighlightCourse,
  onNotify,
  onClearFilters,
}) => {
  const columns = useMemo(
    () => distributeIntoColumns(items, numColumns),
    [items, numColumns]
  );

  if (items.length === 0) {
    return (
      <section className="catalog-empty" aria-live="polite">
        <ClearFilter onClearFilters={onClearFilters} />
      </section>
    );
  }

  return (
    <section className="catalog-grid" aria-label="Course catalog">
      {columns.map((columnItems, colIndex) => (
        <div key={colIndex} className="catalog-column">
          {columnItems.map(({ key, course, primaryId }) => (
            <Course
              key={key}
              courseKey={key}
              course={course}
              authLevel={authLevel}
              jumpId={primaryId}
              idToEntry={idToEntry}
              isHighlighted={
                highlightedId !== null &&
                (highlightedId === primaryId ||
                  extractCourseIds(course.courseid).includes(highlightedId) ||
                  extractExactCourseIds(course.courseid).includes(
                    highlightedId
                  ))
              }
              onEditCourse={onEditCourse}
              onHighlightCourse={onHighlightCourse}
              onNotify={onNotify}
            />
          ))}
        </div>
      ))}
    </section>
  );
};

export const CourseGrid = memo(CourseGridComponent);
