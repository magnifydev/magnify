import { useEffect, useState } from 'react';

const BREAKPOINTS = [
  { query: '(min-width: 1401px)', columns: 4 },
  { query: '(min-width: 1101px)', columns: 3 },
  { query: '(min-width: 801px)', columns: 2 },
] as const;

const getCurrentColumns = (): number => {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return 1;
  }
  for (const bp of BREAKPOINTS) {
    if (window.matchMedia(bp.query).matches) {
      return bp.columns;
    }
  }
  return 1;
};

/**
 * Returns responsive column count using matchMedia listeners so React only
 * re-renders when crossing a layout breakpoint rather than on every pixel resized.
 */
export const useColumnCount = (): number => {
  const [columns, setColumns] = useState<number>(getCurrentColumns);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;

    const mediaQueryLists = BREAKPOINTS.map((bp) =>
      window.matchMedia(bp.query)
    );
    const update = () => setColumns(getCurrentColumns());

    update();
    mediaQueryLists.forEach((mql) => mql.addEventListener('change', update));
    return () => {
      mediaQueryLists.forEach((mql) =>
        mql.removeEventListener('change', update)
      );
    };
  }, []);

  return columns;
};
