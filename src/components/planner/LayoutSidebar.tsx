import { FloatingPanel } from './FloatingPanel';
import { RequirementList } from './Requirements';
import { PlannerLayout } from './layoutTypes';
import { useIsNarrow } from './useIsNarrow';
import { useState } from 'react';

/**
 * Option A. Requirements stay beside the schedule. The course list slides
 * over it when needed. On small screens the credit total opens requirements.
 */
export const LayoutSidebar: PlannerLayout = ({
  progress,
  actions,
  picker,
  children,
}) => {
  const isNarrow = useIsNarrow();
  const [isListOpen, setIsListOpen] = useState(false);
  const list = <RequirementList groups={progress.groups} actions={actions} />;

  return (
    <div className="planner-page">
      {!isNarrow && (
        <aside
          className="planner-sidebar no-print"
          aria-label="Graduation requirements"
        >
          {list}
        </aside>
      )}
      {children({
        onCreditsClick: isNarrow ? () => setIsListOpen(true) : undefined,
      })}
      {isNarrow && isListOpen && (
        <FloatingPanel
          title="Requirements"
          onClose={() => setIsListOpen(false)}
        >
          {list}
        </FloatingPanel>
      )}
      {picker.isOpen && (
        <FloatingPanel title="Add courses" onClose={picker.onClose}>
          {picker.content}
        </FloatingPanel>
      )}
    </div>
  );
};
