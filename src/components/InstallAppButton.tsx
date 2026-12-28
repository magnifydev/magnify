import { ENABLE_PWA_INSTALL } from '../config';
import { DownloadIcon } from './Icons';
import { FC, memo, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallAppButtonProps {
  onNotify: (message: string, isError?: boolean) => void;
}

const isStandaloneMode = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  ) {
    return true;
  }
  return Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
};

const isIosDevice = (): boolean => {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' &&
      window.navigator.maxTouchPoints > 1)
  );
};

const InstallAppButtonComponent: FC<InstallAppButtonProps> = ({ onNotify }) => {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(isStandaloneMode);
  const [isIos] = useState(isIosDevice);

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      onNotify('Magnify installed');
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, [onNotify]);

  if (!ENABLE_PWA_INSTALL || isInstalled || (!deferredPrompt && !isIos)) {
    return null;
  }

  const handleClick = async () => {
    if (!deferredPrompt) {
      onNotify('To install, tap Share then Add to Home Screen.');
      return;
    }
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } catch {
      onNotify('Could not open install prompt.', true);
    }
  };

  return (
    <button
      type="button"
      className="app-nav-item app-nav-item--install"
      onClick={handleClick}
      aria-label="Install Magnify app"
      title="Install Magnify as an app"
    >
      <DownloadIcon />
      <span className="app-nav-label">Install</span>
    </button>
  );
};

export const InstallAppButton = memo(InstallAppButtonComponent);
