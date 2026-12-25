import {
  parseBellSchedulePdf,
  parseCalendarPdf,
} from '../services/schedulePdfParser';
import { BellSchedule, PLANNER_ROWS, SchoolCalendar } from '../types';
import {
  findBellProblems,
  findCalendarProblems,
  getSchoolDays,
  normalizeSchoolCalendar,
} from '../utils/schoolSchedule';
import { CloseIcon } from './Icons';
import { ChangeEvent, FC, FormEvent, useEffect, useRef, useState } from 'react';

export type ScheduleDraft =
  | { kind: 'calendar'; value: SchoolCalendar }
  | { kind: 'bell'; value: BellSchedule };

interface ScheduleSettingsProps {
  calendars: SchoolCalendar[];
  bellSchedule: BellSchedule | null;
  onSave: (draft: ScheduleDraft) => Promise<void>;
  onNotify: (message: string, isError?: boolean) => void;
}

const toLines = (dates: string[]) => dates.join('\n');
const fromLines = (text: string) => text.split(/[\s,]+/).filter(Boolean);

interface ReviewDialogProps {
  draft: ScheduleDraft;
  onSave: (draft: ScheduleDraft) => Promise<void>;
  onCancel: () => void;
}

const ScheduleReviewDialog: FC<ReviewDialogProps> = ({
  draft,
  onSave,
  onCancel,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState(draft);
  const [daysOff, setDaysOff] = useState(
    draft.kind === 'calendar' ? toLines(draft.value.noSchool) : ''
  );
  const [earlyDays, setEarlyDays] = useState(
    draft.kind === 'calendar' ? toLines(draft.value.earlyDismissals) : ''
  );
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);

  const problems =
    current.kind === 'calendar'
      ? findCalendarProblems(current.value)
      : findBellProblems(current.value);

  const updateCalendar = (change: Partial<SchoolCalendar>) => {
    if (current.kind !== 'calendar') return;
    setCurrent({
      kind: 'calendar',
      value: normalizeSchoolCalendar({ ...current.value, ...change }),
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (problems.length > 0) return;
    setIsSaving(true);
    await onSave(current);
    setIsSaving(false);
  };

  const renderStatus = () => {
    if (problems.length > 0) {
      return (
        <div className="form-alert form-alert--error" role="alert">
          <span>{problems.join(' ')}</span>
        </div>
      );
    }
    if (current.kind === 'bell') return null;
    const counted = getSchoolDays(current.value, 9, 1, 4).length;
    const printed = current.value.studentDays;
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
      aria-labelledby="schedule-review-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!isSaving) onCancel();
      }}
    >
      <div className="modal-card schedule-review">
        <div className="modal-head">
          <h2 id="schedule-review-title" className="modal-title">
            {current.kind === 'calendar'
              ? 'Review school calendar'
              : 'Review bell schedule'}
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
              value={current.value.schoolYear}
              onChange={(e) =>
                setCurrent({
                  ...current,
                  value: { ...current.value, schoolYear: e.target.value },
                } as ScheduleDraft)
              }
              required
            />
          </label>

          {current.kind === 'calendar' ? (
            <>
              <div className="schedule-grid">
                {renderDate(
                  'First day, 9th',
                  current.value.firstDay.freshman,
                  (freshman) =>
                    updateCalendar({
                      firstDay: { ...current.value.firstDay, freshman },
                    })
                )}
                {renderDate(
                  'First day, 10th-12th',
                  current.value.firstDay.upperclass,
                  (upperclass) =>
                    updateCalendar({
                      firstDay: { ...current.value.firstDay, upperclass },
                    })
                )}
                {current.value.quarterEnds.map((date, i) =>
                  renderDate(`Q${i + 1} ends`, date, (value) =>
                    updateCalendar({
                      quarterEnds: current.value.quarterEnds.map((d, j) =>
                        j === i ? value : d
                      ) as SchoolCalendar['quarterEnds'],
                    })
                  )
                )}
              </div>
              <div className="schedule-grid">
                <label className="field">
                  <span className="field-label">Days off</span>
                  <textarea
                    className="field-input field-textarea schedule-dates"
                    value={daysOff}
                    onChange={(e) => {
                      setDaysOff(e.target.value);
                      updateCalendar({ noSchool: fromLines(e.target.value) });
                    }}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Early dismissals</span>
                  <textarea
                    className="field-input field-textarea schedule-dates"
                    value={earlyDays}
                    onChange={(e) => {
                      setEarlyDays(e.target.value);
                      updateCalendar({
                        earlyDismissals: fromLines(e.target.value),
                      });
                    }}
                  />
                </label>
              </div>
            </>
          ) : (
            <div className="schedule-times">
              {PLANNER_ROWS.map(({ period, label }) => {
                const time = current.value.times.find(
                  (t) => t.period === period
                );
                return (
                  <div key={period} className="schedule-time-row">
                    <span className="field-label">{label}</span>
                    {(['start', 'end'] as const).map((edge) => (
                      <input
                        key={edge}
                        type="time"
                        className="field-input"
                        aria-label={`${label} ${edge}`}
                        value={time?.[edge] ?? ''}
                        onChange={(e) =>
                          setCurrent({
                            kind: 'bell',
                            value: {
                              ...current.value,
                              times: current.value.times.map((t) =>
                                t.period === period
                                  ? { ...t, [edge]: e.target.value }
                                  : t
                              ),
                            },
                          })
                        }
                        required
                      />
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          <div className="schedule-status">{renderStatus()}</div>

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

/** Imports the district PDFs that the planner's calendar export depends on. */
export const ScheduleSettings: FC<ScheduleSettingsProps> = ({
  calendars,
  bellSchedule,
  onSave,
  onNotify,
}) => {
  const [reading, setReading] = useState<ScheduleDraft['kind'] | null>(null);
  const [draft, setDraft] = useState<ScheduleDraft | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const handleFile = async (
    kind: ScheduleDraft['kind'],
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setReading(kind);
    try {
      const next: ScheduleDraft =
        kind === 'calendar'
          ? { kind, value: await parseCalendarPdf(file, controller.signal) }
          : {
              kind,
              value: await parseBellSchedulePdf(file, controller.signal),
            };
      if (!controller.signal.aborted) setDraft(next);
    } catch (error) {
      if (!controller.signal.aborted) {
        onNotify(
          error instanceof Error ? error.message : 'Could not read the PDF.',
          true
        );
      }
    } finally {
      if (!controller.signal.aborted) setReading(null);
    }
  };

  const handleSave = async (next: ScheduleDraft) => {
    try {
      await onSave(next);
      setDraft(null);
      onNotify(
        next.kind === 'calendar'
          ? `Saved the ${next.value.schoolYear} calendar`
          : `Saved the ${next.value.schoolYear} bell schedule`
      );
    } catch {
      onNotify('Failed to save. Please try again.', true);
    }
  };

  const rows = [
    {
      kind: 'calendar' as const,
      label: 'School calendars',
      saved: calendars.map((c) => c.schoolYear).join(', '),
    },
    {
      kind: 'bell' as const,
      label: 'Bell schedule',
      saved: bellSchedule?.schoolYear ?? '',
    },
  ];

  return (
    <div className="manage-tags-section">
      <div>
        <span className="field-label">Planner calendar export</span>
        <p className="field-hint">
          Import the district PDFs. Students can export once both are saved.
        </p>
      </div>
      <ul className="manage-tag-list">
        {rows.map(({ kind, label, saved }) => (
          <li key={kind} className="manage-tag-item schedule-row">
            <div>
              <strong>{label}</strong>
              <p className="field-hint">{saved || 'None yet'}</p>
            </div>
            <label
              className={`btn btn--secondary schedule-import ${
                reading ? 'is-disabled' : ''
              }`}
            >
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                disabled={reading !== null}
                aria-label={`Import ${label.toLowerCase()} PDF`}
                onChange={(e) => handleFile(kind, e)}
              />
              <span>{reading === kind ? 'Reading…' : 'Import PDF'}</span>
            </label>
          </li>
        ))}
      </ul>

      {draft && (
        <ScheduleReviewDialog
          draft={draft}
          onSave={handleSave}
          onCancel={() => setDraft(null)}
        />
      )}
    </div>
  );
};
