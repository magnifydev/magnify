import { parseCalendarPdf } from '../services/calendarPdfParser';
import { SchoolCalendar } from '../types';
import {
  findCalendarProblems,
  getSchoolDays,
  normalizeSchoolCalendar,
} from '../utils/schoolSchedule';
import { ConfirmDialog } from './ConfirmDialog';
import { CloseIcon } from './Icons';
import { ChangeEvent, FC, FormEvent, useEffect, useRef, useState } from 'react';

interface CalendarSettingsProps {
  calendars: SchoolCalendar[];
  onSave: (calendar: SchoolCalendar) => Promise<void>;
  onDelete?: (schoolYear: string) => Promise<void>;
  onNotify: (message: string, isError?: boolean) => void;
}

interface ReviewDialogProps {
  parsed: SchoolCalendar;
  onSave: (calendar: SchoolCalendar) => Promise<void>;
  onCancel: () => void;
}

const fromLines = (text: string) => text.split(/[\s,]+/).filter(Boolean);

const CalendarReviewDialog: FC<ReviewDialogProps> = ({
  parsed,
  onSave,
  onCancel,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [calendar, setCalendar] = useState(parsed);
  const [daysOff, setDaysOff] = useState(parsed.noSchool.join('\n'));
  const [earlyDays, setEarlyDays] = useState(parsed.earlyDismissals.join('\n'));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);

  const problems = findCalendarProblems(calendar);

  const update = (change: Partial<SchoolCalendar>) =>
    setCalendar((prev) => normalizeSchoolCalendar({ ...prev, ...change }));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (problems.length > 0) return;
    setIsSaving(true);
    try {
      await onSave(calendar);
    } finally {
      setIsSaving(false);
    }
  };

  const renderStatus = () => {
    if (problems.length > 0) {
      return (
        <div className="form-alert form-alert--error" role="alert">
          <span>{problems.join(' ')}</span>
        </div>
      );
    }
    const counted = getSchoolDays(calendar, 9, 1, 4).length;
    const printed = calendar.studentDays;
    if (counted === printed) {
      return (
        <p className="field-hint">
          These dates give {counted} student days, the same as the PDF.
        </p>
      );
    }
    return (
      <div className="form-alert form-alert--warn" role="status">
        <span>
          These dates give {counted} student days.{' '}
          {printed
            ? `The PDF says ${printed}. A date is probably wrong.`
            : 'The PDF total was not found. Check each date.'}
        </span>
      </div>
    );
  };

  const renderDate = (
    label: string,
    value: string,
    onChange: (value: string) => void
  ) => (
    <label key={label} className="field">
      <span className="field-label">{label}</span>
      <input
        type="date"
        className="field-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      />
    </label>
  );

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog"
      aria-labelledby="calendar-review-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!isSaving) onCancel();
      }}
    >
      <div className="modal-card calendar-review">
        <div className="modal-head">
          <h2 id="calendar-review-title" className="modal-title">
            Review school calendar
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onCancel}
            disabled={isSaving}
            aria-label="Close review"
          >
            <CloseIcon />
          </button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit}>
          <p className="field-hint">
            AI read this from the PDF. Compare it with the PDF before saving.
          </p>
          <label className="field">
            <span className="field-label">School year</span>
            <input
              type="text"
              className="field-input"
              value={calendar.schoolYear}
              onChange={(e) => update({ schoolYear: e.target.value })}
              required
            />
          </label>

          <div className="calendar-review-grid">
            {renderDate('First day, 9th', calendar.firstDay.freshman, (d) =>
              update({ firstDay: { ...calendar.firstDay, freshman: d } })
            )}
            {renderDate(
              'First day, 10th-12th',
              calendar.firstDay.upperclass,
              (d) =>
                update({ firstDay: { ...calendar.firstDay, upperclass: d } })
            )}
            {calendar.quarterEnds.map((date, i) =>
              renderDate(`Q${i + 1} ends`, date, (value) =>
                update({
                  quarterEnds: calendar.quarterEnds.map((d, j) =>
                    j === i ? value : d
                  ) as SchoolCalendar['quarterEnds'],
                })
              )
            )}
            <label className="field">
              <span className="field-label">Days off</span>
              <textarea
                aria-label="Days off"
                className="field-input field-textarea calendar-review-dates"
                value={daysOff}
                onChange={(e) => {
                  setDaysOff(e.target.value);
                  update({ noSchool: fromLines(e.target.value) });
                }}
              />
              <span className="field-hint">
                One YYYY-MM-DD per line. Weekend dates are ignored.
              </span>
            </label>
            <label className="field">
              <span className="field-label">Early dismissals</span>
              <textarea
                className="field-input field-textarea calendar-review-dates"
                value={earlyDays}
                onChange={(e) => {
                  setEarlyDays(e.target.value);
                  update({ earlyDismissals: fromLines(e.target.value) });
                }}
              />
            </label>
          </div>

          <div className="calendar-review-status">{renderStatus()}</div>

          <div className="modal-foot">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={onCancel}
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn--primary"
              disabled={isSaving || problems.length > 0}
            >
              {isSaving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
};

