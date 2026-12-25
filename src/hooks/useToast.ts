import { useCallback, useEffect, useRef, useState } from 'react';

export interface ToastState {
  message: string;
  isError: boolean;
  id: number;
}

export const useToast = (durationMs = 2600) => {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<number | null>(null);
  const counterRef = useRef(0);

  const showToast = useCallback(
    (message: string, isError = false) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      counterRef.current += 1;
      setToast({ message, isError, id: counterRef.current });
      timerRef.current = window.setTimeout(() => {
        setToast(null);
        timerRef.current = null;
      }, durationMs);
    },
    [durationMs]
  );

  const dismissToast = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { toast, showToast, dismissToast };
};
