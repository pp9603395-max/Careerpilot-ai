import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Compass, House, SquaresFour } from '@phosphor-icons/react';
import { useAuth } from '../../contexts/AuthContext';
import { BrandLogo } from '../../components/common/BrandLogo';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { Button, Surface } from '../../components/ui/primitives';

export default function NotFoundPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <header className="border-b border-line bg-surface/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/">
            <BrandLogo variant="full" theme="auto" />
          </Link>
          <div className="flex items-center gap-2.5">
            <ThemeToggle tone="surface" />
            <Button
              variant="primary"
              size="sm"
              onClick={() => navigate(user ? '/dashboard' : '/auth')}
            >
              {user ? 'Open Dashboard' : 'Sign In'}
            </Button>
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-16 sm:px-6">
        <Surface className="w-full max-w-lg p-8 text-center sm:p-10">
          <p className="font-mono text-sm font-bold tracking-widest text-primary-text">
            ERROR 404
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink">
            Page not found
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            The route{' '}
            <code className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-xs text-ink">
              {location.pathname}
            </code>{' '}
            does not match an active CareerPilot AI page. You can return to the previous page or
            jump directly into your workspace.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Button variant="secondary" onClick={() => navigate(-1)}>
              <ArrowLeft size={16} aria-hidden="true" />
              Go Back
            </Button>
            <Link to="/">
              <Button variant="primary">
                <House size={16} aria-hidden="true" />
                Back to Home
              </Button>
            </Link>
            <Link to="/careers">
              <Button variant="secondary">
                <Compass size={16} aria-hidden="true" />
                Explore Careers
              </Button>
            </Link>
            {user && (
              <Link to="/dashboard">
                <Button variant="primary">
                  <SquaresFour size={16} aria-hidden="true" />
                  Dashboard
                </Button>
              </Link>
            )}
          </div>
        </Surface>
      </main>
    </div>
  );
}
