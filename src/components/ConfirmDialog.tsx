import { CloseIcon } from './Icons';
import { FC, memo, useEffect, useRef } from 'react';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  isBusy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const ConfirmDialogComponent: FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  isBusy = false,
  onConfirm,
  onCancel,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog modal-dialog--sm"
      aria-labelledby="confirm-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!isBusy) onCancel();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current && !isBusy) onCancel();
      }}
    >
      <div className="modal-card">
        <div className="modal-head">
          <h2 id="confirm-dialog-title" className="modal-title">
            {title}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onCancel}
            disabled={isBusy}
            aria-label="Close confirmation dialog"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="modal-form">
          <p className="confirm-message">{message}</p>
          <div className="modal-foot">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={onCancel}
              disabled={isBusy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={onConfirm}
              disabled={isBusy}
            >
              {isBusy ? 'Working…' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
};

export const ConfirmDialog = memo(ConfirmDialogComponent);
