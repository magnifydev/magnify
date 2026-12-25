import { ChevronDownIcon } from '../Icons';
import { RequirementList } from './Requirements';
import { PlannerLayout } from './layoutTypes';
import { useIsNarrow } from './useIsNarrow';
import { useEffect, useRef, useState } from 'react';

/**
 * Option C. One panel with Requirements and Add courses tabs. On small
 * screens the tabs stay above the navigation bar and open as a sheet.
 */
export const LayoutTabs: PlannerLayout = ({
  progress,
  actions,
  picker,
  children,
}) => {
  const isNarrow = useIsNarrow();
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const isVisible = !isNarrow || isSheetOpen;

  // An empty slot or a Find button asked for the course list
  useEffect(() => {
    if (picker.openCount > 0) setIsSheetOpen(true);
  }, [picker.openCount]);

  const tabs = [
    { label: 'Requirements', isActive: !picker.isOpen, open: picker.onClose },
    { label: 'Add courses', isActive: picker.isOpen, open: picker.onOpen },
  ];

  return (
    <div className="planner-page planner-page--tabs">
      <aside
        className={`planner-sidebar planner-tabs-panel no-print ${
          isSheetOpen ? 'is-open' : ''
        }`}
        aria-label="Requirements and courses"
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !isSheetOpen) return;
          setIsSheetOpen(false);
          toggleRef.current?.focus();
        }}
      >
        <div className="planner-panel-tabs">
          <div role="group" aria-label="Planner panel">
            {tabs.map(({ label, isActive, open }) => (
              <button
                key={label}
                type="button"
                aria-pressed={isVisible && isActive}
                className={`diff-tab ${
                  isVisible && isActive ? 'is-active' : ''
                }`}
                onClick={() => {
                  open();
                  setIsSheetOpen(true);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {isNarrow && (
            <button
              ref={toggleRef}
              type="button"
              className="icon-btn"
              aria-label={isSheetOpen ? 'Close panel' : 'Open panel'}
              aria-expanded={isSheetOpen}
              onClick={() => setIsSheetOpen((prev) => !prev)}
            >
              <ChevronDownIcon
                className={`grad-chevron ${isSheetOpen ? '' : 'is-open'}`}
              />
            </button>
          )}
        </div>
        {isVisible &&
          (picker.isOpen ? (
            picker.content
          ) : (
            <RequirementList groups={progress.groups} actions={actions} />
          ))}
      </aside>
      {children({})}
    </div>
  );
};
