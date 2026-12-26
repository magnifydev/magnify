import { formSubmit } from '../config';
import { CloseIcon } from './Icons';
import { FC, memo, useCallback, useEffect, useRef, useState } from 'react';

interface ContactFormProps {
  isOpen: boolean;
  onClose: () => void;
  onNotify: (message: string, isError?: boolean) => void;
}

const ContactFormComponent: FC<ContactFormProps> = ({
  isOpen,
  onClose,
  onNotify,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      setErrorMsg(null);
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLDialogElement>) => {
      if (event.target === dialogRef.current && !isSubmitting) onClose();
    },
    [isSubmitting, onClose]
  );

  const handleCancel = useCallback(() => {
    if (!isSubmitting) onClose();
  }, [isSubmitting, onClose]);

  const handleFormSubmit = useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!name.trim() || !email.trim() || !message.trim()) return;

      setIsSubmitting(true);
      setErrorMsg(null);

      try {
        const response = await fetch(formSubmit.link, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            message: message.trim(),
          }),
        });
        const data = (await response.json()) as {
          message?: string;
          success?: string;
        };
        if (!response.ok || data.success !== 'true') {
          throw new Error(data.message || 'Submission failed');
        }

        setName('');
        setEmail('');
        setMessage('');
        onClose();
        onNotify('Message sent! Thanks for reaching out.');
      } catch {
        setErrorMsg('Could not send your message. Please try again.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [email, message, name, onClose, onNotify]
  );

  return (
    <dialog
      ref={dialogRef}
      id="contact-modal"
      className="modal-dialog"
      aria-labelledby="contact-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        handleCancel();
      }}
      onClick={handleBackdropClick}
    >
      <div className="modal-card">
        <header className="modal-head">
          <h2 id="contact-modal-title" className="modal-title">
            Contact
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={handleCancel}
            disabled={isSubmitting}
            aria-label="Close contact form"
          >
            <CloseIcon />
          </button>
        </header>

        <form className="modal-form" onSubmit={handleFormSubmit}>
          <label className="field">
            <span className="field-label">Name</span>
            <input
              type="text"
              name="name"
              placeholder="Your name"
              className="field-input"
              onChange={(e) => setName(e.target.value)}
              value={name}
              disabled={isSubmitting}
              required
            />
          </label>

          <label className="field">
            <span className="field-label">Email</span>
            <input
              type="email"
              name="email"
              placeholder="you@example.com"
              className="field-input"
              onChange={(e) => setEmail(e.target.value)}
              value={email}
              disabled={isSubmitting}
              required
            />
          </label>

          <label className="field">
            <span className="field-label">Message</span>
            <textarea
              name="message"
              placeholder="Question, correction, or suggestion…"
              className="field-input field-textarea field-textarea--tall"
              onChange={(e) => setMessage(e.target.value)}
              value={message}
              disabled={isSubmitting}
              required
            />
          </label>

          {errorMsg && (
            <div className="form-alert form-alert--error" role="alert">
              {errorMsg}
            </div>
          )}

          <div className="modal-foot">
            <button
              type="button"
              onClick={handleCancel}
              className="btn btn--secondary"
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn--primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Sending…' : 'Send Message'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
};

export const ContactForm = memo(ContactFormComponent);
