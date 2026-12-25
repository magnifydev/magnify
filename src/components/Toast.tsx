import { ToastState } from '../hooks/useToast';
import { CheckIcon, CloseIcon } from './Icons';
import { FC, memo } from 'react';

interface ToastProps {
  toast: ToastState | null;
  onDismiss: () => void;
}

const ToastComponent: FC<ToastProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  return (
    <div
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
