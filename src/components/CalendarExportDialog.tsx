import {
  BELL_SCHEDULE_YEAR,
  GRADE_LABELS,
  GRADE_YEARS,
  GradeYear,
  PlannedCourse,
  SchoolCalendar,
} from '../types';
import { CloseIcon } from './Icons';
import { FC, FormEvent, memo, useEffect, useRef, useState } from 'react';

interface CalendarExportDialogProps {
  items: PlannedCourse[];
  /** At least one. */
  calendars: SchoolCalendar[];
  defaultGrade: GradeYear;
  /** When set (single-year view), hides the Grade selector and exports this grade. */
  lockedGrade?: GradeYear;
  defaultSchoolYear?: string;
  onExport: (grade: GradeYear, calendar: SchoolCalendar) => void;
  onCancel: () => void;
}

const CalendarExportDialogComponent: FC<CalendarExportDialogProps> = ({
  items,
  calendars,
  defaultGrade,
  lockedGrade,
  defaultSchoolYear,
  onExport,
  onCancel,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const hasCourses = (grade: GradeYear) => items.some((i) => i.grade === grade);
  const [grade, setGrade] = useState<GradeYear>(
    () =>
      lockedGrade ??
      (hasCourses(defaultGrade)
        ? defaultGrade
        : GRADE_YEARS.find(hasCourses) ?? defaultGrade)
  );
  const [calendar, setCalendar] = useState<SchoolCalendar>(
    () =>
      calendars.find((c) => c.schoolYear === defaultSchoolYear) ??
      calendars[calendars.length - 1]
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onExport(lockedGrade ?? grade, calendar);
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog modal-dialog--sm"
      aria-labelledby="calendar-export-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onCancel();
      }}
    >
      <div className="modal-card">
        <div className="modal-head">
          <h2 id="calendar-export-title" className="modal-title">
            {lockedGrade
              ? `Export ${GRADE_LABELS[lockedGrade]} to calendar`
              : 'Export to calendar'}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onCancel}
            aria-label="Close calendar export dialog"
          >
            <CloseIcon />
          </button>
        </div>

        <form
          className="modal-form calendar-export-form"
          onSubmit={handleSubmit}
        >
          {lockedGrade === undefined && (
            <label className="field">
              <span className="field-label">Grade</span>
              <select
                className="field-input"
                value={grade}
                onChange={(e) => setGrade(Number(e.target.value) as GradeYear)}
              >
                {GRADE_YEARS.map((g) => (
                  <option key={g} value={g} disabled={!hasCourses(g)}>
                    {GRADE_LABELS[g]}
                    {hasCourses(g) ? '' : ' (no courses)'}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="field">
            <span className="field-label">School year</span>
            <select
              className="field-input"
              value={calendar.schoolYear}
              onChange={(e) => {
                const next = calendars.find(
                  (c) => c.schoolYear === e.target.value
                );
                if (next) setCalendar(next);
              }}
            >
              {calendars.map((c) => (
                <option key={c.schoolYear} value={c.schoolYear}>
                  {c.schoolYear}
                </option>
              ))}
            </select>
          </label>

          <p className="field-hint">
            Skips days off. Class times come from the {BELL_SCHEDULE_YEAR} bell
            schedule and may change.
          </p>

          <div className="modal-foot">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={onCancel}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn--primary">
              Download .ics
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
};

export const CalendarExportDialog = memo(CalendarExportDialogComponent);
