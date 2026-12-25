import { useEffect, useState } from 'react';

const QUERY = '(max-width: 959px)';

/** True when the planner shows one column. */
export const useIsNarrow = (): boolean => {
  const [isNarrow, setIsNarrow] = useState(
    () => window.matchMedia?.(QUERY).matches ?? false
  );

  useEffect(() => {
    const media = window.matchMedia?.(QUERY);
    if (!media) return;
    const update = () => setIsNarrow(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  return isNarrow;
};
