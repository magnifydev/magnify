import { CloseIcon } from './Icons';
import { FC, useCallback, useRef, useState } from 'react';

interface ParsePDFProps {
  onClose?: () => void;
}

/**
 * Legacy admin PDF parser modal (not currently mounted).
 */
export const ParsePDF: FC<ParsePDFProps> = ({ onClose }) => {
  const [parseInput, setParseInput] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);

  const handleClose = useCallback(() => {
    dialogRef.current?.close();
    onClose?.();
  }, [onClose]);

  const handleFormSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!parseInput.trim()) return;
      handleClose();
    },
    [handleClose, parseInput]
  );

  return (
    <dialog ref={dialogRef} id="parse-modal" className="modal-dialog">
      <div className="modal-card">
        <header className="modal-head">
          <h2 className="modal-title">Parse PDF</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={handleClose}
            aria-label="Close parser"
          >
            <CloseIcon />
          </button>
        </header>
        <form className="modal-form" onSubmit={handleFormSubmit}>
          <textarea
            name="parse-textarea"
            placeholder="Copy and paste the Linn-Mar High School Program of Studies…"
            className="field-input field-textarea field-textarea--tall"
            onChange={(e) => setParseInput(e.target.value)}
            value={parseInput}
            required
          />
          <div className="modal-foot">
            <button
              type="button"
              onClick={handleClose}
              className="btn btn--secondary"
            >
              Cancel
            </button>
            <button type="submit" className="btn btn--primary">
              Parse
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
};
