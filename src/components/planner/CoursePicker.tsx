import { TagDefinition } from '../../data';
import { GRADE_YEARS, GradeYear } from '../../types';
import { IndexedCourse, scoreCourseSearch } from '../../utils';
import { CourseTarget, filterByTarget } from '../../utils/gradProgress';
import { PlusIcon, SearchIcon } from '../Icons';
import { FC, memo, useMemo, useState } from 'react';

const TARGET_OPTION = 'target';

interface CoursePickerProps {
  entries: IndexedCourse[];
  tags: readonly TagDefinition[];
  plannedKeys: ReadonlySet<string>;
  /** Limits the list to courses that meet a requirement. */
  target: CourseTarget | null;
  onClearTarget: () => void;
  grade: GradeYear;
  /** Where the next course goes, such as "Q1, P3". Empty for the first open slot. */
  slotLabel: string;
  canChangeGrade: boolean;
  onChangeGrade: (grade: GradeYear) => void;
  onAdd: (entry: IndexedCourse) => void;
}

const CoursePickerComponent: FC<CoursePickerProps> = ({
  entries,
  tags,
  plannedKeys,
  target,
  onClearTarget,
  grade,
  slotLabel,
  canChangeGrade,
  onChangeGrade,
  onAdd,
}) => {
  const [query, setQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');

  const filteredEntries = useMemo(() => {
    const q = query.trim();
    const pool = target
      ? filterByTarget(entries, target)
      : deptFilter === 'all'
      ? entries
      : entries.filter((e) => e.tagSet.has(deptFilter));

    if (!q) return pool;

    const scored: Array<{ entry: IndexedCourse; score: number }> = [];
    for (const entry of pool) {
      const score = scoreCourseSearch(entry.searchDoc, q);
      if (score > 0) scored.push({ entry, score });
    }
    return scored
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.entry.course.coursename.localeCompare(b.entry.course.coursename)
      )
      .map((s) => s.entry);
  }, [deptFilter, entries, query, target]);

  return (
    <>
      <div className="planner-sidebar-head">
        <div className="planner-search-wrap">
          <SearchIcon className="planner-search-icon" />
          <input
            type="search"
            className="planner-search-input"
            placeholder="Search classes to add…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search classes to add to plan"
          />
        </div>

        <select
          className="field-input planner-dept-select"
          value={target ? TARGET_OPTION : deptFilter}
          onChange={(e) => {
            if (e.target.value === TARGET_OPTION) return;
            onClearTarget();
            setDeptFilter(e.target.value);
          }}
          aria-label="Filter courses"
        >
          {target && (
            <option value={TARGET_OPTION}>Meets: {target.label}</option>
          )}
          <option value="all">All departments</option>
          {tags.map((t) => (
            <option key={t.id} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <div className="planner-add-target">
          <span className="field-hint">
            Adding to{' '}
            <strong>
              Grade {grade}
              {slotLabel && `, ${slotLabel}`}
            </strong>
          </span>
          {canChangeGrade && (
            <div
              className="planner-target-pills"
              role="group"
              aria-label="Target grade for adding courses"
            >
              {GRADE_YEARS.map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`planner-mini-pill ${
                    grade === g ? 'is-active' : ''
                  }`}
                  onClick={() => onChangeGrade(g)}
                >
                  {g}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <ul className="planner-picker-list">
        {filteredEntries.length === 0 ? (
          <li className="diff-empty">No matching courses.</li>
        ) : (
          filteredEntries.map((entry) => (
            <li key={entry.key} className="planner-picker-item">
              <div className="planner-picker-info">
                <span className="planner-picker-id">
                  {entry.course.courseid}
                  {plannedKeys.has(entry.key) && (
                    <span className="planner-in-plan">In plan</span>
                  )}
                </span>
                <strong className="planner-picker-name">
                  {entry.course.coursename}
                </strong>
                <span className="field-hint">
                  {entry.course.credits} cr · {entry.course.length}
                  {entry.course.format ? ` · ${entry.course.format}` : ''}
                </span>
              </div>
              <button
                type="button"
                className="planner-add-btn"
                onClick={() => onAdd(entry)}
                aria-label={`Add ${entry.course.coursename} to Grade ${grade}`}
              >
                <PlusIcon />
                <span>Add</span>
              </button>
            </li>
          ))
        )}
      </ul>
    </>
  );
};

export const CoursePicker = memo(CoursePickerComponent);
