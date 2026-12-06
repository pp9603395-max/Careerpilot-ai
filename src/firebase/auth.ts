import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { auth, googleProvider } from './firebase';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmailFormat(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too weak' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  checks: {
    minLength: boolean;
    hasUppercase: boolean;
    hasLowercase: boolean;
    hasNumber: boolean;
    hasSpecial: boolean;
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= 8,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSpecial: /[^A-Za-z0-9]/.test(password),
  };

  if (!password) {
    return { score: 0, label: 'Too weak', checks };
  }

  let points = 0;
  if (password.length >= 6) points += 1;
  if (checks.minLength) points += 1;
  if (checks.hasUppercase && checks.hasLowercase) points += 1;
  if (checks.hasNumber) points += 1;
  if (checks.hasSpecial || password.length >= 12) points += 1;

  if (password.length < 6) return { score: 1, label: 'Weak', checks };
  if (points <= 2) return { score: 1, label: 'Weak', checks };
  if (points === 3) return { score: 2, label: 'Fair', checks };
  if (points === 4) return { score: 3, label: 'Good', checks };
  return { score: 4, label: 'Strong', checks };
}

async function applyAuthPersistence(rememberMe: boolean): Promise<void> {
  try {
    await setPersistence(
      auth,
      rememberMe ? browserLocalPersistence : browserSessionPersistence
    );
  } catch (err) {
    console.warn('Unable to switch Firebase Auth persistence mode:', err);
  }
}

export async function signInWithGoogle(rememberMe = true): Promise<User> {
  await applyAuthPersistence(rememberMe);
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export interface RegistrationResult {
  user: User;
  verificationSent: boolean;
  verificationError?: string;
}

export async function registerWithEmail(
  fullName: string,
  email: string,
  password: string
): Promise<RegistrationResult> {
  await applyAuthPersistence(true);
  const cleanEmail = email.trim();
  const cleanName = fullName.trim();

  const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  await updateProfile(credential.user, { displayName: cleanName });

  let verificationSent = false;
  let verificationError: string | undefined;
  try {
    await sendEmailVerification(credential.user, {
      url: `${window.location.origin}/auth`,
      handleCodeInApp: false,
    });
    verificationSent = true;
  } catch (err) {
    // Retry without custom ActionCodeSettings in case domain isn't allowlisted for continueUrl
    try {
      await sendEmailVerification(credential.user);
      verificationSent = true;
    } catch (retryErr) {
      verificationError = formatAuthError(retryErr);
      console.warn('Could not send verification email:', retryErr);
    }
  }

  return {
    user: credential.user,
    verificationSent,
    verificationError,
  };
}

export async function loginWithEmail(
  email: string,
  password: string,
  rememberMe = true
): Promise<User> {
  await applyAuthPersistence(rememberMe);
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

export async function resetUserPassword(email: string): Promise<void> {
  const cleanEmail = email.trim();
  try {
    await sendPasswordResetEmail(auth, cleanEmail, {
      url: `${window.location.origin}/auth`,
      handleCodeInApp: false,
    });
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code)
        : '';
    if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
      await sendPasswordResetEmail(auth, cleanEmail);
      return;
    }
    throw err;
  }
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) throw new Error('You must be signed in to resend a verification email.');
  try {
    await sendEmailVerification(auth.currentUser, {
      url: `${window.location.origin}/auth`,
      handleCodeInApp: false,
    });
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code)
        : '';
    if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
      await sendEmailVerification(auth.currentUser);
      return;
    }
    throw err;
  }
}

export async function reloadAuthUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  // Force ID token refresh so Firestore security rules immediately observe email_verified == true
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

export async function deleteCurrentAuthUser(): Promise<void> {
  if (!auth.currentUser) throw new Error('No authenticated user.');
  await deleteUser(auth.currentUser);
}

export function getAuthErrorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: string }).code)
    : '';
}

export function formatAuthError(error: unknown): string {
  const code = getAuthErrorCode(error);

  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is currently disabled in Firebase Console. Enable it under Firebase Console → Authentication → Sign-in method → Email/Password, or continue with Google Sign-In.';
    case 'auth/invalid-email':
      return 'That email address format is not valid. Please check for typos and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support for assistance.';
    case 'auth/user-not-found':
      return 'No account was found with this email address. Check the spelling or create a new account.';
    case 'auth/wrong-password':
      return 'Incorrect password. Please try again or use "Forgot password?" to reset it.';
    case 'auth/invalid-credential':
      return 'Incorrect email or password, or this email is not registered yet. Verify your credentials or create an account.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Sign in instead or reset your password.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with a mix of letters, numbers, and symbols.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts or email requests. Please wait a few minutes before trying again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in popup was closed before completing. Please click Continue with Google to retry.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/network-request-failed':
      return 'Unable to reach Firebase Authentication. Check your internet connection and retry.';
    case 'auth/user-token-expired':
    case 'auth/invalid-user-token':
      return 'Your authentication session has expired. Please sign in again.';
    case 'auth/requires-recent-login':
      return 'For your security, please sign out and sign back in before performing this sensitive action.';
    default:
      return error instanceof Error ? error.message : 'Authentication failed. Please try again.';
  }
}
