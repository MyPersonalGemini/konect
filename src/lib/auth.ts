import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

let isSigningIn = false;
// In-memory cache only: never store OAuth tokens in localStorage or sessionStorage.
let cachedAccessToken: string | null = null;

export const isEmbeddedIframe = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
};

let redirectResolutionPromise: Promise<{
  user: User | null;
  accessToken: string | null;
  error?: unknown;
}> | null = null;

const resolvePendingRedirect = () => {
  if (!redirectResolutionPromise) {
    redirectResolutionPromise = getRedirectResult(auth)
      .then((result) => {
        if (result?.user) {
          const credential = GoogleAuthProvider.credentialFromResult(result);
          if (credential?.accessToken) {
            cachedAccessToken = credential.accessToken;
            return { user: result.user, accessToken: cachedAccessToken };
          }
        }
        return { user: null, accessToken: null };
      })
      .catch((error) => {
        return { user: null, accessToken: null, error };
      });
  }
  return redirectResolutionPromise;
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void,
  onAuthError?: (error: unknown) => void
) => {
  const redirectReady = resolvePendingRedirect().then((res) => {
    if (res.error && onAuthError) {
      onAuthError(res.error);
    }
    if (res.user && res.accessToken && onAuthSuccess) {
      onAuthSuccess(res.user, res.accessToken);
    }
    return res;
  });

  return onAuthStateChanged(auth, async (user: User | null) => {
    await redirectReady;
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure(user);
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure(null);
    }
  });
};

export const formatGoogleAuthError = (err: unknown, language: 'bn' | 'en' = 'bn'): string => {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const embedded = isEmbeddedIframe();

  if (code === 'auth/popup-blocked') {
    return language === 'bn'
      ? embedded
        ? 'ব্রাউজার বা AI Studio প্রিভিউ পপ-আপ ব্লক করেছে বা সাদা পেজে আটকে গেছে। নিচের "নতুন ট্যাবে খুলুন" বাটনে ট্যাপ করে অ্যাপটি আলাদা ট্যাবে খুলে Google সাইন-ইন করুন।'
        : 'মোবাইল ব্রাউজারে পপ-আপ ব্লক করা হয়েছে। Chrome-এ Pop-ups allow করুন অথবা নিচের "Redirect লগইন" বাটন দিয়ে চেষ্টা করুন।'
      : embedded
      ? 'The browser blocked the sign-in popup inside the preview frame. Open this app in a new browser tab and try again.'
      : 'Sign-in popup was blocked by the browser. Allow pop-ups or use Redirect sign-in below.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return language === 'bn'
      ? 'Google সাইন-ইন উইন্ডো সম্পূর্ণ হওয়ার আগেই বন্ধ হয়ে গেছে। আবার চেষ্টা করুন।'
      : 'The Google sign-in window was closed before completing. Please try again.';
  }
  if (
    code === 'auth/web-storage-unsupported' ||
    code === 'auth/operation-not-supported-in-this-environment'
  ) {
    return language === 'bn'
      ? 'এই ইন-অ্যাপ ব্রাউজার বা প্রিভিউ ফ্রেমে থার্ড-পার্টি কুকি/স্টোরেজ বন্ধ থাকায় সাদা পেজ আসছে। সরাসরি Chrome ব্রাউজারে নতুন ট্যাবে খুলে লগইন করুন।'
      : 'Third-party cookies or storage are blocked in this embedded frame/browser. Open the app in a standalone Chrome tab to sign in.';
  }
  if (code === 'auth/popup-timeout') {
    return language === 'bn'
      ? embedded
        ? 'Google লগইন পপ-আপ সাড়া দেয়নি (সাদা পেজে আটকে থাকতে পারে)। অনুগ্রহ করে নিচের "নতুন ট্যাবে খুলুন" দিয়ে সরাসরি Chrome ট্যাবে অ্যাপটি খুলে লগইন করুন।'
        : 'Google লগইন পপ-আপ সময়মতো সম্পন্ন হয়নি। নিচের "Redirect লগইন" বাটন দিয়ে চেষ্টা করুন।'
      : embedded
      ? 'Google sign-in popup did not respond. Please open the app in a new tab and try again.'
      : 'Google sign-in popup timed out. Try "Sign in via Redirect" below.';
  }
  if (code === 'auth/unauthorized-domain') {
    return language === 'bn'
      ? 'এই ডোমেইনটি Firebase Auth-এ অনুমোদিত নয়। অনুগ্রহ করে অনুমোদিত অ্যাপ লিংক দিয়ে খুলুন।'
      : 'This domain is not authorized for Google Sign-In.';
  }
  if (code === 'auth/network-request-failed') {
    return language === 'bn'
      ? 'নেটওয়ার্ক সমস্যার কারণে Google লগইন সম্পন্ন হয়নি। ইন্টারনেট চেক করে আবার চেষ্টা করুন।'
      : 'Network error during Google sign-in. Please check your connection and try again.';
  }
  return msg || (language === 'bn' ? 'Google সাইন-ইন ব্যর্থ হয়েছে।' : 'Google sign-in failed.');
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string }> => {
  let timeoutId: number | null = null;
  try {
    isSigningIn = true;
    const popupPromise = signInWithPopup(auth, provider);
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = window.setTimeout(() => {
        const timeoutErr = new Error('Google sign-in popup timed out.');
        (timeoutErr as Error & { code?: string }).code = 'auth/popup-timeout';
        reject(timeoutErr);
      }, 90000);
    });

    const result = await Promise.race([popupPromise, timeoutPromise]);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to get access token from Google sign-in.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
    isSigningIn = false;
  }
};

export const googleSignInWithRedirect = async (): Promise<void> => {
  if (isEmbeddedIframe()) {
    const iframeErr = new Error('Redirect sign-in cannot run inside an embedded frame.');
    (iframeErr as Error & { code?: string }).code = 'auth/web-storage-unsupported';
    throw iframeErr;
  }
  isSigningIn = true;
  await signInWithRedirect(auth, provider);
};

export const getAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const clearAccessToken = () => {
  cachedAccessToken = null;
};

export const logout = async () => {
  cachedAccessToken = null;
  await auth.signOut();
};
