import { TagDefinition, TAGS } from '../data';
import { TOTAL_CREDITS } from '../data/gradRequirements';
import { PlanSyncStatus } from '../hooks';
import {
  BellSchedule,
  CourseType,
  FourYearPlan,
  getRowIndex,
  GRADE_LABELS,
  GRADE_YEARS,
  GradeYear,
  isSpecialPeriod,
  PERIOD_EARLY,
  PERIOD_FLEX_AM,
  PERIOD_FLEX_PM,
  PLANNER_ROWS,
  Quarter,
  QUARTERS,
  SchoolCalendar,
} from '../types';
import { IndexedCourse } from '../utils';
import {
  CourseTarget,
  getFreshmanGradYear,
  getGradProgress,
} from '../utils/gradProgress';
import { buildPlanIcs } from '../utils/icsExport';
import {
  getCoursePalette,
  getValidStartPeriods,
  hasSlotConflict,
  inferSpanPeriods,
  inferSpanQuarters,
  isMixedSemesterFormat,
  parseQuarterSegments,
  snapStartPeriod,
  sumCredits,
} from '../utils/planUtils';
import { buildPlanXlsx, formatPlanOwnerTitle } from '../utils/xlsxExport';
import { CalendarExportDialog } from './CalendarExportDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { ExportMenu } from './ExportMenu';
import {
  AlertTriangleIcon,
  CloseIcon,
  CloudCheckIcon,
  CloudOffIcon,
  PlusIcon,
  RefreshCwIcon,
  TrashIcon,
} from './Icons';
import { CoursePicker } from './planner/CoursePicker';
import { RequirementActions } from './planner/Requirements';
import './planner/graduation.css';
import { LayoutSwitcher, useLayoutPreview } from './planner/layoutPreview';
import { PlannerSlots } from './planner/layoutTypes';
import { FC, memo, useCallback, useMemo, useState } from 'react';

type PlannerTab = GradeYear | 'all';

interface PlannerSlot {
  grade: GradeYear;
  startQuarter: Quarter;
  startPeriod: number;
}

const getSlotLabel = (slot: PlannerSlot | null): string =>
  slot
    ? `Q${slot.startQuarter}, ${
        PLANNER_ROWS[getRowIndex(slot.startPeriod)].label
      }`
    : '';

/** Fits a course to a chosen cell. Courses that meet in parts pick their own. */
const getPreferredSlot = (course: CourseType, slot: PlannerSlot | null) => {
  if (
    !slot ||
    isMixedSemesterFormat(course.format) ||
    parseQuarterSegments(course.length)
  ) {
    return undefined;
  }
  const lastStart = 5 - inferSpanQuarters(course.length, course.format);
  return {
    startQuarter: Math.min(slot.startQuarter, lastStart) as Quarter,
    startPeriod: snapStartPeriod(
      slot.startPeriod,
      inferSpanPeriods(course.format)
    ),
  };
};

interface PlannerViewProps {
  entries: IndexedCourse[];
  tags?: readonly TagDefinition[];
  plan: FourYearPlan;
  syncStatus: PlanSyncStatus;
  isSignedIn: boolean;
  ownerName?: string;
  schoolYear?: string;
  schoolCalendars: SchoolCalendar[];
  bellSchedule: BellSchedule | null;
  onAddCourse: (
    courseKey: string,
    course: CourseType,
    grade: GradeYear,
    preferredSlot?: { startQuarter: Quarter; startPeriod: number }
  ) => { ok: boolean; reason?: string };
  onMoveCourse: (
    itemId: string,
    next: {
      grade: GradeYear;
      startQuarter: Quarter;
      startPeriod: number;
      spanQuarters?: 1 | 2 | 3 | 4;
      spanPeriods?: 1 | 2 | 3 | 4;
    }
  ) => { ok: boolean; reason?: string };
  onSplitCourse: (itemId: string) => { ok: boolean; reason?: string };
  onRemoveCourse: (itemId: string) => void;
  onClearGrade: (grade: GradeYear) => void;
  onChangeNotes: (notes: string) => void;
  onChangeGradYear: (gradYear: number) => void;
  onToggleRequirement: (requirementId: string) => void;
  onJumpToCourse: (courseId: string) => void;
  onSignIn: () => void;
  onNotify: (message: string, isError?: boolean) => void;
}

