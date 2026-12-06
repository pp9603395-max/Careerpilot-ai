import React from 'react';
import {
  ArrowClockwise,
  ArrowSquareOut,
  CircleNotch,
  Globe,
  WarningCircle,
} from '@phosphor-icons/react';
import { Button, Select, Surface } from '../ui/primitives';
import type { ResolveCareerApiResponse } from '../../services/ai/aiClient';
import type { DynamicCareerData } from '../../types/career';

interface CareerApiBannerProps {
  loading: boolean;
  result?: ResolveCareerApiResponse;
  onRetry: () => void;
  onSelectSuggestion: (careerId: string, title: string) => void;
  onSelectCandidateUri?: (uri: string, candidateTitle: string) => void;
}

export function CareerApiBanner({
  loading,
  result,
  onRetry,
  onSelectSuggestion,
  onSelectCandidateUri,
}: CareerApiBannerProps) {
  if (loading) {
    return (
      <Surface className="flex items-center gap-3 bg-surface-subtle/50 p-4 text-xs text-ink-muted">
        <CircleNotch
          size={16}
          weight="bold"
          aria-hidden="true"
          className="shrink-0 animate-spin text-primary-text"
        />
        <span>
          Retrieving live career description, essential skills, and knowledge competencies from the
          ESCO / O*NET Career Data API...
        </span>
      </Surface>
    );
  }

  if (!result) return null;

  if (!result.matched) {
    const isApiError = Boolean(result.apiError);
    return (
      <div
        role="alert"
        className={`space-y-3 rounded-xl border p-4 text-sm ${
          isApiError
            ? 'border-danger-border bg-danger-bg text-danger'
            : 'border-warning-border bg-warning-bg text-warning'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <WarningCircle size={18} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">
                {isApiError
                  ? 'Career Data API Unavailable'
                  : 'No Matching Career Data Found in ESCO / O*NET'}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed">
                {result.message || result.error}
              </p>
            </div>
          </div>
          {isApiError && (
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <ArrowClockwise size={14} aria-hidden="true" />
              Retry API Lookup
            </Button>
          )}
        </div>

        {!isApiError && result.suggestions && result.suggestions.length > 0 && (
          <div className="border-t border-warning-border pt-3">
            <p className="mb-2 text-xs font-semibold">
              Choose a supported career role to retrieve live ESCO / O*NET requirements:
            </p>
            <div className="flex flex-wrap gap-2">
              {result.suggestions.map((sug) => (
                <button
                  key={sug.careerId}
                  type="button"
                  onClick={() => onSelectSuggestion(sug.careerId, sug.title)}
                  className="rounded-lg border border-warning-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-primary"
                >
                  {sug.title}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const career: DynamicCareerData = result.career;

  return (
    <Surface className="space-y-3 bg-surface-subtle/50 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-success">
              <Globe size={15} weight="duotone" aria-hidden="true" />
              Live Source: {career.source.provider}
            </span>
            {career.code && (
              <span className="font-mono text-ink-muted">· Code: {career.code}</span>
            )}
            <span className="text-ink-muted">
              · Official Match: <strong className="text-ink">{career.officialTitle}</strong>
            </span>
          </div>
          <p className="text-xs leading-relaxed text-ink-muted">{career.description}</p>
          <p className="text-[11px] text-ink-muted">
            Retrieved{' '}
            <strong className="text-ink">{career.essentialSkills.length} essential skills</strong>
            {' · '}
            <strong className="text-ink">
              {career.essentialKnowledge.length} essential knowledge areas
            </strong>
            {career.optionalSkills.length > 0
              ? ` · ${career.optionalSkills.length} optional competencies`
              : ''}
            {' · '}
            <a
              href={career.source.occupationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-primary-text underline decoration-primary/50 underline-offset-2 hover:decoration-primary"
            >
              Inspect Official API Record
              <ArrowSquareOut size={12} aria-hidden="true" />
            </a>
          </p>
        </div>

        {onSelectCandidateUri && career.candidates.length > 1 && (
          <div className="w-full shrink-0 sm:w-64">
            <label
              htmlFor="esco-candidate-select"
              className="mb-1 block text-[11px] font-semibold text-ink-muted"
            >
              Matched ESCO Occupation Result
            </label>
            <Select
              id="esco-candidate-select"
              aria-label="Switch matched ESCO occupation result"
              value={career.uri || ''}
              onChange={(e) => {
                const chosen = career.candidates.find((c) => c.uri === e.target.value);
                if (chosen) {
                  onSelectCandidateUri(chosen.uri, chosen.title);
                }
              }}
              className="h-8 text-xs"
            >
              {career.candidates.map((cand) => (
                <option key={cand.uri} value={cand.uri}>
                  {cand.title} {cand.code ? `(${cand.code})` : ''}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>
    </Surface>
  );
}
