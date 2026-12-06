import React from 'react';
import { ArrowCounterClockwise, Warning } from '@phosphor-icons/react';
import { Button } from '../ui/primitives';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let msg = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(msg);
      if (parsed && parsed.operationType && parsed.error) {
        msg = `Database ${parsed.operationType} error (${parsed.path || 'Firestore'}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, errorMessage: msg };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas p-6 text-ink">
          <div className="w-full max-w-lg rounded-xl border border-line bg-surface p-8">
            <div className="flex items-center gap-3 text-danger">
              <Warning size={24} weight="bold" aria-hidden="true" className="shrink-0" />
              <h1 className="text-lg font-bold text-ink">Something went wrong</h1>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              {this.state.errorMessage}
            </p>
            <div className="mt-6 flex items-center gap-3">
              <Button
                variant="primary"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: '' });
                  window.location.href = '/';
                }}
              >
                <ArrowCounterClockwise size={16} aria-hidden="true" />
                Return to Home
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
