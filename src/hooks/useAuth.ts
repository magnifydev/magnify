import { auth, db, provider, ENABLE_PLAN_SYNC } from '../config';
import { encodeAdminEmailKey } from './useAdmins';
import {
  getAdditionalUserInfo,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  User,
  UserCredential,
} from 'firebase/auth';
import { child, get, ref } from 'firebase/database';
import { useCallback, useEffect, useState } from 'react';

interface UserRecord {
  email?: string;
  level?: number | string;
}

const parseLevel = (raw: number | string | undefined): number => {
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
};

const getAuthErrorMessage = (code?: string): string => {
  if (code === 'auth/admin-restricted-operation') {
    return 'Sign-in is restricted to admins only.';
  }
  return 'Authentication failed. Please try again.';
};

export const useAuth = (
  onNotify?: (message: string, isError?: boolean) => void
) => {
  const [user, setUser] = useState<User | null>(null);
  const [, setProfileVersion] = useState(0);
  const [authLevel, setAuthLevel] = useState(0);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setAuthLevel(0);
        setAuthReady(true);
      } else {
        setAuthReady(false);
      }
    });
    return unsubscribe;
  }, []);

  // Look up the signed-in user's admin level by verified email under /adminEmails.
  useEffect(() => {
    if (!user) return;
    if (!user.email || !user.emailVerified) {
      if (!ENABLE_PLAN_SYNC) {
        signOut(auth).catch(() => { });
        onNotify?.('Sign-in is restricted to admins only.', true);
      }
      setAuthLevel(0);
      setAuthReady(true);
      return;
    }

    let cancelled = false;
    const emailKey = encodeAdminEmailKey(user.email);

    get(child(ref(db, 'adminEmails'), emailKey))
      .then((snapshot) => {
        if (cancelled) return;
        const level = snapshot.exists()
          ? parseLevel((snapshot.val() as UserRecord)?.level)
          : 0;

        if (!ENABLE_PLAN_SYNC && level === 0) {
          signOut(auth).catch(() => { });
          onNotify?.('Sign-in is restricted to admins only.', true);
          setAuthLevel(0);
          setAuthReady(true);
          return;
        }

        setAuthLevel(level);
        setAuthReady(true);
      })
      .catch((err) => {
        if (process.env.NODE_ENV === 'development') {
          console.warn('Could not read /adminEmails', err);
        }
        if (!cancelled) {
          setAuthLevel(0);
          setAuthReady(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user, onNotify]);

  const syncFreshProfile = useCallback(async (result: UserCredential) => {
    const profile = getAdditionalUserInfo(result)?.profile as
      | { name?: string; picture?: string }
      | undefined;
    const freshName = profile?.name?.trim();
    const freshPhoto = profile?.picture?.trim();
    if (
      (freshName && freshName !== result.user.displayName) ||
      (freshPhoto && freshPhoto !== result.user.photoURL)
    ) {
      try {
        await updateProfile(result.user, {
          displayName: freshName || result.user.displayName,
          photoURL: freshPhoto || result.user.photoURL,
        });
        setProfileVersion((v) => v + 1);
      } catch {
        // Non-fatal: user is already signed in
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    getRedirectResult(auth)
      .then(async (result) => {
        if (cancelled || !result) return;
        await syncFreshProfile(result);
        if (ENABLE_PLAN_SYNC) {
          onNotify?.('Signed in');
        }
      })
      .catch((error) => {
        if (cancelled) return;
        const code = (error as { code?: string })?.code;
        if (code && code !== 'auth/popup-closed-by-user') {
          onNotify?.(getAuthErrorMessage(code), true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [onNotify, syncFreshProfile]);

  const toggleSignIn = useCallback(async () => {
    try {
      if (user) {
        await signOut(auth);
        onNotify?.('Signed out');
      } else {
        const result = await signInWithPopup(auth, provider);
        await syncFreshProfile(result);
        if (ENABLE_PLAN_SYNC) {
          onNotify?.('Signed in');
        }
      }
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        return;
      }
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirectErr) {
          const redirectCode = (redirectErr as { code?: string })?.code;
          onNotify?.(getAuthErrorMessage(redirectCode), true);
          return;
        }
      }
      onNotify?.(getAuthErrorMessage(code), true);
    }
  }, [user, onNotify, syncFreshProfile]);

  return { user, authLevel, authReady, toggleSignIn };
};
