import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Plus, Trash } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import {
  COMMON_TECH_SKILLS,
  INTEREST_AREAS,
} from '../../data/careerCatalog';
import { SUPPORTED_CAREER_OPTIONS } from '../../data/supportedCareers';
import { saveStudentProfile, updateUserDocument } from '../../firebase/firestore';
import {
  ProficiencyLevel,
  StudentProfile,
  StudentProjectSummary,
  StudentSkillEntry,
} from '../../types/career';
import { AppShell } from '../../components/layout/AppShell';
import {
  Button,
  FormErrorSummary,
  type FormErrorSummaryItem,
  Input,
  ProgressBar,
  Select,
  Surface,
  Textarea,
} from '../../components/ui/primitives';

const STEPS = [
  'Personal & Education',
  'Technical Background',
  'Interests',
  'Career Aspirations',
  'Learning Preferences',
];

const EDUCATION_LEVELS = [
  'Undergraduate Student',
  'Postgraduate Student',
  'Recent Graduate',
  'Diploma / Polytechnic',
  'Working Professional / Career Switcher',
];

const ACADEMIC_YEARS = ['1st Year', '2nd Year', '3rd Year', 'Final Year', 'Graduated'];

const PREFERRED_RESOURCE_OPTIONS = [
  'Official Documentation',
  'Free Interactive Courses',
  'Video Lectures (NPTEL / YouTube)',
  'Hands-on Guided Projects',
  'Technical Books & Articles',
];