const SYNC_LABELS: Record<PlanSyncStatus, string> = {
  local: 'Saved in browser',
  loading: 'Loading plan…',
  saving: 'Syncing…',
  synced: 'Synced to account',
  error: 'Sync failed (saved locally)',
};

const buildFileName = (
  ownerName: string | undefined,
  suffix: string
): string => {
  const slug = ownerName
    ?.trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'linn-mar'}-${suffix}`;
};

const downloadFile = (fileName: string, content: BlobPart, type: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

const formatLastSynced = (iso?: string): string | null => {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const diffMs = Date.now() - date.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return 'just now';
  const isToday = date.toDateString() === new Date().toDateString();
  if (isToday) {
    return date.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const renderSyncIcon = (status: PlanSyncStatus) => {
  switch (status) {
    case 'synced':
      return <CloudCheckIcon className="planner-sync-icon is-synced" />;
    case 'loading':
    case 'saving':
      return <RefreshCwIcon className="planner-sync-icon is-spinning" />;
    case 'error':
      return <AlertTriangleIcon className="planner-sync-icon is-error" />;
    default:
      return <CloudOffIcon className="planner-sync-icon" />;
  }
};

const PlannerViewComponent: FC<PlannerViewProps> = ({
  entries,
  tags = TAGS,
  plan,
  syncStatus,
  isSignedIn,
  ownerName,
  schoolYear,
  schoolCalendars,
  bellSchedule,
  onAddCourse,
  onMoveCourse,
  onSplitCourse,
  onRemoveCourse,
  onClearGrade,
  onChangeNotes,
  onChangeGradYear,
  onToggleRequirement,
  onJumpToCourse,
  onSignIn,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<PlannerTab>(9);
  const [pickerGrade, setPickerGrade] = useState<GradeYear>(9);
  const { option: layout, selectOption } = useLayoutPreview();
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerOpenCount, setPickerOpenCount] = useState(0);
  const [pickerTarget, setPickerTarget] = useState<CourseTarget | null>(null);
  const [pickerSlot, setPickerSlot] = useState<PlannerSlot | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropPreview, setDropPreview] = useState<{
    grade: GradeYear;
    startQuarter: Quarter;
    startPeriod: number;
    spanQuarters: 1 | 2 | 3 | 4;
    spanPeriods: 1 | 2 | 3 | 4;
    valid: boolean;
  } | null>(null);
  const [confirmClearGrade, setConfirmClearGrade] = useState<GradeYear | null>(
    null
  );

  const [isCalendarExportOpen, setIsCalendarExportOpen] = useState(false);

  const selectedItem = useMemo(
    () => plan.items.find((i) => i.id === selectedItemId) ?? null,
    [plan.items, selectedItemId]
  );

  const plannedKeysSet = useMemo(
    () => new Set(plan.items.map((i) => i.courseKey)),
    [plan.items]
  );

  const freshmanGradYear = getFreshmanGradYear(schoolYear);
  const gradYear = plan.gradYear ?? freshmanGradYear;
  const progress = useMemo(
    () => getGradProgress(plan, gradYear),
    [gradYear, plan]
  );

  const openPicker = useCallback(
    (options: { target?: CourseTarget; slot?: PlannerSlot } = {}) => {
      setPickerTarget(options.target ?? null);
      setPickerSlot(options.slot ?? null);
      setIsPickerOpen(true);
      setPickerOpenCount((prev) => prev + 1);
    },
    []
  );

  const closePicker = useCallback(() => {
    setIsPickerOpen(false);
    setPickerTarget(null);
    setPickerSlot(null);
  }, []);

  const requirementActions: RequirementActions = {
    gradYear,
    gradYears: Array.from({ length: 5 }, (_, i) => freshmanGradYear - 4 + i),
    onChangeGradYear,
    onToggleRule: onToggleRequirement,
    onFindCourses: (target) => openPicker({ target }),
  };

  const targetGradeForAdd: GradeYear =
    pickerSlot?.grade ?? (activeTab === 'all' ? pickerGrade : activeTab);

  const totalCredits = useMemo(() => sumCredits(plan.items), [plan.items]);
  const visibleGrades: readonly GradeYear[] =
    activeTab === 'all' ? GRADE_YEARS : [activeTab];

  const handleSelectTab = useCallback((tab: PlannerTab) => {
    setActiveTab(tab);
    setConfirmClearGrade(null);
    setPickerSlot(null);
    if (tab !== 'all') setPickerGrade(tab);
  }, []);

  const handleAdd = useCallback(
    (entry: IndexedCourse) => {
      const result = onAddCourse(
        entry.key,
        entry.course,
        targetGradeForAdd,
        getPreferredSlot(entry.course, pickerSlot)
      );
      if (!result.ok) {
        onNotify(result.reason || 'Could not add course.', true);
      } else {
        onNotify(
          `Added ${entry.course.coursename} to Grade ${targetGradeForAdd}`
        );
        if (pickerSlot) closePicker();
      }
    },
    [closePicker, onAddCourse, onNotify, pickerSlot, targetGradeForAdd]
  );

  const handleDropOnCell = useCallback(
    (grade: GradeYear, startQuarter: Quarter, startPeriod: number) => {
      const targetQuarter = dropPreview?.startQuarter ?? startQuarter;
      const targetPeriod = dropPreview?.startPeriod ?? startPeriod;
      setDropPreview(null);
      if (!draggingId) return;
      const result = onMoveCourse(draggingId, {
        grade,
        startQuarter: targetQuarter,
        startPeriod: targetPeriod,
      });
      setDraggingId(null);
      if (!result.ok) {
        onNotify(result.reason || 'Could not move course there.', true);
      }
    },
    [draggingId, dropPreview, onMoveCourse, onNotify]
  );

  const handleDragOverCell = useCallback(
    (grade: GradeYear, hoverQuarter: Quarter, hoverPeriod: number) => {
      if (!draggingId) return;
      const dragged = plan.items.find((i) => i.id === draggingId);
      if (!dragged) return;
      const effectiveSpanPeriods: 1 | 2 | 3 | 4 = isSpecialPeriod(hoverPeriod)
        ? 1
        : dragged.spanPeriods;
      const snappedPeriod = snapStartPeriod(hoverPeriod, effectiveSpanPeriods);
      const maxStartQ = (5 - dragged.spanQuarters) as Quarter;
      const clampedQuarter = Math.min(hoverQuarter, maxStartQ) as Quarter;
      const valid = !hasSlotConflict(
        plan.items,
        {
          grade,
          startQuarter: clampedQuarter,
          spanQuarters: dragged.spanQuarters,
          startPeriod: snappedPeriod,
          spanPeriods: effectiveSpanPeriods,
        },
        draggingId
      );
      setDropPreview((prev) => {
        if (
          prev &&
          prev.grade === grade &&
          prev.startQuarter === clampedQuarter &&
          prev.startPeriod === snappedPeriod &&
          prev.valid === valid
        ) {
          return prev;
        }
        return {
          grade,
          startQuarter: clampedQuarter,
          startPeriod: snappedPeriod,
          spanQuarters: dragged.spanQuarters,
          spanPeriods: effectiveSpanPeriods,
          valid,
        };
      });
    },
    [draggingId, plan.items]
  );

  const handleExportXlsx = useCallback(() => {
    if (plan.items.length === 0) {
      onNotify('Add some courses first before exporting.', true);
      return;
    }
    const bytes = buildPlanXlsx(plan, { ownerName });
    const fileName = buildFileName(ownerName, '4-year-plan.xlsx');
    downloadFile(
      fileName,
      bytes.buffer as ArrayBuffer,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    onNotify(`Exported ${fileName}`);
  }, [onNotify, ownerName, plan]);

  const handleOpenCalendarExport = useCallback(() => {
    if (plan.items.length === 0) {
      onNotify('Add some courses first before exporting.', true);
      return;
    }
    if (!bellSchedule || schoolCalendars.length === 0) {
      onNotify('Calendar export is not ready yet.', true);
      return;
    }
    setIsCalendarExportOpen(true);
  }, [bellSchedule, onNotify, plan.items.length, schoolCalendars.length]);

  const handleExportIcs = useCallback(
    (grade: GradeYear, calendar: SchoolCalendar) => {
      if (!bellSchedule) return;
      const fileName = buildFileName(
        ownerName,
        `grade-${grade}-${calendar.schoolYear}.ics`
      );
      downloadFile(
        fileName,
        buildPlanIcs(plan, grade, calendar, bellSchedule),
        'text/calendar;charset=utf-8'
      );
      setIsCalendarExportOpen(false);
      onNotify(`Exported ${fileName}`);
    },
    [bellSchedule, onNotify, ownerName, plan]
  );

  const handlePrint = useCallback(() => {
    const prevTab = activeTab;
    setActiveTab('all');
    window.setTimeout(() => {
      window.print();
      setActiveTab(prevTab);
    }, 80);
  }, [activeTab]);

  const renderYearGrid = (grade: GradeYear) => {
    const yearItems = plan.items.filter((i) => i.grade === grade);
    const yearCredits = sumCredits(yearItems);

    return (
      <section key={grade} className="planner-year-card">
        <header className="planner-year-head">
          <div className="planner-year-title-group">
            <h2 className="planner-year-title">{GRADE_LABELS[grade]}</h2>
            <span className="planner-credit-pill">{yearCredits} credits</span>
          </div>

          {yearItems.length > 0 && (
            <div className="planner-year-actions no-print">
              <button
                type="button"
                className="btn-text btn-text--danger"
                onClick={() => setConfirmClearGrade(grade)}
              >
                <TrashIcon />
                <span>Clear Year</span>
              </button>
            </div>
          )}
        </header>

        <div className="planner-grid-scroll">
          <div
            className="planner-grid"
            role="grid"
            aria-label={`${GRADE_LABELS[grade]} schedule`}
          >
            {/* Top-left corner */}
            <div className="planner-corner" />

            {/* Semester headers */}
            <div
              className="planner-sem-head"
              style={{ gridColumn: '3 / span 2', gridRow: 1 }}
            >
              S1
            </div>
            <div
              className="planner-sem-head"
              style={{ gridColumn: '5 / span 2', gridRow: 1 }}
            >
              S2
            </div>

            {/* Quarter headers */}
            {QUARTERS.map((q) => (
              <div
                key={`qh-${q}`}
                className="planner-col-head"
                style={{ gridColumn: q + 2, gridRow: 2 }}
              >
                Q{q}
              </div>
            ))}

            {/* Block labels (B1-B4, each spanning 2 regular periods: rows 5-6, 7-8, 9-10, 11-12) */}
            {[1, 2, 3, 4].map((b) => (
              <div
                key={`bl-${b}`}
                className="planner-block-head"
                style={{
                  gridColumn: 1,
                  gridRow: `${(b - 1) * 2 + 5} / span 2`,
                }}
              >
                B{b}
              </div>
            ))}

            {/* Row labels & drop target background cells (Early, Flex AM, P1–P8, Flex PM) */}
            {PLANNER_ROWS.map((rowDef, idx) => {
              const gridRow = idx + 3;
              const isSpecial = rowDef.kind !== 'regular';
              return (
                <div
                  key={`row-${rowDef.period}`}
                  style={{ display: 'contents' }}
                >
                  <div
                    className={`planner-row-head ${
                      isSpecial ? 'planner-row-head--special' : ''
                    }`}
                    style={{
                      gridColumn: isSpecial ? '1 / span 2' : 2,
                      gridRow,
                    }}
                  >
                    {rowDef.label}
                  </div>
                  {QUARTERS.map((q) => {
                    const cellKey = `${grade}-${q}-${rowDef.period}`;
                    return (
                      <div
                        key={cellKey}
                        className={`planner-cell ${
                          isSpecial ? 'planner-cell--special' : ''
                        } ${
                          pickerSlot?.grade === grade &&
                          pickerSlot.startQuarter === q &&
                          pickerSlot.startPeriod === rowDef.period
                            ? 'is-target'
                            : ''
                        }`}
                        title="Add a course here"
                        onClick={() =>
                          openPicker({
                            slot: {
                              grade,
                              startQuarter: q,
                              startPeriod: rowDef.period,
                            },
                          })
                        }
                        style={{ gridColumn: q + 2, gridRow }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          handleDragOverCell(grade, q, rowDef.period);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          handleDropOnCell(grade, q, rowDef.period);
                        }}
                      />
                    );
                  })}
                </div>
              );
            })}

            {/* Full-size drag-and-drop preview matching the dragged block's exact span */}
            {dropPreview && dropPreview.grade === grade && (
              <div
                aria-hidden="true"
                className={`planner-drop-preview ${
                  dropPreview.valid ? 'is-valid' : 'is-invalid'
                }`}
                style={{
                  gridColumn: `${dropPreview.startQuarter + 2} / span ${
                    dropPreview.spanQuarters
                  }`,
                  gridRow: `${
                    getRowIndex(dropPreview.startPeriod) + 3
                  } / span ${dropPreview.spanPeriods}`,
                }}
              />
            )}

            {/* Full-size drag-and-drop preview matching the dragged block's exact span */}
            {dropPreview && dropPreview.grade === grade && (
              <div
                aria-hidden="true"
                className={`planner-drop-preview ${
                  dropPreview.valid ? 'is-valid' : 'is-invalid'
                }`}
                style={{
                  gridColumn: `${dropPreview.startQuarter + 2} / span ${
                    dropPreview.spanQuarters
                  }`,
                  gridRow: `${
                    getRowIndex(dropPreview.startPeriod) + 3
                  } / span ${dropPreview.spanPeriods}`,
                }}
              />
            )}

            {/* Placed course blocks */}
            {yearItems.map((item) => {
              const palette = getCoursePalette(item.primaryTag);
              const isSelected = selectedItemId === item.id;
              const itemGridRow = getRowIndex(item.startPeriod) + 3;
              const effectiveSpanPeriods = isSpecialPeriod(item.startPeriod)
                ? 1
                : item.spanPeriods;
              return (
                <div
                  key={item.id}
                  draggable
                  className={`planner-block ${
                    effectiveSpanPeriods === 1 ? 'planner-block--skinny' : ''
                  } ${isSelected ? 'is-selected' : ''} ${
                    draggingId === item.id ? 'is-dragging' : ''
                  }`}
                  style={{
                    gridColumn: `${item.startQuarter + 2} / span ${
                      item.spanQuarters
                    }`,
                    gridRow: `${itemGridRow} / span ${effectiveSpanPeriods}`,
                    backgroundColor: palette.bg,
                    borderColor: palette.border,
                    color: palette.ink,
                  }}
                  onDragStart={() => setDraggingId(item.id)}
                  onDragEnd={() => {
                    setDraggingId(null);
                    setDropPreview(null);
                  }}
                  onClick={() =>
                    setSelectedItemId((prev) =>
                      prev === item.id ? null : item.id
                    )
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedItemId((prev) =>
                        prev === item.id ? null : item.id
                      );
                    }
                  }}
                  title={`${item.coursename} (${item.courseid}) — drag to move or click to edit slot`}
                >
                  <button
                    type="button"
                    className="planner-block-remove no-print"
                    aria-label={`Remove ${item.coursename}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveCourse(item.id);
                      if (selectedItemId === item.id) setSelectedItemId(null);
                    }}
                  >
                    <CloseIcon />
                  </button>
                  <span className="planner-block-id">{item.courseid}</span>
                  <strong className="planner-block-name">
                    {item.coursename}
                  </strong>
                  <span className="planner-block-meta">
                    {item.credits} cr
                    {item.format ? ` · ${item.format}` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    );
  };

  const renderMain = ({ aboveGrid, onCreditsClick }: PlannerSlots) => {
    const credits = (
      <>
        {totalCredits} / {TOTAL_CREDITS}
        <span className="planner-credits-word"> credits</span>
      </>
    );
    return (
      <div className="planner-main">
        <LayoutSwitcher selectedId={layout.id} onSelect={selectOption} />
        <div className="planner-toolbar no-print">
          <div className="planner-tabs" role="tablist" aria-label="Grade year">
            {GRADE_YEARS.map((g) => (
              <button
                key={g}
                type="button"
                role="tab"
                aria-selected={activeTab === g}
                className={`diff-tab ${activeTab === g ? 'is-active' : ''}`}
                onClick={() => handleSelectTab(g)}
              >
                {g}th
              </button>
            ))}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'all'}
              className={`diff-tab ${activeTab === 'all' ? 'is-active' : ''}`}
              onClick={() => handleSelectTab('all')}
            >
              All 4 Years
            </button>
          </div>

          <div className="planner-toolbar-right">
            {onCreditsClick ? (
              <button
                type="button"
                className="planner-total-pill"
                onClick={onCreditsClick}
                title="Show graduation requirements"
              >
                {credits}
              </button>
            ) : (
              <span className="planner-total-pill">{credits}</span>
            )}
            {layout.hasAddButton && (
              <button
                type="button"
                className="btn-ghost-sm planner-export-btn"
                onClick={() => openPicker()}
              >
                <PlusIcon />
                <span className="planner-full-label">Add course</span>
                <span className="planner-short-label">Add</span>
              </button>
            )}
            <ExportMenu
              onExportXlsx={handleExportXlsx}
              onExportCalendar={handleOpenCalendarExport}
              onPrint={handlePrint}
            />
          </div>
        </div>

        <div className="planner-heading-row no-print">
          <h1 className="planner-heading">{formatPlanOwnerTitle(ownerName)}</h1>
          <div className="planner-status-bar">
            <span
              className={`planner-sync-pill is-${syncStatus}`}
              title={SYNC_LABELS[syncStatus]}
            >
              {renderSyncIcon(syncStatus)}
              <span>
                {SYNC_LABELS[syncStatus]}
                {(syncStatus === 'synced' || syncStatus === 'local') &&
                  formatLastSynced(plan.updatedAt) &&
                  ` · ${formatLastSynced(plan.updatedAt)}`}
              </span>
            </span>
            {!isSignedIn && (
              <button type="button" className="reset-link" onClick={onSignIn}>
                Sign in to sync across devices
              </button>
            )}
          </div>
        </div>

        {/* Selected course slot editor bar */}
        {selectedItem && (
          <div
            className="planner-inspector no-print"
            role="region"
            aria-label="Edit placed course"
          >
            <div className="planner-inspector-head">
              <div className="planner-inspector-title">
                <span className="diff-card-id">{selectedItem.courseid}</span>
                <strong>{selectedItem.coursename}</strong>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSelectedItemId(null)}
                aria-label="Close slot controls"
              >
                <CloseIcon />
              </button>
            </div>

            <div className="planner-inspector-grid">
              <label className="field">
                <span className="field-label">Grade</span>
                <select
                  className="field-input"
                  value={selectedItem.grade}
                  onChange={(e) => {
                    const res = onMoveCourse(selectedItem.id, {
                      grade: Number(e.target.value) as GradeYear,
                      startQuarter: selectedItem.startQuarter,
                      startPeriod: selectedItem.startPeriod,
                    });
                    if (!res.ok) onNotify(res.reason || 'Conflict.', true);
                  }}
                >
                  {GRADE_YEARS.map((g) => (
                    <option key={g} value={g}>
                      Grade {g}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Start Quarter</span>
                <select
                  className="field-input"
                  value={selectedItem.startQuarter}
                  onChange={(e) => {
                    const res = onMoveCourse(selectedItem.id, {
                      grade: selectedItem.grade,
                      startQuarter: Number(e.target.value) as Quarter,
                      startPeriod: selectedItem.startPeriod,
                    });
                    if (!res.ok) onNotify(res.reason || 'Conflict.', true);
                  }}
                >
                  {QUARTERS.map((q) => (
                    <option key={q} value={q}>
                      Q{q}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Start Period</span>
                <select
                  className="field-input"
                  value={selectedItem.startPeriod}
                  onChange={(e) => {
                    const res = onMoveCourse(selectedItem.id, {
                      grade: selectedItem.grade,
                      startQuarter: selectedItem.startQuarter,
                      startPeriod: Number(e.target.value),
                    });
                    if (!res.ok) onNotify(res.reason || 'Conflict.', true);
                  }}
                >
                  <option value={PERIOD_EARLY}>Early</option>
                  <option value={PERIOD_FLEX_AM}>Flex AM</option>
                  <option value={PERIOD_FLEX_PM}>Flex PM</option>
                  {getValidStartPeriods(selectedItem.spanPeriods).map((p) => {
                    const label =
                      selectedItem.spanPeriods === 2
                        ? `B${Math.ceil(p / 2)} (P${p}–P${p + 1})`
                        : selectedItem.spanPeriods === 4
                        ? `B${Math.ceil(p / 2)}–B${
                            Math.ceil(p / 2) + 1
                          } (P${p}–P${p + 3})`
                        : selectedItem.spanPeriods > 1
                        ? `P${p}–P${p + selectedItem.spanPeriods - 1}`
                        : `P${p}`;
                    return (
                      <option key={p} value={p}>
                        {label}
                      </option>
                    );
                  })}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Quarters Wide</span>
                <select
                  className="field-input"
                  value={selectedItem.spanQuarters}
                  onChange={(e) => {
                    const res = onMoveCourse(selectedItem.id, {
                      grade: selectedItem.grade,
                      startQuarter: selectedItem.startQuarter,
                      startPeriod: selectedItem.startPeriod,
                      spanQuarters: Number(e.target.value) as 1 | 2 | 3 | 4,
                    });
                    if (!res.ok) onNotify(res.reason || 'Conflict.', true);
                  }}
                >
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'quarter' : 'quarters'}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Periods Tall</span>
                <select
                  className="field-input"
                  value={selectedItem.spanPeriods}
                  onChange={(e) => {
                    const res = onMoveCourse(selectedItem.id, {
                      grade: selectedItem.grade,
                      startQuarter: selectedItem.startQuarter,
                      startPeriod: selectedItem.startPeriod,
                      spanPeriods: Number(e.target.value) as 1 | 2 | 3 | 4,
                    });
                    if (!res.ok) onNotify(res.reason || 'Conflict.', true);
                  }}
                >
                  <option value={1}>1 (Skinny)</option>
                  <option value={2}>2 (Block)</option>
                  <option value={3}>3 periods</option>
                  <option value={4}>4 (SuperBlock)</option>
                </select>
              </label>
            </div>

            <div className="planner-inspector-actions">
              {selectedItem.spanQuarters >= 2 && (
                <button
                  type="button"
                  className="btn-text"
                  onClick={() => {
                    const res = onSplitCourse(selectedItem.id);
                    if (!res.ok) {
                      onNotify(res.reason || 'Could not split course.', true);
                    } else {
                      setSelectedItemId(null);
                      onNotify(
                        `Split ${selectedItem.coursename} into 2 independent blocks`
                      );
                    }
                  }}
                >
                  Split into 2 parts
                </button>
              )}
              <button
                type="button"
                className="btn-text"
                onClick={() => onJumpToCourse(selectedItem.courseid)}
              >
                View in catalog
              </button>
              <button
                type="button"
                className="btn-text btn-text--danger"
                onClick={() => {
                  onRemoveCourse(selectedItem.id);
                  setSelectedItemId(null);
                }}
              >
                <TrashIcon />
                <span>Remove</span>
              </button>
            </div>
          </div>
        )}

        {aboveGrid}

        <div className="planner-years">
          {visibleGrades.map((grade) => renderYearGrid(grade))}
        </div>

        <section className="planner-notes-card">
          <h3 className="planner-notes-title">Notes</h3>
          <textarea
            className="field-input field-textarea"
            rows={3}
            placeholder="Dual-enrollment reminders, graduation goals, counselor notes…"
            value={plan.notes}
            onChange={(e) => onChangeNotes(e.target.value)}
          />
        </section>
      </div>
    );
  };

  const Layout = layout.Component;

  return (
    <>
      <Layout
        progress={progress}
        actions={requirementActions}
        picker={{
          isOpen: isPickerOpen,
          openCount: pickerOpenCount,
          onOpen: openPicker,
          onClose: closePicker,
          content: (
            <CoursePicker
              entries={entries}
              tags={tags}
              plannedKeys={plannedKeysSet}
              target={pickerTarget}
              onClearTarget={() => setPickerTarget(null)}
              grade={targetGradeForAdd}
              slotLabel={getSlotLabel(pickerSlot)}
              canChangeGrade={activeTab === 'all' && !pickerSlot}
              onChangeGrade={setPickerGrade}
              onAdd={handleAdd}
            />
          ),
        }}
      >
        {renderMain}
      </Layout>

      {isCalendarExportOpen && bellSchedule && (
        <CalendarExportDialog
          items={plan.items}
          calendars={schoolCalendars}
          bellScheduleYear={bellSchedule.schoolYear}
          defaultGrade={activeTab === 'all' ? pickerGrade : activeTab}
          defaultSchoolYear={schoolYear}
          onCancel={() => setIsCalendarExportOpen(false)}
          onExport={handleExportIcs}
        />
      )}

      <ConfirmDialog
        isOpen={confirmClearGrade !== null}
        title={`Clear Grade ${confirmClearGrade ?? ''}?`}
        message={`Remove all courses scheduled in Grade ${
          confirmClearGrade ?? ''
        }? This cannot be undone.`}
        confirmLabel="Clear Year"
        onCancel={() => setConfirmClearGrade(null)}
        onConfirm={() => {
          if (confirmClearGrade === null) return;
          const g = confirmClearGrade;
          onClearGrade(g);
          setSelectedItemId(null);
          setConfirmClearGrade(null);
          onNotify(`Cleared Grade ${g}`);
        }}
      />
    </>
  );
};

export const PlannerView = memo(PlannerViewComponent);
