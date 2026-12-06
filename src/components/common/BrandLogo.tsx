import React from 'react';
import { cn } from '../../utils/cn';

interface BrandLogoProps {
  variant?: 'full' | 'compact';
  theme?: 'auto' | 'light' | 'dark';
  className?: string;
}

export function BrandLogo({
  variant = 'full',
  theme = 'auto',
  className,
}: BrandLogoProps) {
  const isForcedDark = theme === 'dark';
  const isForcedLight = theme === 'light';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0',
        className
      )}
    >
      <svg
        width="30"
        height="30"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="h-7 w-7 shrink-0"
      >
        <rect
          width="64"
          height="64"
          rx="16"
          className={cn(
            isForcedDark
              ? 'fill-indigo-500'
              : isForcedLight
                ? 'fill-indigo-800'
                : 'fill-primary'
          )}
        />
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="14"
          stroke="currentColor"
          strokeOpacity="0.22"
          strokeWidth="2"
          className="text-white"
        />
        <path
          d="M17 44.5L31.4 16.5C31.7 15.9 32.5 15.9 32.8 16.5L47 44.5C47.3 45.2 46.6 45.9 45.9 45.5L32.7 38.4C32.3 38.2 31.8 38.2 31.4 38.4L18.1 45.5C17.4 45.9 16.7 45.2 17 44.5Z"
          fill="#FFFFFF"
        />
        <path
          d="M32 16.2L32 38.2L45.9 45.5C46.6 45.9 47.3 45.2 47 44.5L32.8 16.5C32.6 16.2 32.3 16.1 32 16.2Z"
          fill="#34D399"
        />
        <circle cx="32" cy="31" r="3.4" className="fill-slate-900" />
        <circle cx="32" cy="31" r="1.5" fill="#A5B4FC" />
      </svg>

      {variant === 'full' && (
        <span
          className={cn(
            'font-display text-lg font-extrabold tracking-tight leading-none',
            isForcedDark
              ? 'text-white'
              : isForcedLight
                ? 'text-slate-900'
                : 'text-ink'
          )}
        >
          CareerPilot{' '}
          <span
            className={cn(
              isForcedDark
                ? 'text-indigo-300'
                : isForcedLight
                  ? 'text-indigo-700'
                  : 'text-primary-text'
            )}
          >
            AI
          </span>
        </span>
      )}
    </span>
  );
}
