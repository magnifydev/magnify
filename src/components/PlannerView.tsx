import { TagDefinition, TAGS } from '../data';
import { PlanSyncStatus } from '../hooks';
import {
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
import { IndexedCourse, scoreCourseSearch } from '../utils';
import { buildPlanIcs } from '../utils/icsExport';
import {
  computeResizedSlot,
  findMergePartner,
  getCoursePalette,
  getValidStartPeriods,
  hasSlotConflict,
  ResizeDir,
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
  RotateCcwIcon,
  RotateCwIcon,
  SearchIcon,
  TrashIcon,
} from './Icons';
import {
  FC,
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

type PlannerTab = GradeYear | 'all';

interface PlannerViewProps {
  entries: IndexedCourse[];
  tags?: readonly TagDefinition[];
  plan: FourYearPlan;
  syncStatus: PlanSyncStatus;
  isSignedIn: boolean;
  ownerName?: string;
  schoolYear?: string;
  schoolCalendars: SchoolCalendar[];
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => boolean;
  onRedo?: () => boolean;
  onAddCourse: (
    courseKey: string,
    course: CourseType,
    grade: GradeYear,
    preferredSlot?: { startQuarter: Quarter; startPeriod: number }
  ) => { ok: boolean; reason?: string; splitCount?: number };
  onMoveCourse: (
    itemId: string,
    next: {
      grade: GradeYear;
      startQuarter: Quarter;
      startPeriod: number;
      spanQuarters?: 1 | 2 | 3 | 4;
      spanPeriods?: 1 | 2 | 3 | 4;
      credits?: number;
    }
  ) => { ok: boolean; reason?: string };
  onSplitCourse: (itemId: string) => { ok: boolean; reason?: string };
  onMergeCourse?: (itemId: string) => { ok: boolean; reason?: string };
  onUpdateCustomCourse?: (
    itemId: string,
    details: {
      coursename: string;
      courseid: string;
      credits: number;
      primaryTag?: string;
    }
  ) => { ok: boolean; reason?: string };
  onRemoveCourse: (itemId: string) => void;
  onClearGrade: (grade: GradeYear) => void;
  onChangeNotes: (notes: string) => void;
  onJumpToCourse: (courseId: string) => void;
  onSignIn: () => void;
  onNotify: (message: string, isError?: boolean) => void;
}

const RESIZE_DIRS: readonly ResizeDir[] = [
  'n',
  's',
  'e',
  'w',
  'ne',
  'nw',
  'se',
  'sw',
];

const getResizeCursor = (dir: ResizeDir): string => {
  switch (dir) {
    case 'n':
    case 's':
      return 'ns-resize';
    case 'e':
    case 'w':
      return 'ew-resize';
    case 'nw':
    case 'se':
      return 'nwse-resize';
    case 'ne':
    case 'sw':
      return 'nesw-resize';
  }
};

const SYNC_LABELS: Record<PlanSyncStatus, string> = {
  local: 'Saved in browser',
  loading: 'Loading plan…',
  saving: 'Saving…',
  synced: 'Saved to account',
  error: 'Save failed (saved locally)',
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
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onAddCourse,
  onMoveCourse,
  onSplitCourse,
  onMergeCourse,
  onUpdateCustomCourse,
  onRemoveCourse,
  onClearGrade,
  onChangeNotes,
  onJumpToCourse,
  onSignIn,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<PlannerTab>(9);
  const [pickerGrade, setPickerGrade] = useState<GradeYear>(9);
  const [query, setQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [creditsDraft, setCreditsDraft] = useState('');
  const skipCreditsBlurRef = useRef(false);
  const activeResizeCleanupRef = useRef<(() => void) | null>(null);
  const deferredQuery = useDeferredValue(query);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [resizingId, setResizingId] = useState<string | null>(null);
  const justResizedRef = useRef(false);
  const dropPreviewRef = useRef<{
    grade: GradeYear;
    startQuarter: Quarter;
    startPeriod: number;
    spanQuarters: 1 | 2 | 3 | 4;
    spanPeriods: 1 | 2 | 3 | 4;
    valid: boolean;
  } | null>(null);
  const [dropPreview, setDropPreview] = useState<{
    grade: GradeYear;
    startQuarter: Quarter;
    startPeriod: number;
    spanQuarters: 1 | 2 | 3 | 4;
    spanPeriods: 1 | 2 | 3 | 4;
    valid: boolean;
  } | null>(null);
  dropPreviewRef.current = dropPreview;
  const [confirmClearGrade, setConfirmClearGrade] = useState<GradeYear | null>(
    null
  );

  // Custom class modal state (for dual enrollment, external, or non-catalog classes)
  const customDialogRef = useRef<HTMLDialogElement>(null);
  const inspectorDialogRef = useRef<HTMLDialogElement>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false
  );
  const [isCustomOpen, setIsCustomOpen] = useState(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [customCredits, setCustomCredits] = useState('');
  const [customLength, setCustomLength] = useState('');
  const [customFormat, setCustomFormat] = useState('');
  const [customTag, setCustomTag] = useState('');
  const [isCalendarExportOpen, setIsCalendarExportOpen] = useState(false);

  useEffect(() => {
    const dialog = customDialogRef.current;
    if (!dialog) return;
    if (isCustomOpen) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isCustomOpen]);

  const selectedItem = useMemo(
    () => plan.items.find((i) => i.id === selectedItemId) ?? null,
    [plan.items, selectedItemId]
  );

  const mergePartner = useMemo(
    () => (selectedItem ? findMergePartner(plan.items, selectedItem) : null),
    [plan.items, selectedItem]
  );

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobileViewport(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  useEffect(() => {
    const dialog = inspectorDialogRef.current;
    if (!dialog) return;
    if (isMobileViewport && selectedItem) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isMobileViewport, selectedItem]);

  useEffect(() => {
    setCreditsDraft(selectedItem ? String(selectedItem.credits) : '');
  }, [selectedItem]);

  const commitCreditsDraft = useCallback(() => {
    if (skipCreditsBlurRef.current) {
      skipCreditsBlurRef.current = false;
      return;
    }
    if (!selectedItem) return;
    const trimmed = creditsDraft.trim();
    const parsed = Number(trimmed);
    if (!trimmed || !Number.isFinite(parsed) || parsed < 0) {
      setCreditsDraft(String(selectedItem.credits));
      return;
    }
    const rounded = Math.round(parsed * 100) / 100;
    if (rounded === selectedItem.credits) {
      setCreditsDraft(String(selectedItem.credits));
      return;
    }
    const res = onMoveCourse(selectedItem.id, {
      grade: selectedItem.grade,
      startQuarter: selectedItem.startQuarter,
      startPeriod: selectedItem.startPeriod,
      credits: rounded,
    });
    if (!res.ok) {
      onNotify(res.reason || 'Could not update credits.', true);
      setCreditsDraft(String(selectedItem.credits));
    }
  }, [creditsDraft, onMoveCourse, onNotify, selectedItem]);

  useEffect(() => {
    if (!onUndo && !onRedo) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (key === 'z' && !event.shiftKey) {
        if (!canUndo || !onUndo) return;
        event.preventDefault();
        if (onUndo()) onNotify('Undid last change');
      } else if (
        (key === 'z' && event.shiftKey) ||
        (key === 'y' && !event.shiftKey)
      ) {
        if (!canRedo || !onRedo) return;
        event.preventDefault();
        if (onRedo()) onNotify('Redid change');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canRedo, canUndo, onNotify, onRedo, onUndo]);

  const plannedGradesMap = useMemo(() => {
    const map = new Map<string, GradeYear[]>();
    for (const item of plan.items) {
      const list = map.get(item.courseKey) ?? [];
      if (!list.includes(item.grade)) {
        list.push(item.grade);
        list.sort((a, b) => a - b);
        map.set(item.courseKey, list);
      }
    }
    return map;
  }, [plan.items]);

  useEffect(() => {
    return () => {
      activeResizeCleanupRef.current?.();
      activeResizeCleanupRef.current = null;
    };
  }, []);

  const filteredEntries = useMemo(() => {
    const q = deferredQuery.trim();
    const byDept =
      deptFilter === 'all'
        ? entries
        : entries.filter((e) => e.tagSet.has(deptFilter));

    if (!q) return byDept;

    const scored: Array<{ entry: IndexedCourse; score: number }> = [];
    for (const entry of byDept) {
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
  }, [deferredQuery, deptFilter, entries]);

  const targetGradeForAdd: GradeYear =
    activeTab === 'all' ? pickerGrade : activeTab;

  const totalCredits = useMemo(() => sumCredits(plan.items), [plan.items]);
  const visibleGrades: readonly GradeYear[] =
    activeTab === 'all' ? GRADE_YEARS : [activeTab];

  const handleSelectTab = useCallback((tab: PlannerTab) => {
    setActiveTab(tab);
    setSelectedItemId(null);
    setConfirmClearGrade(null);
    if (tab !== 'all') setPickerGrade(tab);
  }, []);

  const handleAdd = useCallback(
    (entry: IndexedCourse) => {
      const result = onAddCourse(entry.key, entry.course, targetGradeForAdd);
      if (!result.ok) {
        onNotify(result.reason || 'Could not add course.', true);
      } else if (result.splitCount && result.splitCount > 1) {
        onNotify(
          `Added ${entry.course.coursename} to Grade ${targetGradeForAdd} in ${result.splitCount} parts`
        );
      } else {
        onNotify(
          `Added ${entry.course.coursename} to Grade ${targetGradeForAdd}`
        );
      }
    },
    [onAddCourse, onNotify, targetGradeForAdd]
  );

  const openAddCustomModal = useCallback(() => {
    setEditingCustomId(null);
    setCustomName('');
    setCustomCode('');
    setCustomCredits('');
    setCustomLength('');
    setCustomFormat('');
    setCustomTag('');
    setIsCustomOpen(true);
  }, []);

  const openEditCustomModal = useCallback(
    (item: FourYearPlan['items'][number]) => {
      setEditingCustomId(item.id);
      setCustomName(item.coursename);
      setCustomCode(item.courseid);
      setCustomCredits(String(item.credits));
      setCustomLength(item.length ?? '');
      setCustomFormat(item.format ?? '');
      setCustomTag(item.primaryTag ?? '');
      setSelectedItemId(null);
      setIsCustomOpen(true);
    },
    []
  );

  const handleAddCustomCourse = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const name = customName.trim();
      if (!name) return;
      const code = customCode.trim().toUpperCase() || 'CUSTOM';
      const credits = customCredits.trim();

      if (editingCustomId && onUpdateCustomCourse) {
        const parsedCredits = Number(credits);
        if (!credits || !Number.isFinite(parsedCredits) || parsedCredits < 0) {
          return;
        }
        const res = onUpdateCustomCourse(editingCustomId, {
          coursename: name,
          courseid: code,
          credits: parsedCredits,
          primaryTag: customTag || undefined,
        });
        if (!res.ok) {
          onNotify(res.reason || 'Could not update custom course.', true);
          return;
        }
        setEditingCustomId(null);
        setIsCustomOpen(false);
        onNotify(`Updated ${name}`);
        return;
      }

      if (!credits || !customLength || !customFormat) return;
      const customKey = `custom-${code.toLowerCase()}-${Date.now().toString(
        36
      )}`;
      const course: CourseType = {
        coursename: name,
        courseid: code,
        credits,
        length: customLength,
        format: customFormat,
        gradelevels: String(targetGradeForAdd),
        description: 'Custom / external course added to 4-year plan.',
        tags: customTag ? [customTag] : undefined,
      };
      const result = onAddCourse(customKey, course, targetGradeForAdd);
      if (!result.ok) {
        onNotify(result.reason || 'Could not add custom course.', true);
        return;
      }
      setCustomName('');
      setCustomCode('');
      setCustomCredits('');
      setCustomLength('');
      setCustomFormat('');
      setCustomTag('');
      setIsCustomOpen(false);
      onNotify(
        result.splitCount && result.splitCount > 1
          ? `Added ${name} to Grade ${targetGradeForAdd} in ${result.splitCount} parts`
          : `Added ${name} to Grade ${targetGradeForAdd}`
      );
    },
    [
      customCode,
      customCredits,
      customFormat,
      customLength,
      customName,
      customTag,
      editingCustomId,
      onAddCourse,
      onNotify,
      onUpdateCustomCourse,
      targetGradeForAdd,
    ]
  );

  const handleStartResize = useCallback(
    (
      e: React.PointerEvent<HTMLSpanElement>,
      item: FourYearPlan['items'][number],
      dir: ResizeDir
    ) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      e.preventDefault();

      const gridEl = e.currentTarget.closest('.planner-grid');
      if (!gridEl) return;

      const qCells = Array.from(
        gridEl.querySelectorAll<HTMLElement>('.planner-cell[data-row="0"]')
      ).sort((a, b) => Number(a.dataset.q) - Number(b.dataset.q));
      const rCells = Array.from(
        gridEl.querySelectorAll<HTMLElement>('.planner-cell[data-q="1"]')
      ).sort((a, b) => Number(a.dataset.row) - Number(b.dataset.row));

      if (qCells.length === 0 || rCells.length === 0) return;

      // Measure track bounds once on pointerdown to avoid layout thrashing on pointermove.
      const qBounds = qCells.map((cell) => {
        const rect = cell.getBoundingClientRect();
        return {
          q: (Number(cell.dataset.q) || 1) as Quarter,
          left: rect.left,
          right: rect.right,
        };
      });
      const rBounds = rCells.map((cell) => {
        const rect = cell.getBoundingClientRect();
        return {
          row: Number(cell.dataset.row) || 0,
          top: rect.top,
          bottom: rect.bottom,
        };
      });

      const findNearestQuarter = (clientX: number): Quarter => {
        let bestQ: Quarter = 1;
        let bestDist = Number.POSITIVE_INFINITY;
        for (const b of qBounds) {
          const dist =
            clientX < b.left
              ? b.left - clientX
              : clientX > b.right
              ? clientX - b.right
              : 0;
          if (dist < bestDist) {
            bestDist = dist;
            bestQ = b.q;
          }
        }
        return bestQ;
      };

      const findNearestRowIndex = (clientY: number): number => {
        let bestRow = 0;
        let bestDist = Number.POSITIVE_INFINITY;
        for (const b of rBounds) {
          const dist =
            clientY < b.top
              ? b.top - clientY
              : clientY > b.bottom
              ? clientY - b.bottom
              : 0;
          if (dist < bestDist) {
            bestDist = dist;
            bestRow = b.row;
          }
        }
        return bestRow;
      };

      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = getResizeCursor(dir);
      document.body.style.userSelect = 'none';

      setResizingId(item.id);
      const initialPreview = {
        grade: item.grade,
        startQuarter: item.startQuarter,
        startPeriod: item.startPeriod,
        spanQuarters: item.spanQuarters,
        spanPeriods: isSpecialPeriod(item.startPeriod) ? 1 : item.spanPeriods,
        valid: true,
      };
      setDropPreview(initialPreview);

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const targetQ = findNearestQuarter(moveEvent.clientX);
        const targetRow = findNearestRowIndex(moveEvent.clientY);
        const next = computeResizedSlot(item, dir, targetQ, targetRow);
        const effSpanPeriods: 1 | 2 | 3 | 4 = isSpecialPeriod(next.startPeriod)
          ? 1
          : next.spanPeriods;
        const conflict = hasSlotConflict(
          plan.items,
          {
            grade: item.grade,
            startQuarter: next.startQuarter,
            spanQuarters: next.spanQuarters,
            startPeriod: next.startPeriod,
            spanPeriods: effSpanPeriods,
          },
          item.id
        );
        const valid = !conflict;
        setDropPreview((prev) => {
          if (
            prev &&
            prev.grade === item.grade &&
            prev.startQuarter === next.startQuarter &&
            prev.startPeriod === next.startPeriod &&
            prev.spanQuarters === next.spanQuarters &&
            prev.spanPeriods === effSpanPeriods &&
            prev.valid === valid
          ) {
            return prev;
          }
          return {
            grade: item.grade,
            startQuarter: next.startQuarter,
            startPeriod: next.startPeriod,
            spanQuarters: next.spanQuarters,
            spanPeriods: effSpanPeriods,
            valid,
          };
        });
      };

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        if (activeResizeCleanupRef.current === cleanup) {
          activeResizeCleanupRef.current = null;
        }
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handleCancel);
        window.removeEventListener('keydown', handleEscape);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        setResizingId(null);
        setDropPreview(null);
      };
      activeResizeCleanupRef.current = cleanup;

      const handleCancel = () => {
        justResizedRef.current = true;
        window.setTimeout(() => {
          justResizedRef.current = false;
        }, 0);
        cleanup();
      };

      const handleEscape = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key === 'Escape') {
          handleCancel();
        }
      };

      const handlePointerUp = () => {
        const finalPreview = dropPreviewRef.current;
        cleanup();
        justResizedRef.current = true;
        window.setTimeout(() => {
          justResizedRef.current = false;
        }, 0);

        if (!finalPreview) return;
        const changed =
          finalPreview.startQuarter !== item.startQuarter ||
          finalPreview.spanQuarters !== item.spanQuarters ||
          finalPreview.startPeriod !== item.startPeriod ||
          finalPreview.spanPeriods !== item.spanPeriods;
        if (!changed) return;

        if (!finalPreview.valid) {
          onNotify('That resize overlaps another course.', true);
          return;
        }

        const res = onMoveCourse(item.id, {
          grade: item.grade,
          startQuarter: finalPreview.startQuarter,
          startPeriod: finalPreview.startPeriod,
          spanQuarters: finalPreview.spanQuarters,
          spanPeriods: finalPreview.spanPeriods,
        });
        if (!res.ok) {
          onNotify(res.reason || 'Could not resize course.', true);
        }
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handleCancel);
      window.addEventListener('keydown', handleEscape);
    },
    [onMoveCourse, onNotify, plan.items]
  );

  const handleDropOnCell = useCallback(
    (grade: GradeYear, startQuarter: Quarter, startPeriod: number) => {
      const sameGradePreview =
        dropPreview && dropPreview.grade === grade ? dropPreview : null;
      const targetQuarter = sameGradePreview?.startQuarter ?? startQuarter;
      const targetPeriod = sameGradePreview?.startPeriod ?? startPeriod;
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
    if (schoolCalendars.length === 0) {
      onNotify('Calendar export is not ready yet.', true);
      return;
    }
    setIsCalendarExportOpen(true);
  }, [onNotify, plan.items.length, schoolCalendars.length]);

  const handleExportIcs = useCallback(
    (grade: GradeYear, calendar: SchoolCalendar) => {
      const fileName = buildFileName(
        ownerName,
        `grade-${grade}-${calendar.schoolYear}.ics`
      );
      downloadFile(
        fileName,
        buildPlanIcs(plan, grade, calendar),
        'text/calendar;charset=utf-8'
      );
      setIsCalendarExportOpen(false);
      onNotify(`Exported ${fileName}`);
    },
    [onNotify, ownerName, plan]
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
            className={`planner-grid ${
              draggingId !== null ? 'is-dragging-any' : ''
            }`}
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
                        data-q={q}
                        data-row={idx}
                        className={`planner-cell ${
                          isSpecial ? 'planner-cell--special' : ''
                        }`}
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

            {/* Full-size drag-and-drop / resize preview matching the target span */}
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
                  draggable={resizingId === null}
                  className={`planner-block ${
                    effectiveSpanPeriods === 1 ? 'planner-block--skinny' : ''
                  } ${isSelected ? 'is-selected' : ''} ${
                    draggingId === item.id || resizingId === item.id
                      ? 'is-dragging'
                      : ''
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
                  onDragStart={() => {
                    if (resizingId !== null) return;
                    setDraggingId(item.id);
                  }}
                  onDragEnd={() => {
                    setDraggingId(null);
                    setDropPreview(null);
                  }}
                  onClick={() => {
                    if (justResizedRef.current) return;
                    setSelectedItemId((prev) =>
                      prev === item.id ? null : item.id
                    );
                  }}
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
                  title={`${item.coursename} (${item.courseid}): click to edit credits, split, or move; drag to move or resize edges`}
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
                  {RESIZE_DIRS.map((dir) => (
                    <span
                      key={dir}
                      aria-hidden="true"
                      draggable={false}
                      className={`planner-resize-handle is-${dir} no-print`}
                      onPointerDown={(e) => handleStartResize(e, item, dir)}
                      onClick={(e) => e.stopPropagation()}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    );
  };

  const renderInspectorBody = () => {
    if (!selectedItem) return null;
    return (
      <>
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
                    ? `B${Math.ceil(p / 2)}–B${Math.ceil(p / 2) + 1} (P${p}–P${
                        p + 3
                      })`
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
              {/* Only Skinny (1), Block (2), and SuperBlock (4) are supported; no 3-period backwards compatibility during development. */}
              <option value={1}>1 (Skinny)</option>
              <option value={2}>2 (Block)</option>
              <option value={4}>4 (SuperBlock)</option>
            </select>
          </label>

          <label className="field">
            <span className="field-label">Credits</span>
            <input
              type="number"
              className="field-input"
              min={0}
              step="any"
              value={creditsDraft}
              onChange={(e) => setCreditsDraft(e.target.value)}
              onBlur={commitCreditsDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  e.stopPropagation();
                  skipCreditsBlurRef.current = true;
                  setCreditsDraft(String(selectedItem.credits));
                  e.currentTarget.blur();
                }
              }}
            />
          </label>
        </div>

        <div className="planner-inspector-actions">
          {mergePartner && onMergeCourse && (
            <button
              type="button"
              className="btn-text"
              onClick={() => {
                const res = onMergeCourse(selectedItem.id);
                if (!res.ok) {
                  onNotify(res.reason || 'Could not merge courses.', true);
                } else {
                  onNotify(`Merged ${selectedItem.coursename} parts`);
                }
              }}
            >
              Merge parts
            </button>
          )}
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
              Split
            </button>
          )}
          {selectedItem.courseKey.startsWith('custom-') ? (
            onUpdateCustomCourse && (
              <button
                type="button"
                className="btn-text"
                onClick={() => openEditCustomModal(selectedItem)}
              >
                Edit details
              </button>
            )
          ) : (
            <button
              type="button"
              className="btn-text"
              onClick={() => onJumpToCourse(selectedItem.courseid)}
            >
              View in catalog
            </button>
          )}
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
      </>
    );
  };

  return (
    <div className="planner-page">
      {/* Left searchable course picker sidebar */}
      <aside className="planner-sidebar no-print" aria-label="Course picker">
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
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
          >
            <option value="all">All departments</option>
            {tags.map((t) => (
              <option key={t.id} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>

          <div className="planner-add-target">
            <span className="field-hint">
              Adding to <strong>Grade {targetGradeForAdd}</strong>
            </span>
            {activeTab === 'all' && (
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
                      pickerGrade === g ? 'is-active' : ''
                    }`}
                    onClick={() => setPickerGrade(g)}
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn-ghost-sm planner-custom-btn"
            onClick={openAddCustomModal}
          >
            <PlusIcon />
            <span>Add Custom Class</span>
          </button>
        </div>

        <ul className="planner-picker-list">
          {filteredEntries.length === 0 ? (
            <li className="diff-empty">No matching courses.</li>
          ) : (
            filteredEntries.map((entry) => {
              const plannedGrades = plannedGradesMap.get(entry.key);
              return (
                <li key={entry.key} className="planner-picker-item">
                  <div className="planner-picker-info">
                    <span className="planner-picker-id">
                      {entry.course.courseid}
                      {plannedGrades && plannedGrades.length > 0 && (
                        <span className="planner-in-plan">
                          In {plannedGrades.map((g) => `${g}th`).join(', ')}
                        </span>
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
                    onClick={() => handleAdd(entry)}
                    aria-label={`Add ${entry.course.coursename} to Grade ${targetGradeForAdd}`}
                  >
                    <PlusIcon />
                    <span>Add</span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </aside>

      {/* Main planner canvas */}
      <div className="planner-main">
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
            <span className="planner-total-pill">
              {totalCredits} total {totalCredits === 1 ? 'credit' : 'credits'}
            </span>
            {onUndo && (
              <button
                type="button"
                className="btn-ghost-sm planner-export-btn"
                onClick={() => {
                  if (onUndo()) onNotify('Undid last change');
                }}
                disabled={!canUndo}
                aria-label="Undo"
                title="Undo last change (Cmd/Ctrl + Z)"
              >
                <RotateCcwIcon />
                <span className="planner-btn-label">Undo</span>
              </button>
            )}
            {onRedo && (
              <button
                type="button"
                className="btn-ghost-sm planner-export-btn"
                onClick={() => {
                  if (onRedo()) onNotify('Redid change');
                }}
                disabled={!canRedo}
                aria-label="Redo"
                title="Redo (Cmd/Ctrl + Shift + Z)"
              >
                <RotateCwIcon />
                <span className="planner-btn-label">Redo</span>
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
              title={
                syncStatus === 'synced'
                  ? 'Saved to your account. Reload other browsers or devices to load updates.'
                  : SYNC_LABELS[syncStatus]
              }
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

        {/* Selected course slot editor bar (desktop) */}
        {selectedItem && !isMobileViewport && (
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
            {renderInspectorBody()}
          </div>
        )}

        {(!selectedItem || isMobileViewport) && (
          <p className="planner-hint no-print">
            {isMobileViewport
              ? 'Tap any course to edit credits, move, or split'
              : 'Click any course to edit credits, split, or move · Drag to move or resize edges'}
          </p>
        )}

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

        <p className="planner-disclaimer no-print">
          Mockup for planning only. Actual periods depend on the school
          schedule.
        </p>
      </div>

      {isCalendarExportOpen && (
        <CalendarExportDialog
          items={plan.items}
          calendars={schoolCalendars}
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
        }? You can restore them with Undo.`}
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

      <dialog
        ref={inspectorDialogRef}
        className="modal-dialog modal-dialog--sm"
        aria-labelledby="mobile-inspector-title"
        onCancel={() => setSelectedItemId(null)}
        onClick={(e) => {
          if (e.target === inspectorDialogRef.current) setSelectedItemId(null);
        }}
      >
        {selectedItem && (
          <div className="modal-card">
            <header className="modal-head">
              <div
                id="mobile-inspector-title"
                className="planner-inspector-title"
              >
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
            </header>
            <div className="modal-form">{renderInspectorBody()}</div>
          </div>
        )}
      </dialog>

      <dialog
        ref={customDialogRef}
        className="modal-dialog modal-dialog--sm"
        aria-labelledby="custom-class-modal-title"
        onCancel={() => setIsCustomOpen(false)}
        onClick={(e) => {
          if (e.target === customDialogRef.current) setIsCustomOpen(false);
        }}
      >
        <div className="modal-card">
          <header className="modal-head">
            <h2 id="custom-class-modal-title" className="modal-title">
              {editingCustomId ? 'Edit Custom Class' : 'Add Custom Class'}
            </h2>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setIsCustomOpen(false)}
              aria-label="Close custom class modal"
            >
              <CloseIcon />
            </button>
          </header>

          <form className="modal-form" onSubmit={handleAddCustomCourse}>
            <label className="field">
              <span className="field-label">
                Course Name <span className="field-req">*</span>
              </span>
              <input
                type="text"
                className="field-input"
                placeholder="e.g. Calculus 3 (Coe College)"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                required
              />
            </label>

            <div className="editor-grid">
              <label className="field">
                <span className="field-label">Code / Label</span>
                <input
                  type="text"
                  className="field-input"
                  placeholder="e.g. COE or DUAL"
                  value={customCode}
                  onChange={(e) => setCustomCode(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">
                  Credits <span className="field-req">*</span>
                </span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="e.g. 5"
                  className="field-input"
                  value={customCredits}
                  onChange={(e) => setCustomCredits(e.target.value)}
                  required
                />
              </label>
            </div>

            {!editingCustomId && (
              <div className="editor-grid">
                <label className="field">
                  <span className="field-label">
                    Length <span className="field-req">*</span>
                  </span>
                  <select
                    className="field-input"
                    value={customLength}
                    onChange={(e) => setCustomLength(e.target.value)}
                    required
                  >
                    <option value="" disabled>
                      Select length
                    </option>
                    <option value="1 Quarter">1 Quarter</option>
                    <option value="1 Semester">1 Semester (2 Quarters)</option>
                    <option value="2 Semesters">
                      2 Semesters (4 Quarters)
                    </option>
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">
                    Format <span className="field-req">*</span>
                  </span>
                  <select
                    className="field-input"
                    value={customFormat}
                    onChange={(e) => setCustomFormat(e.target.value)}
                    required
                  >
                    <option value="" disabled>
                      Select format
                    </option>
                    <option value="Block">Block (2 periods)</option>
                    <option value="Skinny">Skinny (1 period)</option>
                    <option value="SuperBlock">SuperBlock (4 periods)</option>
                  </select>
                </label>
              </div>
            )}

            <label className="field">
              <span className="field-label">Department Color (optional)</span>
              <select
                className="field-input"
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
              >
                <option value="">Default (neutral)</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setIsCustomOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn--primary">
                {editingCustomId ? (
                  <span>Save Changes</span>
                ) : (
                  <>
                    <PlusIcon />
                    <span>Add to Grade {targetGradeForAdd}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </div>
  );
};

export const PlannerView = memo(PlannerViewComponent);
