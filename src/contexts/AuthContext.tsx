import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, onIdTokenChanged, User } from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import {
  ADMIN_EMAIL,
  auth,
  firebaseConfigError,
  formatFirestoreErrorMessage,
  isFirebaseConfigured,
} from '../firebase/firebase';
import { logoutUser, reloadAuthUser } from '../firebase/auth';
import { ensureUserDocument, getStudentProfile } from '../firebase/firestore';
import { StudentProfile, UserAccount } from '../types/career';

const USER_QUERY_PREFIXES = [
  'savedCareers',
  'assessments',
  'roadmaps',
  'progressRecords',
  'progressSummary',
  'userProjects',
  'skillGapAnalyses',
  'aiConversations',
  'jobApplications',
] as const;

interface AuthContextValue {
  user: User | null;
  userAccount: UserAccount | null;
  studentProfile: StudentProfile | null;
  loading: boolean;
  isAdmin: boolean;
  isEmailVerified: boolean;
  authError: string | null;
  isFirebaseConfigured: boolean;
  firebaseConfigError: string | null;
  refreshUserData: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  setStudentProfileLocal: (profile: StudentProfile | null) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verificationVersion, setVerificationVersion] = useState(0);

  const clearUserWorkspaceQueries = useCallback(async () => {
    await Promise.all(
      USER_QUERY_PREFIXES.map((key) => queryClient.cancelQueries({ queryKey: [key] }))
    );
    USER_QUERY_PREFIXES.forEach((key) => {
      queryClient.removeQueries({ queryKey: [key] });
    });
  }, [queryClient]);

  const loadUserRecords = useCallback(
    async (firebaseUser: User | null) => {
      if (!firebaseUser) {
        await clearUserWorkspaceQueries();
        setUserAccount(null);
        setStudentProfile(null);
        setAuthError(null);
        setLoading(false);
        return;
      }

      try {
        setAuthError(null);
        const [acct, prof] = await Promise.all([
          ensureUserDocument(firebaseUser),
          getStudentProfile(firebaseUser.uid),
        ]);
        if (auth.currentUser?.uid !== firebaseUser.uid) {
          return;
        }
        setUserAccount(acct);
        setStudentProfile(prof);
      } catch (err) {
        if (!auth.currentUser) {
          return;
        }
        console.error('Error loading user profile records:', err);
        setAuthError(formatFirestoreErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [clearUserWorkspaceQueries]
  );

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        await clearUserWorkspaceQueries();
      }
      setUser(firebaseUser);
      await loadUserRecords(firebaseUser);
    });

    const unsubscribeToken = onIdTokenChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        setVerificationVersion((v) => v + 1);
      }
    });

    return () => {
      unsubscribeAuth();
      unsubscribeToken();
    };
  }, [clearUserWorkspaceQueries, loadUserRecords]);

  const refreshUserData = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    try {
      const fresh = await reloadAuthUser();
      if (!fresh) return false;
      setUser(fresh);
      setVerificationVersion((v) => v + 1);
      await loadUserRecords(fresh);
      return Boolean(fresh.emailVerified);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code === 'auth/user-token-expired' || code === 'auth/invalid-user-token') {
        await clearUserWorkspaceQueries();
        setUser(null);
        setUserAccount(null);
        setStudentProfile(null);
        setAuthError('Your session expired. Please sign in again.');
        await logoutUser().catch(() => {});
        return false;
      }
      throw err;
    }
  }, [clearUserWorkspaceQueries, loadUserRecords]);

  const signOutUser = useCallback(async () => {
    await clearUserWorkspaceQueries();
    setUser(null);
    setUserAccount(null);
    setStudentProfile(null);
    setAuthError(null);
    await logoutUser();
  }, [clearUserWorkspaceQueries]);

  // Read emailVerified using verificationVersion to ensure React re-evaluates after user.reload()
  const isEmailVerified = Boolean(verificationVersion >= 0 && user?.emailVerified);
  const isAdmin = Boolean(
    user && isEmailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        userAccount,
        studentProfile,
        loading,
        isAdmin,
        isEmailVerified,
        authError,
        isFirebaseConfigured,
        firebaseConfigError,
        refreshUserData,
        signOutUser,
        setStudentProfileLocal: setStudentProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
