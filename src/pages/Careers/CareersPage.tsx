import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Database,
  ExternalLink,
  GitCompare,
  Globe,
  Search,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { useStudentWorkspace } from '../../hooks/useStudentWorkspace';
import { CAREER_CATEGORIES } from '../../data/careerCatalog';
import { CAREER_DATA_SOURCES } from '../../data/dataSources';
import { toggleSavedCareer } from '../../firebase/firestore';
import { computeSkillGap } from '../../utils/careerAnalytics';
import { fetchDataSourceStatuses, searchLiveEscoApi } from '../../services/ai/aiClient';
import { slugifyCareerTitle } from '../../data/supportedCareers';
import { AppShell } from '../../components/layout/AppShell';
import { Button, Input, Select, Surface } from '../../components/ui/primitives';

export default function CareersPage() {
  const { user, studentProfile } = useAuth();
  const {
    careers,
    catalogSource,
    savedCareers,
    assessments,
    userProjects,
    invalidateWorkspace,
  } = useStudentWorkspace();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'compare' ? 'compare' : 'explore';
  const initialCategory = searchParams.get('category') || 'All Categories';

  const [activeTab, setActiveTab] = useState<'explore' | 'compare' | 'sources'>(initialTab);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState(initialCategory);
  const [experienceLevel, setExperienceLevel] = useState('All');
  const [careerType, setCareerType] = useState('All');
  const [durationFilter, setDurationFilter] = useState('All');
  const [skillFilter, setSkillFilter] = useState('');
  const [sortBy, setSortBy] = useState<'title' | 'duration' | 'compatibility'>('compatibility');

  // Comparison state (2 or 3 careers)
  const [compareIds, setCompareIds] = useState<string[]>([
    'full-stack-developer',
    'ai-engineer',
    'data-scientist',
  ]);

  // Live ESCO search & source statuses state
  const [escoQuery, setEscoQuery] = useState('software developer');
  const [escoLoading, setEscoLoading] = useState(false);
  const [escoResult, setEscoResult] = useState<{
    live: boolean;
    results: { uri: string; title: string; description?: string }[];
    note?: string;
  } | null>(null);
  const [liveSources, setLiveSources] = useState<
    Array<
      (typeof CAREER_DATA_SOURCES)[number] & {
        liveConnectionAvailable?: boolean;
        liveStatusNote?: string;
      }
    >
  >(CAREER_DATA_SOURCES);
  const [sourcesCheckedAt, setSourcesCheckedAt] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput.trim().toLowerCase()), 180);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'compare') setActiveTab('compare');
  }, [searchParams]);

  useEffect(() => {
    if (activeTab !== 'sources') return;
    let active = true;
    fetchDataSourceStatuses()
      .then((data: { checkedAt?: string; sources?: typeof liveSources }) => {
        if (!active) return;
        if (Array.isArray(data?.sources) && data.sources.length > 0) {
          setLiveSources(data.sources);
        }
        if (data?.checkedAt) setSourcesCheckedAt(data.checkedAt);
      })
      .catch(() => {
        // Keep static catalog attribution if status endpoint is unreachable
      });
    return () => {
      active = false;
    };
  }, [activeTab]);

  const savedSet = useMemo(
    () => new Set(savedCareers.map((s) => s.careerId)),
    [savedCareers]
  );

  // Precompute personalized skill compatibility for each career
  const compatibilityMap = useMemo(() => {
    const map = new Map<string, { score: number; weeks: number }>();
    for (const c of careers) {
      const gap = computeSkillGap(studentProfile, c, assessments, userProjects);
      map.set(c.careerId, { score: gap.coverageScore, weeks: gap.personalizedWeeks });
    }
    return map;
  }, [careers, studentProfile, assessments, userProjects]);

  const filteredCareers = useMemo(() => {
    return careers
      .filter((c) => {
        if (category !== 'All Categories' && c.category !== category) return false;
        if (experienceLevel !== 'All' && c.experienceLevel !== experienceLevel) return false;
        if (careerType !== 'All' && c.careerType !== careerType) return false;
        if (durationFilter === 'short' && c.estimatedLearningDuration.typicalWeeksAt10Hrs > 16)
          return false;
        if (
          durationFilter === 'medium' &&
          (c.estimatedLearningDuration.typicalWeeksAt10Hrs < 17 ||
            c.estimatedLearningDuration.typicalWeeksAt10Hrs > 22)
        )
          return false;
        if (durationFilter === 'long' && c.estimatedLearningDuration.typicalWeeksAt10Hrs < 23)
          return false;
        if (skillFilter.trim()) {
          const sk = skillFilter.trim().toLowerCase();
          const hasSkill = [...c.essentialSkills, ...c.optionalSkills].some((s) =>
            s.name.toLowerCase().includes(sk)
          );
          if (!hasSkill) return false;
        }
        if (debouncedQuery) {
          const hay = [
            c.title,
            c.category,
            c.shortDescription,
            ...c.essentialSkills.map((s) => s.name),
            ...c.programmingLanguages,
            ...c.jobTitles,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(debouncedQuery)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'duration')
          return (
            a.estimatedLearningDuration.typicalWeeksAt10Hrs -
            b.estimatedLearningDuration.typicalWeeksAt10Hrs
          );
        return (
          (compatibilityMap.get(b.careerId)?.score || 0) -
          (compatibilityMap.get(a.careerId)?.score || 0)
        );
      });
  }, [
    careers,
    category,
    experienceLevel,
    careerType,
    durationFilter,
    skillFilter,
    debouncedQuery,
    sortBy,
    compatibilityMap,
  ]);

  const handleToggleSave = async (careerId: string) => {
    if (!user) {
      toast.info('Sign in to bookmark careers to your profile.');
      return;
    }
    try {
      const saved = await toggleSavedCareer(user.uid, careerId);
      await invalidateWorkspace();
      toast.success(saved ? 'Career saved to your bookmarks.' : 'Removed from saved careers.');
    } catch {
      toast.error('Could not update saved careers.');
    }
  };

  const toggleCompare = (careerId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(careerId)) {
        return prev.length > 2 ? prev.filter((id) => id !== careerId) : prev;
      }
      if (prev.length >= 3) {
        toast.info('Comparing up to 3 careers at once. Replacing the third slot.');
        return [prev[0], prev[1], careerId];
      }
      return [...prev, careerId];
    });
  };

  const comparedCareers = compareIds
    .map((id) => careers.find((c) => c.careerId === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const runEscoSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!escoQuery.trim()) return;
    setEscoLoading(true);
    try {
      const res = await searchLiveEscoApi(escoQuery.trim());
      setEscoResult(res);
    } catch {
      toast.error('Failed to query ESCO REST API.');
    } finally {
      setEscoLoading(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header & Mode Switch */}
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-medium text-ink-muted">
              Structured Knowledge Base · {careers.length} Technology Roles ·{' '}
              {catalogSource === 'firestore' ? 'Synced via Cloud Firestore' : 'Verified NCS / ESCO / O*NET Dataset'}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
              Career Exploration & Comparison Studio
            </h1>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-surface-subtle p-1">
            {(
              [
                { id: 'explore', label: 'Explore Catalog' },
                { id: 'compare', label: `Compare (${comparedCareers.length})` },
                { id: 'sources', label: 'Data Sources & ESCO API' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === 'compare') setSearchParams({ tab: 'compare' });
                  else setSearchParams({});
                }}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* TAB 1: EXPLORE CATALOG */}
        {activeTab === 'explore' && (
          <>
            <Surface className="p-5">
              <div className="grid gap-3 md:grid-cols-12">
                <div className="relative md:col-span-4">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-muted" />
                  <Input
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search roles, skills, languages..."
                    className="pl-9"
                  />
                </div>
                <div className="md:col-span-3">
                  <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                    {CAREER_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </Select>
                </div>
                <div className="md:col-span-2">
                  <Select
                    value={experienceLevel}
                    onChange={(e) => setExperienceLevel(e.target.value)}
                  >
                    <option value="All">All Levels</option>
                    <option value="Entry-Level Friendly">Entry-Level Friendly</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </Select>
                </div>
                <div className="md:col-span-3">
                  <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
                    <option value="compatibility">Sort: Skill Compatibility</option>
                    <option value="duration">Sort: Shortest Prep Time</option>
                    <option value="title">Sort: A–Z</option>
                  </Select>
                </div>
              </div>

              <div className="mt-3 grid gap-3 border-t border-line pt-3 sm:grid-cols-3">
                <Select value={careerType} onChange={(e) => setCareerType(e.target.value)}>
                  <option value="All">All Career Types</option>
                  <option value="Engineering">Engineering</option>
                  <option value="Data & AI">Data & AI</option>
                  <option value="Infrastructure">Infrastructure</option>
                  <option value="Security">Security</option>
                  <option value="Design & Strategy">Design & Strategy</option>
                </Select>

                <Select value={durationFilter} onChange={(e) => setDurationFilter(e.target.value)}>
                  <option value="All">Any Prep Duration</option>
                  <option value="short">Up to 16 weeks (at 10h/wk)</option>
                  <option value="medium">17–22 weeks (at 10h/wk)</option>
                  <option value="long">23+ weeks (at 10h/wk)</option>
                </Select>

                <Input
                  value={skillFilter}
                  onChange={(e) => setSkillFilter(e.target.value)}
                  placeholder="Filter by required skill (e.g., Python, SQL)"
                />
              </div>
            </Surface>

            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>
                Showing <strong className="text-ink">{filteredCareers.length}</strong> of{' '}
                {careers.length} careers
              </span>
              {(category !== 'All Categories' ||
                experienceLevel !== 'All' ||
                careerType !== 'All' ||
                durationFilter !== 'All' ||
                skillFilter ||
                debouncedQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setCategory('All Categories');
                    setExperienceLevel('All');
                    setCareerType('All');
                    setDurationFilter('All');
                    setSkillFilter('');
                  }}
                  className="font-semibold text-ink hover:text-primary-text"
                >
                  Clear filters
                </button>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredCareers.map((career) => {
                const compat = compatibilityMap.get(career.careerId);
                const isSaved = savedSet.has(career.careerId);
                const inCompare = compareIds.includes(career.careerId);
                return (
                  <Surface
                    key={career.careerId}
                    className="flex flex-col justify-between p-5 transition-colors hover:border-primary/40"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-medium text-ink-muted">
                          {career.category} · {career.experienceLevel}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleToggleSave(career.careerId)}
                          className="rounded-md p-1 text-ink-muted hover:bg-surface-subtle hover:text-primary-text"
                          aria-label={isSaved ? 'Remove bookmark' : 'Save career'}
                        >
                          {isSaved ? (
                            <BookmarkCheck className="h-4 w-4 text-primary-text" />
                          ) : (
                            <Bookmark className="h-4 w-4" />
                          )}
                        </button>
                      </div>

                      <Link
                        to={`/careers/${career.careerId}`}
                        className="mt-1.5 block font-display text-lg font-bold text-ink hover:text-primary-text"
                      >
                        {career.title}
                      </Link>
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                        {career.shortDescription}
                      </p>

                      <div className="mt-4 border-t border-line pt-3">
                        <p className="text-[11px] font-semibold text-ink-muted">Essential Skills</p>
                        <p className="mt-1 text-xs text-ink">
                          {career.essentialSkills
                            .slice(0, 4)
                            .map((s) => s.name)
                            .join(' · ')}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 space-y-3 border-t border-line pt-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-ink-muted">
                          Prep:{' '}
                          <strong className="font-mono text-ink tabular-nums">
                            ~{career.estimatedLearningDuration.typicalWeeksAt10Hrs} wks
                          </strong>
                        </span>
                        {studentProfile && compat && (
                          <span className="font-mono font-semibold text-success tabular-nums">
                            {compat.score}% skill match
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <Link
                          to={`/careers/${career.careerId}`}
                          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-fg transition-colors hover:bg-primary-hover"
                        >
                          View Full Profile
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                        <Button
                          type="button"
                          variant={inCompare ? 'accent' : 'secondary'}
                          size="sm"
                          onClick={() => toggleCompare(career.careerId)}
                        >
                          <GitCompare className="h-3.5 w-3.5" />
                          {inCompare ? 'Selected' : 'Compare'}
                        </Button>
                      </div>
                    </div>
                  </Surface>
                );
              })}
            </div>
          </>
        )}

        {/* TAB 2: CAREER COMPARISON STUDIO */}
        {activeTab === 'compare' && (
          <div className="space-y-5">
            <Surface className="p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="font-display text-lg font-bold text-ink">
                    Side-by-Side Career Comparison Studio
                  </h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    Compare 2 or 3 technology roles against your actual skills, preparation timelines, tools, and projects.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[0, 1, 2].map((slot) => (
                    <div key={slot} className="flex items-center gap-1">
                      <Select
                        value={compareIds[slot] || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCompareIds((prev) => {
                            const next = [...prev];
                            if (!val) {
                              return next.filter((_, i) => i !== slot);
                            }
                            next[slot] = val;
                            return Array.from(new Set(next.filter(Boolean)));
                          });
                        }}
                        className="h-9 w-48 text-xs"
                      >
                        {slot === 2 && <option value="">— Add 3rd Career —</option>}
                        {careers.map((c) => (
                          <option key={c.careerId} value={c.careerId}>
                            {c.title}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ))}
                </div>
              </div>
            </Surface>

            <div className="overflow-x-auto rounded-xl border border-line bg-surface">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-sidebar-line bg-sidebar text-sidebar-ink">
                    <th className="w-44 p-4 text-xs font-semibold text-slate-300">Dimension</th>
                    {comparedCareers.map((c) => (
                      <th key={c.careerId} className="p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-normal text-indigo-300">{c.category}</p>
                            <Link
                              to={`/careers/${c.careerId}`}
                              className="font-display text-base font-bold text-white hover:underline"
                            >
                              {c.title}
                            </Link>
                          </div>
                          {comparedCareers.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                setCompareIds((prev) => prev.filter((id) => id !== c.careerId))
                              }
                              className="text-slate-400 hover:text-white"
                              aria-label={`Remove ${c.title}`}
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-xs">
                  <tr>
                    <td className="bg-canvas p-4 font-semibold text-ink">
                      Your Skill Compatibility
                    </td>
                    {comparedCareers.map((c) => {
                      const compat = compatibilityMap.get(c.careerId);
                      return (
                        <td key={c.careerId} className="p-4">
                          <span className="font-mono text-base font-bold text-success tabular-nums">
                            {compat?.score ?? 0}%
                          </span>
                          <p className="mt-0.5 text-ink-muted">
                            Personalized prep: ~{compat?.weeks ?? c.estimatedLearningDuration.typicalWeeksAt10Hrs}{' '}
                            weeks at {studentProfile?.weeklyStudyHours || 10} hrs/wk
                          </p>
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <td className="bg-canvas p-4 font-semibold text-ink">
                      Difficulty & Entry Level
                    </td>
                    {comparedCareers.map((c) => (
                      <td key={c.careerId} className="p-4 font-medium text-ink">
                        {c.experienceLevel} · {c.careerType}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="bg-canvas p-4 font-semibold text-ink">
                      Baseline Study Effort
                    </td>
                    {comparedCareers.map((c) => (
                      <td key={c.careerId} className="p-4 font-mono tabular-nums text-ink">
                        ~{c.estimatedLearningDuration.totalHours} total hrs (
                        {c.estimatedLearningDuration.minWeeksAt10Hrs}–
                        {c.estimatedLearningDuration.typicalWeeksAt10Hrs} wks @ 10h/wk)
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="bg-canvas p-4 font-semibold text-ink">
                      Essential Technical Skills
                    </td>
                    {comparedCareers.map((c) => (
                      <td key={c.careerId} className="p-4 align-top">
                        <ul className="space-y-1 text-ink">
                          {c.essentialSkills.map((s) => (
                            <li key={s.skillId}>
                              <span className="font-semibold">{s.name}</span>{' '}
                              <span className="text-ink-muted">({s.requiredProficiency})</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="bg-canvas p-4 font-semibold text-ink">
                      Education Requirements
                    </td>
                    {comparedCareers.map((c) => (
                      <td key={c.careerId} className="p-4 align-top leading-relaxed text-ink-muted">
                        {c.educationRequirements}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="bg-canvas p-4 font-semibold text-ink">
                      Core Responsibilities
                    </td>
                    {comparedCareers.map((c) => (
                      <td key={c.careerId} className="p-4 align-top">
                        <ul className="list-disc space-y-1 pl-4 text-ink-muted">
                          {c.responsibilities.slice(0, 3).map((r) => (
                            <li key={r}>{r}</li>
                          ))}
                        </ul>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="bg-canvas p-4 font-semibold text-ink">
                      Key Tools & Stack
                    </td>
                    {comparedCareers.map((c) => (
                      <td key={c.careerId} className="p-4 align-top text-ink">
                        {[...c.programmingLanguages, ...c.tools].slice(0, 8).join(' · ')}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="bg-canvas p-4 font-semibold text-ink">
                      Recommended Projects
                    </td>
                    {comparedCareers.map((c) => (
                      <td key={c.careerId} className="p-4 align-top">
                        <ul className="space-y-1 text-ink">
                          {c.projectRecommendations.map((p) => (
                            <li key={p.projectId}>
                              {p.title}{' '}
                              <span className="text-ink-muted">({p.difficulty})</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="bg-canvas p-4 font-semibold text-ink">
                      Classifications (NCS / O*NET)
                    </td>
                    {comparedCareers.map((c) => (
                      <td key={c.careerId} className="p-4 align-top text-ink-muted">
                        <p>{c.indianContext.ncoReference}</p>
                        <p className="mt-1">O*NET: {c.internationalContext.onetCode}</p>
                        <p className="mt-1">ESCO: {c.internationalContext.escoOccupation}</p>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: DATA SOURCES & LIVE ESCO ADAPTER */}
        {activeTab === 'sources' && (
          <div className="space-y-6">
            {sourcesCheckedAt && (
              <p className="text-xs text-ink-muted">
                Live backend integration status checked at{' '}
                <span className="font-mono text-ink tabular-nums">
                  {new Date(sourcesCheckedAt).toLocaleTimeString()}
                </span>
              </p>
            )}
            <div className="grid gap-4 md:grid-cols-3">
              {liveSources.map((src) => (
                <Surface key={src.sourceId} className="p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-primary-text">
                        <Database className="h-4 w-4" />
                        <span>{src.sourceType}</span>
                      </span>
                      <span
                        className={
                          src.liveConnectionAvailable ? 'text-success' : 'text-ink-muted'
                        }
                      >
                        {src.liveConnectionAvailable ? 'Live API Active' : 'Curated / Optional'}
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-base font-bold text-ink">
                      {src.sourceName}
                    </h3>
                    <p className="mt-1 text-xs text-ink-muted">
                      Version: {src.datasetVersion} · Verified: {src.lastVerifiedAt}
                    </p>
                    <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                      {src.liveStatusNote || src.apiNotes}
                    </p>
                    <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
                      {src.licenseInformation}
                    </p>
                  </div>
                  <a
                    href={src.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-ink hover:text-primary-text"
                  >
                    Open official source
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </Surface>
              ))}
            </div>

            <Surface className="p-6">
              <div className="flex items-center gap-2 text-xs font-semibold text-primary-text">
                <Globe className="h-4 w-4" />
                <span>Live European Commission ESCO REST API Explorer</span>
              </div>
              <h3 className="mt-1.5 font-display text-lg font-bold text-ink">
                Query Live ESCO Occupations Directly
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Sends a real server-side GET request to{' '}
                <code className="font-mono text-ink">ec.europa.eu/esco/api/search</code> to inspect live European occupational records.
              </p>

              <form onSubmit={runEscoSearch} className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Input
                  value={escoQuery}
                  onChange={(e) => setEscoQuery(e.target.value)}
                  placeholder="Search ESCO occupations (e.g., data scientist, cloud engineer)"
                />
                <Button type="submit" variant="primary" disabled={escoLoading}>
                  {escoLoading ? 'Querying ESCO...' : 'Search Live ESCO API'}
                </Button>
              </form>

              {escoResult && (
                <div className="mt-5 space-y-3 border-t border-line pt-4">
                  <p className="text-xs font-medium text-ink-muted">
                    Status:{' '}
                    <strong className={escoResult.live ? 'text-success' : 'text-warning'}>
                      {escoResult.live
                        ? `Live ESCO API responded (${escoResult.results.length} records)`
                        : 'Live API unreachable — curated local catalog active'}
                    </strong>
                    {escoResult.note ? ` · ${escoResult.note}` : ''}
                  </p>

                  {escoResult.results.length > 0 && (
                    <div className="divide-y divide-line rounded-lg border border-line">
                      {escoResult.results.map((item) => (
                        <div key={item.uri} className="p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-ink">{item.title}</p>
                            {item.uri && (
                              <a
                                href={item.uri}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-primary-text hover:underline"
                              >
                                ESCO URI <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                          {item.description && (
                            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                              {item.description}
                            </p>
                          )}
                          <div className="mt-2.5 flex flex-wrap gap-3 text-xs">
                            <Link
                              to={`/skill-gap?career=${encodeURIComponent(slugifyCareerTitle(item.title))}&title=${encodeURIComponent(item.title)}&uri=${encodeURIComponent(item.uri)}`}
                              className="font-semibold text-ink hover:text-primary-text underline decoration-primary underline-offset-2"
                            >
                              Analyze Skill Gap →
                            </Link>
                            <Link
                              to={`/roadmap?career=${encodeURIComponent(slugifyCareerTitle(item.title))}&title=${encodeURIComponent(item.title)}&uri=${encodeURIComponent(item.uri)}`}
                              className="font-semibold text-ink hover:text-primary-text underline decoration-primary underline-offset-2"
                            >
                              Generate AI Roadmap →
                            </Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Surface>
          </div>
        )}
      </div>
    </AppShell>
  );
}
