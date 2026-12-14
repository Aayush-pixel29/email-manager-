import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
const firestoreDatabaseId = import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID;

if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  throw new Error(
    'Missing Firebase environment variables. Copy .env.example to .env and fill in VITE_FIREBASE_* values.'
  );
}

export const SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
];

export const app = initializeApp(firebaseConfig);

const recaptchaSiteKey = (import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined)?.trim();
if (recaptchaSiteKey) {
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(recaptchaSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
}

export const db =
  firestoreDatabaseId && firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firestoreDatabaseId)
    : getFirestore(app);
export const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

// Tab-scoped sessionStorage token cache (survives page refresh; clears when tab/browser closes)
const SESSION_TOKEN_KEY = 'mailpulse_gmail_token_v1';
let isSigningIn = false;

function readSessionToken(): string | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; expiresAt?: number };
    if (!parsed.token || !parsed.expiresAt || Date.now() >= parsed.expiresAt) {
      window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
      return null;
    }
    return parsed.token;
  } catch {
    return null;
  }
}

function writeSessionToken(token: string | null): void {
  try {
    if (!token) {
      window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } else {
      // Google OAuth access tokens live ~60m; cache for 50m across page reloads
      window.sessionStorage.setItem(
        SESSION_TOKEN_KEY,
        JSON.stringify({ token, expiresAt: Date.now() + 50 * 60 * 1000 })
      );
    }
  } catch {
    // Fallback to in-memory only if sessionStorage is unavailable
  }
}

let cachedAccessToken: string | null = typeof window !== 'undefined' ? readSessionToken() : null;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const rawMessage = error instanceof Error ? error.message : String(error);
  if (import.meta.env.DEV) {
    console.error('Firestore Error:', { operationType, path, error: rawMessage });
  } else {
    console.error('Firestore Error:', operationType, path);
  }
  throw new Error(rawMessage || `Firestore ${operationType} failed`);
}

function isIosStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const isIos = /iPad|iPhone|iPod/.test(window.navigator.userAgent);
  const isStandalone =
    (window.navigator as any)?.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches;
  return isIos && isStandalone;
}

export function initAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
) {
  let active = true;
  let unsubscribeAuth: (() => void) | null = null;

  void getRedirectResult(auth)
    .then((result) => {
      if (result) {
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          cachedAccessToken = credential.accessToken;
          writeSessionToken(cachedAccessToken);
        }
      }
    })
    .catch((err) => {
      if (import.meta.env.DEV) console.warn('Redirect sign-in check:', err);
    })
    .finally(() => {
      if (!active) return;
      unsubscribeAuth = onAuthStateChanged(auth, (user: User | null) => {
        if (user) {
          const activeToken = cachedAccessToken || readSessionToken();
          if (activeToken) {
            cachedAccessToken = activeToken;
            onAuthSuccess?.(user, activeToken);
          } else if (!isSigningIn) {
            cachedAccessToken = null;
            writeSessionToken(null);
            onAuthFailure?.(user);
          }
        } else {
          cachedAccessToken = null;
          writeSessionToken(null);
          onAuthFailure?.(null);
        }
      });
    });

  return () => {
    active = false;
    unsubscribeAuth?.();
  };
}

export async function googleSignIn(loginHint?: string | null): Promise<{ user: User; accessToken: string } | null> {
  try {
    isSigningIn = true;
    cachedAccessToken = null;
    writeSessionToken(null);
    provider.setCustomParameters({
      prompt: 'select_account',
      ...(loginHint ? { login_hint: loginHint } : {}),
    });

    if (isIosStandalonePwa()) {
      await signInWithRedirect(auth, provider);
      return null;
    }

    try {
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Could not obtain Gmail access token. Please try signing in again.');
      }
      cachedAccessToken = credential.accessToken;
      writeSessionToken(cachedAccessToken);
      return { user: result.user, accessToken: cachedAccessToken };
    } catch (err: any) {
      const code = String(err?.code || '');
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(auth, provider);
        return null;
      }
      throw err;
    }
  } finally {
    isSigningIn = false;
  }
}

export async function googleSignInRedirect(loginHint?: string | null): Promise<void> {
  isSigningIn = true;
  cachedAccessToken = null;
  writeSessionToken(null);
  provider.setCustomParameters({
    prompt: 'select_account',
    ...(loginHint ? { login_hint: loginHint } : {}),
  });
  await signInWithRedirect(auth, provider);
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearAccessToken() {
  cachedAccessToken = null;
  writeSessionToken(null);
}

export async function logout() {
  const tokenToRevoke = cachedAccessToken || readSessionToken();
  cachedAccessToken = null;
  writeSessionToken(null);
  if (tokenToRevoke) {
    void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    }).catch(() => {});
  }
  await auth.signOut();
}
