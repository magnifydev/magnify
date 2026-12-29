import { initializeApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from 'firebase/app-check';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

const PROJECT_ID = 'magnifyyyyy';
// Authorized domains for redirect sign-in (must also be added to the OAuth client's authorized redirect URIs).
const AUTH_HOSTS = new Set([
  'magnify.web.app',
  'magnify.firebaseapp.com',
  `${PROJECT_ID}.web.app`,
]);

const authDomain =
  typeof window !== 'undefined' && AUTH_HOSTS.has(window.location.hostname)
    ? window.location.hostname
    : `${PROJECT_ID}.firebaseapp.com`;

export const firebaseConfig = {
  apiKey: 'AIzaSyDL5M-oQos8ZS499eWgEWElT9YctSeWWiU',
  authDomain,
  databaseURL: 'https://magnifyyyyy-default-rtdb.firebaseio.com',
  projectId: 'magnifyyyyy',
  storageBucket: 'magnifyyyyy.firebasestorage.app',
  messagingSenderId: '798318460321',
  appId: '1:798318460321:web:4290be6078dddfe8221fe0',
  measurementId: 'G-5X5FRMHDHE',
};

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);
export const provider = new GoogleAuthProvider();

// Initialize Firebase App Check when a reCAPTCHA Enterprise site key is configured.
// Required for protecting Firebase AI Logic quota in production.
const appCheckSiteKey = process.env.REACT_APP_RECAPTCHA_ENTERPRISE_SITE_KEY;
if (typeof window !== 'undefined' && appCheckSiteKey) {
  if (process.env.NODE_ENV === 'development') {
    (
      window as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean }
    ).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }
  try {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    // Ignore duplicate init during HMR
  }
}

/**
 * Fetches the active Gemini model name from Firebase Remote Config
 * so maintainers can rotate models in Firebase Console without redeploying.
 */
export const getAiModelName = async (): Promise<string> => {
  if (typeof window === 'undefined') return DEFAULT_GEMINI_MODEL;
  try {
    const { fetchAndActivate, getRemoteConfig, getString } = await import(
      'firebase/remote-config'
    );
    const remoteConfig = getRemoteConfig(app);
    remoteConfig.settings.minimumFetchIntervalMillis =
      process.env.NODE_ENV === 'development' ? 60_000 : 3_600_000;
    remoteConfig.defaultConfig = {
      gemini_model_name: DEFAULT_GEMINI_MODEL,
    };
    await fetchAndActivate(remoteConfig);
    const value = getString(remoteConfig, 'gemini_model_name').trim();
    return value || DEFAULT_GEMINI_MODEL;
  } catch {
    return DEFAULT_GEMINI_MODEL;
  }
};

// Initialize analytics lazily without blocking initial render
if (typeof window !== 'undefined') {
  import('firebase/analytics')
    .then(({ getAnalytics, isSupported }) =>
      isSupported().then((supported) => {
        if (supported) getAnalytics(app);
      })
    )
    .catch(() => {
      // Analytics is optional; ignore failures (e.g. ad blockers / offline)
    });
}
