import { TagDefinition, TAGS } from '../data';
import { CourseEntry, CourseType } from '../types';
import { extractCourseIds } from '../utils';
import { toFirebaseCourseKey } from '../utils/catalogDiff';
import { CloseIcon, RotateCcwIcon, TrashIcon } from './Icons';
import {
  FC,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

interface CourseEditorDrawerProps {
  entry: CourseEntry | null;
  tags?: readonly TagDefinition[];
  isCreating?: boolean;
  onClose: () => void;
  onSave: (courseKey: string, updatedCourse: CourseType) => Promise<void>;
  onCreate?: (newCourse: CourseType) => Promise<string>;
  onDelete?: (courseKey: string) => Promise<void>;
  onNotify: (message: string, isError?: boolean) => void;
}

interface CourseDraft {
  coursename: string;
  courseid: string;
  credits: string;
  length: string;
  gradelevels: string;
  format: string;
  grading: string;
  prerequisites: string;
  corequisite: string;
  subsequent: string;
  fees: string;
  considerations: string;
  courses: string;
  description: string;
  tags: string[];
}

const toDraft = (course: CourseType): CourseDraft => ({
  coursename: course.coursename ?? '',
  courseid: course.courseid ?? '',
  credits: course.credits ?? '',
  length: course.length ?? '',
  gradelevels: course.gradelevels ?? '',
  format: course.format ?? '',
  grading: course.grading ?? '',
  prerequisites: course.prerequisites ?? '',
  corequisite: course.corequisite ?? '',
  subsequent: course.subsequent ?? '',
  fees: course.fees ?? '',
  considerations: course.considerations ?? '',
  courses: course.courses ?? '',
  description: course.description ?? '',
  tags: course.tags ? [...course.tags].sort() : [],
});

const isDraftEqual = (a: CourseDraft, b: CourseDraft): boolean => {
  const keys = Object.keys(a) as Array<keyof CourseDraft>;
  for (const key of keys) {
    if (key === 'tags') {
      if (a.tags.length !== b.tags.length) return false;
      for (let i = 0; i < a.tags.length; i++) {
        if (a.tags[i] !== b.tags[i]) return false;
      }
    } else if (a[key] !== b[key]) {
      return false;
    }
  }
  return true;
};

const EMPTY_COURSE: CourseType = {
  coursename: '',
  courseid: '',
  credits: '',
  length: '',
  gradelevels: '',
  description: '',
};

const CourseEditorDrawerComponent: FC<CourseEditorDrawerProps> = ({
  entry,
  tags = TAGS,
  isCreating = false,
  onClose,
  onSave,
  onCreate,
  onDelete,
  onNotify,
}) => {
  const isOpen = Boolean(entry || isCreating);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<CourseDraft>(() =>
    toDraft(entry?.course ?? EMPTY_COURSE)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const initialDraft = useMemo(
    () =>
      entry ? toDraft(entry.course) : isCreating ? toDraft(EMPTY_COURSE) : null,
    [entry, isCreating]
  );

  const isDirty = useMemo(() => {
    if (!initialDraft) return false;
    return !isDraftEqual(draft, initialDraft);
  }, [draft, initialDraft]);

  const detectedNestedIds = useMemo(
    () => extractCourseIds(draft.courses),
    [draft.courses]
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      setDraft(toDraft(entry?.course ?? EMPTY_COURSE));
      setErrorMsg(null);
      setConfirmDiscard(false);
      setConfirmDelete(false);
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
      nameInputRef.current?.focus({ preventScroll: true });
    } else if (dialog.open) {
      dialog.close();
    }
  }, [entry, isOpen]);

  const attemptClose = useCallback(() => {
    if (isSaving) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  }, [confirmDiscard, isDirty, isSaving, onClose]);

  const handleDialogCancel = useCallback(
    (event: React.SyntheticEvent<HTMLDialogElement>) => {
      event.preventDefault();
      attemptClose();
    },
    [attemptClose]
  );

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLDialogElement>) => {
      if (event.target === dialogRef.current) {
        attemptClose();
      }
    },
    [attemptClose]
  );

  const handleChange = useCallback(
    (field: Exclude<keyof CourseDraft, 'tags'>, value: string) => {
      setConfirmDiscard(false);
      setDraft((prev) => ({ ...prev, [field]: value }));
    },
    []
  );

  const handleTagToggle = useCallback((tagValue: string) => {
    setConfirmDiscard(false);
    setDraft((prev) => {
      const exists = prev.tags.includes(tagValue);
      const next = exists
        ? prev.tags.filter((t) => t !== tagValue)
        : [...prev.tags, tagValue].sort();
      return { ...prev, tags: next };
    });
  }, []);

  const handleRevert = useCallback(() => {
    if (!initialDraft || isSaving) return;
    setDraft(initialDraft);
    setErrorMsg(null);
    setConfirmDiscard(false);
  }, [initialDraft, isSaving]);

  const submitChanges = useCallback(async () => {
    if ((!entry && !isCreating) || isSaving) return;

    if (
      !draft.coursename.trim() ||
      !draft.courseid.trim() ||
      !draft.credits.trim() ||
      !draft.length.trim() ||
      !draft.gradelevels.trim() ||
      !draft.description.trim()
    ) {
      setErrorMsg('Please fill out all required fields marked with *.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    setConfirmDiscard(false);
    setConfirmDelete(false);
    try {
      const nextCourse: CourseType = {
        ...(entry?.course ?? EMPTY_COURSE),
        coursename: draft.coursename,
        courseid: draft.courseid,
        credits: draft.credits,
        length: draft.length,
        gradelevels: draft.gradelevels,
        format: draft.format,
        grading: draft.grading,
        prerequisites: draft.prerequisites,
        corequisite: draft.corequisite,
        subsequent: draft.subsequent,
        fees: draft.fees,
        considerations: draft.considerations,
        courses: draft.courses,
        description: draft.description,
        tags: draft.tags,
      };
      if (isCreating && onCreate) {
        await onCreate(nextCourse);
        onNotify(`Added "${draft.coursename.trim()}"`);
      } else if (entry) {
        await onSave(entry.key, nextCourse);
        onNotify(`Saved "${draft.coursename.trim()}"`);
      }
      onClose();
    } catch {
      setErrorMsg(
        'Could not save changes. Check your connection and Firebase permissions.'
      );
    } finally {
      setIsSaving(false);
    }
  }, [draft, entry, isCreating, isSaving, onClose, onCreate, onNotify, onSave]);

  const handleConfirmDelete = useCallback(async () => {
    if (!entry || !onDelete || isSaving) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onDelete(entry.key);
      onNotify(`Deleted "${entry.course.coursename}"`);
      setConfirmDelete(false);
      onClose();
    } catch {
      setErrorMsg(
        'Could not delete course. Check your connection and Firebase permissions.'
      );
    } finally {
      setIsSaving(false);
    }
  }, [entry, isSaving, onClose, onDelete, onNotify]);

  const handleFormSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      submitChanges();
    },
    [submitChanges]
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLFormElement>) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        submitChanges();
      }
    },
    [submitChanges]
  );

  return (
    <dialog
      ref={dialogRef}
      id="course-editor-drawer"
      className="drawer"
      aria-labelledby="editor-drawer-title"
      onCancel={handleDialogCancel}
      onClick={handleBackdropClick}
    >
      <div className="drawer-panel">
        <header className="drawer-header">
          <div className="drawer-title-block">
            {(draft.courseid.trim() || entry || draft.coursename.trim()) && (
              <div className="drawer-eyebrow">
                {draft.courseid.trim() && (
                  <span className="course-id-badge">{draft.courseid}</span>
                )}
                {entry ? (
                  <span className="drawer-key" title="Database key">
                    {entry.key}
                  </span>
                ) : draft.coursename.trim() ? (
                  <span className="drawer-key" title="Generated database key">
                    {toFirebaseCourseKey(draft.coursename)}
                  </span>
                ) : null}
              </div>
            )}
            <h2 id="editor-drawer-title" className="drawer-title">
              {isCreating ? 'Add Course' : 'Edit Course'}
            </h2>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={attemptClose}
            disabled={isSaving}
            aria-label="Close editor"
          >
            <CloseIcon />
          </button>
        </header>

        <form
          id="course-editor-form"
          className="drawer-body"
          onSubmit={handleFormSubmit}
          onKeyDown={handleKeyDown}
          noValidate
        >
          {errorMsg && (
            <div className="form-alert form-alert--error" role="alert">
              {errorMsg}
            </div>
          )}

          {confirmDiscard && (
            <div className="form-alert form-alert--warn" role="alert">
              <span>You have unsaved changes.</span>
              <div className="form-alert-actions">
                <button
                  type="button"
                  className="btn-ghost-sm"
                  onClick={() => setConfirmDiscard(false)}
                >
                  Keep editing
                </button>
                <button
                  type="button"
                  className="btn-danger-sm"
                  onClick={() => {
                    setConfirmDiscard(false);
                    onClose();
                  }}
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          <fieldset className="editor-section" disabled={isSaving}>
            <legend className="editor-legend">Basics</legend>

            <label className="field field--full">
              <span className="field-label">
                Course Name <span className="field-req">*</span>
              </span>
              <input
                ref={nameInputRef}
                type="text"
                className="field-input"
                value={draft.coursename}
                onChange={(e) => handleChange('coursename', e.target.value)}
                required
              />
            </label>

            <div className="editor-grid">
              <label className="field">
                <span className="field-label">
                  Course ID <span className="field-req">*</span>
                </span>
                <input
                  type="text"
                  className="field-input field-input--mono"
                  value={draft.courseid}
                  onChange={(e) => handleChange('courseid', e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">
                  Credits <span className="field-req">*</span>
                </span>
                <input
                  type="text"
                  className="field-input"
                  value={draft.credits}
                  onChange={(e) => handleChange('credits', e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">
                  Length <span className="field-req">*</span>
                </span>
                <input
                  type="text"
                  className="field-input"
                  value={draft.length}
                  onChange={(e) => handleChange('length', e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">
                  Grade Levels <span className="field-req">*</span>
                </span>
                <input
                  type="text"
                  className="field-input"
                  value={draft.gradelevels}
                  onChange={(e) => handleChange('gradelevels', e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">Format</span>
                <input
                  type="text"
                  className="field-input"
                  placeholder="Block, Skinny…"
                  value={draft.format}
                  onChange={(e) => handleChange('format', e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Grading</span>
                <input
                  type="text"
                  className="field-input"
                  placeholder="Letter Grade, Credit/No Credit…"
                  value={draft.grading}
                  onChange={(e) => handleChange('grading', e.target.value)}
                />
              </label>
            </div>
          </fieldset>

          <fieldset className="editor-section" disabled={isSaving}>
            <legend className="editor-legend">
              Requirements &amp; Details
            </legend>

            <div className="editor-grid">
              <label className="field">
                <span className="field-label">Prerequisites</span>
                <textarea
                  className="field-input field-textarea"
                  rows={2}
                  value={draft.prerequisites}
                  onChange={(e) =>
                    handleChange('prerequisites', e.target.value)
                  }
                  placeholder="Leave blank if none"
                />
              </label>

              <label className="field">
                <span className="field-label">Fees</span>
                <input
                  type="text"
                  className="field-input"
                  value={draft.fees}
                  onChange={(e) => handleChange('fees', e.target.value)}
                  placeholder="Leave blank if none"
                />
              </label>

              <label className="field">
                <span className="field-label">Corequisites</span>
                <input
                  type="text"
                  className="field-input"
                  value={draft.corequisite}
                  onChange={(e) => handleChange('corequisite', e.target.value)}
                  placeholder="Leave blank if none"
                />
              </label>

              <label className="field">
                <span className="field-label">Subsequent Courses</span>
                <input
                  type="text"
                  className="field-input"
                  value={draft.subsequent}
                  onChange={(e) => handleChange('subsequent', e.target.value)}
                  placeholder="Leave blank if none"
                />
              </label>
            </div>

            <label className="field field--full">
              <span className="field-label">Considerations</span>
              <textarea
                className="field-input field-textarea"
                rows={2}
                value={draft.considerations}
                onChange={(e) => handleChange('considerations', e.target.value)}
                placeholder="Notes, recommendations, placement criteria…"
              />
            </label>

            <label className="field field--full">
              <span className="field-label">Bundled Courses</span>
              <textarea
                className="field-input field-textarea"
                rows={2}
                value={draft.courses}
                onChange={(e) => handleChange('courses', e.target.value)}
                placeholder="Optional text referencing course IDs like SCI210, ENG120"
              />
              {detectedNestedIds.length > 0 && (
                <span className="field-hint">
                  Detected linked IDs: {detectedNestedIds.join(', ')}
                </span>
              )}
            </label>
          </fieldset>

          <fieldset className="editor-section" disabled={isSaving}>
            <legend className="editor-legend">
              Description <span className="field-req">*</span>
            </legend>
            <label className="field field--full">
              <span className="sr-only">Course description</span>
              <textarea
                className="field-input field-textarea field-textarea--tall"
                rows={5}
                value={draft.description}
                onChange={(e) => handleChange('description', e.target.value)}
                required
              />
              <span className="field-hint">
                {draft.description.trim().length} characters
              </span>
            </label>
          </fieldset>

          <fieldset className="editor-section" disabled={isSaving}>
            <legend className="editor-legend">
              Department Tags ({draft.tags.length} selected)
            </legend>
            <div className="editor-tags">
              {tags.map(({ id, label, value }) => {
                const selected = draft.tags.includes(value);
                return (
                  <button
                    key={id}
                    type="button"
                    className={`tag-pill tag-pill--sm ${
                      selected ? 'is-active' : ''
                    }`}
                    onClick={() => handleTagToggle(value)}
                    aria-pressed={selected}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </form>

        <footer className="drawer-footer">
          {confirmDelete && entry ? (
            <>
              <span className="status-dot status-dot--dirty" role="alert">
                Delete &ldquo;{entry.course.coursename}&rdquo; permanently?
              </span>
              <div className="drawer-actions">
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => setConfirmDelete(false)}
                  disabled={isSaving}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={handleConfirmDelete}
                  disabled={isSaving}
                >
                  {isSaving ? 'Deleting…' : 'Confirm Delete'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="drawer-status">
                {isDirty ? (
                  <span className="status-dot status-dot--dirty">
                    Unsaved changes
                  </span>
                ) : (
                  <span className="status-dot">All changes saved</span>
                )}
                <button
                  type="button"
                  className="btn-text"
                  onClick={handleRevert}
                  disabled={!isDirty || isSaving}
                >
                  <RotateCcwIcon />
                  <span>Revert</span>
                </button>
                {!isCreating && entry && onDelete && (
                  <button
                    type="button"
                    className="btn-text btn-text--danger"
                    onClick={() => {
                      setConfirmDiscard(false);
                      setConfirmDelete(true);
                    }}
                    disabled={isSaving}
                  >
                    <TrashIcon />
                    <span>Delete</span>
                  </button>
                )}
              </div>

              <div className="drawer-actions">
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={attemptClose}
                  disabled={isSaving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="course-editor-form"
                  className="btn btn--primary"
                  disabled={isSaving}
                >
                  {isSaving
                    ? 'Saving…'
                    : isCreating
                    ? 'Create Course'
                    : 'Save Changes'}
                </button>
              </div>
            </>
          )}
        </footer>
      </div>
    </dialog>
  );
};

export const CourseEditorDrawer = memo(CourseEditorDrawerComponent);
