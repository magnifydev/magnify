import { TagDefinition, TAGS } from '../data';
import { ChevronLeftIcon, ChevronRightIcon } from './Icons';
import { FC, memo, useCallback, useEffect, useRef, useState } from 'react';

export type SortMode = 'name' | 'id';

interface TagBarProps {
  tags?: readonly TagDefinition[];
  activeTags: string[];
  totalCount: number;
  visibleCount: number;
  isFiltered: boolean;
  sortMode: SortMode;
  onSortChange: (mode: SortMode) => void;
  onTagToggle: (id: string) => void;
  onClearTags: () => void;
  onClearAll: () => void;
}

const TagBarComponent: FC<TagBarProps> = ({
  tags = TAGS,
  activeTags,
  totalCount,
  visibleCount,
  isFiltered,
  sortMode,
  onSortChange,
  onTagToggle,
  onClearTags,
  onClearAll,
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    updateEdges();
    el.addEventListener('scroll', updateEdges, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateEdges);
      ro.observe(el);
    } else {
      window.addEventListener('resize', updateEdges);
    }

    return () => {
      el.removeEventListener('scroll', updateEdges);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', updateEdges);
    };
  }, [updateEdges]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        el.scrollLeft += event.deltaY;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const scrollBy = useCallback((dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({
      left: dir * Math.max(200, Math.round(el.clientWidth * 0.5)),
      behavior: 'smooth',
    });
  }, []);

  return (
    <div className="catalog-toolbar">
      <div
        className={`tag-strip-shell ${canLeft ? 'fade-left' : ''} ${
          canRight ? 'fade-right' : ''
        }`}
        role="group"
        aria-label="Filter courses by department"
      >
        <button
          type="button"
          className={`strip-arrow strip-arrow--left ${
            canLeft ? 'is-shown' : ''
          }`}
          onClick={() => scrollBy(-1)}
          aria-label="Scroll departments left"
          tabIndex={canLeft ? 0 : -1}
        >
          <ChevronLeftIcon />
        </button>

        <div ref={scrollerRef} className="tag-strip">
          <button
            type="button"
            className={`tag-pill ${activeTags.length === 0 ? 'is-active' : ''}`}
            onClick={onClearTags}
            aria-pressed={activeTags.length === 0}
          >
            All
          </button>

          {tags.map(({ id, label }) => {
            const active = activeTags.includes(id);
            return (
              <button
                key={id}
                type="button"
                className={`tag-pill ${active ? 'is-active' : ''}`}
                onClick={() => onTagToggle(id)}
                aria-pressed={active}
              >
                {label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className={`strip-arrow strip-arrow--right ${
            canRight ? 'is-shown' : ''
          }`}
          onClick={() => scrollBy(1)}
          aria-label="Scroll departments right"
          tabIndex={canRight ? 0 : -1}
        >
          <ChevronRightIcon />
        </button>
      </div>

      <div className="toolbar-meta">
        <span className="result-count" role="status" aria-live="polite">
          {isFiltered ? (
            <>
              <strong>{visibleCount}</strong> of {totalCount} courses
            </>
          ) : (
            <>
              <strong>{totalCount}</strong> courses
            </>
          )}
        </span>

        {isFiltered && (
          <button type="button" className="reset-link" onClick={onClearAll}>
            Clear
          </button>
        )}

        <label className="sort-control">
          <span className="sr-only">Sort courses</span>
          <select
            className="sort-select"
            value={sortMode}
            onChange={(e) => onSortChange(e.target.value as SortMode)}
          >
            <option value="name">Sort: A–Z</option>
            <option value="id">Sort: Course ID</option>
          </select>
        </label>
      </div>
    </div>
  );
};

export const TagBar = memo(TagBarComponent);
