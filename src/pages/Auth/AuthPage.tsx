import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ArrowsClockwise,
  CheckCircle,
  Circle,
  EnvelopeSimple,
  Eye,
  EyeSlash,
  Key,
  LockSimple,
  ShieldCheck,
  SignOut,
  User as UserIcon,
  WarningCircle,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  evaluatePasswordStrength,
  formatAuthError,
  getAuthErrorCode,
  isValidEmailFormat,
  loginWithEmail,
  registerWithEmail,
  resendVerificationEmail,
  resetUserPassword,
  signInWithGoogle,
} from '../../firebase/auth';
import { ensureUserDocument, getStudentProfile } from '../../firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { BrandLogo } from '../../components/common/BrandLogo';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { Button, FormErrorSummary, FormErrorSummaryItem, Input, Surface } from '../../components/ui/primitives';

export type AuthMode = 'login' | 'register' | 'forgot' | 'verify';

interface AuthPageProps {
  initialMode?: AuthMode;
}

export default function AuthPage({ initialMode }: AuthPageProps) {
  const {
    user: authUser,
    studentProfile,
    loading: authLoading,
    isEmailVerified,
    isFirebaseConfigured,
    firebaseConfigError,
    refreshUserData,
    signOutUser,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const redirectPath = (location.state as { from?: string } | null)?.from;

  const resolveInitialMode = (): AuthMode => {
    if (initialMode) return initialMode;
    const paramMode = searchParams.get('mode');
    if (paramMode === 'register' || paramMode === 'signup') return 'register';
    if (paramMode === 'reset' || paramMode === 'forgot') return 'forgot';
    if (paramMode === 'verify') return 'verify';
    if (location.pathname === '/register') return 'register';
    if (location.pathname === '/forgot-password') return 'forgot';
    if (location.pathname === '/verify-email') return 'verify';
    return 'login';
  };

  const [mode, setMode] = useState<AuthMode>(resolveInitialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [authErrorMsg, setAuthErrorMsg] = useState('');
  const [duplicateEmailDetected, setDuplicateEmailDetected] = useState(false);

  const [resetSentTo, setResetSentTo] = useState<string | null>(null);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [checkingVerification, setCheckingVerification] = useState(false);

  useEffect(() => {
    setMode(resolveInitialMode());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode, location.pathname]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (authLoading || submitting || !authUser) return;
    // Allow unverified email/password users to remain on /verify-email or verify view
    if (mode === 'verify' && !isEmailVerified) return;
    if (mode === 'verify' && isEmailVerified) {
      if (!studentProfile?.onboardingCompleted) {
        navigate('/onboarding', { replace: true });
      } else {
        navigate(redirectPath || '/dashboard', { replace: true });
      }
      return;
    }
    if (!studentProfile?.onboardingCompleted) {
      navigate('/onboarding', { replace: true });
    } else {
      navigate(redirectPath || '/dashboard', { replace: true });
    }
  }, [authLoading, authUser, isEmailVerified, studentProfile, submitting, mode, navigate, redirectPath]);

  const passwordStrength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const errorSummaryItems: FormErrorSummaryItem[] = useMemo(() => {
    const labels: Record<string, string> = {
      'auth-fullname': 'Full Name',
      'auth-email': 'Email Address',
      'auth-password': 'Password',
      'auth-confirm-password': 'Confirm Password',
    };
    return Object.entries(fieldErrors).map(([id, message]) => ({
      id,
      label: labels[id] || 'Field',
      message,
    }));
  }, [fieldErrors]);

  const clearFeedback = () => {
    setFieldErrors({});
    setAuthErrorMsg('');
    setDuplicateEmailDetected(false);
    setResetSentTo(null);
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    clearFeedback();
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const routeAfterSignIn = async (uid: string) => {
    const profile = await getStudentProfile(uid);
    if (!profile?.onboardingCompleted) {
      navigate('/onboarding', { replace: true });
    } else {
      navigate(redirectPath || '/dashboard', { replace: true });
    }
  };

  const handleGoogleSignIn = async () => {
    if (submitLockRef.current || submitting || !isFirebaseConfigured) return;
    submitLockRef.current = true;
    setSubmitting(true);
    clearFeedback();
    try {
      const user = await signInWithGoogle(rememberMe);
      await ensureUserDocument(user);
      toast.success(`Signed in as ${user.displayName || user.email || 'Student'}.`);
      await routeAfterSignIn(user.uid);
    } catch (err) {
      setAuthErrorMsg(formatAuthError(err));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const validateForm = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    const cleanEmail = email.trim();

    if (mode === 'register') {
      if (fullName.trim().length < 2) {
        errors['auth-fullname'] = 'Enter your full name (at least 2 characters).';
      } else if (fullName.trim().length > 120) {
        errors['auth-fullname'] = 'Full name must be 120 characters or fewer.';
      }
    }

    if (!cleanEmail) {
      errors['auth-email'] = 'Email address is required.';
    } else if (!isValidEmailFormat(cleanEmail)) {
      errors['auth-email'] = 'Enter a valid email address (e.g., name@domain.com).';
    }

    if (mode === 'login') {
      if (!password) {
        errors['auth-password'] = 'Password is required.';
      } else if (password.length < 6) {
        errors['auth-password'] = 'Password must be at least 6 characters.';
      }
    }

    if (mode === 'register') {
      if (!password) {
        errors['auth-password'] = 'Create a password to secure your account.';
      } else if (password.length < 8) {
        errors['auth-password'] = 'Use at least 8 characters for your password.';
      } else if (passwordStrength.score < 2) {
        errors['auth-password'] = 'Include a mix of letters and numbers for a stronger password.';
      }

      if (!confirmPassword) {
        errors['auth-confirm-password'] = 'Please confirm your password.';
      } else if (confirmPassword !== password) {
        errors['auth-confirm-password'] = 'Passwords do not match.';
      }
    }

    return errors;
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting || !isFirebaseConfigured) return;

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setAuthErrorMsg('');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setFieldErrors({});
    setAuthErrorMsg('');
    setDuplicateEmailDetected(false);
    setResetSentTo(null);

    try {
      if (mode === 'forgot') {
        await resetUserPassword(email.trim());
        setResetSentTo(email.trim());
        toast.success('Password reset instructions sent to your email.');
      } else if (mode === 'register') {
        const result = await registerWithEmail(fullName.trim(), email.trim(), password);
        await ensureUserDocument(result.user, fullName.trim());
        if (result.verificationSent) {
          setVerificationNotice(
            `A verification link has been sent to ${result.user.email}. Click the link in your inbox, then return here and press "I've Verified My Email".`
          );
          setResendCooldown(60);
          toast.success('Account created. Verification email sent.');
        } else {
          setVerificationNotice(
            result.verificationError ||
              'Account created. You can send a verification email below to unlock cloud saving.'
          );
          toast.success('Account created.');
        }
        setPassword('');
        setConfirmPassword('');
        setMode('verify');
      } else {
        const user = await loginWithEmail(email.trim(), password, rememberMe);
        await ensureUserDocument(user);
        if (!user.emailVerified) {
          setVerificationNotice(
            `Signed in as ${user.email}. Please verify your email address to enable cloud writes in Firestore.`
          );
          toast.info('Signed in. Please verify your email to unlock cloud saving.');
          setMode('verify');
        } else {
          toast.success(`Welcome back, ${user.displayName || 'Student'}.`);
          await routeAfterSignIn(user.uid);
        }
      }
    } catch (err) {
      const code = getAuthErrorCode(err);
      if (code === 'auth/email-already-in-use') {
        setDuplicateEmailDetected(true);
      }
      setAuthErrorMsg(formatAuthError(err));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (resendCooldown > 0 || submitting) return;
    setSubmitting(true);
    setAuthErrorMsg('');
    try {
      await resendVerificationEmail();
      setResendCooldown(60);
      setVerificationNotice(
        `Fresh verification email sent to ${authUser?.email}. Check your inbox and spam folder.`
      );
      toast.success('Verification email sent.');
    } catch (err) {
      setAuthErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerification = async () => {
    if (checkingVerification) return;
    setCheckingVerification(true);
    setAuthErrorMsg('');
    try {
      const verified = await refreshUserData();
      if (verified && authUser) {
        toast.success('Email verified! Redirecting to your workspace...');
        await routeAfterSignIn(authUser.uid);
      } else {
        toast.info('Email is still unverified. Click the verification link in your inbox, then check again.');
      }
    } catch (err) {
      setAuthErrorMsg(formatAuthError(err));
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleSignOutFromVerify = async () => {
    await signOutUser();
    setVerificationNotice(null);
    switchMode('login');
    toast.success('Signed out.');
  };

  const strengthBarColors = [
    'bg-line',
    'bg-danger',
    'bg-warning',
    'bg-primary',
    'bg-success',
  ];

  const strengthLabelColors = [
    'text-ink-muted',
    'text-danger',
    'text-warning',
    'text-primary-text',
    'text-success',
  ];

  return (
    <div className="grid min-h-screen bg-canvas text-ink lg:grid-cols-12">
      {/* Left Brand Panel */}
      <div className="hidden flex-col justify-between gap-6 bg-sidebar p-8 text-sidebar-ink lg:col-span-5 lg:flex xl:p-10">
        <div>
          <Link to="/" aria-label="CareerPilot AI Home">
            <BrandLogo variant="full" theme="dark" />
          </Link>
          <h1 className="mt-8 font-display text-3xl font-bold leading-tight text-white xl:mt-10 xl:text-4xl">
            Turn career uncertainty into a verified learning plan.
          </h1>
          <p className="mt-3.5 text-sm leading-relaxed text-sidebar-muted">
            Sign in with Firebase Authentication to save your student profile, verified skill
            assessments, personalized AI roadmaps, portfolio projects, and job applications securely
            in Cloud Firestore.
          </p>
        </div>

        <div className="my-6 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200/70 bg-[#EAF4F9] shadow-lg dark:border-white/10 dark:shadow-indigo-950/40">
          <img
            src="/images/signin-welcome.png"
            alt="Welcome to CareerPilot AI"
            loading="eager"
            referrerPolicy="no-referrer"
            className="aspect-[16/10] w-full object-cover object-[50%_52%]"
          />
        </div>

        <div className="space-y-3.5 border-t border-white/10 pt-6 text-sm text-slate-300">
          <div className="flex items-start gap-3">
            <CheckCircle size={18} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0 text-emerald-400" />
            <span>Private Firestore workspace strictly isolated to your verified account.</span>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle size={18} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0 text-emerald-400" />
            <span>24 structured tech careers aligned with NCS India, ESCO v1.2, and O*NET 29.1.</span>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck size={18} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0 text-indigo-300" />
            <span>Real Firebase session persistence, password recovery, and email verification.</span>
          </div>
        </div>
      </div>

      {/* Right Auth Column */}
      <div className="flex flex-col justify-center px-4 py-8 sm:px-10 lg:col-span-7">
        <div className="mx-auto w-full max-w-md">
          <div className="flex items-center justify-between gap-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink transition-colors"
            >
              <ArrowLeft size={16} weight="bold" aria-hidden="true" />
              Back to Home
            </Link>
            <div className="flex items-center gap-2.5">
              <Link to="/" className="lg:hidden" aria-label="CareerPilot AI Home">
                <BrandLogo variant="compact" />
              </Link>
              <ThemeToggle />
            </div>
          </div>

          <Surface className="mt-6 p-6 sm:p-8">
            {mode === 'verify' && authUser ? (
              <div className="space-y-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-warning-bg text-warning border border-warning-border">
                    <EnvelopeSimple size={20} weight="bold" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-display text-2xl font-bold text-ink">
                      Verify your email address
                    </h2>
                    <p className="mt-1 text-sm text-ink-muted">
                      Account: <span className="font-semibold text-ink">{authUser.email}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-line bg-surface-subtle px-4 py-3 text-xs">
                  <span className="font-medium text-ink-secondary">Verification Status</span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      isEmailVerified ? 'text-success' : 'text-warning'
                    }`}
                  >
                    {isEmailVerified ? (
                      <>
                        <CheckCircle size={15} weight="fill" aria-hidden="true" />
                        Verified
                      </>
                    ) : (
                      <>
                        <WarningCircle size={15} weight="fill" aria-hidden="true" />
                        Pending Verification
                      </>
                    )}
                  </span>
                </div>

                {verificationNotice && (
                  <div className="rounded-lg border border-primary-border bg-primary-subtle p-3.5 text-xs leading-relaxed text-ink-secondary">
                    {verificationNotice}
                  </div>
                )}

                {authErrorMsg && (
                  <div
                    role="alert"
                    className="rounded-lg border border-danger-border bg-danger-bg p-3.5 text-xs leading-relaxed text-danger"
                  >
                    {authErrorMsg}
                  </div>
                )}

                <ol className="space-y-2 text-xs text-ink-secondary list-decimal pl-4">
                  <li>Open the verification email sent by Firebase to {authUser.email}.</li>
                  <li>Click the confirmation link inside the email (check spam if not visible).</li>
                  <li>Return to this tab and click &ldquo;I&rsquo;ve Verified My Email&rdquo; below.</li>
                </ol>

                <div className="space-y-2.5 pt-1">
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    className="w-full"
                    disabled={checkingVerification}
                    onClick={handleCheckVerification}
                  >
                    <ArrowsClockwise
                      size={16}
                      weight="bold"
                      aria-hidden="true"
                      className={checkingVerification ? 'animate-spin' : ''}
                    />
                    {checkingVerification ? 'Checking with Firebase...' : "I've Verified My Email"}
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    className="w-full"
                    disabled={submitting || resendCooldown > 0}
                    onClick={handleResendVerification}
                  >
                    <EnvelopeSimple size={16} weight="bold" aria-hidden="true" />
                    {resendCooldown > 0
                      ? `Resend Verification Email (${resendCooldown}s)`
                      : 'Resend Verification Email'}
                  </Button>

                  <div className="flex items-center justify-between pt-2 border-t border-line text-xs">
                    <button
                      type="button"
                      onClick={() => navigate('/dashboard')}
                      className="font-semibold text-primary-text hover:underline"
                    >
                      Continue to workspace (read-only until verified)
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOutFromVerify}
                      className="inline-flex items-center gap-1 font-medium text-ink-muted hover:text-ink"
                    >
                      <SignOut size={14} weight="bold" aria-hidden="true" />
                      Sign out
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <h2 className="font-display text-2xl font-bold text-ink">
                  {mode === 'login'
                    ? 'Sign in to CareerPilot AI'
                    : mode === 'register'
                      ? 'Create your account'
                      : 'Reset your password'}
                </h2>
                <p className="mt-1.5 text-sm text-ink-muted">
                  {mode === 'login'
                    ? 'Access your personalized roadmaps, skill gaps, and job application tracker.'
                    : mode === 'register'
                      ? 'Create a verified Firebase account to save your career roadmap and progress.'
                      : 'Enter your registered email address and Firebase will send a password reset link.'}
                </p>

                {firebaseConfigError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-lg border border-danger-border bg-danger-bg p-3.5 text-xs leading-relaxed text-danger"
                  >
                    <p className="font-semibold">Firebase Configuration Required</p>
                    <p className="mt-1">{firebaseConfigError}</p>
                  </div>
                )}

                {mode !== 'forgot' && (
                  <>
                    <div className="mt-6">
                      <Button
                        type="button"
                        variant="secondary"
                        size="lg"
                        className="w-full"
                        disabled={submitting || !isFirebaseConfigured}
                        onClick={handleGoogleSignIn}
                      >
                        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#EA4335"
                            d="M12 5.04c1.94 0 3.51.68 4.75 1.81l3.51-3.51C18.14 1.38 15.32 0 12 0 7.31 0 3.25 2.69 1.28 6.6l4.08 3.17C6.34 6.96 8.95 5.04 12 5.04z"
                          />
                          <path
                            fill="#4285F4"
                            d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.95 3.71-8.7z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.36 14.23a7.18 7.18 0 0 1 0-4.46L1.28 6.6A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.28 5.4l4.08-3.17z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.71-2.88c-1.08.72-2.45 1.16-4.22 1.16-3.05 0-5.66-1.92-6.64-4.64L1.28 17.4C3.25 21.31 7.31 24 12 24z"
                          />
                        </svg>
                        Continue with Google
                      </Button>
                    </div>

                    <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
                      <div className="h-px flex-1 bg-line" />
                      <span>or continue with email &amp; password</span>
                      <div className="h-px flex-1 bg-line" />
                    </div>
                  </>
                )}

                {/* Segmented Mode Switch */}
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="mb-5 grid grid-cols-3 gap-1 rounded-lg bg-surface-subtle p-1"
                >
                  {(
                    [
                      { id: 'login', label: 'Sign In' },
                      { id: 'register', label: 'Register' },
                      { id: 'forgot', label: 'Reset Password' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={mode === tab.id}
                      onClick={() => switchMode(tab.id)}
                      className={`rounded-md py-2 px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        mode === tab.id
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {errorSummaryItems.length > 0 && (
                  <FormErrorSummary errors={errorSummaryItems} className="mb-4" />
                )}

                {authErrorMsg && (
                  <div
                    role="alert"
                    className="mb-4 rounded-lg border border-danger-border bg-danger-bg p-3.5 text-xs leading-relaxed text-danger space-y-2"
                  >
                    <div className="flex items-start gap-2">
                      <WarningCircle size={16} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0" />
                      <span>{authErrorMsg}</span>
                    </div>
                    {duplicateEmailDetected && mode === 'register' && (
                      <div className="pt-1 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => switchMode('login')}
                          className="font-semibold underline underline-offset-2 hover:opacity-80"
                        >
                          Switch to Sign In
                        </button>
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="font-semibold underline underline-offset-2 hover:opacity-80"
                        >
                          Reset Password
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {resetSentTo && (
                  <div
                    role="status"
                    className="mb-4 rounded-lg border border-success-border bg-success-bg p-4 text-xs leading-relaxed text-success space-y-2"
                  >
                    <div className="flex items-start gap-2 font-semibold">
                      <CheckCircle size={16} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0" />
                      <span>Password reset email sent to {resetSentTo}</span>
                    </div>
                    <ol className="list-decimal pl-5 space-y-1 text-ink-secondary">
                      <li>Check your inbox (and spam folder) for an email from CareerPilot AI / Firebase.</li>
                      <li>Click the secure reset link to choose a new password.</li>
                      <li>Return here and sign in with your new password.</li>
                    </ol>
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center gap-1 font-semibold text-primary-text hover:underline pt-1"
                    >
                      Return to Sign In
                      <ArrowRight size={14} weight="bold" aria-hidden="true" />
                    </button>
                  </div>
                )}

                <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
                  {mode === 'register' && (
                    <div>
                      <label
                        htmlFor="auth-fullname"
                        className="mb-1.5 block text-xs font-semibold text-ink"
                      >
                        Full Name
                      </label>
                      <div className="relative">
                        <UserIcon
                          size={16}
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                        />
                        <Input
                          id="auth-fullname"
                          type="text"
                          autoComplete="name"
                          required
                          aria-invalid={Boolean(fieldErrors['auth-fullname'])}
                          aria-describedby={
                            fieldErrors['auth-fullname'] ? 'auth-fullname-err' : undefined
                          }
                          value={fullName}
                          onChange={(e) => {
                            setFullName(e.target.value);
                            if (fieldErrors['auth-fullname']) {
                              setFieldErrors((prev) => {
                                const next = { ...prev };
                                delete next['auth-fullname'];
                                return next;
                              });
                            }
                          }}
                          placeholder="e.g., Priya Sharma"
                          className="pl-9"
                        />
                      </div>
                      {fieldErrors['auth-fullname'] && (
                        <p id="auth-fullname-err" className="mt-1 text-xs text-danger">
                          {fieldErrors['auth-fullname']}
                        </p>
                      )}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="mb-1.5 block text-xs font-semibold text-ink"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <EnvelopeSimple
                        size={16}
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                      />
                      <Input
                        id="auth-email"
                        type="email"
                        autoComplete="email"
                        required
                        aria-invalid={Boolean(fieldErrors['auth-email'])}
                        aria-describedby={fieldErrors['auth-email'] ? 'auth-email-err' : undefined}
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (fieldErrors['auth-email']) {
                            setFieldErrors((prev) => {
                              const next = { ...prev };
                              delete next['auth-email'];
                              return next;
                            });
                          }
                        }}
                        placeholder="you@example.com"
                        className="pl-9"
                      />
                    </div>
                    {fieldErrors['auth-email'] && (
                      <p id="auth-email-err" className="mt-1 text-xs text-danger">
                        {fieldErrors['auth-email']}
                      </p>
                    )}
                  </div>

                  {mode !== 'forgot' && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label
                          htmlFor="auth-password"
                          className="block text-xs font-semibold text-ink"
                        >
                          Password
                        </label>
                        {mode === 'login' && (
                          <button
                            type="button"
                            onClick={() => switchMode('forgot')}
                            className="text-xs font-semibold text-primary-text hover:underline"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <LockSimple
                          size={16}
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                        />
                        <Input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                          required
                          aria-invalid={Boolean(fieldErrors['auth-password'])}
                          aria-describedby={
                            fieldErrors['auth-password'] ? 'auth-password-err' : undefined
                          }
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (fieldErrors['auth-password']) {
                              setFieldErrors((prev) => {
                                const next = { ...prev };
                                delete next['auth-password'];
                                return next;
                              });
                            }
                          }}
                          placeholder={
                            mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'
                          }
                          className="pl-9 pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          aria-pressed={showPassword}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink transition-colors"
                        >
                          {showPassword ? (
                            <EyeSlash size={16} weight="bold" aria-hidden="true" />
                          ) : (
                            <Eye size={16} weight="bold" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {fieldErrors['auth-password'] && (
                        <p id="auth-password-err" className="mt-1 text-xs text-danger">
                          {fieldErrors['auth-password']}
                        </p>
                      )}

                      {/* Live Password Strength Indicator (Registration only) */}
                      {mode === 'register' && password.length > 0 && (
                        <div className="mt-2.5 space-y-2 rounded-lg border border-line bg-surface-subtle p-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-ink-muted">Password strength</span>
                            <span className={`font-semibold ${strengthLabelColors[passwordStrength.score]}`}>
                              {passwordStrength.label}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                            {[1, 2, 3, 4].map((segment) => (
                              <div
                                key={segment}
                                className={`h-1.5 rounded-full transition-colors ${
                                  passwordStrength.score >= segment
                                    ? strengthBarColors[passwordStrength.score]
                                    : 'bg-line-strong'
                                }`}
                              />
                            ))}
                          </div>
                          <ul className="grid grid-cols-2 gap-1 text-[11px] text-ink-muted">
                            {[
                              { ok: passwordStrength.checks.minLength, label: '8+ characters' },
                              {
                                ok:
                                  passwordStrength.checks.hasUppercase &&
                                  passwordStrength.checks.hasLowercase,
                                label: 'Upper & lowercase',
                              },
                              { ok: passwordStrength.checks.hasNumber, label: 'At least 1 number' },
                              { ok: passwordStrength.checks.hasSpecial, label: 'Special character' },
                            ].map((rule) => (
                              <li
                                key={rule.label}
                                className={`inline-flex items-center gap-1.5 ${
                                  rule.ok ? 'text-success font-medium' : 'text-ink-muted'
                                }`}
                              >
                                {rule.ok ? (
                                  <CheckCircle size={13} weight="fill" aria-hidden="true" />
                                ) : (
                                  <Circle size={13} aria-hidden="true" />
                                )}
                                <span>{rule.label}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {mode === 'register' && (
                    <div>
                      <label
                        htmlFor="auth-confirm-password"
                        className="mb-1.5 block text-xs font-semibold text-ink"
                      >
                        Confirm Password
                      </label>
                      <div className="relative">
                        <LockSimple
                          size={16}
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                        />
                        <Input
                          id="auth-confirm-password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          aria-invalid={Boolean(fieldErrors['auth-confirm-password'])}
                          aria-describedby={
                            fieldErrors['auth-confirm-password']
                              ? 'auth-confirm-password-err'
                              : undefined
                          }
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            if (fieldErrors['auth-confirm-password']) {
                              setFieldErrors((prev) => {
                                const next = { ...prev };
                                delete next['auth-confirm-password'];
                                return next;
                              });
                            }
                          }}
                          placeholder="Re-enter your password"
                          className="pl-9 pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          aria-label={
                            showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                          }
                          aria-pressed={showConfirmPassword}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink transition-colors"
                        >
                          {showConfirmPassword ? (
                            <EyeSlash size={16} weight="bold" aria-hidden="true" />
                          ) : (
                            <Eye size={16} weight="bold" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {fieldErrors['auth-confirm-password'] && (
                        <p id="auth-confirm-password-err" className="mt-1 text-xs text-danger">
                          {fieldErrors['auth-confirm-password']}
                        </p>
                      )}
                    </div>
                  )}

                  {mode === 'login' && (
                    <div className="flex items-center justify-between pt-0.5">
                      <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          className="h-4 w-4 rounded border-line-strong text-primary focus:ring-primary"
                        />
                        <span>Keep me signed in on this device</span>
                      </label>
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    className="w-full"
                    disabled={submitting || !isFirebaseConfigured}
                  >
                    {submitting ? (
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    ) : mode === 'forgot' ? (
                      <Key size={16} weight="bold" aria-hidden="true" />
                    ) : (
                      <EnvelopeSimple size={16} weight="bold" aria-hidden="true" />
                    )}
                    {mode === 'login'
                      ? submitting
                        ? 'Signing in...'
                        : 'Sign In with Email'
                      : mode === 'register'
                        ? submitting
                          ? 'Creating account...'
                          : 'Create Account'
                        : submitting
                          ? 'Sending reset link...'
                          : 'Send Password Reset Email'}
                  </Button>
                </form>

                <div className="mt-5 border-t border-line pt-4 text-center text-xs text-ink-muted">
                  {mode === 'login' ? (
                    <>
                      New to CareerPilot AI?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('register')}
                        className="font-semibold text-primary-text hover:underline"
                      >
                        Create a free account
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="font-semibold text-primary-text hover:underline"
                      >
                        Sign in instead
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </Surface>
        </div>
      </div>
    </div>
  );
}