export default function OnboardingPage() {
  const { user, studentProfile, refreshUserData, setStudentProfileLocal } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [validationErrors, setValidationErrors] = useState<FormErrorSummaryItem[]>([]);

  // Step 1: Personal & Academic
  const [fullName, setFullName] = useState('');
  const [country, setCountry] = useState('');
  const [education, setEducation] = useState('Undergraduate Student');
  const [degree, setDegree] = useState('');
  const [branch, setBranch] = useState('');
  const [academicYear, setAcademicYear] = useState('3rd Year');
  const [graduationYear, setGraduationYear] = useState(new Date().getFullYear() + 1);

  // Step 2: Technical Background
  const [technicalSkills, setTechnicalSkills] = useState<StudentSkillEntry[]>([]);
  const [customSkill, setCustomSkill] = useState('');
  const [programmingLanguages, setProgrammingLanguages] = useState('');
  const [frameworks, setFrameworks] = useState('');
  const [tools, setTools] = useState('');
  const [databases, setDatabases] = useState('');
  const [experience, setExperience] = useState('');
  const [projects, setProjects] = useState<StudentProjectSummary[]>([]);
  const [newProjTitle, setNewProjTitle] = useState('');
  const [newProjTech, setNewProjTech] = useState('');

  // Step 3: Interests
  const [interests, setInterests] = useState<string[]>([]);

  // Step 4: Career Aspirations
  const [targetCareerId, setTargetCareerId] = useState('full-stack-developer');
  const [customTargetTitle, setCustomTargetTitle] = useState('');
  const [alternativeCareerIds, setAlternativeCareerIds] = useState<string[]>([]);
  const [shortTermGoal, setShortTermGoal] = useState('');
  const [longTermGoal, setLongTermGoal] = useState('');

  // Step 5: Learning Preferences
  const [weeklyStudyHours, setWeeklyStudyHours] = useState(10);
  const [targetTimeline, setTargetTimeline] = useState('16 weeks (4 months)');
  const [learningStyle, setLearningStyle] = useState<
    StudentProfile['learningPreferences']['learningStyle']
  >('Hands-on Projects');
  const [preferredResources, setPreferredResources] = useState<string[]>([
    'Official Documentation',
    'Hands-on Guided Projects',
  ]);
  const [preferredLanguage, setPreferredLanguage] = useState('English');

  useEffect(() => {
    if (studentProfile) {
      setFullName(studentProfile.fullName || user?.displayName || '');
      setCountry(studentProfile.country || '');
      setEducation(studentProfile.education || 'Undergraduate Student');
      setDegree(studentProfile.degree || '');
      setBranch(studentProfile.branch || '');
      setAcademicYear(studentProfile.academicYear || '3rd Year');
      setGraduationYear(studentProfile.graduationYear || new Date().getFullYear() + 1);
      setTechnicalSkills(studentProfile.technicalSkills || []);
      setProgrammingLanguages((studentProfile.programmingLanguages || []).join(', '));
      setFrameworks((studentProfile.frameworks || []).join(', '));
      setTools((studentProfile.tools || []).join(', '));
      setDatabases((studentProfile.databases || []).join(', '));
      setExperience(studentProfile.experience || '');
      setProjects(studentProfile.projects || []);
      setInterests(studentProfile.interests || []);
      if (studentProfile.careerGoals?.targetCareerId) {
        setTargetCareerId(studentProfile.careerGoals.targetCareerId);
        const isBuiltIn = SUPPORTED_CAREER_OPTIONS.some(
          (c) => c.careerId === studentProfile.careerGoals.targetCareerId
        );
        if (!isBuiltIn && studentProfile.careerGoals.targetCareerTitle) {
          setCustomTargetTitle(studentProfile.careerGoals.targetCareerTitle);
        }
      }
      setAlternativeCareerIds(studentProfile.careerGoals?.alternativeCareerIds || []);
      setShortTermGoal(studentProfile.careerGoals?.shortTermGoal || '');
      setLongTermGoal(studentProfile.careerGoals?.longTermGoal || '');
      if (studentProfile.weeklyStudyHours) setWeeklyStudyHours(studentProfile.weeklyStudyHours);
      if (studentProfile.targetTimeline) setTargetTimeline(studentProfile.targetTimeline);
      if (studentProfile.learningPreferences?.learningStyle)
        setLearningStyle(studentProfile.learningPreferences.learningStyle);
      if (studentProfile.learningPreferences?.preferredResources?.length)
        setPreferredResources(studentProfile.learningPreferences.preferredResources);
      if (studentProfile.learningPreferences?.preferredLanguage)
        setPreferredLanguage(studentProfile.learningPreferences.preferredLanguage);
    } else if (user) {
      setFullName(user.displayName || user.email?.split('@')[0] || '');
    }
  }, [studentProfile, user]);

  const fieldError = (id: string) => validationErrors.find((e) => e.id === id)?.message;

  const clearFieldError = (id: string) => {
    setValidationErrors((prev) => prev.filter((e) => e.id !== id));
  };

  const toggleSkill = (name: string) => {
    setTechnicalSkills((prev) => {
      if (prev.some((s) => s.name === name)) {
        return prev.filter((s) => s.name !== name);
      }
      return [...prev, { name, proficiency: 'Beginner', source: 'self' }];
    });
  };

  const setSkillProficiency = (name: string, proficiency: ProficiencyLevel) => {
    setTechnicalSkills((prev) =>
      prev.map((s) => (s.name === name ? { ...s, proficiency } : s))
    );
  };

  const addCustomSkill = () => {
    const clean = customSkill.trim();
    if (!clean) return;
    if (!technicalSkills.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
      setTechnicalSkills((prev) => [...prev, { name: clean, proficiency: 'Beginner', source: 'self' }]);
    }
    setCustomSkill('');
  };

  const addPastProject = () => {
    if (!newProjTitle.trim()) return;
    setProjects((prev) => [
      ...prev,
      {
        title: newProjTitle.trim(),
        description: '',
        technologies: newProjTech
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      },
    ]);
    setNewProjTitle('');
    setNewProjTech('');
  };

  const toggleInterest = (item: string) => {
    clearFieldError('onboarding-interests');
    setInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const toggleAltCareer = (careerId: string) => {
    if (careerId === targetCareerId) return;
    setAlternativeCareerIds((prev) =>
      prev.includes(careerId)
        ? prev.filter((id) => id !== careerId)
        : prev.length < 3
          ? [...prev, careerId]
          : prev
    );
  };

  const toggleResource = (res: string) => {
    setPreferredResources((prev) =>
      prev.includes(res) ? prev.filter((r) => r !== res) : [...prev, res]
    );
  };

  const collectStepErrors = (targetStep: number): FormErrorSummaryItem[] => {
    const errs: FormErrorSummaryItem[] = [];
    if (targetStep === 0) {
      if (!fullName.trim()) {
        errs.push({
          id: 'onboarding-fullname',
          label: 'Full Name',
          message: 'Enter your full name.',
          step: 0,
        });
      }
      if (!country.trim()) {
        errs.push({
          id: 'onboarding-country',
          label: 'Country',
          message: 'Enter your country or region.',
          step: 0,
        });
      }
      const grad = Number(graduationYear);
      if (!Number.isFinite(grad) || grad < 2000 || grad > 2045) {
        errs.push({
          id: 'onboarding-gradyear',
          label: 'Graduation Year',
          message: 'Enter a valid year between 2000 and 2045.',
          step: 0,
        });
      }
    }
    if (targetStep === 2 && interests.length === 0) {
      errs.push({
        id: 'onboarding-interests',
        label: 'Technology Interests',
        message: 'Select at least 1 technology domain of interest.',
        step: 2,
      });
    }
    if (targetStep === 3 && !targetCareerId) {
      errs.push({
        id: 'onboarding-target-career',
        label: 'Primary Target Career',
        message: 'Choose a primary target career goal.',
        step: 3,
      });
    }
    if (targetStep === 4) {
      const hrs = Number(weeklyStudyHours);
      if (!Number.isFinite(hrs) || hrs < 2 || hrs > 60) {
        errs.push({
          id: 'onboarding-weekly-hours',
          label: 'Weekly Study Hours',
          message: 'Weekly study hours must be between 2 and 60.',
          step: 4,
        });
      }
    }
    return errs;
  };

  const handleNextStep = () => {
    const errs = collectStepErrors(step);
    if (errs.length > 0) {
      setValidationErrors(errs);
      return;
    }
    setValidationErrors([]);
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const handleFinish = async () => {
    if (!user || saving) return;
    const allErrors: FormErrorSummaryItem[] = [];
    for (let i = 0; i < STEPS.length; i++) {
      allErrors.push(...collectStepErrors(i));
    }
    if (allErrors.length > 0) {
      setValidationErrors(allErrors);
      if (typeof allErrors[0].step === 'number') {
        setStep(allErrors[0].step);
      }
      toast.error('Please resolve the highlighted profile fields before saving.');
      return;
    }
    setValidationErrors([]);

    setSaving(true);
    try {
      const selectedCareer = SUPPORTED_CAREER_OPTIONS.find((c) => c.careerId === targetCareerId);
      const resolvedTitle =
        selectedCareer?.title ||
        (customTargetTitle && studentProfile?.careerGoals?.targetCareerId === targetCareerId
          ? customTargetTitle
          : targetCareerId);
      const splitList = (val: string) =>
        val
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean);

      const profilePayload: StudentProfile = {
        userId: user.uid,
        fullName: fullName.trim(),
        country: country.trim() || 'India',
        education,
        degree: degree.trim(),
        branch: branch.trim(),
        academicYear,
        graduationYear: Number(graduationYear) || new Date().getFullYear() + 1,
        technicalSkills,
        programmingLanguages: splitList(programmingLanguages),
        frameworks: splitList(frameworks),
        tools: splitList(tools),
        databases: splitList(databases),
        interests,
        projects,
        experience: experience.trim(),
        careerGoals: {
          targetCareerId,
          targetCareerTitle: resolvedTitle,
          alternativeCareerIds,
          shortTermGoal: shortTermGoal.trim(),
          longTermGoal: longTermGoal.trim(),
        },
        weeklyStudyHours: Math.max(2, Math.min(60, Number(weeklyStudyHours) || 10)),
        learningPreferences: {
          learningStyle,
          preferredResources,
          preferredLanguage: preferredLanguage.trim() || 'English',
        },
        targetTimeline,
        onboardingCompleted: true,
      };

      await saveStudentProfile(profilePayload);
      await updateUserDocument(user.uid, {
        fullName: profilePayload.fullName,
        country: profilePayload.country,
      }).catch(() => {});
      setStudentProfileLocal(profilePayload);
      await refreshUserData();
      toast.success('Profile saved to Firestore! Your workspace is ready.');
      navigate('/dashboard');
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Unable to save profile. Verify your email address and retry.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <p className="text-xs font-semibold text-primary-text">
            Step {step + 1} of {STEPS.length} · {STEPS[step]}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
            Personalize Your CareerPilot Profile
          </h1>
          <ProgressBar
            value={((step + 1) / STEPS.length) * 100}
            label={`Onboarding progress: step ${step + 1} of ${STEPS.length}`}
            className="mt-4"
          />

          {/* Step navigation indicator */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {STEPS.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  if (idx <= step) {
                    setStep(idx);
                  }
                }}
                disabled={idx > step}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  idx === step
                    ? 'bg-primary text-primary-fg'
                    : idx < step
                      ? 'bg-success-bg text-success hover:opacity-90'
                      : 'bg-surface-subtle text-ink-muted opacity-60 cursor-not-allowed'
                }`}
              >
                {idx + 1}. {label}
              </button>
            ))}
          </div>
        </div>

        <Surface className="p-6 sm:p-8 space-y-6">
          <FormErrorSummary
            title="Resolve these fields to continue:"
            errors={validationErrors}
            onSelectError={(item) => {
              if (typeof item.step === 'number' && item.step !== step) {
                setStep(item.step);
              }
            }}
          />

          {/* STEP 0: PERSONAL & EDUCATION */}
          {step === 0 && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="onboarding-fullname" className="mb-1.5 block text-xs font-semibold text-ink">
                    Full Name <span className="text-danger">*</span>
                  </label>
                  <Input
                    id="onboarding-fullname"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      clearFieldError('onboarding-fullname');
                    }}
                    placeholder="Your full name"
                    aria-invalid={Boolean(fieldError('onboarding-fullname'))}
                  />
                  {fieldError('onboarding-fullname') && (
                    <p className="mt-1 text-xs text-danger">{fieldError('onboarding-fullname')}</p>
                  )}
                </div>
                <div>
                  <label htmlFor="onboarding-country" className="mb-1.5 block text-xs font-semibold text-ink">
                    Country <span className="text-danger">*</span>
                  </label>
                  <Input
                    id="onboarding-country"
                    value={country}
                    onChange={(e) => {
                      setCountry(e.target.value);
                      clearFieldError('onboarding-country');
                    }}
                    placeholder="e.g., India"
                    aria-invalid={Boolean(fieldError('onboarding-country'))}
                  />
                  {fieldError('onboarding-country') && (
                    <p className="mt-1 text-xs text-danger">{fieldError('onboarding-country')}</p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="onboarding-education" className="mb-1.5 block text-xs font-semibold text-ink">
                    Education Level
                  </label>
                  <Select
                    id="onboarding-education"
                    value={education}
                    onChange={(e) => setEducation(e.target.value)}
                  >
                    {EDUCATION_LEVELS.map((lv) => (
                      <option key={lv} value={lv}>{lv}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label htmlFor="onboarding-degree" className="mb-1.5 block text-xs font-semibold text-ink">
                    Degree Program
                  </label>
                  <Input
                    id="onboarding-degree"
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    placeholder="B.Tech / B.Sc / BCA / MCA"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="onboarding-branch" className="mb-1.5 block text-xs font-semibold text-ink">
                    Branch / Specialization
                  </label>
                  <Input
                    id="onboarding-branch"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    placeholder="Computer Science"
                  />
                </div>
                <div>
                  <label htmlFor="onboarding-year" className="mb-1.5 block text-xs font-semibold text-ink">
                    Academic Year
                  </label>
                  <Select
                    id="onboarding-year"
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                  >
                    {ACADEMIC_YEARS.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label htmlFor="onboarding-gradyear" className="mb-1.5 block text-xs font-semibold text-ink">
                    Graduation Year <span className="text-danger">*</span>
                  </label>
                  <Input
                    id="onboarding-gradyear"
                    type="number"
                    min={2000}
                    max={2045}
                    value={graduationYear}
                    onChange={(e) => {
                      setGraduationYear(Number(e.target.value));
                      clearFieldError('onboarding-gradyear');
                    }}
                    aria-invalid={Boolean(fieldError('onboarding-gradyear'))}
                  />
                  {fieldError('onboarding-gradyear') && (
                    <p className="mt-1 text-xs text-danger">{fieldError('onboarding-gradyear')}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 1: TECHNICAL BACKGROUND */}
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <p className="text-sm font-semibold text-ink">
                  Select Your Existing Technical Skills
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Click skills you already have experience with, then set your honest proficiency level below.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {COMMON_TECH_SKILLS.map((sk) => {
                    const selected = technicalSkills.some((s) => s.name === sk);
                    return (
                      <button
                        key={sk}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleSkill(sk)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          selected
                            ? 'border-primary bg-primary text-primary-fg'
                            : 'border-line bg-surface-subtle text-ink hover:border-primary/50'
                        }`}
                      >
                        {sk}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 flex gap-2">
                  <Input
                    value={customSkill}
                    onChange={(e) => setCustomSkill(e.target.value)}
                    placeholder="Add another skill (e.g., Rust, FastAPI, Redis)"
                    aria-label="Add a custom skill"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomSkill();
                      }
                    }}
                  />
                  <Button type="button" variant="secondary" onClick={addCustomSkill}>
                    <Plus size={15} weight="bold" aria-hidden="true" />
                    Add
                  </Button>
                </div>
              </div>

              {technicalSkills.length > 0 && (
                <div className="space-y-2 border-t border-line pt-4">
                  <p className="text-xs font-semibold text-ink">
                    Set Self-Reported Proficiency ({technicalSkills.length} selected)
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {technicalSkills.map((sk) => (
                      <div
                        key={sk.name}
                        className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-subtle/60 px-3 py-2"
                      >
                        <span className="truncate text-xs font-semibold text-ink">
                          {sk.name}
                        </span>
                        <div className="flex items-center gap-1" role="group" aria-label={`Proficiency for ${sk.name}`}>
                          {(['Beginner', 'Intermediate', 'Advanced'] as const).map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              aria-pressed={sk.proficiency === lvl}
                              onClick={() => setSkillProficiency(sk.name, lvl)}
                              className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                                sk.proficiency === lvl
                                  ? 'bg-primary text-primary-fg'
                                  : 'bg-surface text-ink-muted hover:text-ink'
                              }`}
                            >
                              {lvl.slice(0, 3)}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="onboarding-langs" className="mb-1 block text-xs font-semibold text-ink">
                    Programming Languages
                  </label>
                  <Input
                    id="onboarding-langs"
                    value={programmingLanguages}
                    onChange={(e) => setProgrammingLanguages(e.target.value)}
                    placeholder="Python, JavaScript, Java"
                  />
                </div>
                <div>
                  <label htmlFor="onboarding-frameworks" className="mb-1 block text-xs font-semibold text-ink">
                    Frameworks
                  </label>
                  <Input
                    id="onboarding-frameworks"
                    value={frameworks}
                    onChange={(e) => setFrameworks(e.target.value)}
                    placeholder="React, Express, PyTorch"
                  />
                </div>
                <div>
                  <label htmlFor="onboarding-tools" className="mb-1 block text-xs font-semibold text-ink">
                    Tools & Platforms
                  </label>
                  <Input
                    id="onboarding-tools"
                    value={tools}
                    onChange={(e) => setTools(e.target.value)}
                    placeholder="Git, Docker, Figma"
                  />
                </div>
                <div>
                  <label htmlFor="onboarding-dbs" className="mb-1 block text-xs font-semibold text-ink">
                    Databases
                  </label>
                  <Input
                    id="onboarding-dbs"
                    value={databases}
                    onChange={(e) => setDatabases(e.target.value)}
                    placeholder="PostgreSQL, Firestore, MongoDB"
                  />
                </div>
              </div>

              <div className="border-t border-line pt-4">
                <p className="mb-1.5 text-xs font-semibold text-ink">
                  Prior Projects (optional — counts as skill evidence)
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    value={newProjTitle}
                    onChange={(e) => setNewProjTitle(e.target.value)}
                    placeholder="Project title (e.g., Campus Expense Tracker)"
                    aria-label="Prior project title"
                  />
                  <Input
                    value={newProjTech}
                    onChange={(e) => setNewProjTech(e.target.value)}
                    placeholder="Technologies (e.g., React, Firebase)"
                    aria-label="Prior project technologies"
                  />
                  <Button type="button" variant="secondary" onClick={addPastProject}>
                    Add
                  </Button>
                </div>
                {projects.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {projects.map((p, idx) => (
                      <li
                        key={`${p.title}-${idx}`}
                        className="flex items-center justify-between rounded-lg border border-line bg-surface-subtle/40 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-ink">{p.title}</span>
                          {p.technologies.length > 0 && (
                            <span className="ml-2 text-ink-muted">
                              · {p.technologies.join(', ')}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setProjects((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-ink-muted hover:text-danger"
                          aria-label={`Remove project ${p.title}`}
                        >
                          <Trash size={14} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <label htmlFor="onboarding-experience" className="mb-1.5 block text-xs font-semibold text-ink">
                  Internships, Hackathons, or Work Experience (optional)
                </label>
                <Textarea
                  id="onboarding-experience"
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                  placeholder="Briefly describe any internships, labs, or open-source contributions..."
                />
              </div>
            </div>
          )}

          {/* STEP 2: INTERESTS */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-semibold text-ink">
                  Which technology domains excite you most? <span className="text-danger">*</span>
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Select 1 to 5 interest areas so Gemini AI can tailor career recommendations and project ideas.
                </p>
              </div>
              <div
                id="onboarding-interests"
                tabIndex={-1}
                className="grid gap-3 sm:grid-cols-2 rounded-xl focus:outline-none"
              >
                {INTEREST_AREAS.map((area) => {
                  const active = interests.includes(area);
                  return (
                    <button
                      key={area}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleInterest(area)}
                      className={`flex items-center justify-between rounded-xl border px-4 py-3.5 text-left text-sm font-semibold transition-colors ${
                        active
                          ? 'border-primary bg-primary text-primary-fg'
                          : 'border-line bg-surface text-ink hover:bg-surface-subtle'
                      }`}
                    >
                      <span>{area}</span>
                      {active && <Check size={16} weight="bold" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
              {fieldError('onboarding-interests') && (
                <p className="text-xs text-danger">{fieldError('onboarding-interests')}</p>
              )}
            </div>
          )}

          {/* STEP 3: CAREER ASPIRATIONS */}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <label htmlFor="onboarding-target-career" className="mb-1.5 block text-xs font-semibold text-ink">
                  Primary Target Career Goal <span className="text-danger">*</span>
                </label>
                <Select
                  id="onboarding-target-career"
                  value={targetCareerId}
                  onChange={(e) => {
                    setTargetCareerId(e.target.value);
                    clearFieldError('onboarding-target-career');
                  }}
                  aria-invalid={Boolean(fieldError('onboarding-target-career'))}
                >
                  {customTargetTitle &&
                    !SUPPORTED_CAREER_OPTIONS.some((c) => c.careerId === targetCareerId) && (
                      <option value={targetCareerId}>
                        {customTargetTitle} — Custom ESCO / O*NET Role
                      </option>
                    )}
                  {SUPPORTED_CAREER_OPTIONS.map((c) => (
                    <option key={c.careerId} value={c.careerId}>
                      {c.title} — {c.category}
                    </option>
                  ))}
                </Select>
                {fieldError('onboarding-target-career') && (
                  <p className="mt-1 text-xs text-danger">{fieldError('onboarding-target-career')}</p>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold text-ink">
                  Alternative Careers to Compare (select up to 3)
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {SUPPORTED_CAREER_OPTIONS.filter((c) => c.careerId !== targetCareerId).map((c) => {
                    const selected = alternativeCareerIds.includes(c.careerId);
                    return (
                      <button
                        key={c.careerId}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleAltCareer(c.careerId)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          selected
                            ? 'border-primary-border bg-primary-subtle text-primary-text'
                            : 'border-line bg-surface text-ink-muted hover:text-ink'
                        }`}
                      >
                        {c.title}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="onboarding-short-goal" className="mb-1.5 block text-xs font-semibold text-ink">
                  Short-Term Objective (next 3–6 months)
                </label>
                <Input
                  id="onboarding-short-goal"
                  value={shortTermGoal}
                  onChange={(e) => setShortTermGoal(e.target.value)}
                  placeholder="e.g., Secure a summer internship or ship 2 full-stack projects"
                />
              </div>

              <div>
                <label htmlFor="onboarding-long-goal" className="mb-1.5 block text-xs font-semibold text-ink">
                  Long-Term Objective (1–3 years)
                </label>
                <Input
                  id="onboarding-long-goal"
                  value={longTermGoal}
                  onChange={(e) => setLongTermGoal(e.target.value)}
                  placeholder="e.g., Work as a Product Engineer at a high-growth tech company"
                />
              </div>
            </div>
          )}

          {/* STEP 4: LEARNING PREFERENCES */}
          {step === 4 && (
            <div className="space-y-6">
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="onboarding-weekly-hours" className="text-sm font-semibold text-ink">
                    Available Study Hours per Week
                  </label>
                  <span className="font-mono text-lg font-bold text-primary-text tabular-nums">
                    {weeklyStudyHours} hrs/week
                  </span>
                </div>
                <input
                  id="onboarding-weekly-hours"
                  type="range"
                  min={4}
                  max={40}
                  step={2}
                  value={weeklyStudyHours}
                  onChange={(e) => {
                    setWeeklyStudyHours(Number(e.target.value));
                    clearFieldError('onboarding-weekly-hours');
                  }}
                  className="mt-3 w-full accent-primary"
                />
                <div className="mt-1 flex justify-between text-xs text-ink-muted">
                  <span>4 hrs (Light alongside classes)</span>
                  <span>14 hrs (Balanced)</span>
                  <span>40 hrs (Full-time sprint)</span>
                </div>
                {fieldError('onboarding-weekly-hours') && (
                  <p className="mt-1 text-xs text-danger">{fieldError('onboarding-weekly-hours')}</p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="onboarding-style" className="mb-1.5 block text-xs font-semibold text-ink">
                    Preferred Learning Style
                  </label>
                  <Select
                    id="onboarding-style"
                    value={learningStyle}
                    onChange={(e) =>
                      setLearningStyle(
                        e.target.value as StudentProfile['learningPreferences']['learningStyle']
                      )
                    }
                  >
                    <option value="Hands-on Projects">Hands-on Projects</option>
                    <option value="Structured Courses">Structured Courses</option>
                    <option value="Official Docs & Reading">Official Docs & Reading</option>
                    <option value="Mixed">Mixed</option>
                  </Select>
                </div>
                <div>
                  <label htmlFor="onboarding-timeline" className="mb-1.5 block text-xs font-semibold text-ink">
                    Target Preparation Timeline
                  </label>
                  <Select
                    id="onboarding-timeline"
                    value={targetTimeline}
                    onChange={(e) => setTargetTimeline(e.target.value)}
                  >
                    <option value="8 weeks (2 months)">8 weeks (2 months)</option>
                    <option value="12 weeks (3 months)">12 weeks (3 months)</option>
                    <option value="16 weeks (4 months)">16 weeks (4 months)</option>
                    <option value="24 weeks (6 months)">24 weeks (6 months)</option>
                    <option value="36 weeks (9 months)">36 weeks (9 months)</option>
                  </Select>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-ink">Preferred Learning Resources</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {PREFERRED_RESOURCE_OPTIONS.map((opt) => {
                    const active = preferredResources.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleResource(opt)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-primary bg-primary text-primary-fg'
                            : 'border-line bg-surface-subtle text-ink hover:border-primary/50'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="onboarding-language" className="mb-1.5 block text-xs font-semibold text-ink">
                  Preferred Learning Language
                </label>
                <Input
                  id="onboarding-language"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                  placeholder="English"
                />
              </div>
            </div>
          )}

          {/* Footer Controls */}
          <div className="flex items-center justify-between border-t border-line pt-6">
            <Button
              type="button"
              variant="secondary"
              disabled={step === 0}
              onClick={() => {
                setValidationErrors([]);
                setStep((s) => Math.max(0, s - 1));
              }}
            >
              <ArrowLeft size={15} weight="bold" aria-hidden="true" />
              Previous
            </Button>

            {step < STEPS.length - 1 ? (
              <Button type="button" variant="primary" onClick={handleNextStep}>
                Next Step
                <ArrowRight size={15} weight="bold" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                disabled={saving}
                onClick={handleFinish}
              >
                <Check size={15} weight="bold" aria-hidden="true" />
                {saving ? 'Saving to Firestore...' : 'Save Profile & Launch Workspace'}
              </Button>
            )}
          </div>
        </Surface>
      </div>
    </AppShell>
  );
}
