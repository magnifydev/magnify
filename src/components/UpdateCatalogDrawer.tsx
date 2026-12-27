import { TagDefinition, TAGS } from '../data';
import {
  AdminUserRecord,
  AppConfig,
  CatalogBackupMeta,
  useAdmins,
} from '../hooks';
import {
  MAX_PDF_BYTES,
  ParseLogEntry,
  ParseProgress,
  parseProgramOfStudiesPdf,
  SectionResult,
} from '../services/pdfParser';
import { CourseDataType, CourseEntry, SchoolCalendar } from '../types';
import { isEmptyFieldValue } from '../utils';
import {
  applyCatalogDiff,
  buildCatalogDiff,
  CatalogDiff,
  computeWordDiff,
} from '../utils/catalogDiff';
import { formatPageRanges } from '../utils/pdfTextExtractor';
import { CalendarSettings } from './CalendarSettings';
import { ConfirmDialog } from './ConfirmDialog';
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  DownloadIcon,
  EditIcon,
  PlusIcon,
  RotateCcwIcon,
  TrashIcon,
  UploadIcon,
} from './Icons';
import {
  FC,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

type AdminTab = 'parse' | 'manage' | 'backups' | 'admins' | 'settings';
type DiffTab = 'added' | 'changed' | 'removed';

interface UpdateCatalogDrawerProps {
  onClose: () => void;
  currentCourses: CourseDataType;
  appConfig: AppConfig;
  userEmail: string;
  userUid: string;
  onAddCourse: () => void;
  onEditCourse: (entry: CourseEntry) => void;
  onDeleteCourse: (courseKey: string) => Promise<void>;
  onPublishCatalog: (
    nextCourses: CourseDataType,
    options: {
      schoolYear: string;
      previousSchoolYear?: string;
      createdBy: string;
      label?: string;
    }
  ) => Promise<void>;
  onUpdateAppConfig: (
    next: Partial<
      Pick<AppConfig, 'schoolYear' | 'programOfStudiesPDF' | 'tags'>
    >,
    updatedBy?: string
  ) => Promise<void>;
  onSaveSchoolCalendar: (calendar: SchoolCalendar) => Promise<void>;
  onDeleteSchoolCalendar?: (schoolYear: string) => Promise<void>;
  onListBackups: () => Promise<CatalogBackupMeta[]>;
  onRestoreBackup: (backupId: string, createdBy: string) => Promise<number>;
  onNotify: (message: string, isError?: boolean) => void;
}

const FIELD_LABELS: Record<string, string> = {
  coursename: 'Name',
  courseid: 'Course ID',
  credits: 'Credits',
  length: 'Length',
  format: 'Format',
  gradelevels: 'Grades',
  grading: 'Grading',
  prerequisites: 'Prerequisites',
  corequisite: 'Corequisites',
  subsequent: 'Subsequent',
  fees: 'Fees',
  considerations: 'Considerations',
  courses: 'Bundled Courses',
  description: 'Description',
  tags: 'Tags',
};

const formatDuration = (ms: number): string => {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
};

const LIVE_STATUS_LABELS: Record<ParseProgress['liveStatus'], string> = {
  loading: 'Preparing pages',
  thinking: 'Extracting courses with AI',
  streaming: 'Extracting courses with AI',
  retrying: 'Waiting to retry',
  done: 'Complete',
};

const formatDateTime = (iso?: string): string => {
  if (!iso) return 'Unknown date';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

let lastAdminTab: AdminTab = 'parse';

const UpdateCatalogDrawerComponent: FC<UpdateCatalogDrawerProps> = ({
  onClose,
  currentCourses,
  appConfig,
  userEmail,
  userUid,
  onAddCourse,
  onEditCourse,
  onDeleteCourse,
  onPublishCatalog,
  onUpdateAppConfig,
  onSaveSchoolCalendar,
  onDeleteSchoolCalendar,
  onListBackups,
  onRestoreBackup,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>(() => lastAdminTab);
  useEffect(() => {
    lastAdminTab = activeTab;
  }, [activeTab]);

  // Parse state (leave inputs blank instead of pre-filling current year/URL)
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [schoolYearInput, setSchoolYearInput] = useState('');
  const [pdfUrlInput, setPdfUrlInput] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [progress, setProgress] = useState<ParseProgress | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [parseLogs, setParseLogs] = useState<ParseLogEntry[]>([]);
  const [parseSections, setParseSections] = useState<SectionResult[]>([]);
  const [parseModelName, setParseModelName] = useState('');
  const [parseMode, setParseMode] = useState<'text' | 'visual' | undefined>(
    undefined
  );
  const [skippedPages, setSkippedPages] = useState<number[]>([]);
  const [detectedYear, setDetectedYear] = useState<string | undefined>(
    undefined
  );

  // Diff & publish state
  const [diff, setDiff] = useState<CatalogDiff | null>(null);
  const [diffBaseCourses, setDiffBaseCourses] = useState<CourseDataType | null>(
    null
  );
  const isDiffStale =
    diff !== null &&
    diffBaseCourses !== null &&
    currentCourses !== diffBaseCourses;
  const [diffTab, setDiffTab] = useState<DiffTab>('added');
  const [reviewedTabs, setReviewedTabs] = useState<Set<DiffTab>>(new Set());
  const [diffQuery, setDiffQuery] = useState('');
  const [selectedAdded, setSelectedAdded] = useState<Set<string>>(new Set());
  const [selectedChanged, setSelectedChanged] = useState<Set<string>>(
    new Set()
  );
  const [selectedRemoved, setSelectedRemoved] = useState<Set<string>>(
    new Set()
  );
  const [isPublishing, setIsPublishing] = useState(false);

  // Manage courses state
  const [manageQuery, setManageQuery] = useState('');
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{
    key: string;
    name: string;
  } | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const managedEntries = useMemo(() => {
    const q = manageQuery.trim().toLowerCase();
    return Object.entries(currentCourses)
      .map(([key, course]) => ({ key, course }))
      .sort((a, b) => a.course.coursename.localeCompare(b.course.coursename))
      .filter(({ course }) => {
        if (!q) return true;
        return (
          course.coursename.toLowerCase().includes(q) ||
          course.courseid.toLowerCase().includes(q)
        );
      });
  }, [currentCourses, manageQuery]);

  const handleManageDelete = useCallback(
    async (key: string, name: string) => {
      setDeletingKey(key);
      try {
        await onDeleteCourse(key);
        setConfirmDeleteTarget(null);
        onNotify(`Deleted "${name}"`);
      } catch {
        onNotify('Could not delete course.', true);
      } finally {
        setDeletingKey(null);
      }
    },
    [onDeleteCourse, onNotify]
  );

  // Backups state
  const [backups, setBackups] = useState<CatalogBackupMeta[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  // Admins state
  const {
    admins,
    loading: loadingAdmins,
    loadAdmins,
    addAdmin,
    removeAdmin,
  } = useAdmins();
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [confirmRemoveAdmin, setConfirmRemoveAdmin] =
    useState<AdminUserRecord | null>(null);
  const [removingAdmin, setRemovingAdmin] = useState(false);

  // Settings state
  const tagDialogRef = useRef<HTMLDialogElement>(null);
  const [settingsYear, setSettingsYear] = useState(appConfig.schoolYear);
  const [settingsPdfUrl, setSettingsPdfUrl] = useState(
    appConfig.programOfStudiesPDF
  );
  const [editingTagKey, setEditingTagKey] = useState<string | null>(null);
  const [confirmRemoveTag, setConfirmRemoveTag] =
    useState<TagDefinition | null>(null);
  const [confirmResetTags, setConfirmResetTags] = useState(false);
  const [newTagId, setNewTagId] = useState('');
  const [newTagLabel, setNewTagLabel] = useState('');
  const [newTagValue, setNewTagValue] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingTags, setSavingTags] = useState(false);

  const generalDirty = useMemo(
    () =>
      settingsYear.trim() !== appConfig.schoolYear ||
      settingsPdfUrl.trim() !== appConfig.programOfStudiesPDF,
    [
      appConfig.programOfStudiesPDF,
      appConfig.schoolYear,
      settingsPdfUrl,
      settingsYear,
    ]
  );

  useEffect(() => {
    if (generalDirty) return;
    setSettingsYear(appConfig.schoolYear);
    setSettingsPdfUrl(appConfig.programOfStudiesPDF);
  }, [appConfig.programOfStudiesPDF, appConfig.schoolYear, generalDirty]);

  useEffect(() => {
    const dialog = tagDialogRef.current;
    if (!dialog) return;
    if (editingTagKey !== null) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [editingTagKey]);

  const persistTags = useCallback(
    async (nextTags: TagDefinition[], successMessage: string) => {
      setSavingTags(true);
      try {
        await onUpdateAppConfig({ tags: nextTags }, userEmail || 'Admin');
        onNotify(successMessage);
        return true;
      } catch {
        onNotify('Failed to save tags.', true);
        return false;
      } finally {
        setSavingTags(false);
      }
    },
    [onNotify, onUpdateAppConfig, userEmail]
  );

  const openAddTagModal = useCallback(() => {
    setNewTagId('');
    setNewTagLabel('');
    setNewTagValue('');
    setEditingTagKey('__new__');
  }, []);

  const openEditTagModal = useCallback((tag: TagDefinition) => {
    setNewTagId(tag.id);
    setNewTagLabel(tag.label);
    setNewTagValue(tag.value === tag.label ? '' : tag.value);
    setEditingTagKey(tag.id);
  }, []);

  const handleSaveTagModal = useCallback(async () => {
    const id = newTagId
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const label = newTagLabel.trim();
    const value = newTagValue.trim() || label;
    if (!id || !label) {
      onNotify('Enter both a prefix code (e.g. ROB) and display label.', true);
      return;
    }
    const isNew = editingTagKey === '__new__';
    if (
      appConfig.tags.some(
        (t) => t.id === id && (isNew || t.id !== editingTagKey)
      )
    ) {
      onNotify(`Tag code "${id}" already exists.`, true);
      return;
    }
    const nextTags = isNew
      ? [...appConfig.tags, { id, label, value }]
      : appConfig.tags.map((t) =>
          t.id === editingTagKey ? { id, label, value } : t
        );
    const ok = await persistTags(
      nextTags,
      isNew ? `Added tag "${label}"` : `Updated tag "${label}"`
    );
    if (ok) setEditingTagKey(null);
  }, [
    appConfig.tags,
    editingTagKey,
    newTagId,
    newTagLabel,
    newTagValue,
    onNotify,
    persistTags,
  ]);

  const handleRemoveTag = useCallback(
    async (tag: TagDefinition) => {
      const nextTags = appConfig.tags.filter((t) => t.id !== tag.id);
      const ok = await persistTags(nextTags, `Removed tag "${tag.label}"`);
      if (ok) setConfirmRemoveTag(null);
    },
    [appConfig.tags, persistTags]
  );

  const handleMoveTag = useCallback(
    async (index: number, delta: -1 | 1) => {
      const nextIdx = index + delta;
      if (nextIdx < 0 || nextIdx >= appConfig.tags.length) return;
      const nextTags = [...appConfig.tags];
      const [moved] = nextTags.splice(index, 1);
      nextTags.splice(nextIdx, 0, moved);
      await persistTags(nextTags, 'Updated tag order');
    },
    [appConfig.tags, persistTags]
  );

  const handleResetTags = useCallback(async () => {
    const ok = await persistTags([...TAGS], 'Reset tags to defaults');
    if (ok) setConfirmResetTags(false);
  }, [persistTags]);

  const refreshBackups = useCallback(async () => {
    setLoadingBackups(true);
    try {
      const list = await onListBackups();
      setBackups(list);
    } catch {
      onNotify('Could not load backups.', true);
    } finally {
      setLoadingBackups(false);
    }
  }, [onListBackups, onNotify]);

  useEffect(() => {
    if (activeTab === 'backups') refreshBackups();
    if (activeTab === 'admins') {
      loadAdmins().catch(() => {
        onNotify('Could not load admins.', true);
      });
    }
  }, [activeTab, loadAdmins, onNotify, refreshBackups]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isParsing) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isParsing]);

  const handleClose = useCallback(() => {
    if (isPublishing || isRestoring) return;
    if (isParsing) {
      abortRef.current?.abort();
      setIsParsing(false);
    }
    onClose();
  }, [isParsing, isPublishing, isRestoring, onClose]);

  const handleFilePick = useCallback((file: File | null) => {
    setParseError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (
      file.type !== 'application/pdf' &&
      !file.name.toLowerCase().endsWith('.pdf')
    ) {
      setParseError('Please choose a PDF file.');
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setParseError(
        `File is ${(file.size / (1024 * 1024)).toFixed(
          1
        )} MB. Please choose a PDF under 50 MB.`
      );
      return;
    }
    setSelectedFile(file);
  }, []);

  const handleExportJson = useCallback(() => {
    const sorted: Record<string, Record<string, unknown>> = {};
    for (const key of Object.keys(currentCourses).sort()) {
      const course = currentCourses[key];
      const sortedCourse: Record<string, unknown> = {};
      for (const field of Object.keys(course).sort()) {
        const val = course[field as keyof typeof course];
        if (val !== undefined) sortedCourse[field] = val;
      }
      sorted[key] = sortedCourse;
    }
    const blob = new Blob([`${JSON.stringify(sorted, null, 2)}\n`], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'coursedata.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(
      `Exported ${Object.keys(sorted).length} courses to coursedata.json`
    );
  }, [currentCourses, onNotify]);

  const handleStartParse = useCallback(async () => {
    if (!selectedFile || isParsing) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setIsParsing(true);
    setParseError(null);
    setParseWarnings([]);
    setParseLogs([]);
    setParseSections([]);
    setParseModelName('');
    setParseMode(undefined);
    setSkippedPages([]);
    setDetectedYear(undefined);
    setDiff(null);
    setReviewedTabs(new Set());
    setDiffQuery('');

    try {
      const result = await parseProgramOfStudiesPdf(
        selectedFile,
        (nextProgress) => setProgress(nextProgress),
        controller.signal
      );

      setDetectedYear(result.schoolYear);
      if (result.schoolYear) {
        setSchoolYearInput((prev) => prev.trim() || result.schoolYear || '');
      }
      setParseSections(result.sections);
      setParseModelName(result.modelName);
      setParseMode(result.extractionMode);
      setSkippedPages(result.skippedPages ?? []);

      const nextDiff = buildCatalogDiff(currentCourses, result.courses);
      setDiffBaseCourses(currentCourses);
      setDiff(nextDiff);
      setParseWarnings(result.warnings);
      setParseLogs(result.logs);
      setSelectedAdded(new Set(nextDiff.added.map((i) => i.key)));
      // Select all changed courses by default (including typos/formatting)
      setSelectedChanged(new Set(nextDiff.changed.map((i) => i.key)));
      // Safety: never auto-check Removed courses for deletion
      setSelectedRemoved(new Set());
      const initialTab: DiffTab =
        nextDiff.added.length > 0
          ? 'added'
          : nextDiff.changed.length > 0
          ? 'changed'
          : 'removed';
      setDiffTab(initialTab);
      setReviewedTabs(new Set([initialTab]));
    } catch (error) {
      if (!controller.signal.aborted) {
        setParseError(
          error instanceof Error ? error.message : 'Failed to parse PDF.'
        );
      }
    } finally {
      setIsParsing(false);
      abortRef.current = null;
    }
  }, [currentCourses, isParsing, selectedFile]);

  const handleCancelParse = useCallback(() => {
    abortRef.current?.abort();
    setIsParsing(false);
  }, []);

  const toggleSetItem = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    key: string
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const totalSelectedChanges = useMemo(
    () => selectedAdded.size + selectedChanged.size + selectedRemoved.size,
    [selectedAdded.size, selectedChanged.size, selectedRemoved.size]
  );

  const normalizedDiffQuery = diffQuery.trim().toLowerCase();

  const visibleAdded = useMemo(() => {
    if (!diff) return [];
    if (!normalizedDiffQuery) return diff.added;
    return diff.added.filter(
      (item) =>
        item.course.coursename.toLowerCase().includes(normalizedDiffQuery) ||
        item.course.courseid.toLowerCase().includes(normalizedDiffQuery)
    );
  }, [diff, normalizedDiffQuery]);

  const visibleChanged = useMemo(() => {
    if (!diff) return [];
    if (!normalizedDiffQuery) return diff.changed;
    return diff.changed.filter(
      (item) =>
        item.after.coursename.toLowerCase().includes(normalizedDiffQuery) ||
        item.after.courseid.toLowerCase().includes(normalizedDiffQuery)
    );
  }, [diff, normalizedDiffQuery]);

  const visibleRemoved = useMemo(() => {
    if (!diff) return [];
    if (!normalizedDiffQuery) return diff.removed;
    return diff.removed.filter(
      (item) =>
        item.course.coursename.toLowerCase().includes(normalizedDiffQuery) ||
        item.course.courseid.toLowerCase().includes(normalizedDiffQuery)
    );
  }, [diff, normalizedDiffQuery]);

  const failedSections = useMemo(
    () => parseSections.filter((s) => s.status === 'error'),
    [parseSections]
  );

  const allTabsReviewed = reviewedTabs.size === 3;

  const handleSelectDiffTab = useCallback((tab: DiffTab) => {
    setDiffTab(tab);
    setReviewedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, []);

  const handlePublish = useCallback(async () => {
    if (
      !diff ||
      isDiffStale ||
      isPublishing ||
      totalSelectedChanges === 0 ||
      !allTabsReviewed
    )
      return;

    setIsPublishing(true);
    setParseError(null);
    try {
      const nextCourses = applyCatalogDiff(
        currentCourses,
        diff,
        selectedAdded,
        selectedChanged,
        selectedRemoved
      );
      const yearLabel =
        schoolYearInput.trim() || detectedYear || appConfig.schoolYear;
      await onPublishCatalog(nextCourses, {
        schoolYear: yearLabel,
        previousSchoolYear: appConfig.schoolYear,
        createdBy: userEmail || 'Admin',
        label: `AI import (+${selectedAdded.size} / ~${selectedChanged.size} / -${selectedRemoved.size})`,
      });
      setDiff(null);
      setDiffBaseCourses(null);
      setReviewedTabs(new Set());
      setSelectedFile(null);
      setProgress(null);
      setSchoolYearInput('');
      setPdfUrlInput('');
      setDetectedYear(undefined);
      let configError = false;
      try {
        await onUpdateAppConfig(
          {
            schoolYear: yearLabel,
            programOfStudiesPDF:
              pdfUrlInput.trim() || appConfig.programOfStudiesPDF,
          },
          userEmail || 'Admin'
        );
      } catch {
        configError = true;
      }
      if (configError) {
        onNotify(
          `Published ${totalSelectedChanges} update${
            totalSelectedChanges === 1 ? '' : 's'
          }, but could not update catalog settings.`,
          true
        );
      } else {
        onNotify(
          `Published ${totalSelectedChanges} update${
            totalSelectedChanges === 1 ? '' : 's'
          } (snapshot saved)`
        );
      }
      onClose();
    } catch (error) {
      setParseError(
        error instanceof Error
          ? error.message
          : 'Failed to publish updates. Check Firebase permissions.'
      );
    } finally {
      setIsPublishing(false);
    }
  }, [
    allTabsReviewed,
    appConfig.programOfStudiesPDF,
    appConfig.schoolYear,
    currentCourses,
    detectedYear,
    isDiffStale,
    diff,
    isPublishing,
    onClose,
    onNotify,
    onPublishCatalog,
    onUpdateAppConfig,
    pdfUrlInput,
    schoolYearInput,
    selectedAdded,
    selectedChanged,
    selectedRemoved,
    totalSelectedChanges,
    userEmail,
  ]);

  const handleRestore = useCallback(
    async (backupId: string) => {
      setIsRestoring(true);
      try {
        const count = await onRestoreBackup(backupId, userEmail || 'Admin');
        setConfirmRestoreId(null);
        await refreshBackups();
        onNotify(`Restored ${count} courses from backup`);
      } catch (error) {
        onNotify(
          error instanceof Error ? error.message : 'Failed to restore backup.',
          true
        );
      } finally {
        setIsRestoring(false);
      }
    },
    [onNotify, onRestoreBackup, refreshBackups, userEmail]
  );

  const handleAddAdmin = useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setAdminError(null);
      setAddingAdmin(true);
      try {
        await addAdmin(newAdminEmail, 5);
        setNewAdminEmail('');
        onNotify('Admin added');
      } catch (error) {
        setAdminError(
          error instanceof Error ? error.message : 'Could not add admin.'
        );
      } finally {
        setAddingAdmin(false);
      }
    },
    [addAdmin, newAdminEmail, onNotify]
  );

  const handleRemoveAdmin = useCallback(
    async (admin: AdminUserRecord) => {
      setRemovingAdmin(true);
      try {
        await removeAdmin(admin);
        setConfirmRemoveAdmin(null);
        onNotify(`Removed ${admin.email}`);
      } catch {
        onNotify('Could not remove admin.', true);
      } finally {
        setRemovingAdmin(false);
      }
    },
    [onNotify, removeAdmin]
  );

  const handleSaveSettings = useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmedYear = settingsYear.trim();
      const trimmedUrl = settingsPdfUrl.trim();
      if (!trimmedYear || !trimmedUrl) {
        onNotify('School year and PDF URL cannot be blank.', true);
        return;
      }
      setSavingSettings(true);
      try {
        await onUpdateAppConfig(
          {
            schoolYear: trimmedYear,
            programOfStudiesPDF: trimmedUrl,
          },
          userEmail || 'Admin'
        );
        onNotify('Catalog settings saved');
      } catch {
        onNotify('Failed to save settings.', true);
      } finally {
        setSavingSettings(false);
      }
    },
    [onNotify, onUpdateAppConfig, settingsPdfUrl, settingsYear, userEmail]
  );

  const progressPct = (() => {
    if (!progress) return 0;
    if (progress.phase === 'done') return 100;
    if (progress.phase === 'reading') return 2;
    if (progress.phase === 'toc') {
      return progress.inFlightChars > 0 ? 8 : 5;
    }
    if (progress.totalSections <= 0) return 10;
    const inFlightFraction = Math.min(0.85, progress.inFlightChars / 6000);
    const doneRatio =
      (progress.completedSections + inFlightFraction) / progress.totalSections;
    return Math.min(99, Math.round(10 + doneRatio * 90));
  })();

  const elapsedMs = progress ? Math.max(0, nowTick - progress.startedAt) : 0;
  const remainingSections = progress
    ? Math.max(0, progress.totalSections - progress.completedSections)
    : 0;
  const etaMs =
    progress &&
    progress.phase === 'sections' &&
    progress.avgSectionMs &&
    remainingSections > 0
      ? Math.max(0, progress.avgSectionMs * remainingSections)
      : undefined;

  return (
    <section className="manage-page" aria-labelledby="catalog-studio-title">
      <header className="manage-header">
        <div>
          <h1 id="catalog-studio-title" className="manage-title">
            Catalog Studio
          </h1>
          <p className="drawer-subtitle">
            Add, edit, or delete classes, bulk import PDFs &amp; manage backups
          </p>
        </div>
      </header>

      <div className="admin-tabs" role="tablist" aria-label="Admin sections">
        {(
          [
            ['parse', 'Import PDF'],
            ['manage', 'Manage'],
            ['backups', 'Backups'],
            ['admins', 'Admins'],
            ['settings', 'Settings'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`admin-tab ${activeTab === id ? 'is-active' : ''}`}
            onClick={() => setActiveTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="drawer-body">
        {activeTab === 'parse' && (
          <>
            {parseError && (
              <div className="form-alert form-alert--error" role="alert">
                <span>{parseError}</span>
              </div>
            )}

            {!isParsing && !diff && (
              <div className="admin-stack">
                <div
                  className={`pdf-dropzone ${isDragging ? 'is-dragging' : ''} ${
                    selectedFile ? 'has-file' : ''
                  }`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    handleFilePick(e.dataTransfer.files?.[0] ?? null);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) =>
                      handleFilePick(e.target.files?.[0] ?? null)
                    }
                  />
                  <span className="pdf-dropzone-icon">
                    <UploadIcon />
                  </span>
                  {selectedFile ? (
                    <>
                      <strong>{selectedFile.name}</strong>
                      <span className="field-hint">
                        {(selectedFile.size / (1024 * 1024)).toFixed(1)} MB ·
                        Click to replace
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>Drop Program of Studies PDF here</strong>
                      <span className="field-hint">
                        or click to browse (max 50 MB · extracts text locally
                        for fast, low-quota AI parsing)
                      </span>
                    </>
                  )}
                </div>

                <div className="editor-grid">
                  <label className="field">
                    <span className="field-label">School Year (optional)</span>
                    <input
                      type="text"
                      className="field-input"
                      placeholder={appConfig.schoolYear}
                      value={schoolYearInput}
                      onChange={(e) => setSchoolYearInput(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">
                      Official PDF Link (optional)
                    </span>
                    <input
                      type="url"
                      className="field-input"
                      placeholder="https://…"
                      value={pdfUrlInput}
                      onChange={(e) => setPdfUrlInput(e.target.value)}
                    />
                  </label>
                </div>

                <div className="admin-callout">
                  <p>
                    Your browser reads the PDF text locally, then Google Gemini
                    AI converts each batch of course pages into structured data.
                    Nothing changes live until you review the diff and click{' '}
                    <strong>Publish</strong>. A backup snapshot is saved when
                    publishing.
                  </p>
                </div>
              </div>
            )}

            {isParsing && progress && (
              <div className="parse-progress">
                <div className="parse-progress-head">
                  <strong>{progress.currentSection}</strong>
                  <span>{progressPct}%</span>
                </div>
                <div className="parse-progress-track">
                  <div
                    className="parse-progress-bar is-active"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <p className="field-hint parse-stats-line">
                  <span>{progress.modelName || 'Loading…'}</span>
                  <span>Elapsed: {formatDuration(elapsedMs)}</span>
                  <span>
                    {etaMs !== undefined
                      ? `~${formatDuration(etaMs)} left`
                      : progress.phase === 'sections'
                      ? 'Estimating time…'
                      : 'Reading TOC…'}
                  </span>
                  <span>
                    Courses:{' '}
                    <strong>
                      {progress.coursesFound + progress.inFlightCourses}
                    </strong>
                  </span>
                </p>

                <div className="parse-live-box" aria-live="polite">
                  <div className="parse-live-head">
                    <strong>
                      {LIVE_STATUS_LABELS[progress.liveStatus]}
                      {progress.liveStatus !== 'done' && (
                        <span className="parse-ellipsis" aria-hidden="true">
                          <span>.</span>
                          <span>.</span>
                          <span>.</span>
                        </span>
                      )}
                    </strong>
                    {progress.lastCourseName &&
                      progress.liveStatus === 'streaming' && (
                        <span className="parse-live-course">
                          {progress.lastCourseName}
                        </span>
                      )}
                  </div>
                  {progress.liveThought && (
                    <p className="parse-live-thought">{progress.liveThought}</p>
                  )}
                </div>

                {progress.logs.length > 0 && (
                  <details className="parse-log-details" open>
                    <summary className="parse-report-summary">
                      Activity log ({progress.logs.length})
                    </summary>
                    <ul className="parse-log-list">
                      {progress.logs.map((entry, idx) => (
                        <li
                          key={idx}
                          className={`parse-log-item is-${entry.level}`}
                        >
                          <span className="parse-log-time">{entry.time}</span>
                          <span className="parse-log-msg">{entry.message}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {progress.sections.length > 0 && (
                  <ul className="parse-section-list">
                    {progress.sections.map((sec) => (
                      <li
                        key={sec.name}
                        className={`parse-section-item is-${sec.status}`}
                      >
                        <span className="parse-section-name">{sec.name}</span>
                        <span className="parse-section-meta">
                          {sec.status === 'done' && `${sec.count} unique`}
                          {sec.status === 'parsing' &&
                            (sec.liveCount && sec.liveCount > 0
                              ? `Extracting (${sec.liveCount})…`
                              : 'Reading…')}
                          {sec.status === 'pending' && 'Queued'}
                          {sec.status === 'error' && 'Failed'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {diff && !isParsing && (
              <div className="diff-view">
                {(parseWarnings.length > 0 || failedSections.length > 0) && (
                  <div
                    className={`form-alert ${
                      failedSections.length > 0
                        ? 'form-alert--error'
                        : 'form-alert--warn'
                    }`}
                  >
                    <span className="diff-warn-title">
                      <AlertTriangleIcon />
                      {failedSections.length > 0
                        ? `${failedSections.length} section${
                            failedSections.length === 1 ? '' : 's'
                          } failed. Review Removed carefully`
                        : `${parseWarnings.length} notice${
                            parseWarnings.length === 1 ? '' : 's'
                          } during parse`}
                    </span>
                    <ul className="diff-warn-list">
                      {parseWarnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {parseSections.length > 0 && (
                  <details className="parse-report">
                    <summary className="parse-report-summary">
                      <span>
                        Parse report: {parseSections.length} batch
                        {parseSections.length === 1 ? '' : 'es'}
                        {parseMode ? ` (${parseMode} mode)` : ''}
                        {parseModelName ? ` · ${parseModelName}` : ''}
                        {detectedYear ? ` · Detected ${detectedYear}` : ''}
                      </span>
                    </summary>
                    {skippedPages.length > 0 && (
                      <p className="field-hint parse-skipped-note">
                        Skipped {skippedPages.length} non-course page
                        {skippedPages.length === 1 ? '' : 's'}:{' '}
                        {formatPageRanges(skippedPages)}
                      </p>
                    )}
                    <ul className="parse-section-list">
                      {parseSections.map((sec) => (
                        <li
                          key={sec.name}
                          className={`parse-section-item is-${sec.status}`}
                        >
                          <span className="parse-section-name">{sec.name}</span>
                          <span className="parse-section-meta">
                            {sec.status === 'done'
                              ? `${sec.count} unique`
                              : sec.status === 'error'
                              ? 'Failed'
                              : sec.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {parseLogs.length > 0 && (
                      <ul className="parse-log-list">
                        {parseLogs.map((entry, idx) => (
                          <li
                            key={idx}
                            className={`parse-log-item is-${entry.level}`}
                          >
                            <span className="parse-log-time">{entry.time}</span>
                            <span className="parse-log-msg">
                              {entry.message}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </details>
                )}

                {isDiffStale && (
                  <div className="form-alert form-alert--warn" role="alert">
                    <span>
                      The live catalog changed after this diff was generated.
                      Click Start over and re-import before publishing so manual
                      edits are not overwritten.
                    </span>
                  </div>
                )}

                <div className="diff-summary">
                  <span>
                    <strong>{diff.unchangedCount}</strong> unchanged
                  </span>
                  <button
                    type="button"
                    className="btn-text"
                    onClick={() => {
                      setDiff(null);
                      setDiffBaseCourses(null);
                      setProgress(null);
                      setParseSections([]);
                    }}
                  >
                    Start over
                  </button>
                </div>

                <div className="diff-tabs">
                  <button
                    type="button"
                    className={`diff-tab ${
                      diffTab === 'added' ? 'is-active' : ''
                    }`}
                    onClick={() => handleSelectDiffTab('added')}
                  >
                    Added ({diff.added.length})
                    {reviewedTabs.has('added') && (
                      <CheckIcon className="diff-tab-check" />
                    )}
                  </button>
                  <button
                    type="button"
                    className={`diff-tab ${
                      diffTab === 'changed' ? 'is-active' : ''
                    }`}
                    onClick={() => handleSelectDiffTab('changed')}
                  >
                    Changed ({diff.changed.length})
                    {reviewedTabs.has('changed') && (
                      <CheckIcon className="diff-tab-check" />
                    )}
                  </button>
                  <button
                    type="button"
                    className={`diff-tab ${
                      diffTab === 'removed' ? 'is-active' : ''
                    }`}
                    onClick={() => handleSelectDiffTab('removed')}
                  >
                    Removed ({diff.removed.length})
                    {reviewedTabs.has('removed') && (
                      <CheckIcon className="diff-tab-check" />
                    )}
                  </button>
                </div>

                <div className="diff-toolbar">
                  <input
                    type="search"
                    className="field-input diff-search"
                    placeholder="Filter by course name or ID…"
                    value={diffQuery}
                    onChange={(e) => setDiffQuery(e.target.value)}
                    aria-label="Filter diff results"
                  />
                </div>

                {diffTab === 'removed' && diff.removed.length > 0 && (
                  <p className="field-hint">
                    Removed courses start unchecked for safety. Only check
                    courses you confirmed are actually removed from the PDF.
                  </p>
                )}

                <div className="diff-bulk-actions">
                  {diffTab === 'added' && visibleAdded.length > 0 && (
                    <>
                      <button
                        type="button"
                        className="btn-text"
                        onClick={() =>
                          setSelectedAdded((prev) => {
                            const next = new Set(prev);
                            visibleAdded.forEach((i) => next.add(i.key));
                            return next;
                          })
                        }
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        className="btn-text"
                        onClick={() =>
                          setSelectedAdded((prev) => {
                            const next = new Set(prev);
                            visibleAdded.forEach((i) => next.delete(i.key));
                            return next;
                          })
                        }
                      >
                        Select none
                      </button>
                    </>
                  )}
                  {diffTab === 'changed' && visibleChanged.length > 0 && (
                    <>
                      <button
                        type="button"
                        className="btn-text"
                        onClick={() =>
                          setSelectedChanged((prev) => {
                            const next = new Set(prev);
                            visibleChanged.forEach((i) => next.add(i.key));
                            return next;
                          })
                        }
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        className="btn-text"
                        onClick={() =>
                          setSelectedChanged((prev) => {
                            const next = new Set(prev);
                            visibleChanged.forEach((i) => next.delete(i.key));
                            return next;
                          })
                        }
                      >
                        Select none
                      </button>
                    </>
                  )}
                  {diffTab === 'removed' && visibleRemoved.length > 0 && (
                    <>
                      <button
                        type="button"
                        className="btn-text"
                        onClick={() =>
                          setSelectedRemoved((prev) => {
                            const next = new Set(prev);
                            visibleRemoved.forEach((i) => next.add(i.key));
                            return next;
                          })
                        }
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        className="btn-text"
                        onClick={() =>
                          setSelectedRemoved((prev) => {
                            const next = new Set(prev);
                            visibleRemoved.forEach((i) => next.delete(i.key));
                            return next;
                          })
                        }
                      >
                        Select none
                      </button>
                    </>
                  )}
                </div>

                <ul className="diff-list">
                  {diffTab === 'added' &&
                    (visibleAdded.length === 0 ? (
                      <li className="diff-empty">
                        {diff.added.length === 0
                          ? 'No new courses detected.'
                          : 'No added courses match your filter.'}
                      </li>
                    ) : (
                      visibleAdded.map((item) => (
                        <li key={item.key} className="diff-card diff-card--add">
                          <label className="diff-card-head">
                            <input
                              type="checkbox"
                              checked={selectedAdded.has(item.key)}
                              onChange={() =>
                                toggleSetItem(setSelectedAdded, item.key)
                              }
                            />
                            <span className="diff-card-title">
                              {item.course.coursename}
                            </span>
                            <span className="diff-card-id">
                              {item.course.courseid}
                            </span>
                          </label>
                          <p className="diff-card-meta">
                            {item.course.credits} credits · {item.course.length}{' '}
                            · Grades {item.course.gradelevels}
                          </p>
                        </li>
                      ))
                    ))}

                  {diffTab === 'changed' &&
                    (visibleChanged.length === 0 ? (
                      <li className="diff-empty">
                        {diff.changed.length === 0
                          ? 'No changed courses detected.'
                          : 'No changed courses match your filter.'}
                      </li>
                    ) : (
                      visibleChanged.map((item) => {
                        const visibleFields = item.fieldDiffs;
                        return (
                          <li key={item.key} className="diff-card">
                            <label className="diff-card-head">
                              <input
                                type="checkbox"
                                checked={selectedChanged.has(item.key)}
                                onChange={() =>
                                  toggleSetItem(setSelectedChanged, item.key)
                                }
                              />
                              <span className="diff-card-title">
                                {item.after.coursename}
                              </span>
                              <span className="diff-card-id">
                                {item.after.courseid}
                              </span>
                            </label>
                            <dl className="diff-fields">
                              {visibleFields.map((fd) => {
                                const isLong =
                                  fd.before.length > 60 || fd.after.length > 60;
                                return (
                                  <div
                                    key={fd.field}
                                    className="diff-field-row"
                                  >
                                    <dt>
                                      {FIELD_LABELS[fd.field] ?? fd.field}
                                    </dt>
                                    <dd>
                                      {isLong && fd.before && fd.after ? (
                                        <p className="diff-inline-text">
                                          {computeWordDiff(
                                            fd.before,
                                            fd.after
                                          ).map((tok, idx) =>
                                            tok.type === 'removed' ? (
                                              <del
                                                key={idx}
                                                className="diff-tok-del"
                                              >
                                                {tok.value}
                                              </del>
                                            ) : tok.type === 'added' ? (
                                              <ins
                                                key={idx}
                                                className="diff-tok-ins"
                                              >
                                                {tok.value}
                                              </ins>
                                            ) : (
                                              <span key={idx}>{tok.value}</span>
                                            )
                                          )}
                                        </p>
                                      ) : (
                                        <div className="diff-inline-pair">
                                          {fd.before && (
                                            <span className="diff-before">
                                              {fd.before}
                                            </span>
                                          )}
                                          {fd.before && (
                                            <span
                                              className="diff-arrow"
                                              aria-hidden="true"
                                            >
                                              →
                                            </span>
                                          )}
                                          <span className="diff-after">
                                            {fd.after ||
                                              (isEmptyFieldValue(fd.before)
                                                ? '(cleared — hidden on card)'
                                                : '(removed)')}
                                          </span>
                                        </div>
                                      )}
                                    </dd>
                                  </div>
                                );
                              })}
                              {item.previousKey !== item.key &&
                                visibleFields.length === 0 && (
                                  <div className="diff-field-row">
                                    <dt>Database Key</dt>
                                    <dd>
                                      <div className="diff-inline-pair">
                                        <span className="diff-before">
                                          {item.previousKey}
                                        </span>
                                        <span
                                          className="diff-arrow"
                                          aria-hidden="true"
                                        >
                                          →
                                        </span>
                                        <span className="diff-after">
                                          {item.key}
                                        </span>
                                      </div>
                                    </dd>
                                  </div>
                                )}
                            </dl>
                          </li>
                        );
                      })
                    ))}

                  {diffTab === 'removed' &&
                    (visibleRemoved.length === 0 ? (
                      <li className="diff-empty">
                        {diff.removed.length === 0
                          ? 'No removed courses detected.'
                          : 'No removed courses match your filter.'}
                      </li>
                    ) : (
                      visibleRemoved.map((item) => (
                        <li
                          key={item.key}
                          className="diff-card diff-card--remove"
                        >
                          <label className="diff-card-head">
                            <input
                              type="checkbox"
                              checked={selectedRemoved.has(item.key)}
                              onChange={() =>
                                toggleSetItem(setSelectedRemoved, item.key)
                              }
                            />
                            <span className="diff-card-title">
                              {item.course.coursename}
                            </span>
                            <span className="diff-card-id">
                              {item.course.courseid}
                            </span>
                          </label>
                        </li>
                      ))
                    ))}
                </ul>
              </div>
            )}
          </>
        )}

        {activeTab === 'manage' && (
          <div className="admin-stack">
            <div className="manage-toolbar">
              <input
                type="search"
                className="field-input"
                placeholder="Search courses by name or ID…"
                value={manageQuery}
                onChange={(e) => setManageQuery(e.target.value)}
                aria-label="Search courses to manage"
              />
              <button
                type="button"
                className="btn btn--secondary"
                onClick={handleExportJson}
                title="Download courses as coursedata.json"
              >
                <DownloadIcon />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={onAddCourse}
              >
                <PlusIcon />
                <span>Add Course</span>
              </button>
            </div>

            <p className="field-hint">
              Showing {managedEntries.length} of{' '}
              {Object.keys(currentCourses).length} courses
            </p>

            <ul className="manage-list">
              {managedEntries.length === 0 ? (
                <li className="diff-empty">No courses match your search.</li>
              ) : (
                managedEntries.map((entry) => (
                  <li key={entry.key} className="manage-item">
                    <div className="backup-info">
                      <div className="manage-item-head">
                        <strong>{entry.course.coursename}</strong>
                        <span className="diff-card-id">
                          {entry.course.courseid}
                        </span>
                      </div>
                      <span className="field-hint">
                        {entry.course.credits} credits · {entry.course.length} ·
                        Grades {entry.course.gradelevels}
                      </span>
                    </div>

                    <div className="manage-item-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => onEditCourse(entry)}
                        aria-label={`Edit ${entry.course.coursename}`}
                        title="Edit course"
                      >
                        <EditIcon />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() =>
                          setConfirmDeleteTarget({
                            key: entry.key,
                            name: entry.course.coursename,
                          })
                        }
                        aria-label={`Delete ${entry.course.coursename}`}
                        title="Delete course"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </div>
        )}

        {activeTab === 'backups' && (
          <div className="admin-stack">
            <div className="admin-row-head">
              <p className="field-hint">
                Up to 10 snapshots are kept. Click Restore to revert the live
                catalog to that exact version.
              </p>
              <button
                type="button"
                className="btn-text"
                onClick={refreshBackups}
                disabled={loadingBackups}
              >
                <RotateCcwIcon />
                <span>Refresh</span>
              </button>
            </div>

            {loadingBackups ? (
              <p className="field-hint">Loading backups…</p>
            ) : backups.length === 0 ? (
              <div className="admin-callout">
                <p>
                  No backups saved yet. Your first snapshot will be created
                  automatically when you publish a catalog update.
                </p>
              </div>
            ) : (
              <ul className="backup-list">
                {backups.map((b) => (
                  <li key={b.id} className="backup-item">
                    <div className="backup-info">
                      <div className="manage-item-head">
                        <strong>{b.label || b.schoolYear}</strong>
                        {b.isCurrent && (
                          <span className="planner-in-plan">Current</span>
                        )}
                      </div>
                      <span className="field-hint">
                        {b.schoolYear}
                        {(() => {
                          if (!b.createdAt) return null;
                          const date = new Date(b.createdAt);
                          if (Number.isNaN(date.getTime())) return null;
                          return ` · ${date.toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                          })}`;
                        })()}{' '}
                        · {b.courseCount} courses · {b.createdBy}
                      </span>
                    </div>
                    {!b.isCurrent && (
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        onClick={() => setConfirmRestoreId(b.id)}
                      >
                        Restore
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'admins' && (
          <div className="admin-stack">
            <p className="field-hint">
              Enter a Google account email to grant admin access.
            </p>

            <form className="admin-add-form" onSubmit={handleAddAdmin}>
              <input
                type="email"
                className="field-input"
                placeholder="teacher@linnmar.k12.ia.us"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                aria-label="New admin email"
                required
                disabled={addingAdmin}
              />
              <button
                type="submit"
                className="btn btn--primary"
                disabled={addingAdmin}
              >
                <PlusIcon />
                <span>{addingAdmin ? 'Adding…' : 'Add Admin'}</span>
              </button>
            </form>

            {adminError && (
              <div className="form-alert form-alert--error" role="alert">
                {adminError}
              </div>
            )}

            {loadingAdmins ? (
              <p className="field-hint">Loading admins…</p>
            ) : (
              <ul className="backup-list">
                {admins.map((admin) => {
                  const isSelf = Boolean(
                    userEmail &&
                      admin.email.toLowerCase() === userEmail.toLowerCase()
                  );
                  return (
                    <li key={admin.id} className="backup-item">
                      <div className="backup-info">
                        <strong>
                          {admin.email} {isSelf && '(you)'}
                        </strong>
                        <span className="field-hint">Level {admin.level}</span>
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setConfirmRemoveAdmin(admin)}
                        disabled={Boolean(isSelf)}
                        aria-label={`Remove ${admin.email}`}
                        title={
                          isSelf
                            ? 'Cannot remove yourself'
                            : 'Remove admin access'
                        }
                      >
                        <TrashIcon />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="admin-stack">
            <form className="admin-stack" onSubmit={handleSaveSettings}>
              <label className="field">
                <span className="field-label">Displayed School Year</span>
                <input
                  type="text"
                  className="field-input"
                  value={settingsYear}
                  onChange={(e) => setSettingsYear(e.target.value)}
                  placeholder={appConfig.schoolYear}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">
                  Official Program of Studies PDF URL
                </span>
                <input
                  type="url"
                  className="field-input"
                  value={settingsPdfUrl}
                  onChange={(e) => setSettingsPdfUrl(e.target.value)}
                  placeholder="https://…"
                  required
                />
              </label>

              <div className="admin-row-head">
                {appConfig.updatedAt ? (
                  <p className="field-hint">
                    Last updated {formatDateTime(appConfig.updatedAt)}
                    {appConfig.updatedBy ? ` by ${appConfig.updatedBy}` : ''}
                  </p>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={savingSettings || !generalDirty}
                >
                  <CheckIcon />
                  <span>{savingSettings ? 'Saving…' : 'Save'}</span>
                </button>
              </div>
            </form>

            <CalendarSettings
              calendars={appConfig.schoolCalendars}
              onSave={onSaveSchoolCalendar}
              onDelete={onDeleteSchoolCalendar}
              onNotify={onNotify}
            />

            <div className="manage-tags-section">
              <div className="manage-tags-head">
                <div>
                  <span className="field-label">
                    Department &amp; Filter Tags ({appConfig.tags.length})
                  </span>
                  <p className="field-hint">
                    Changes save automatically to Firebase under{' '}
                    <code>/config/tags</code>.
                  </p>
                </div>
                <div className="manage-tags-actions">
                  <button
                    type="button"
                    className="btn-text"
                    onClick={() => setConfirmResetTags(true)}
                    disabled={savingTags}
                  >
                    <RotateCcwIcon />
                    <span>Reset defaults</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={openAddTagModal}
                    disabled={savingTags}
                  >
                    <PlusIcon />
                    <span>Add Tag</span>
                  </button>
                </div>
              </div>

              <ul className="manage-tag-list">
                {appConfig.tags.map((tag, index) => (
                  <li key={tag.id} className="manage-tag-item">
                    <div className="manage-tag-order">
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        onClick={() => handleMoveTag(index, -1)}
                        disabled={savingTags || index === 0}
                        aria-label={`Move ${tag.label} up`}
                        title="Move up"
                      >
                        <ChevronUpIcon />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        onClick={() => handleMoveTag(index, 1)}
                        disabled={
                          savingTags || index === appConfig.tags.length - 1
                        }
                        aria-label={`Move ${tag.label} down`}
                        title="Move down"
                      >
                        <ChevronDownIcon />
                      </button>
                    </div>

                    <div className="manage-tag-info">
                      <span className="manage-tag-code">{tag.id}</span>
                      <strong>{tag.label}</strong>
                      {tag.value !== tag.label && (
                        <span className="field-hint">
                          (saved as {tag.value})
                        </span>
                      )}
                    </div>

                    <div className="manage-item-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => openEditTagModal(tag)}
                        disabled={savingTags}
                        aria-label={`Edit ${tag.label}`}
                        title="Edit tag"
                      >
                        <EditIcon />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setConfirmRemoveTag(tag)}
                        disabled={savingTags}
                        aria-label={`Remove ${tag.label}`}
                        title="Remove tag"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>

      {activeTab === 'parse' && (
        <footer className="drawer-footer">
          {isParsing ? (
            <>
              <span className="field-hint">
                Keep this tab open while parsing…
              </span>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={handleCancelParse}
              >
                Cancel Parse
              </button>
            </>
          ) : diff ? (
            <>
              <span className="status-dot status-dot--dirty">
                {allTabsReviewed
                  ? `${totalSelectedChanges} selected`
                  : `${totalSelectedChanges} selected · Review all 3 tabs (${reviewedTabs.size}/3)`}
              </span>
              <div className="drawer-actions">
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={handleClose}
                  disabled={isPublishing}
                >
                  Cancel
                </button>
                <span
                  className={
                    !isPublishing &&
                    (!allTabsReviewed || totalSelectedChanges === 0)
                      ? 'publish-btn-wrap has-tooltip'
                      : 'publish-btn-wrap'
                  }
                  data-tooltip={
                    !allTabsReviewed
                      ? 'Review Added, Changed, and Removed tabs first'
                      : totalSelectedChanges === 0
                      ? 'Select at least one change to publish'
                      : undefined
                  }
                >
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={handlePublish}
                    disabled={
                      isPublishing ||
                      totalSelectedChanges === 0 ||
                      !allTabsReviewed
                    }
                  >
                    {isPublishing ? 'Publishing…' : 'Publish Changes'}
                  </button>
                </span>
              </div>
            </>
          ) : (
            <>
              <span className="field-hint">
                {Object.keys(currentCourses).length} courses currently live
              </span>
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleStartParse}
                disabled={!selectedFile}
              >
                <UploadIcon />
                <span>Parse with AI</span>
              </button>
            </>
          )}
        </footer>
      )}

      <ConfirmDialog
        isOpen={confirmDeleteTarget !== null}
        title="Delete Course?"
        message={`Permanently delete "${
          confirmDeleteTarget?.name ?? ''
        }" from the live catalog?`}
        confirmLabel="Delete"
        isBusy={deletingKey !== null}
        onCancel={() => setConfirmDeleteTarget(null)}
        onConfirm={() => {
          if (confirmDeleteTarget) {
            handleManageDelete(
              confirmDeleteTarget.key,
              confirmDeleteTarget.name
            );
          }
        }}
      />

      <ConfirmDialog
        isOpen={confirmRestoreId !== null}
        title="Restore Snapshot?"
        message="This will replace the live catalog with the selected snapshot."
        confirmLabel="Restore"
        isBusy={isRestoring}
        onCancel={() => setConfirmRestoreId(null)}
        onConfirm={() => {
          if (confirmRestoreId) handleRestore(confirmRestoreId);
        }}
      />

      <ConfirmDialog
        isOpen={confirmRemoveAdmin !== null}
        title="Remove Admin?"
        message={`Revoke admin access for "${
          confirmRemoveAdmin?.email ?? ''
        }"?`}
        confirmLabel="Remove"
        isBusy={removingAdmin}
        onCancel={() => setConfirmRemoveAdmin(null)}
        onConfirm={() => {
          if (confirmRemoveAdmin) handleRemoveAdmin(confirmRemoveAdmin);
        }}
      />

      <ConfirmDialog
        isOpen={confirmRemoveTag !== null}
        title="Remove Tag?"
        message={`Remove "${confirmRemoveTag?.label ?? ''}" (${
          confirmRemoveTag?.id ?? ''
        }) from the tag bar immediately?`}
        confirmLabel="Remove"
        isBusy={savingTags}
        onCancel={() => setConfirmRemoveTag(null)}
        onConfirm={() => {
          if (confirmRemoveTag) handleRemoveTag(confirmRemoveTag);
        }}
      />

      <ConfirmDialog
        isOpen={confirmResetTags}
        title="Reset Tags to Defaults?"
        message="This will replace your current tags in Firebase with the default department tags."
        confirmLabel="Reset"
        isBusy={savingTags}
        onCancel={() => setConfirmResetTags(false)}
        onConfirm={handleResetTags}
      />

      <dialog
        ref={tagDialogRef}
        className="modal-dialog modal-dialog--sm"
        aria-labelledby="tag-modal-title"
        onCancel={(e) => {
          if (savingTags) {
            e.preventDefault();
            return;
          }
          setEditingTagKey(null);
        }}
        onClick={(e) => {
          if (!savingTags && e.target === tagDialogRef.current) {
            setEditingTagKey(null);
          }
        }}
      >
        <div className="modal-card">
          <header className="modal-head">
            <h2 id="tag-modal-title" className="modal-title">
              {editingTagKey === '__new__' ? 'Add Tag' : 'Edit Tag'}
            </h2>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setEditingTagKey(null)}
              disabled={savingTags}
              aria-label="Close tag modal"
            >
              <CloseIcon />
            </button>
          </header>
          <div className="modal-form">
            <label className="field">
              <span className="field-label">Course Prefix / Code</span>
              <input
                type="text"
                className="field-input"
                placeholder="e.g. ROB"
                value={newTagId}
                onChange={(e) => setNewTagId(e.target.value)}
              />
              <span className="field-hint">
                Auto-matches course IDs starting with this prefix during PDF
                import.
              </span>
            </label>
            <label className="field">
              <span className="field-label">Filter Bar Label</span>
              <input
                type="text"
                className="field-input"
                placeholder="e.g. FCS or Robotics"
                value={newTagLabel}
                onChange={(e) => setNewTagLabel(e.target.value)}
              />
              <span className="field-hint">
                Short pill name shown in the top filter bar &amp; Planner
                dropdown.
              </span>
            </label>
            <label className="field">
              <span className="field-label">
                Course Card Tag Name (optional)
              </span>
              <input
                type="text"
                className="field-input"
                placeholder="Defaults to Filter Bar Label"
                value={newTagValue}
                onChange={(e) => setNewTagValue(e.target.value)}
              />
              <span className="field-hint">
                Full name saved on courses (e.g. &ldquo;Family Consumer
                Sciences&rdquo; for &ldquo;FCS&rdquo;). Leave blank if same as
                label.
              </span>
            </label>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setEditingTagKey(null)}
                disabled={savingTags}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleSaveTagModal}
                disabled={savingTags}
              >
                <CheckIcon />
                <span>
                  {savingTags
                    ? 'Saving…'
                    : editingTagKey === '__new__'
                    ? 'Add Tag'
                    : 'Save Tag'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </dialog>
    </section>
  );
};

export const UpdateCatalogDrawer = memo(UpdateCatalogDrawerComponent);
