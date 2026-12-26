import { CourseEntry, CourseType } from '../types';
import { extractCourseIds, isEmptyFieldValue } from '../utils';
import { CheckIcon, ChevronDownIcon, EditIcon, LinkIcon } from './Icons';
import {
  FC,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

interface CourseProps {
  courseKey: string;
  course: CourseType;
  authLevel: number;
  jumpId: string;
  idToEntry: Map<string, CourseEntry>;
  onEditCourse: (entry: CourseEntry) => void;
  onHighlightCourse?: (id: string) => void;
  onNotify: (message: string, isError?: boolean) => void;
  isNested?: boolean;
  isHighlighted?: boolean;
}

const CourseComponent: FC<CourseProps> = ({
  courseKey,
  course,
  authLevel,
  jumpId,
  idToEntry,
  onEditCourse,
  onHighlightCourse,
  onNotify,
  isNested = false,
  isHighlighted = false,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const allCourseIds = useMemo(
    () => extractCourseIds(course.courseid),
    [course.courseid]
  );

  const nestedEntries = useMemo(() => {
    if (isNested || !course.courses) return [];
    const ids = extractCourseIds(course.courses);
    const seen = new Set<string>([courseKey]);
    const results: Array<{ id: string; entry: CourseEntry }> = [];
    for (const id of ids) {
      const entry = idToEntry.get(id);
      if (entry && !seen.has(entry.key)) {
        seen.add(entry.key);
        results.push({ id, entry });
      }
    }
    return results;
  }, [course.courses, courseKey, idToEntry, isNested]);

  const handleCopyLink = useCallback(() => {
    const hash = `#${encodeURIComponent(jumpId)}`;
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    window.history.replaceState(null, '', hash);
    onHighlightCourse?.(jumpId);

    const onSuccess = () => {
      setCopied(true);
      onNotify(`Copied link to ${course.coursename}`);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 1800);
    };

    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(onSuccess)
        .catch(() => onNotify('Could not copy link', true));
    } else {
      onNotify('Link updated in address bar');
    }
  }, [course.coursename, jumpId, onHighlightCourse, onNotify]);

  const handleEditClick = useCallback(() => {
    onEditCourse({ key: courseKey, course });
  }, [course, courseKey, onEditCourse]);

  const prerequisites = !isEmptyFieldValue(course.prerequisites)
    ? course.prerequisites
    : undefined;
  const corequisite = !isEmptyFieldValue(course.corequisite)
    ? course.corequisite
    : undefined;
  const subsequent = !isEmptyFieldValue(course.subsequent)
    ? course.subsequent
    : undefined;
  const fees = !isEmptyFieldValue(course.fees) ? course.fees : undefined;
  const considerations = !isEmptyFieldValue(course.considerations)
    ? course.considerations
    : undefined;

  const isVenture = course.coursename.includes('Venture');
  const cardClass = [
    'course-card',
    isVenture ? 'course-card--venture' : '',
    isNested ? 'course-card--nested' : '',
    isHighlighted ? 'course-card--highlighted' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article
      className={cardClass}
      id={isNested ? undefined : jumpId}
      data-course-ids={isNested ? undefined : allCourseIds.join(' ')}
    >
      <span className="course-id-badge" title={course.courseid}>
        {course.courseid}
      </span>

      <div className="course-card-header">
        <h2 className="course-card-title">{course.coursename}</h2>

        <div className="course-card-tools">
          {authLevel === 5 && (
            <button
              type="button"
              className="card-icon-btn"
              onClick={handleEditClick}
              aria-label={`Edit ${course.coursename}`}
              title="Edit course"
            >
              <EditIcon />
            </button>
          )}
          <button
            type="button"
            className={`card-icon-btn ${copied ? 'is-copied' : ''}`}
            onClick={handleCopyLink}
            aria-label={
              copied
                ? `Copied link to ${course.coursename}`
                : `Copy link to ${course.coursename}`
            }
            title={copied ? 'Link copied!' : 'Copy direct link'}
          >
            {copied ? <CheckIcon /> : <LinkIcon />}
          </button>
        </div>
      </div>

      {course.tags && course.tags.length > 0 && (
        <ul className="course-card-tags" aria-label="Departments">
          {course.tags.map((tag) => (
            <li key={tag} className="course-card-tag">
              {tag}
            </li>
          ))}
        </ul>
      )}

      <dl className="course-meta">
        <div className="course-meta-cell">
          <dt>Credits</dt>
          <dd>{course.credits}</dd>
        </div>
        <div className="course-meta-cell">
          <dt>Length</dt>
          <dd>{course.length}</dd>
        </div>
        <div className="course-meta-cell">
          <dt>Grades</dt>
          <dd>{course.gradelevels}</dd>
        </div>
        {course.format && (
          <div className="course-meta-cell">
            <dt>Format</dt>
            <dd>{course.format}</dd>
          </div>
        )}
        {course.grading && (
          <div className="course-meta-cell">
            <dt>Grading</dt>
            <dd>{course.grading}</dd>
          </div>
        )}
      </dl>

      {(prerequisites ||
        fees ||
        corequisite ||
        subsequent ||
        considerations) && (
        <dl className="course-details">
          {prerequisites && (
            <div className="course-detail-row">
              <dt>Prerequisites</dt>
              <dd>{prerequisites}</dd>
            </div>
          )}
          {corequisite && (
            <div className="course-detail-row">
              <dt>Corequisites</dt>
              <dd>{corequisite}</dd>
            </div>
          )}
          {subsequent && (
            <div className="course-detail-row">
              <dt>Subsequent</dt>
              <dd>{subsequent}</dd>
            </div>
          )}
          {fees && (
            <div className="course-detail-row">
              <dt>Fees</dt>
              <dd>{fees}</dd>
            </div>
          )}
          {considerations && (
            <div className="course-detail-row">
              <dt>Considerations</dt>
              <dd>{considerations}</dd>
            </div>
          )}
        </dl>
      )}

      {course.courses && (
        <div className="course-bundled">
          <p className="course-bundled-text">
            <strong>Included courses: </strong>
            {course.courses}
          </p>
          {nestedEntries.length > 0 && (
            <div className="course-nested-list">
              {nestedEntries.map(({ id, entry }) => (
                <Course
                  key={`${courseKey}-${entry.key}`}
                  courseKey={entry.key}
                  course={entry.course}
                  authLevel={authLevel}
                  jumpId={id}
                  idToEntry={idToEntry}
                  onEditCourse={onEditCourse}
                  onHighlightCourse={onHighlightCourse}
                  onNotify={onNotify}
                  isNested
                />
              ))}
            </div>
          )}
        </div>
      )}

      <div className="course-desc-block">
        <button
          type="button"
          className={`desc-toggle ${isExpanded ? 'is-open' : ''}`}
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
        >
          <span>{isExpanded ? 'See Less' : 'See More'}</span>
          <ChevronDownIcon className="desc-toggle-chevron" />
        </button>

        <div className={`accordion ${isExpanded ? 'is-open' : ''}`}>
          <div className="accordion-inner">
            <p className="course-desc-text">{course.description}</p>
          </div>
        </div>
      </div>
    </article>
  );
};

export const Course = memo(CourseComponent);
