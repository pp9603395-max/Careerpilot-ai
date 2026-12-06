import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Database,
  GraduationCap,
  Loader2,
  LogOut,
  Map,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '../../components/layout/AppShell';
import { Button, Input, Select, Surface, Textarea } from '../../components/ui/primitives';
import { useAuth } from '../../contexts/AuthContext';
import { useStudentWorkspace } from '../../hooks/useStudentWorkspace';
import {
  deleteUserAccountData,
  getTimestampMs,
  saveStudentProfile,
  seedCareerKnowledgeBaseToFirestore,
  updateUserDocument,
} from '../../firebase/firestore';
import {
  deleteCurrentAuthUser,
  formatAuthError,
} from '../../firebase/auth';
import { SUPPORTED_CAREER_OPTIONS } from '../../data/supportedCareers';
import type { StudentProfile } from '../../types/career';

export default function ProfilePage() {
  const { user, studentProfile, isAdmin, isEmailVerified, refreshUserData, signOutUser } = useAuth();
  const {
    careers,
    catalogSource,
    savedCareers,
    assessments,
    roadmaps,
    invalidateWorkspace,
  } = useStudentWorkspace();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [country, setCountry] = useState('India');
  const [education, setEducation] = useState('Undergraduate');
  const [degree, setDegree] = useState('B.Tech / B.E.');
  const [branch, setBranch] = useState('Computer Science');
  const [academicYear, setAcademicYear] = useState('3rd Year');
  const [graduationYear, setGraduationYear] = useState(2027);
  const [weeklyStudyHours, setWeeklyStudyHours] = useState(12);
  const [targetTimeline, setTargetTimeline] = useState('6 months');
  const [targetCareerId, setTargetCareerId] = useState('full-stack-developer');
  const [customTargetTitle, setCustomTargetTitle] = useState('');
  const [experience, setExperience] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Admin knowledge base seed state
  const [seeding, setSeeding] = useState(false);
  const [seedSummary, setSeedSummary] = useState<string | null>(null);

  // Delete account confirmation state
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (studentProfile) {
      setFullName(studentProfile.fullName || user?.displayName || '');
      setCountry(studentProfile.country || 'India');
      setEducation(studentProfile.education || 'Undergraduate');
      setDegree(studentProfile.degree || 'B.Tech / B.E.');
      setBranch(studentProfile.branch || 'Computer Science');
      setAcademicYear(studentProfile.academicYear || '3rd Year');
      setGraduationYear(studentProfile.graduationYear || 2027);
      setWeeklyStudyHours(studentProfile.weeklyStudyHours || 12);
      setTargetTimeline(studentProfile.targetTimeline || '6 months');
      const savedTargetId = studentProfile.careerGoals?.targetCareerId || 'full-stack-developer';
      setTargetCareerId(savedTargetId);
      const isBuiltIn = SUPPORTED_CAREER_OPTIONS.some((c) => c.careerId === savedTargetId);
      setCustomTargetTitle(
        !isBuiltIn && studentProfile.careerGoals?.targetCareerTitle
          ? studentProfile.careerGoals.targetCareerTitle
          : ''
      );
      setExperience(studentProfile.experience || '');
    } else if (user) {
      setFullName(user.displayName || '');
    }
  }, [studentProfile, user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || saving) return;

    if (!fullName.trim()) {
      setFormError('Full name is required.');
      return;
    }
    const grad = Number(graduationYear);
    if (!Number.isFinite(grad) || grad < 1995 || grad > 2040) {
      setFormError('Graduation year must be between 1995 and 2040.');
      return;
    }
    const hrs = Number(weeklyStudyHours);
    if (!Number.isFinite(hrs) || hrs < 2 || hrs > 60) {
      setFormError('Weekly study hours must be between 2 and 60.');
      return;
    }

    setFormError('');
    setSaving(true);
    try {
      const selectedRole = SUPPORTED_CAREER_OPTIONS.find((c) => c.careerId === targetCareerId);
      const resolvedTargetId = selectedRole ? selectedRole.careerId : targetCareerId;
      const resolvedTargetTitle =
        selectedRole?.title ||
        (customTargetTitle && studentProfile?.careerGoals?.targetCareerId === targetCareerId
          ? customTargetTitle
          : studentProfile?.careerGoals?.targetCareerTitle || targetCareerId);

      const nextProfile: StudentProfile = {
        userId: user.uid,
        fullName: fullName.trim(),
        country: country.trim() || 'India',
        education: education.trim() || 'Undergraduate',
        degree: degree.trim() || 'B.Tech',
        branch: branch.trim() || 'Computer Science',
        academicYear: academicYear.trim() || '3rd Year',
        graduationYear: grad,
        technicalSkills: studentProfile?.technicalSkills || [],
        programmingLanguages: studentProfile?.programmingLanguages || [],
        frameworks: studentProfile?.frameworks || [],
        tools: studentProfile?.tools || [],
        databases: studentProfile?.databases || [],
        interests: studentProfile?.interests || [],
        projects: studentProfile?.projects || [],
        experience: experience.trim(),
        careerGoals: {
          targetCareerId: resolvedTargetId,
          targetCareerTitle: resolvedTargetTitle,
          alternativeCareerIds: studentProfile?.careerGoals?.alternativeCareerIds || [],
          shortTermGoal: studentProfile?.careerGoals?.shortTermGoal || '',
          longTermGoal: studentProfile?.careerGoals?.longTermGoal || '',
        },
        weeklyStudyHours: hrs,
        learningPreferences: studentProfile?.learningPreferences || {
          learningStyle: 'Mixed',
          preferredResources: ['Official Docs', 'Hands-on Projects'],
          preferredLanguage: 'English',
        },
        targetTimeline: targetTimeline.trim() || '6 months',
        onboardingCompleted: true,
      };

      await Promise.all([
        saveStudentProfile(nextProfile),
        updateUserDocument(user.uid, {
          fullName: nextProfile.fullName,
          country: nextProfile.country,
        }),
      ]);
      await refreshUserData();
      await invalidateWorkspace();
      toast.success('Profile settings updated in Firestore.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSeedKnowledgeBase = async () => {
    setSeeding(true);
    try {
      const counts = await seedCareerKnowledgeBaseToFirestore();
      const summary = `Synced ${counts.careersCount} careers, ${counts.skillsCount} skills, ${counts.resourcesCount} resources, ${counts.projectsCount} projects, and ${counts.sourcesCount} sources to Firestore.`;
      setSeedSummary(summary);
      await invalidateWorkspace();
      toast.success('Career knowledge base synced to Cloud Firestore.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Knowledge base sync failed.');
    } finally {
      setSeeding(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!user || deleteConfirmText !== 'DELETE') return;
    setDeleting(true);
    try {
      await deleteUserAccountData(user.uid);
      await deleteCurrentAuthUser();
      await signOutUser().catch(() => {});
      toast.success('Your account and Firestore data have been permanently deleted.');
      navigate('/', { replace: true });
    } catch (err) {
      toast.error(formatAuthError(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleLogout = async () => {
    await signOutUser();
    toast.success('Signed out.');
    navigate('/', { replace: true });
  };

  const savedCareerRoles = savedCareers
    .map((sc) => careers.find((c) => c.careerId === sc.careerId))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
              Account & Cloud Workspace
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
              Profile & Settings
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Manage your student background, target career, study pace, saved paths, and account
              controls.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Link to="/onboarding">
              <Button variant="secondary" size="sm">
                Edit Skills & Projects Wizard
              </Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Edit Profile Form */}
          <Surface className="p-6 lg:col-span-7">
            <h2 className="font-display text-lg font-bold text-ink">
              Student Profile Details
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Account: {user?.email} · Email verification:{' '}
              <span className={isEmailVerified ? 'font-semibold text-success' : 'font-semibold text-primary-text'}>
                {isEmailVerified ? 'Verified' : 'Pending'}
              </span>
            </p>

            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">
                    Full Name
                  </label>
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">
                    Country / Region
                  </label>
                  <Input value={country} onChange={(e) => setCountry(e.target.value)} required />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">
                    Education Level
                  </label>
                  <Input value={education} onChange={(e) => setEducation(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">
                    Degree Program
                  </label>
                  <Input value={degree} onChange={(e) => setDegree(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">
                    Branch / Major
                  </label>
                  <Input value={branch} onChange={(e) => setBranch(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-ink">
                      Academic Year
                    </label>
                    <Input value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-ink">
                      Grad Year
                    </label>
                    <Input
                      type="number"
                      min={2020}
                      max={2035}
                      value={graduationYear}
                      onChange={(e) => setGraduationYear(Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3 border-t border-line pt-4">
                <div className="sm:col-span-3">
                  <label className="mb-1.5 block text-xs font-semibold text-ink">
                    Primary Target Career
                  </label>
                  <Select
                    value={targetCareerId}
                    onChange={(e) => setTargetCareerId(e.target.value)}
                  >
                    {customTargetTitle &&
                      !SUPPORTED_CAREER_OPTIONS.some((c) => c.careerId === targetCareerId) && (
                        <option value={targetCareerId}>
                          {customTargetTitle} (Custom ESCO / O*NET Role)
                        </option>
                      )}
                    {SUPPORTED_CAREER_OPTIONS.map((c) => (
                      <option key={c.careerId} value={c.careerId}>
                        {c.title} ({c.category})
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">
                    Weekly Study Hours
                  </label>
                  <Input
                    type="number"
                    min={2}
                    max={60}
                    value={weeklyStudyHours}
                    onChange={(e) => setWeeklyStudyHours(Number(e.target.value))}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-ink">
                    Target Timeline
                  </label>
                  <Input
                    value={targetTimeline}
                    onChange={(e) => setTargetTimeline(e.target.value)}
                    placeholder="e.g., 6 months, 12 weeks, before summer internships"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Experience & Background Summary
                </label>
                <Textarea
                  rows={3}
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                  placeholder="Internships, hackathons, open-source contributions, or coursework highlights..."
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-xs font-medium text-danger"
                >
                  {formError}
                </div>
              )}

              <div className="pt-2">
                <Button type="submit" variant="accent" disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving Changes...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      Save Profile Settings
                    </>
                  )}
                </Button>
              </div>
            </form>
          </Surface>

          {/* Right Column: Saved Careers, History, Admin Sync */}
          <div className="lg:col-span-5 space-y-6">
            {/* Saved Careers */}
            <Surface className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bookmark className="h-4 w-4 text-primary-text" />
                  <h2 className="font-display text-base font-bold text-ink">
                    Saved Careers ({savedCareerRoles.length})
                  </h2>
                </div>
                <Link to="/careers" className="text-xs font-semibold text-primary-text hover:underline">
                  Explore
                </Link>
              </div>
              {savedCareerRoles.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Bookmark careers in the Exploration Studio to access them quickly here.
                </p>
              ) : (
                <ul className="divide-y divide-line text-sm">
                  {savedCareerRoles.map((c) => (
                    <li key={c.careerId} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between">
                      <Link
                        to={`/careers/${c.careerId}`}
                        className="font-medium text-ink hover:text-primary-text"
                      >
                        {c.title}
                      </Link>
                      <span className="text-xs text-ink-muted">{c.category}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Surface>

            {/* Activity Summary */}
            <Surface className="p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-ink">
                Cloud Workspace History
              </h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-line bg-surface-subtle/50 p-3">
                  <div className="flex items-center gap-1.5 text-ink-muted">
                    <GraduationCap className="h-3.5 w-3.5 text-primary-text" />
                    Assessments
                  </div>
                  <p className="mt-1 font-mono text-lg font-bold text-ink tabular-nums">
                    {assessments.length}
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-surface-subtle/50 p-3">
                  <div className="flex items-center gap-1.5 text-ink-muted">
                    <Map className="h-3.5 w-3.5 text-primary-text" />
                    Roadmaps
                  </div>
                  <p className="mt-1 font-mono text-lg font-bold text-ink tabular-nums">
                    {roadmaps.length}
                  </p>
                </div>
              </div>
              {roadmaps.length > 0 && (
                <div className="pt-1 space-y-1.5 text-xs text-ink-muted">
                  {roadmaps.slice(0, 5).map((r) => (
                    <Link
                      key={r.roadmapId}
                      to={`/roadmap?roadmapId=${encodeURIComponent(r.roadmapId)}&career=${encodeURIComponent(r.careerId)}&title=${encodeURIComponent(r.careerTitle)}`}
                      className="block truncate hover:text-primary-text underline decoration-line underline-offset-2"
                    >
                      • v{r.version} {r.careerTitle} —{' '}
                      {getTimestampMs(r.generatedAt)
                        ? new Date(getTimestampMs(r.generatedAt)).toLocaleDateString()
                        : 'Recent'}
                    </Link>
                  ))}
                </div>
              )}
            </Surface>

            {/* Knowledge Base Sync (Admin Only Action) */}
            <Surface className="p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-ink" />
                <h2 className="font-display text-base font-bold text-ink">
                  Career Knowledge Base Status
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-ink-muted">
                Active catalog source:{' '}
                <span className="font-semibold text-ink">
                  {catalogSource === 'firestore'
                    ? 'Cloud Firestore (Synced)'
                    : 'Verified Curated Knowledge Base (Ready to sync)'}
                </span>
              </p>

              {isAdmin ? (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-success">
                    <ShieldCheck className="h-4 w-4" />
                    Administrator Privileges Active
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={seeding}
                    onClick={handleSeedKnowledgeBase}
                  >
                    {seeding ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Syncing 24 Careers to Firestore...
                      </>
                    ) : (
                      <>
                        <Database className="h-3.5 w-3.5" />
                        Sync Knowledge Base to Firestore
                      </>
                    )}
                  </Button>
                  {seedSummary && (
                    <p className="text-xs text-success bg-success-bg border border-success-border rounded-lg p-2.5">
                      {seedSummary}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-ink-muted">
                  Global knowledge base collections are read-only for students and maintained by
                  platform administrators.
                </p>
              )}
            </Surface>

            {/* Danger Zone */}
            <Surface className="p-5 border-danger-border space-y-3">
              <h2 className="font-display text-base font-bold text-danger">Account Deletion</h2>
              <p className="text-xs leading-relaxed text-ink-muted">
                Permanently remove your student profile, assessments, roadmaps, progress logs,
                saved careers, and mentor chats from Cloud Firestore and Firebase Auth.
              </p>
              {!confirmDeleteOpen ? (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Account & Data
                </Button>
              ) : (
                <div className="space-y-3 rounded-lg border border-danger-border bg-danger-bg p-3.5">
                  <p className="text-xs font-semibold text-danger">
                    Type <span className="font-mono">DELETE</span> to permanently erase your account:
                  </p>
                  <Input
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="Type DELETE"
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setConfirmDeleteOpen(false);
                        setDeleteConfirmText('');
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={deleteConfirmText !== 'DELETE' || deleting}
                      onClick={handleDeleteAccount}
                    >
                      {deleting ? 'Deleting...' : 'Confirm Permanent Deletion'}
                    </Button>
                  </div>
                </div>
              )}
            </Surface>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
