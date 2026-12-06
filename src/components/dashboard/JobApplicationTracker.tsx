import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowSquareOut,
  Briefcase,
  Kanban,
  ListBullets,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Trash,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import {
  createJobApplication,
  deleteJobApplication,
  updateJobApplication,
} from '../../firebase/firestore';
import type {
  JobApplicationRecord,
  JobApplicationStatus,
  JobWorkMode,
} from '../../types/career';
import {
  Button,
  EmptyState,
  FormErrorSummary,
  type FormErrorSummaryItem,
  Input,
  ModalDialog,
  ProgressBar,
  Select,
  Surface,
  Textarea,
} from '../ui/primitives';

const STATUS_ORDER: JobApplicationStatus[] = [
  'saved',
  'applied',
  'interviewing',
  'offer',
  'rejected',
];

const STATUS_META: Record<
  JobApplicationStatus,
  {
    label: string;
    toneClass: string;
    borderAccentClass: string;
    progressTone: 'primary' | 'success' | 'warning' | 'danger';
  }
> = {
  saved: {
    label: 'Saved',
    toneClass: 'text-ink-secondary bg-surface-subtle border-line-strong',
    borderAccentClass: 'border-t-line-strong',
    progressTone: 'primary',
  },
  applied: {
    label: 'Applied',
    toneClass: 'text-primary-text bg-primary-subtle border-primary-border',
    borderAccentClass: 'border-t-primary',
    progressTone: 'primary',
  },
  interviewing: {
    label: 'Interviewing',
    toneClass: 'text-warning bg-warning-bg border-warning-border',
    borderAccentClass: 'border-t-warning',
    progressTone: 'warning',
  },
  offer: {
    label: 'Offer',
    toneClass: 'text-success bg-success-bg border-success-border',
    borderAccentClass: 'border-t-success',
    progressTone: 'success',
  },
  rejected: {
    label: 'Rejected',
    toneClass: 'text-danger bg-danger-bg border-danger-border',
    borderAccentClass: 'border-t-danger',
    progressTone: 'danger',
  },
};

const WORK_MODES: JobWorkMode[] = ['Remote', 'Hybrid', 'On-site'];

interface JobFormState {
  company: string;
  roleTitle: string;
  status: JobApplicationStatus;
  location: string;
  workMode: JobWorkMode;
  jobUrl: string;
  salaryRange: string;
  appliedDate: string;
  nextStep: string;
  notes: string;
}

function getDefaultFormState(defaultRoleTitle?: string): JobFormState {
  return {
    company: '',
    roleTitle: defaultRoleTitle || '',
    status: 'saved',
    location: '',
    workMode: 'Remote',
    jobUrl: '',
    salaryRange: '',
    appliedDate: new Date().toISOString().slice(0, 10),
    nextStep: '',
    notes: '',
  };
}

function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

interface JobApplicationTrackerProps {
  userId: string;
  targetCareerId?: string;
  targetCareerTitle?: string;
  applications: JobApplicationRecord[];
  onMutated: () => Promise<void> | void;
}

