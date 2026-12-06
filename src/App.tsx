import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ProtectedRoute } from './components/common/ProtectedRoute';

const HomePage = lazy(() => import('./pages/Home/HomePage'));
const AuthPage = lazy(() => import('./pages/Auth/AuthPage'));
const OnboardingPage = lazy(() => import('./pages/Onboarding/OnboardingPage'));
const CareersPage = lazy(() => import('./pages/Careers/CareersPage'));
const CareerDetailPage = lazy(() => import('./pages/CareerDetails/CareerDetailPage'));
const AssessmentPage = lazy(() => import('./pages/Assessment/AssessmentPage'));
const RecommendationsPage = lazy(() => import('./pages/Recommendations/RecommendationsPage'));
const SkillGapPage = lazy(() => import('./pages/SkillGap/SkillGapPage'));
const RoadmapPage = lazy(() => import('./pages/Roadmap/RoadmapPage'));
const ProjectsPage = lazy(() => import('./pages/Projects/ProjectsPage'));
const DashboardPage = lazy(() => import('./pages/Dashboard/DashboardPage'));
const MentorPage = lazy(() => import('./pages/CareerMentor/MentorPage'));
const InterviewPrepPage = lazy(() => import('./pages/InterviewPrep/InterviewPrepPage'));
const ProfilePage = lazy(() => import('./pages/Profile/ProfilePage'));
const NotFoundPage = lazy(() => import('./pages/NotFound/NotFoundPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
        if (
          msg.includes('permission') ||
          msg.includes('unauthenticated') ||
          msg.includes('auth') ||
          msg.includes('missing or insufficient')
        ) {
          return false;
        }
        return failureCount < 1;
      },
      refetchOnWindowFocus: false,
    },
  },
});

function PageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas text-ink">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-primary" />
        <p className="text-sm font-medium text-ink-muted">Loading CareerPilot AI...</p>
      </div>
    </div>
  );
}

function ThemedToaster() {
  const { resolvedTheme } = useTheme();
  return <Toaster position="bottom-right" richColors theme={resolvedTheme} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <BrowserRouter>
              <Suspense fallback={<PageLoader />}>
                <Routes>
                  {/* Public Routes */}
                  <Route path="/" element={<HomePage />} />
                  <Route path="/auth" element={<AuthPage />} />
                  <Route path="/login" element={<AuthPage initialMode="login" />} />
                  <Route path="/register" element={<AuthPage initialMode="register" />} />
                  <Route path="/forgot-password" element={<AuthPage initialMode="forgot" />} />
                  <Route path="/verify-email" element={<AuthPage initialMode="verify" />} />
                  <Route path="/careers" element={<CareersPage />} />
                  <Route path="/careers/:careerId" element={<CareerDetailPage />} />

                  {/* Authenticated Workspace Routes */}
                  <Route
                    path="/onboarding"
                    element={
                      <ProtectedRoute>
                        <OnboardingPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <DashboardPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/assessment"
                    element={
                      <ProtectedRoute>
                        <AssessmentPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/recommendations"
                    element={
                      <ProtectedRoute>
                        <RecommendationsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/skill-gap"
                    element={
                      <ProtectedRoute>
                        <SkillGapPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/roadmap"
                    element={
                      <ProtectedRoute>
                        <RoadmapPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/projects"
                    element={
                      <ProtectedRoute>
                        <ProjectsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/mentor"
                    element={
                      <ProtectedRoute>
                        <MentorPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/interview-prep"
                    element={
                      <ProtectedRoute>
                        <InterviewPrepPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/profile"
                    element={
                      <ProtectedRoute>
                        <ProfilePage />
                      </ProtectedRoute>
                    }
                  />

                  {/* Custom 404 Page for unknown routes */}
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </Suspense>
              <ThemedToaster />
            </BrowserRouter>
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
