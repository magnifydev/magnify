import { CloseIcon } from '../Icons';
import { FC, ReactNode, useEffect, useRef } from 'react';

interface FloatingPanelProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Slides over the planner without moving it. The grid stays usable next to it
 * on wide screens, so this isn't a modal dialog.
 */
export const FloatingPanel: FC<FloatingPanelProps> = ({
  title,
  onClose,
  children,
}) => {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <aside
      className="planner-floating no-print"
      role="dialog"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="planner-floating-head">
        <h2 className="planner-year-title">{title}</h2>
        <button
          ref={closeRef}
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label={`Close ${title.toLowerCase()}`}
        >
          <CloseIcon />
        </button>
      </div>
      {children}
    </aside>
  );
};