export function JobApplicationTracker({
  userId,
  targetCareerId,
  targetCareerTitle,
  applications,
  onMutated,
}: JobApplicationTrackerProps) {
  const [viewMode, setViewMode] = useState<'board' | 'table'>('board');
  const [statusFilter, setStatusFilter] = useState<JobApplicationStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetStatus, setDropTargetStatus] = useState<JobApplicationStatus | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<JobApplicationRecord | null>(null);
  const [form, setForm] = useState<JobFormState>(() => getDefaultFormState(targetCareerTitle));
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const countsByStatus = useMemo(() => {
    const counts: Record<JobApplicationStatus, number> = {
      saved: 0,
      applied: 0,
      interviewing: 0,
      offer: 0,
      rejected: 0,
    };
    for (const app of applications) {
      if (app.status in counts) {
        counts[app.status] += 1;
      }
    }
    return counts;
  }, [applications]);

  // Real pipeline funnel metrics derived purely from user's Firestore applications
  const funnelStages = useMemo(() => {
    const total = applications.length;
    const submittedCount =
      countsByStatus.applied +
      countsByStatus.interviewing +
      countsByStatus.offer +
      countsByStatus.rejected;
    const activeInterviewCount = countsByStatus.interviewing + countsByStatus.offer;
    const offerCount = countsByStatus.offer;

    return [
      {
        key: 'tracked',
        label: 'Tracked Roles',
        count: total,
        pct: total > 0 ? 100 : 0,
        tone: 'primary' as const,
      },
      {
        key: 'submitted',
        label: 'Applications Sent',
        count: submittedCount,
        pct: total > 0 ? Math.round((submittedCount / total) * 100) : 0,
        tone: 'primary' as const,
      },
      {
        key: 'interviewing',
        label: 'Interview Stage',
        count: activeInterviewCount,
        pct: submittedCount > 0 ? Math.round((activeInterviewCount / submittedCount) * 100) : 0,
        tone: 'warning' as const,
      },
      {
        key: 'offer',
        label: 'Offers Received',
        count: offerCount,
        pct: submittedCount > 0 ? Math.round((offerCount / submittedCount) * 100) : 0,
        tone: 'success' as const,
      },
    ];
  }, [applications.length, countsByStatus]);

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications.filter((app) => {
      if (statusFilter !== 'all' && app.status !== statusFilter) return false;
      if (!q) return true;
      return (
        app.company.toLowerCase().includes(q) ||
        app.roleTitle.toLowerCase().includes(q) ||
        (app.location || '').toLowerCase().includes(q) ||
        (app.nextStep || '').toLowerCase().includes(q)
      );
    });
  }, [applications, searchQuery, statusFilter]);

  const openCreateModal = (initialStatus: JobApplicationStatus = 'saved') => {
    setEditingApp(null);
    setForm({
      ...getDefaultFormState(targetCareerTitle),
      status: initialStatus,
    });
    setFormErrors({});
    setModalOpen(true);
  };

  const openEditModal = (app: JobApplicationRecord) => {
    setEditingApp(app);
    setForm({
      company: app.company,
      roleTitle: app.roleTitle,
      status: app.status,
      location: app.location || '',
      workMode: app.workMode || 'Remote',
      jobUrl: app.jobUrl || '',
      salaryRange: app.salaryRange || '',
      appliedDate: app.appliedDate || '',
      nextStep: app.nextStep || '',
      notes: app.notes || '',
    });
    setFormErrors({});
    setModalOpen(true);
  };

  const validateForm = (): Record<string, string> => {
    const nextErrors: Record<string, string> = {};
    if (!form.company.trim()) {
      nextErrors['job-company'] = 'Company name is required.';
    }
    if (!form.roleTitle.trim()) {
      nextErrors['job-role'] = 'Role title is required.';
    }
    if (form.jobUrl.trim() && !isSafeHttpUrl(form.jobUrl)) {
      nextErrors['job-url'] = 'Enter a valid URL starting with https:// or http://.';
    }
    return nextErrors;
  };

  const errorSummaryItems: FormErrorSummaryItem[] = useMemo(() => {
    const labels: Record<string, string> = {
      'job-company': 'Company',
      'job-role': 'Role Title',
      'job-url': 'Job Posting URL',
    };
    return Object.entries(formErrors).map(([id, message]) => ({
      id,
      label: labels[id] || 'Field',
      message,
    }));
  }, [formErrors]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const errs = validateForm();
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    setFormErrors({});
    setSubmitting(true);
    try {
      if (editingApp) {
        await updateJobApplication(editingApp.applicationId, {
          company: form.company,
          roleTitle: form.roleTitle,
          status: form.status,
          location: form.location,
          workMode: form.workMode,
          jobUrl: form.jobUrl,
          salaryRange: form.salaryRange,
          appliedDate: form.appliedDate,
          nextStep: form.nextStep,
          notes: form.notes,
        });
        toast.success(`Updated ${form.company.trim()} application.`);
      } else {
        await createJobApplication({
          userId,
          company: form.company,
          roleTitle: form.roleTitle,
          status: form.status,
          location: form.location,
          workMode: form.workMode,
          jobUrl: form.jobUrl,
          salaryRange: form.salaryRange,
          appliedDate: form.appliedDate,
          nextStep: form.nextStep,
          notes: form.notes,
          careerId: targetCareerId,
        });
        toast.success(`Added ${form.roleTitle.trim()} at ${form.company.trim()}.`);
      }
      setModalOpen(false);
      await onMutated();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Could not save application. Verify your email address and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (
    app: JobApplicationRecord,
    nextStatus: JobApplicationStatus
  ) => {
    if (app.status === nextStatus || updatingId === app.applicationId) return;
    setUpdatingId(app.applicationId);
    try {
      const updates: { status: JobApplicationStatus; appliedDate?: string } = {
        status: nextStatus,
      };
      if (nextStatus === 'applied' && !app.appliedDate) {
        updates.appliedDate = new Date().toISOString().slice(0, 10);
      }
      await updateJobApplication(app.applicationId, updates);
      toast.success(`Moved ${app.company} to ${STATUS_META[nextStatus].label}.`);
      await onMutated();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Unable to update application status.'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (app: JobApplicationRecord) => {
    if (updatingId === app.applicationId) return;
    setUpdatingId(app.applicationId);
    try {
      await deleteJobApplication(app.applicationId);
      setConfirmDeleteId(null);
      toast.success(`Removed ${app.company} from your tracker.`);
      await onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete application.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDropOnColumn = (targetStatus: JobApplicationStatus) => {
    setDropTargetStatus(null);
    if (!draggedId) return;
    const app = applications.find((a) => a.applicationId === draggedId);
    setDraggedId(null);
    if (app && app.status !== targetStatus) {
      void handleStatusChange(app, targetStatus);
    }
  };

  return (
    <Surface className="p-6 space-y-6">
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
        <div>
          <p className="text-xs font-semibold text-primary-text">
            Career Pipeline · Real Firestore Persistence
          </p>
          <h2 className="mt-1 font-display text-lg font-bold text-ink">
            Job Application Tracker & Funnel
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Track opportunities from saved listings to offers. Drag cards across stages or use the
            keyboard stage controls on every card.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-lg border border-line bg-surface-subtle p-0.5"
            role="group"
            aria-label="Application view mode"
          >
            <button
              type="button"
              onClick={() => setViewMode('board')}
              aria-pressed={viewMode === 'board'}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'board'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Kanban size={15} weight="duotone" aria-hidden="true" />
              Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === 'table'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <ListBullets size={15} weight="duotone" aria-hidden="true" />
              Table
            </button>
          </div>

          <Button size="sm" variant="primary" onClick={() => openCreateModal('saved')}>
            <Plus size={15} weight="bold" aria-hidden="true" />
            Add Application
          </Button>
        </div>
      </div>

      {/* Application Status Summary + Funnel Breakdown */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:col-span-7">
          {STATUS_ORDER.map((status) => {
            const meta = STATUS_META[status];
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter((prev) => (prev === status ? 'all' : status))}
                aria-pressed={active}
                className={`rounded-xl border border-t-2 p-3.5 text-left transition-colors ${
                  meta.borderAccentClass
                } ${
                  active
                    ? 'border-primary bg-primary-subtle/60'
                    : 'border-line bg-surface-subtle/40 hover:border-line-strong'
                }`}
              >
                <span className="text-[11px] font-semibold text-ink-muted">{meta.label}</span>
                <p className="mt-1.5 font-mono text-2xl font-bold text-ink tabular-nums">
                  {countsByStatus[status]}
                </p>
              </button>
            );
          })}
        </div>

        <div className="rounded-xl border border-line bg-surface-subtle/40 p-4 lg:col-span-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-ink">Application Conversion Funnel</span>
            <span className="font-mono text-ink-muted tabular-nums">
              {applications.length} total
            </span>
          </div>
          <div className="space-y-2">
            {funnelStages.map((stage) => (
              <div key={stage.key} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-ink-secondary font-medium">{stage.label}</span>
                  <span className="font-mono text-ink-muted tabular-nums">
                    {stage.count} ({stage.pct}%)
                  </span>
                </div>
                <ProgressBar
                  value={stage.pct}
                  tone={stage.tone}
                  label={`${stage.label}: ${stage.count} (${stage.pct}%)`}
                  className="h-1.5"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      {applications.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-xs">
            <MagnifyingGlass
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by company, role, or next step..."
              aria-label="Filter job applications"
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter applications by status"
          >
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              aria-pressed={statusFilter === 'all'}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === 'all'
                  ? 'border-primary bg-primary text-primary-fg'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-subtle'
              }`}
            >
              All ({applications.length})
            </button>
            {STATUS_ORDER.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                aria-pressed={statusFilter === status}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === status
                    ? 'border-primary bg-primary text-primary-fg'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-subtle'
                }`}
              >
                {STATUS_META[status].label} ({countsByStatus[status]})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty State or Board/Table Views */}
      {applications.length === 0 ? (
        <EmptyState
          icon={<Briefcase size={32} weight="duotone" aria-hidden="true" />}
          title="No job applications tracked yet"
          description={`Start tracking roles aligned with ${targetCareerTitle || 'your target career'}. Every status change and interview milestone saves directly to your private Cloud Firestore workspace.`}
          action={
            <Button variant="primary" size="sm" onClick={() => openCreateModal('saved')}>
              <Plus size={15} weight="bold" aria-hidden="true" />
              Add First Application
            </Button>
          }
        />
      ) : filteredApplications.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface-subtle/40 p-8 text-center">
          <p className="text-sm font-semibold text-ink">No matching applications</p>
          <p className="mt-1 text-xs text-ink-muted">
            Adjust your search query or status filter to view your tracked roles.
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
            }}
          >
            Clear Filters
          </Button>
        </div>
      ) : viewMode === 'board' ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {STATUS_ORDER.filter((st) => statusFilter === 'all' || statusFilter === st).map(
            (status) => {
              const colApps = filteredApplications.filter((a) => a.status === status);
              const meta = STATUS_META[status];
              const isDropActive = dropTargetStatus === status;
              const colIdx = STATUS_ORDER.indexOf(status);

              return (
                <div
                  key={status}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dropTargetStatus !== status) setDropTargetStatus(status);
                  }}
                  onDragLeave={() => {
                    if (dropTargetStatus === status) setDropTargetStatus(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDropOnColumn(status);
                  }}
                  aria-label={`${meta.label} column with ${colApps.length} applications`}
                  className={`flex flex-col rounded-xl border border-t-2 p-3 transition-colors ${
                    meta.borderAccentClass
                  } ${
                    isDropActive
                      ? 'border-primary bg-primary-subtle/40'
                      : 'border-line bg-surface-subtle/40'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="text-xs font-bold text-ink">{meta.label}</h3>
                      <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                        {colApps.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateModal(status)}
                      aria-label={`Add application directly to ${meta.label}`}
                      className="rounded-md p-1 text-ink-muted hover:bg-surface hover:text-ink transition-colors"
                    >
                      <Plus size={14} weight="bold" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="space-y-2.5 flex-1">
                    {colApps.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-line p-4 text-center text-[11px] text-ink-muted">
                        Drop card here or add a role
                      </p>
                    ) : (
                      colApps.map((app) => {
                        const isBusy = updatingId === app.applicationId;
                        const prevStatus = colIdx > 0 ? STATUS_ORDER[colIdx - 1] : null;
                        const nextStatus =
                          colIdx < STATUS_ORDER.length - 1 ? STATUS_ORDER[colIdx + 1] : null;
                        const hasSafeUrl = Boolean(app.jobUrl && isSafeHttpUrl(app.jobUrl));

                        return (
                          <article
                            key={app.applicationId}
                            draggable
                            onDragStart={() => setDraggedId(app.applicationId)}
                            onDragEnd={() => {
                              setDraggedId(null);
                              setDropTargetStatus(null);
                            }}
                            className={`rounded-lg border border-line bg-surface p-3 space-y-2.5 transition-shadow hover:border-line-strong ${
                              isBusy ? 'opacity-60' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-ink truncate">
                                  {app.roleTitle}
                                </p>
                                <p className="text-[11px] font-medium text-ink-secondary truncate">
                                  {app.company}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {hasSafeUrl && (
                                  <a
                                    href={app.jobUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Open job posting for ${app.roleTitle} at ${app.company}`}
                                    className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-primary-text"
                                  >
                                    <ArrowSquareOut size={13} aria-hidden="true" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditModal(app)}
                                  aria-label={`Edit ${app.roleTitle} at ${app.company}`}
                                  className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                                >
                                  <PencilSimple size={13} aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            {(app.location || app.workMode || app.salaryRange) && (
                              <p className="text-[11px] text-ink-muted truncate">
                                {[app.workMode, app.location, app.salaryRange]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}

                            {app.nextStep && (
                              <p className="rounded bg-surface-subtle px-2 py-1 text-[11px] text-ink-secondary">
                                Next: {app.nextStep}
                              </p>
                            )}

                            {/* Keyboard-accessible stage movement controls (alternative to drag-and-drop) */}
                            <div className="flex items-center gap-1.5 border-t border-line pt-2">
                              <button
                                type="button"
                                disabled={!prevStatus || isBusy}
                                onClick={() => prevStatus && void handleStatusChange(app, prevStatus)}
                                aria-label={
                                  prevStatus
                                    ? `Move ${app.company} back to ${STATUS_META[prevStatus].label}`
                                    : 'Already at first stage'
                                }
                                className="rounded border border-line bg-surface-subtle p-1 text-ink-secondary hover:text-ink disabled:opacity-35"
                              >
                                <ArrowLeft size={12} weight="bold" aria-hidden="true" />
                              </button>

                              <select
                                value={app.status}
                                disabled={isBusy}
                                aria-label={`Change stage for ${app.roleTitle} at ${app.company}`}
                                onChange={(e) =>
                                  void handleStatusChange(
                                    app,
                                    e.target.value as JobApplicationStatus
                                  )
                                }
                                className="h-7 flex-1 min-w-0 rounded border border-line bg-surface px-1.5 text-[11px] font-medium text-ink focus:border-primary focus:outline-none"
                              >
                                {STATUS_ORDER.map((st) => (
                                  <option key={st} value={st}>
                                    {STATUS_META[st].label}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                disabled={!nextStatus || isBusy}
                                onClick={() => nextStatus && void handleStatusChange(app, nextStatus)}
                                aria-label={
                                  nextStatus
                                    ? `Move ${app.company} forward to ${STATUS_META[nextStatus].label}`
                                    : 'Already at last stage'
                                }
                                className="rounded border border-line bg-surface-subtle p-1 text-ink-secondary hover:text-ink disabled:opacity-35"
                              >
                                <ArrowRight size={12} weight="bold" aria-hidden="true" />
                              </button>
                            </div>

                            {confirmDeleteId === app.applicationId ? (
                              <div className="flex items-center justify-between gap-2 rounded-md border border-danger-border bg-danger-bg px-2 py-1.5 text-[11px]">
                                <span className="font-semibold text-danger">Delete?</span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleDelete(app)}
                                    disabled={isBusy}
                                    className="font-semibold text-danger underline"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-ink-muted hover:text-ink"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between text-[10px] text-ink-muted">
                                <span className="font-mono tabular-nums">
                                  {app.appliedDate || 'No date'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(app.applicationId)}
                                  aria-label={`Delete ${app.roleTitle} at ${app.company}`}
                                  className="inline-flex items-center gap-1 text-ink-muted hover:text-danger transition-colors"
                                >
                                  <Trash size={12} aria-hidden="true" />
                                  Remove
                                </button>
                              </div>
                            )}
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            }
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-surface-subtle/60 text-ink-muted">
                <th className="px-4 py-3 font-semibold">Role & Company</th>
                <th className="px-4 py-3 font-semibold">Location / Mode</th>
                <th className="px-4 py-3 font-semibold">Stage</th>
                <th className="px-4 py-3 font-semibold">Applied Date</th>
                <th className="px-4 py-3 font-semibold">Next Step</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredApplications.map((app) => {
                const isBusy = updatingId === app.applicationId;
                const hasSafeUrl = Boolean(app.jobUrl && isSafeHttpUrl(app.jobUrl));
                return (
                  <tr
                    key={app.applicationId}
                    className="bg-surface hover:bg-surface-subtle/40 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">{app.roleTitle}</p>
                      <p className="text-ink-muted">{app.company}</p>
                    </td>
                    <td className="px-4 py-3 text-ink-secondary">
                      {[app.workMode, app.location].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={app.status}
                        disabled={isBusy}
                        aria-label={`Change status for ${app.roleTitle} at ${app.company}`}
                        onChange={(e) =>
                          void handleStatusChange(app, e.target.value as JobApplicationStatus)
                        }
                        className="h-8 rounded-md border border-line-strong bg-surface px-2 text-xs font-semibold text-ink focus:border-primary focus:outline-none"
                      >
                        {STATUS_ORDER.map((st) => (
                          <option key={st} value={st}>
                            {STATUS_META[st].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 font-mono text-ink-muted tabular-nums">
                      {app.appliedDate || '—'}
                    </td>
                    <td className="px-4 py-3 text-ink-secondary max-w-[200px] truncate">
                      {app.nextStep || '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {hasSafeUrl && (
                          <a
                            href={app.jobUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open posting for ${app.company}`}
                            className="rounded-md p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-primary-text"
                          >
                            <ArrowSquareOut size={15} aria-hidden="true" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(app)}
                          aria-label={`Edit ${app.roleTitle} at ${app.company}`}
                          className="rounded-md p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink"
                        >
                          <PencilSimple size={15} aria-hidden="true" />
                        </button>
                        {confirmDeleteId === app.applicationId ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(app)}
                            className="rounded-md border border-danger-border bg-danger-bg px-2 py-1 text-[11px] font-semibold text-danger"
                          >
                            Confirm Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(app.applicationId)}
                            aria-label={`Delete ${app.roleTitle} at ${app.company}`}
                            className="rounded-md p-1.5 text-ink-muted hover:bg-danger-bg hover:text-danger"
                          >
                            <Trash size={15} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Application Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => !submitting && setModalOpen(false)}
        title={editingApp ? 'Edit Job Application' : 'Add Job Application'}
        description="Store target roles, interview milestones, and application links in your private Firestore workspace."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <FormErrorSummary errors={errorSummaryItems} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="job-company" className="mb-1.5 block text-xs font-semibold text-ink">
                Company <span className="text-danger">*</span>
              </label>
              <Input
                id="job-company"
                value={form.company}
                onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
                placeholder="e.g., Razorpay, Stripe, TCS Digital"
                aria-invalid={Boolean(formErrors['job-company'])}
                required
              />
              {formErrors['job-company'] && (
                <p className="mt-1 text-xs text-danger">{formErrors['job-company']}</p>
              )}
            </div>

            <div>
              <label htmlFor="job-role" className="mb-1.5 block text-xs font-semibold text-ink">
                Role Title <span className="text-danger">*</span>
              </label>
              <Input
                id="job-role"
                value={form.roleTitle}
                onChange={(e) => setForm((f) => ({ ...f, roleTitle: e.target.value }))}
                placeholder="e.g., Junior Full Stack Developer"
                aria-invalid={Boolean(formErrors['job-role'])}
                required
              />
              {formErrors['job-role'] && (
                <p className="mt-1 text-xs text-danger">{formErrors['job-role']}</p>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="job-status" className="mb-1.5 block text-xs font-semibold text-ink">
                Pipeline Stage
              </label>
              <Select
                id="job-status"
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value as JobApplicationStatus }))
                }
              >
                {STATUS_ORDER.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label htmlFor="job-work-mode" className="mb-1.5 block text-xs font-semibold text-ink">
                Work Mode
              </label>
              <Select
                id="job-work-mode"
                value={form.workMode}
                onChange={(e) =>
                  setForm((f) => ({ ...f, workMode: e.target.value as JobWorkMode }))
                }
              >
                {WORK_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label htmlFor="job-date" className="mb-1.5 block text-xs font-semibold text-ink">
                Applied Date
              </label>
              <Input
                id="job-date"
                type="date"
                value={form.appliedDate}
                onChange={(e) => setForm((f) => ({ ...f, appliedDate: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="job-location" className="mb-1.5 block text-xs font-semibold text-ink">
                Location
              </label>
              <Input
                id="job-location"
                value={form.location}
                onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                placeholder="e.g., Bengaluru, Remote"
              />
            </div>

            <div>
              <label htmlFor="job-salary" className="mb-1.5 block text-xs font-semibold text-ink">
                Compensation Range (optional)
              </label>
              <Input
                id="job-salary"
                value={form.salaryRange}
                onChange={(e) => setForm((f) => ({ ...f, salaryRange: e.target.value }))}
                placeholder="e.g., ₹8–12 LPA or $75k–$95k"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="job-url" className="mb-1.5 block text-xs font-semibold text-ink">
                Job Posting URL
              </label>
              <Input
                id="job-url"
                type="url"
                value={form.jobUrl}
                onChange={(e) => setForm((f) => ({ ...f, jobUrl: e.target.value }))}
                placeholder="https://company.com/careers/..."
                aria-invalid={Boolean(formErrors['job-url'])}
              />
              {formErrors['job-url'] && (
                <p className="mt-1 text-xs text-danger">{formErrors['job-url']}</p>
              )}
            </div>

            <div>
              <label htmlFor="job-next-step" className="mb-1.5 block text-xs font-semibold text-ink">
                Next Action / Interview Step
              </label>
              <Input
                id="job-next-step"
                value={form.nextStep}
                onChange={(e) => setForm((f) => ({ ...f, nextStep: e.target.value }))}
                placeholder="e.g., Technical screening Friday 3 PM"
              />
            </div>
          </div>

          <div>
            <label htmlFor="job-notes" className="mb-1.5 block text-xs font-semibold text-ink">
              Preparation Notes
            </label>
            <Textarea
              id="job-notes"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Key required skills, referral contact, or interview topics to revise..."
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-line pt-4">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={submitting}
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              {submitting
                ? 'Saving...'
                : editingApp
                  ? 'Save Changes'
                  : 'Add Application'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </Surface>
  );
}
