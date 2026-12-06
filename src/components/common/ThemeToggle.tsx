import React from 'react';
import { Moon, Sun } from '@phosphor-icons/react';
import { useTheme } from '../../contexts/ThemeContext';
import { cn } from '../../utils/cn';

interface ThemeToggleProps {
  className?: string;
  showLabel?: boolean;
  tone?: 'surface' | 'sidebar';
}

export function ThemeToggle({ className, showLabel = false, tone = 'surface' }: ThemeToggleProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        tone === 'sidebar'
          ? 'h-9 px-2.5 border border-white/15 text-sidebar-muted hover:bg-sidebar-elevated hover:text-sidebar-ink'
          : 'h-9 px-2.5 border border-line bg-surface text-ink-secondary hover:bg-surface-subtle hover:text-ink',
        className
      )}
    >
      {isDark ? (
        <Sun size={16} weight="bold" aria-hidden="true" />
      ) : (
        <Moon size={16} weight="bold" aria-hidden="true" />
      )}
      {showLabel && <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>}
    </button>
  );
}