/** Imports the district calendar PDFs that the planner's .ics export needs. */
export const CalendarSettings: FC<CalendarSettingsProps> = ({
  calendars,
  onSave,
  onDelete,
  onNotify,
}) => {
  const [isReading, setIsReading] = useState(false);
  const [parsed, setParsed] = useState<SchoolCalendar | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsReading(true);
    try {
      const calendar = await parseCalendarPdf(file, controller.signal);
      if (!controller.signal.aborted) setParsed(calendar);
    } catch (error) {
      if (!controller.signal.aborted) {
        onNotify(
          error instanceof Error ? error.message : 'Could not read the PDF.',
          true
        );
      }
    } finally {
      if (!controller.signal.aborted) setIsReading(false);
    }
  };

  const handleSave = async (calendar: SchoolCalendar) => {
    try {
      await onSave(calendar);
      setParsed(null);
      onNotify(`Saved the ${calendar.schoolYear} calendar`);
    } catch {
      onNotify('Failed to save. Please try again.', true);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || !onDelete) return;
    setIsDeleting(true);
    try {
      await onDelete(pendingDelete);
      onNotify(`Removed the ${pendingDelete} calendar`);
      setPendingDelete(null);
    } catch {
      onNotify('Failed to remove calendar. Please try again.', true);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="manage-tags-section calendar-settings">
      <div>
        <span className="field-label">School calendars</span>
        <p className="field-hint">
          Import the district PDF each year. Students need it to export their
          plan to a calendar.
        </p>
        {calendars.length === 0 ? (
          <p className="calendar-settings-years">None yet</p>
        ) : (
          <ul
            className="calendar-year-list"
            aria-label="Saved school calendars"
          >
            {calendars.map((c) => (
              <li key={c.schoolYear} className="calendar-year-pill">
                <button
                  type="button"
                  className="calendar-year-edit"
                  aria-label={`Edit ${c.schoolYear} calendar`}
                  onClick={() => setParsed(c)}
                >
                  {c.schoolYear}
                </button>
                {onDelete && (
                  <button
                    type="button"
                    className="calendar-year-remove"
                    aria-label={`Remove ${c.schoolYear} calendar`}
                    onClick={() => setPendingDelete(c.schoolYear)}
                  >
                    <CloseIcon />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <label
        className={`btn btn--secondary calendar-import ${
          isReading ? 'is-disabled' : ''
        }`}
      >
        <input
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          disabled={isReading}
          aria-label="Import school calendar PDF"
          onChange={handleFile}
        />
        <span>{isReading ? 'Reading…' : 'Import PDF'}</span>
      </label>

      {parsed && (
        <CalendarReviewDialog
          parsed={parsed}
          onSave={handleSave}
          onCancel={() => setParsed(null)}
        />
      )}

      <ConfirmDialog
        isOpen={pendingDelete !== null}
        title={`Remove ${pendingDelete ?? ''} calendar?`}
        message="Students will no longer be able to export plans using this school year's dates until it is imported again."
        confirmLabel="Remove"
        isBusy={isDeleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
