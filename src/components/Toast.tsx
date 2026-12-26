import { ToastState } from '../hooks/useToast';
import { CheckIcon, CloseIcon } from './Icons';
import { FC, memo, useEffect, useRef } from 'react';

interface ToastProps {
  toast: ToastState | null;
  onDismiss: () => void;
}

type PopoverElement = HTMLDivElement & {
  showPopover?: () => void;
  hidePopover?: () => void;
};

const ToastComponent: FC<ToastProps> = ({ toast, onDismiss }) => {
  const ref = useRef<PopoverElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !toast || typeof el.showPopover !== 'function') return;
    // Only promote to the top layer when a modal <dialog> is open; avoids iOS Safari
    // top-layer address-bar backdrop glitches during normal page use.
    if (!document.querySelector('dialog[open]')) return;
    el.setAttribute('popover', 'manual');
    try {
      el.showPopover();
    } catch {
      // Ignore if already open in the top layer
    }
    return () => {
      try {
        if (typeof el.hidePopover === 'function') el.hidePopover();
      } catch {
        // Ignore if already detached/hidden
      }
    };
  }, [toast]);

  if (!toast) return null;

  return (
    <div
      ref={ref}
      key={toast.id}
      className={`toast ${toast.isError ? 'toast--error' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="toast-icon" aria-hidden="true">
        {toast.isError ? <CloseIcon /> : <CheckIcon />}
      </span>
      <span className="toast-message">{toast.message}</span>
      <button
        type="button"
        className="toast-dismiss"
        onClick={onDismiss}
        aria-label="Dismiss notification"
      >
        <CloseIcon />
      </button>
    </div>
  );
};

export const Toast = memo(ToastComponent);
