/**
 * TEMPORARY. Compares three planner layouts with ?layout=a, b or c.
 *
 * To keep one: use it in PlannerView in place of `Layout`, then delete this
 * file, the other two Layout files and the `isLayoutPreview` line in App.tsx.
 */
import { LayoutSidebar } from './LayoutSidebar';
import { LayoutStrip } from './LayoutStrip';
import { LayoutTabs } from './LayoutTabs';
import { PlannerLayout } from './layoutTypes';
import { FC, useCallback, useState } from 'react';

interface LayoutOption {
  id: string;
  name: string;
  Component: PlannerLayout;
  /** The tabs layout always shows its own Add courses tab. */
  hasAddButton: boolean;
}

const OPTIONS: readonly LayoutOption[] = [
  { id: 'a', name: 'Sidebar', Component: LayoutSidebar, hasAddButton: true },
  { id: 'b', name: 'Strip', Component: LayoutStrip, hasAddButton: true },
  { id: 'c', name: 'Tabs', Component: LayoutTabs, hasAddButton: false },
];

const readLayoutId = () =>
  new URLSearchParams(window.location.search).get('layout')?.toLowerCase();

export const isLayoutPreview = (): boolean => Boolean(readLayoutId());

export const useLayoutPreview = () => {
  const [option, setOption] = useState<LayoutOption>(
    () => OPTIONS.find((o) => o.id === readLayoutId()) ?? OPTIONS[0]
  );
  const selectOption = useCallback((next: LayoutOption) => {
    const url = new URL(window.location.href);
    url.searchParams.set('layout', next.id);
    window.history.replaceState(null, '', url);
    setOption(next);
  }, []);
  return { option, selectOption };
};

interface LayoutSwitcherProps {
  selectedId: string;
  onSelect: (option: LayoutOption) => void;
}

export const LayoutSwitcher: FC<LayoutSwitcherProps> = ({
  selectedId,
  onSelect,
}) => (
  <div
    className="layout-switcher no-print"
    role="group"
    aria-label="Preview layout"
  >
    {OPTIONS.map((option) => (
      <button
        key={option.id}
        type="button"
        className={`planner-mini-pill ${
          option.id === selectedId ? 'is-active' : ''
        }`}
        aria-pressed={option.id === selectedId}
        onClick={() => onSelect(option)}
      >
        {option.id.toUpperCase()}: {option.name}
      </button>
    ))}
  </div>
);
