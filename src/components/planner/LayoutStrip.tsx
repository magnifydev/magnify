import { CheckIcon } from '../Icons';
import { FloatingPanel } from './FloatingPanel';
import {
  getGroupCount,
  getGroupPercent,
  RequirementRows,
  RequirementSettings,
} from './Requirements';
import { PlannerLayout } from './layoutTypes';
import { useEffect, useRef, useState } from 'react';

/**
 * Option B. A strip of progress tiles above a full-width schedule. Each tile
 * opens its details over the schedule.
 */
export const LayoutStrip: PlannerLayout = ({
  progress,
  actions,
  picker,
  children,
}) => {
  const [openId, setOpenId] = useState<string | null>(null);
  const stripRef = useRef<HTMLElement>(null);
  const open = progress.groups.find((g) => g.group.id === openId);

  useEffect(() => {
    if (!openId) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (!stripRef.current?.contains(e.target as Node)) setOpenId(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [openId]);

  const strip = (
    <section
      ref={stripRef}
      className="grad-strip no-print"
      aria-label="Graduation requirements"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !openId) return;
        setOpenId(null);
        document.getElementById(`grad-tile-${openId}`)?.focus();
      }}
    >
      <RequirementSettings {...actions} />
      <div className="grad-tiles">
        {progress.groups.map((item) => {
          const { group, met } = item;
          return (
            <button
              key={group.id}
              id={`grad-tile-${group.id}`}
              type="button"
              className={`grad-tile ${openId === group.id ? 'is-open' : ''}`}
              aria-expanded={openId === group.id}
              aria-label={`${group.label}, ${getGroupCount(item)}${
                met ? ', met' : ''
              }`}
              onClick={() =>
                setOpenId((prev) => (prev === group.id ? null : group.id))
              }
            >
              <span className="grad-tile-label">{group.shortLabel}</span>
              <span className="grad-count">
                {getGroupCount(item)}
                <CheckIcon className={`grad-met ${met ? '' : 'is-hidden'}`} />
              </span>
              <span className="grad-bar" aria-hidden="true">
                <span style={{ width: `${getGroupPercent(item)}%` }} />
              </span>
            </button>
          );
        })}
      </div>
      {open && (
        <div
          className="grad-popover"
          role="region"
          aria-label={`${open.group.label} details`}
        >
          <h2 className="planner-year-title">{open.group.label}</h2>
          <RequirementRows
            progress={open}
            actions={{
              ...actions,
              onFindCourses: (target) => {
                setOpenId(null);
                actions.onFindCourses(target);
              },
            }}
          />
        </div>
      )}
    </section>
  );

  return (
    <div className="planner-page planner-page--wide">
      {children({ aboveGrid: strip })}
      {picker.isOpen && (
        <FloatingPanel title="Add courses" onClose={picker.onClose}>
          {picker.content}
        </FloatingPanel>
      )}
    </div>
  );
};
