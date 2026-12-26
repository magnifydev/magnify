import './App.css';
import {
  ActiveView,
  BackToTop,
  ContactForm,
  CourseEditorDrawer,
  CourseGrid,
  ErrorBoundary,
  InfoView,
  Loader,
  Nav,
  PdfViewer,
  PlannerView,
  SortMode,
  TagBar,
  Toast,
  TopBar,
  UpdateCatalogDrawer,
} from './components';
import {
  useAppConfig,
  useAuth,
  useColumnCount,
  useCourses,
  useFourYearPlan,
  useToast,
} from './hooks';
import { CourseEntry, CourseType } from './types';
import {
  normalizeQuery,
  scoreCourseSearch,
  scrollToCourseHash,
  scrollToTop,
} from './utils';
import {
  FC,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

const App: FC = () => {
  const { toast, showToast, dismissToast } = useToast();
  const { user, authLevel, authReady, toggleSignIn } = useAuth(showToast);
  const {
    config: appConfig,
    tagIdToValue,
    updateAppConfig,
    saveSchoolCalendar,
    deleteSchoolCalendar,
  } = useAppConfig();
  const {
    courseData,
    entries,
    idToEntry,
    isLoading,
    updateCourse,
    createCourse,
    deleteCourse,
    publishCatalog,
    listBackups,
    restoreBackup,
  } = useCourses();
  const {
    plan,
    syncStatus,
    canUndo,
    canRedo,
    undoPlan,
    redoPlan,
    addCourseToPlan,
    moveCourseInPlan,
    splitCourseInPlan,
    mergeCourseInPlan,
    updateCustomCourseDetails,
    removeCourseFromPlan,
    clearGrade,
    setNotes,
  } = useFourYearPlan(user?.uid);
  const numColumns = useColumnCount();

  const [activeView, setActiveView] = useState<ActiveView>(() => {
    if (typeof window === 'undefined') return 'courses';
    if (window.location.hash) return 'courses';
    const saved = window.sessionStorage.getItem('magnify_active_view');
    if (
      saved === 'courses' ||
      saved === 'planner' ||
      saved === 'pdf' ||
      saved === 'manage' ||
      saved === 'info'
    ) {
      return saved;
    }
    return 'courses';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const [sortMode, setSortMode] = useState<SortMode>('name');
  const [isContactOpen, setIsContactOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<CourseEntry | null>(null);
  const [isCreatingCourse, setIsCreatingCourse] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const pendingHashRef = useRef<string | null>(null);

  const deferredSearch = useDeferredValue(searchQuery);

  const triggerHighlight = useCallback((id: string, autoClear = false) => {
    setHighlightedId(id);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    if (autoClear) {
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedId(null);
        highlightTimerRef.current = null;
      }, 2800);
    }
  }, []);

  const clearHighlightAndHash = useCallback(() => {
    setHighlightedId(null);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    if (window.location.hash) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`
      );
    }
  }, []);

  useEffect(() => {
    try {
      window.sessionStorage.setItem('magnify_active_view', activeView);
    } catch {
      // Ignore storage failures
    }
  }, [activeView]);

  useEffect(() => {
    if (authReady && activeView === 'manage' && authLevel !== 5) {
      setActiveView('courses');
    }
  }, [activeView, authLevel, authReady]);

  useEffect(() => {
    if (!highlightedId) return;
    const handleDocumentClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (target?.closest('.course-card--highlighted')) return;
      clearHighlightAndHash();
    };
    document.addEventListener('click', handleDocumentClick);
    return () => document.removeEventListener('click', handleDocumentClick);
  }, [highlightedId, clearHighlightAndHash]);

  useEffect(() => {
    const cancelPending = () => {
      pendingHashRef.current = null;
    };

    const safeDecode = (value: string): string => {
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    };

    const alignToHash = (rawHash: string, behavior: ScrollBehavior) => {
      if (!rawHash || rawHash === '#') return;
      const decoded = safeDecode(rawHash.slice(1));
      setActiveView('courses');
      triggerHighlight(decoded);
      window.requestAnimationFrame(() => scrollToCourseHash(rawHash, behavior));
    };

    const initialHash = window.location.hash;
    if (initialHash && initialHash !== '#') {
      // Prevent browser scroll restoration from fighting hash alignment
      if ('scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'manual';
      }
      pendingHashRef.current = initialHash;
    }

    const handleHashChange = () => {
      const hash = window.location.hash;
      pendingHashRef.current = null;
      alignToHash(hash, 'smooth');
    };

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('wheel', cancelPending, { passive: true });
    window.addEventListener('touchstart', cancelPending, { passive: true });
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('wheel', cancelPending);
      window.removeEventListener('touchstart', cancelPending);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, [triggerHighlight]);

  // Scroll to initial #hash after catalog data loads
  useEffect(() => {
    if (isLoading) return;
    const hash = pendingHashRef.current;
    if (!hash) return;
    pendingHashRef.current = null;
    let decoded = hash.slice(1);
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // Keep raw hash string when percent-encoding is malformed
    }
    setActiveView('courses');
    triggerHighlight(decoded);
    window.requestAnimationFrame(() => scrollToCourseHash(hash, 'auto'));
  }, [isLoading, triggerHighlight]);

  const filteredEntries = useMemo(() => {
    const query = normalizeQuery(deferredSearch);
    const activeValues = activeTags
      .map((id) => tagIdToValue[id])
      .filter(Boolean);

    const tagFiltered =
      activeValues.length === 0
        ? entries
        : entries.filter((entry) =>
          activeValues.some((value) => entry.tagSet.has(value))
        );

    if (!query) {
      if (sortMode === 'id') {
        return [...tagFiltered].sort((a, b) =>
          a.primaryId.localeCompare(b.primaryId)
        );
      }
      return tagFiltered;
    }

    const scored: Array<{ entry: typeof entries[number]; score: number }> = [];
    for (let i = 0; i < tagFiltered.length; i++) {
      const entry = tagFiltered[i];
      const score = scoreCourseSearch(entry.searchDoc, query);
      if (score > 0) scored.push({ entry, score });
    }

    if (sortMode === 'id') {
      return scored
        .sort((a, b) => a.entry.primaryId.localeCompare(b.entry.primaryId))
        .map((s) => s.entry);
    }

    return scored
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.entry.course.coursename.localeCompare(b.entry.course.coursename)
      )
      .map((s) => s.entry);
  }, [entries, deferredSearch, activeTags, sortMode, tagIdToValue]);

  const isFiltered = searchQuery.trim().length > 0 || activeTags.length > 0;

  const handleSearch = useCallback((query: string) => {
    setSearchQuery(query);
    if (query.trim().length > 0) setActiveView('courses');
  }, []);

  const handleTagToggle = useCallback((id: string) => {
    setActiveTags((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  }, []);

  const handleClearTags = useCallback(() => setActiveTags([]), []);

  const handleClearFilters = useCallback(() => {
    setSearchQuery('');
    setActiveTags([]);
  }, []);

  const handleSelectView = useCallback(
    (view: ActiveView) => {
      if (view === activeView) {
        scrollToTop();
        return;
      }
      if (view !== 'courses') {
        clearHighlightAndHash();
      }
      setActiveView(view);
      window.scrollTo(0, 0);
      window.requestAnimationFrame(() => window.scrollTo(0, 0));
    },
    [activeView, clearHighlightAndHash]
  );

  const handleOpenContact = useCallback(() => setIsContactOpen(true), []);
  const handleCloseContact = useCallback(() => setIsContactOpen(false), []);
  const handleEditCourse = useCallback((entry: CourseEntry) => {
    setIsCreatingCourse(false);
    setEditingEntry(entry);
  }, []);
  const handleAddCourse = useCallback(() => {
    setEditingEntry(null);
    setIsCreatingCourse(true);
  }, []);
  const handleCloseEditor = useCallback(() => {
    setEditingEntry(null);
    setIsCreatingCourse(false);
  }, []);

  const handleSaveCourse = useCallback(
    async (courseKey: string, updatedCourse: CourseType) => {
      await updateCourse(courseKey, updatedCourse);
      const id = updatedCourse.courseid.match(/[A-Z]{3}[0-9]{3}/)?.[0];
      if (id) triggerHighlight(id, true);
    },
    [triggerHighlight, updateCourse]
  );

  const handleCreateCourse = useCallback(
    async (newCourse: CourseType) => {
      const key = await createCourse(newCourse);
      const id = newCourse.courseid.match(/[A-Z]{3}[0-9]{3}/)?.[0];
      if (id) triggerHighlight(id, true);
      return key;
    },
    [createCourse, triggerHighlight]
  );

  const handleJumpToCourseFromPlanner = useCallback(
    (courseId: string) => {
      const primaryId = courseId.match(/[A-Z]{3}[0-9]{3}/)?.[0] || courseId;
      setActiveView('courses');
      setSearchQuery('');
      setActiveTags([]);
      window.history.replaceState(
        null,
        '',
        `#${encodeURIComponent(primaryId)}`
      );
      window.setTimeout(() => {
        scrollToCourseHash(`#${encodeURIComponent(primaryId)}`, 'smooth');
        triggerHighlight(primaryId, true);
      }, 60);
    },
    [triggerHighlight]
  );

  return (
    <ErrorBoundary>
      <div className="app-shell">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        <Nav
          activeView={activeView}
          authLevel={authLevel}
          onSelectView={handleSelectView}
          onNotify={showToast}
        />

        <main id="main-content" className="app-main" tabIndex={-1}>
          <TopBar
            user={user}
            schoolYear={appConfig.schoolYear}
            searchQuery={searchQuery}
            onSearch={handleSearch}
            onSignIn={toggleSignIn}
            onLogoClick={() => handleSelectView('courses')}
          />

          <div className="app-content">
            {activeView === 'pdf' ? (
              <PdfViewer
                pdfUrl={appConfig.programOfStudiesPDF}
                schoolYear={appConfig.schoolYear}
              />
            ) : isLoading ? (
              <Loader
                label={
                  activeView === 'planner'
                    ? 'Loading planner…'
                    : activeView === 'manage'
                      ? 'Loading Catalog Studio…'
                      : activeView === 'info'
                        ? 'Loading info…'
                        : 'Loading courses…'
                }
              />
            ) : activeView === 'courses' ? (
              <>
                <TagBar
                  tags={appConfig.tags}
                  activeTags={activeTags}
                  totalCount={entries.length}
                  visibleCount={filteredEntries.length}
                  isFiltered={isFiltered}
                  sortMode={sortMode}
                  onSortChange={setSortMode}
                  onTagToggle={handleTagToggle}
                  onClearTags={handleClearTags}
                  onClearAll={handleClearFilters}
                />

                <CourseGrid
                  items={filteredEntries}
                  numColumns={numColumns}
                  authLevel={authLevel}
                  idToEntry={idToEntry}
                  highlightedId={highlightedId}
                  onEditCourse={handleEditCourse}
                  onHighlightCourse={triggerHighlight}
                  onNotify={showToast}
                  onClearFilters={handleClearFilters}
                />
              </>
            ) : activeView === 'planner' ? (
              <PlannerView
                entries={entries}
                tags={appConfig.tags}
                plan={plan}
                syncStatus={syncStatus}
                isSignedIn={Boolean(user)}
                ownerName={user?.displayName || undefined}
                schoolYear={appConfig.schoolYear}
                schoolCalendars={appConfig.schoolCalendars}
                canUndo={canUndo}
                canRedo={canRedo}
                onUndo={undoPlan}
                onRedo={redoPlan}
                onAddCourse={addCourseToPlan}
                onMoveCourse={moveCourseInPlan}
                onSplitCourse={splitCourseInPlan}
                onMergeCourse={mergeCourseInPlan}
                onUpdateCustomCourse={updateCustomCourseDetails}
                onRemoveCourse={removeCourseFromPlan}
                onClearGrade={clearGrade}
                onChangeNotes={setNotes}
                onJumpToCourse={handleJumpToCourseFromPlanner}
                onSignIn={toggleSignIn}
                onNotify={showToast}
              />
            ) : activeView === 'manage' && authLevel === 5 ? (
              <UpdateCatalogDrawer
                onClose={() => handleSelectView('courses')}
                currentCourses={courseData ?? {}}
                appConfig={appConfig}
                userEmail={user?.email ?? ''}
                userUid={user?.uid ?? ''}
                onAddCourse={handleAddCourse}
                onEditCourse={handleEditCourse}
                onDeleteCourse={deleteCourse}
                onPublishCatalog={publishCatalog}
                onUpdateAppConfig={updateAppConfig}
                onSaveSchoolCalendar={saveSchoolCalendar}
                onDeleteSchoolCalendar={deleteSchoolCalendar}
                onListBackups={listBackups}
                onRestoreBackup={restoreBackup}
                onNotify={showToast}
              />
            ) : (
              <InfoView
                courseData={courseData ?? {}}
                schoolYear={appConfig.schoolYear}
                pdfUrl={appConfig.programOfStudiesPDF}
                tagCount={appConfig.tags.length}
                onBrowseCourses={() => handleSelectView('courses')}
                onOpenPlanner={() => handleSelectView('planner')}
                onOpenContact={handleOpenContact}
              />
            )}
          </div>
        </main>

        <BackToTop />

        <ContactForm
          isOpen={isContactOpen}
          onClose={handleCloseContact}
          onNotify={showToast}
        />

        <CourseEditorDrawer
          entry={editingEntry}
          tags={appConfig.tags}
          isCreating={isCreatingCourse}
          onClose={handleCloseEditor}
          onSave={handleSaveCourse}
          onCreate={handleCreateCourse}
          onDelete={deleteCourse}
          onNotify={showToast}
        />

        <Toast toast={toast} onDismiss={dismissToast} />
      </div>
    </ErrorBoundary>
  );
};

export default App;
