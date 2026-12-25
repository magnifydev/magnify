import { scrollToTop } from '../utils';
import { ChevronUpIcon } from './Icons';
import { FC, memo, useEffect, useRef } from 'react';

const BackToTopComponent: FC = () => {
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let rafId: number | null = null;
    const update = () => {
      rafId = null;
      btnRef.current?.classList.toggle('is-visible', window.scrollY > 420);
    };
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <button
      ref={btnRef}
      type="button"
      className="back-to-top"
      onClick={scrollToTop}
      aria-label="Back to top"
      title="Back to top"
    >
      <ChevronUpIcon />
      <span>Top</span>
    </button>
  );
};

export const BackToTop = memo(BackToTopComponent);
