import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowsClockwise,
  Briefcase,
  ChatCircleText,
  Compass,
  FolderSimple,
  GearSix,
  GitDiff,
  GraduationCap,
  List,
  MapTrifold,
  Medal,
  ShieldWarning,
  SignOut,
  Sparkle,
  SquaresFour,
  Target,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { formatAuthError, resendVerificationEmail } from '../../firebase/auth';
import { cn } from '../../utils/cn';
import { BrandLogo } from '../common/BrandLogo';
import { ThemeToggle } from '../common/ThemeToggle';
import { Button } from '../ui/primitives';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ size?: number; weight?: 'regular' | 'bold' | 'fill'; className?: string }>;
}

const NAV_GROUPS: { heading: string; items: NavItem[] }[] = [
  {
    heading: 'Core Workspace',
    items: [
      { label: 'Career Dashboard', to: '/dashboard', icon: SquaresFour },
      { label: 'Skill-Gap Analysis', to: '/skill-gap', icon: Target },
      { label: 'Learning Roadmap', to: '/roadmap', icon: MapTrifold },
      { label: 'Projects Studio', to: '/projects', icon: FolderSimple },
    ],
  },
  {
    heading: 'Discovery & Preparation',
    items: [
      { label: 'Explore Careers', to: '/careers', icon: Compass },
      { label: 'AI Career Matches', to: '/recommendations', icon: Sparkle },
      { label: 'Skill Assessment', to: '/assessment', icon: GraduationCap },
      { label: 'Interview Prep', to: '/interview-prep', icon: Briefcase },
      { label: 'AI Career Mentor', to: '/mentor', icon: ChatCircleText },
    ],
  },
  {
    heading: 'Account',
    items: [
      { label: 'Profile Setup', to: '/onboarding', icon: Medal },
      { label: 'Profile & Settings', to: '/profile', icon: GearSix },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Career Dashboard',
  '/skill-gap': 'Skill-Gap Analysis',
  '/roadmap': 'Learning Roadmap',
  '/projects': 'Projects Studio',
  '/careers': 'Career Exploration Catalog',
  '/recommendations': 'AI Career Matches',
  '/assessment': 'Skill Assessment',
  '/interview-prep': 'Interview Preparation',
  '/mentor': 'AI Career Mentor',
  '/onboarding': 'Profile Setup',
  '/profile': 'Profile & Settings',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    user,
    userAccount,
    studentProfile,
    isEmailVerified,
    authError,
    firebaseConfigError,
    refreshUserData,
    signOutUser,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [resending, setResending] = useState(false);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const avatarUrl = !photoFailed ? user?.photoURL || userAccount?.photoURL || '' : '';
  const displayName =
    studentProfile?.fullName || userAccount?.name || user?.displayName || 'Student';

  const pageTitle =
    ROUTE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/careers/') ? 'Career Details' : 'Workspace');

  const handleLogout = async () => {
    try {
      await signOutUser();
      toast.success('Signed out successfully.');
      navigate('/', { replace: true });
    } catch {
      toast.error('Failed to sign out. Please retry.');
    }
  };

  const handleResendVerification = async () => {
    if (resending || resendCooldown > 0) return;
    setResending(true);
    try {
      await resendVerificationEmail();
      setResendCooldown(60);
      toast.success('Verification email sent. Check your inbox.');
    } catch (err) {
      toast.error(formatAuthError(err));
    } finally {
      setResending(false);
    }
  };

  const handleVerifyCheck = async () => {
    if (checkingVerify) return;
    setCheckingVerify(true);
    try {
      const verified = await refreshUserData();
      if (verified) {
        toast.success('Email verified! Cloud saving is now unlocked.');
      } else {
        toast.info('Email not verified yet. Open the link in your inbox and retry.');
      }
    } catch (err) {
      toast.error(formatAuthError(err));
    } finally {
      setCheckingVerify(false);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-ink border-r border-sidebar-line">
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <Link to="/" aria-label="CareerPilot AI Home">
          <BrandLogo variant="full" theme="dark" />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-sidebar-muted hover:bg-sidebar-elevated hover:text-white lg:hidden"
          aria-label="Close navigation menu"
        >
          <X size={20} weight="bold" aria-hidden="true" />
        </button>
      </div>

      {studentProfile?.careerGoals?.targetCareerTitle && (
        <div className="border-b border-white/10 px-5 py-3.5">
          <p className="text-xs text-sidebar-muted">Target Career</p>
          <p className="mt-0.5 truncate text-sm font-semibold text-indigo-300">
            {studentProfile.careerGoals.targetCareerTitle}
          </p>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Workspace navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            <p className="px-3 text-xs font-medium text-sidebar-muted">{group.heading}</p>
            <ul className="mt-1.5 space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap',
                          isActive
                            ? 'bg-primary text-primary-fg font-semibold'
                            : 'text-slate-300 hover:bg-sidebar-elevated hover:text-white'
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            size={18}
                            weight={isActive ? 'fill' : 'regular'}
                            aria-hidden="true"
                            className="shrink-0"
                          />
                          <span className="truncate">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-4">
        {user ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 px-1">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setPhotoFailed(true)}
                  className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-white/20"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-elevated text-sm font-bold text-indigo-300">
                  {(displayName || user.email || 'S')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{displayName}</p>
                <p className="truncate text-xs text-sidebar-muted">{user.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLogout}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-sidebar-elevated hover:text-white"
              >
                <SignOut size={15} weight="bold" aria-hidden="true" />
                Sign Out
              </button>
              <ThemeToggle tone="sidebar" />
            </div>
          </div>
        ) : (
          <Button variant="primary" className="w-full" onClick={() => navigate('/auth')}>
            Sign In to Save Progress
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-72 max-w-[85vw]">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-line bg-surface/95 backdrop-blur-xs px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-ink hover:bg-surface-subtle lg:hidden"
              aria-label="Open menu"
            >
              <List size={20} weight="bold" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <Link to="/dashboard" className="hover:text-ink transition-colors">
                  CareerPilot
                </Link>
                <span aria-hidden="true">/</span>
                <span className="truncate font-semibold text-ink">{pageTitle}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle />
            {user && !studentProfile?.onboardingCompleted && location.pathname !== '/onboarding' && (
              <Button variant="primary" size="sm" onClick={() => navigate('/onboarding')}>
                <Medal size={15} weight="bold" aria-hidden="true" />
                Complete Setup
              </Button>
            )}
            {location.pathname !== '/careers' && (
              <Button
                variant="secondary"
                size="sm"
                className="hidden sm:inline-flex"
                onClick={() => navigate('/careers?tab=compare')}
              >
                <GitDiff size={15} weight="bold" aria-hidden="true" />
                Compare Careers
              </Button>
            )}
          </div>
        </header>

        {user && !isEmailVerified && (
          <div
            role="status"
            className="border-b border-warning-border bg-warning-bg px-4 py-3 sm:px-6 lg:px-8"
          >
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2.5 text-warning font-medium">
                <ShieldWarning size={18} weight="bold" aria-hidden="true" className="shrink-0" />
                <span>
                  Verify <strong className="font-semibold">{user.email}</strong> to save roadmaps,
                  assessments, and job applications to Cloud Firestore.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={resending || resendCooldown > 0}
                  onClick={handleResendVerification}
                >
                  {resendCooldown > 0 ? `Resend (${resendCooldown}s)` : 'Resend Email'}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={checkingVerify}
                  onClick={handleVerifyCheck}
                >
                  <ArrowsClockwise
                    size={14}
                    weight="bold"
                    aria-hidden="true"
                    className={checkingVerify ? 'animate-spin' : ''}
                  />
                  I&rsquo;ve Verified
                </Button>
              </div>
            </div>
          </div>
        )}

        {(firebaseConfigError || authError) && (
          <div
            role="alert"
            className="border-b border-danger-border bg-danger-bg px-4 py-3 sm:px-6 lg:px-8"
          >
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-2.5 text-danger">
                <ShieldWarning size={18} weight="bold" aria-hidden="true" className="shrink-0" />
                <span>{firebaseConfigError || authError}</span>
              </div>
              {!firebaseConfigError && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    await refreshUserData();
                  }}
                >
                  <ArrowsClockwise size={14} weight="bold" aria-hidden="true" />
                  Retry Sync
                </Button>
              )}
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
