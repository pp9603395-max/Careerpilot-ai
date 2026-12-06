import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  AiConversationRecord,
  AssessmentRecord,
  CareerRole,
  JobApplicationRecord,
  JobApplicationStatus,
  JobWorkMode,
  ProficiencyLevel,
  ProgressRecord,
  RoadmapRecord,
  SavedCareerRecord,
  SkillGapAnalysisRecord,
  StudentProfile,
  UserAccount,
  UserProgressSummary,
  UserProjectRecord,
} from '../types/career';
import {
  CAREER_CATALOG,
  getAllProjectTemplates,
  getAllUniqueSkills,
} from '../data/careerCatalog';
import { CAREER_DATA_SOURCES } from '../data/dataSources';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function truncate(val: string | undefined, max: number): string {
  if (!val) return '';
  return val.slice(0, max);
}

function isActiveAuthUser(userId: string): boolean {
  return Boolean(userId && auth.currentUser && auth.currentUser.uid === userId);
}

// ============================================================================
// USERS & STUDENT PROFILES
// ============================================================================

const pendingUserDocPromises = new Map<string, Promise<UserAccount | null>>();

export async function ensureUserDocument(user: User, fullNameOverride?: string): Promise<UserAccount | null> {
  const existingInFlight = pendingUserDocPromises.get(user.uid);
  if (existingInFlight) {
    return existingInFlight;
  }

  const run = (async (): Promise<UserAccount | null> => {
    const userRef = doc(db, 'users', user.uid);
    const resolvedFullName = truncate(
      (fullNameOverride || user.displayName || user.email?.split('@')[0] || 'Student').trim() || 'Student',
      120
    );
    const resolvedEmail = truncate((user.email || '').trim(), 254);
    const resolvedPhoto = truncate(user.photoURL || '', 500);

    if (!user.emailVerified) {
      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          return snap.data() as UserAccount;
        }
      } catch {
        // Unverified users may not have a user doc yet
      }
      return {
        uid: user.uid,
        name: resolvedFullName,
        fullName: resolvedFullName,
        email: resolvedEmail,
        photoURL: resolvedPhoto,
        country: 'India',
        role: 'student',
      };
    }

    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(userRef);
        if (snap.exists()) {
          const existing = snap.data() as UserAccount;
          const nextName = fullNameOverride?.trim()
            ? truncate(fullNameOverride.trim(), 120)
            : existing.name || existing.fullName || resolvedFullName;
          const nextPhoto = resolvedPhoto || existing.photoURL || '';
          const needsSync =
            !existing.name ||
            existing.name !== nextName ||
            (resolvedPhoto && existing.photoURL !== nextPhoto);

          if (needsSync) {
            tx.update(userRef, {
              name: nextName,
              fullName: existing.fullName || nextName,
              photoURL: nextPhoto,
              updatedAt: serverTimestamp(),
            });
            return {
              ...existing,
              name: nextName,
              fullName: existing.fullName || nextName,
              photoURL: nextPhoto,
            };
          }
          return existing;
        }

        const payload: UserAccount = {
          uid: user.uid,
          name: resolvedFullName,
          fullName: resolvedFullName,
          email: resolvedEmail,
          photoURL: resolvedPhoto,
          country: 'India',
          role: 'student',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        tx.set(userRef, payload);
        return payload;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  })();

  pendingUserDocPromises.set(user.uid, run);
  try {
    return await run;
  } finally {
    pendingUserDocPromises.delete(user.uid);
  }
}

export async function updateUserDocument(
  uid: string,
  updates: { fullName?: string; country?: string; photoURL?: string }
): Promise<void> {
  const ref = doc(db, 'users', uid);
  const trimmedName = updates.fullName !== undefined ? truncate(updates.fullName.trim(), 120) : undefined;
  try {
    await updateDoc(ref, {
      ...(trimmedName && trimmedName.length >= 1 ? { name: trimmedName, fullName: trimmedName } : {}),
      ...(updates.country !== undefined ? { country: truncate(updates.country.trim(), 100) } : {}),
      ...(updates.photoURL !== undefined ? { photoURL: truncate(updates.photoURL, 500) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

function deriveExperienceLevel(profile: StudentProfile): string {
  if (profile.experienceLevel) return truncate(profile.experienceLevel, 60);
  const advCount = (profile.technicalSkills || []).filter((s) => s.proficiency === 'Advanced').length;
  const intCount = (profile.technicalSkills || []).filter((s) => s.proficiency === 'Intermediate').length;
  if (advCount >= 2 || (profile.experience && profile.experience.length > 160)) return 'Advanced';
  if (intCount >= 2 || (profile.projects && profile.projects.length >= 2)) return 'Intermediate';
  return 'Beginner';
}

export async function getStudentProfile(userId: string): Promise<StudentProfile | null> {
  if (!isActiveAuthUser(userId)) return null;
  const primaryRef = doc(db, 'userProfiles', userId);
  try {
    const primarySnap = await getDoc(primaryRef);
    if (primarySnap.exists()) {
      const data = primarySnap.data() as StudentProfile;
      return {
        ...data,
        uid: data.uid || userId,
        userId: data.userId || userId,
        weeklyStudyHours: data.weeklyStudyHours || data.weeklyAvailableHours || 10,
      };
    }

    // Backward-compatible read from legacy studentProfiles collection
    const legacyRef = doc(db, 'studentProfiles', userId);
    const legacySnap = await getDoc(legacyRef);
    return legacySnap.exists() ? (legacySnap.data() as StudentProfile) : null;
  } catch (error) {
    if (!auth.currentUser) return null;
    handleFirestoreError(error, OperationType.GET, `userProfiles/${userId}`);
  }
}

export async function saveStudentProfile(profile: StudentProfile): Promise<void> {
  const uid = profile.uid || profile.userId;
  const ref = doc(db, 'userProfiles', uid);
  const clampedGradYear = Math.min(2045, Math.max(2000, Math.round(Number(profile.graduationYear) || 2027)));
  const clampedHours = Math.min(80, Math.max(1, Number(profile.weeklyStudyHours || profile.weeklyAvailableHours) || 10));
  const boundedSkills = (profile.technicalSkills || []).slice(0, 50);

  const currentSkills = Array.from(
    new Set(
      [
        ...boundedSkills.map((s) => s.name),
        ...(profile.programmingLanguages || []),
        ...(profile.frameworks || []),
      ]
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).slice(0, 50);

  const skillLevels: Record<string, ProficiencyLevel> = {};
  for (const entry of boundedSkills) {
    if (entry.name.trim()) {
      skillLevels[entry.name.trim()] = entry.proficiency;
    }
  }

  const careerGoals = profile.careerGoals || {
    targetCareerId: '',
    targetCareerTitle: '',
    alternativeCareerIds: [],
    shortTermGoal: '',
    longTermGoal: '',
  };

  const mutableFields = {
    fullName: truncate(profile.fullName, 120),
    country: truncate(profile.country, 100),
    education: truncate(profile.education, 120),
    degree: truncate(profile.degree, 120),
    branch: truncate(profile.branch, 120),
    academicYear: truncate(profile.academicYear, 60),
    graduationYear: clampedGradYear,
    currentSkills,
    skillLevels,
    careerGoal: truncate(profile.careerGoal || careerGoals.targetCareerTitle || careerGoals.targetCareerId, 140),
    weeklyAvailableHours: clampedHours,
    experienceLevel: deriveExperienceLevel(profile),
    technicalSkills: boundedSkills,
    programmingLanguages: (profile.programmingLanguages || []).slice(0, 30),
    frameworks: (profile.frameworks || []).slice(0, 30),
    tools: (profile.tools || []).slice(0, 30),
    databases: (profile.databases || []).slice(0, 20),
    interests: (profile.interests || []).slice(0, 20),
    projects: (profile.projects || []).slice(0, 30),
    experience: truncate(profile.experience, 2000),
    careerGoals,
    weeklyStudyHours: clampedHours,
    learningPreferences: profile.learningPreferences || {
      learningStyle: 'Hands-on Projects',
      preferredResources: [],
      preferredLanguage: 'English',
    },
    targetTimeline: truncate(profile.targetTimeline, 60),
    onboardingCompleted: Boolean(profile.onboardingCompleted),
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        tx.update(ref, mutableFields);
      } else {
        tx.set(ref, {
          uid,
          userId: uid,
          ...mutableFields,
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userProfiles/${uid}`);
  }
}

export async function updateTargetCareer(
  userId: string,
  careerId: string,
  careerTitle: string
): Promise<void> {
  const existing = await getStudentProfile(userId);
  if (!existing) {
    const currentUser = auth.currentUser;
    await saveStudentProfile({
      uid: userId,
      userId,
      fullName: currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Student',
      country: 'India',
      education: 'Undergraduate Student',
      degree: '',
      branch: '',
      academicYear: '3rd Year',
      graduationYear: new Date().getFullYear() + 1,
      experienceLevel: 'Beginner',
      technicalSkills: [],
      programmingLanguages: [],
      frameworks: [],
      tools: [],
      databases: [],
      interests: [],
      projects: [],
      experience: '',
      careerGoals: {
        targetCareerId: careerId,
        targetCareerTitle: careerTitle,
        alternativeCareerIds: [],
        shortTermGoal: '',
        longTermGoal: '',
      },
      weeklyStudyHours: 10,
      learningPreferences: {
        learningStyle: 'Hands-on Projects',
        preferredResources: ['Official Documentation'],
        preferredLanguage: 'English',
      },
      targetTimeline: '16 weeks',
      onboardingCompleted: false,
    });
    return;
  }
  await saveStudentProfile({
    ...existing,
    careerGoals: {
      ...existing.careerGoals,
      targetCareerId: careerId,
      targetCareerTitle: careerTitle,
    },
  });
}

// ============================================================================
// GLOBAL CAREER KNOWLEDGE BASE (READ PUBLIC, SEED ADMIN-ONLY)
// ============================================================================

export async function fetchCareerCatalogFromFirestore(): Promise<{
  careers: CareerRole[];
  source: 'firestore' | 'embedded_verified';
}> {
  try {
    const snap = await getDocs(collection(db, 'careerRoles'));
    if (!snap.empty && snap.docs.length >= 20) {
      const roles = snap.docs
        .map((d) => d.data() as CareerRole)
        .sort((a, b) => a.title.localeCompare(b.title));
      return { careers: roles, source: 'firestore' };
    }
  } catch (err) {
    console.warn('Career catalog fallback to verified embedded catalog:', err);
  }
  return { careers: CAREER_CATALOG, source: 'embedded_verified' };
}

export async function seedCareerKnowledgeBaseToFirestore(): Promise<{
  careersCount: number;
  skillsCount: number;
  resourcesCount: number;
  projectsCount: number;
  sourcesCount: number;
}> {
  try {
    // Seed Career Roles in chunks safely (duplicate-proof using deterministic IDs)
    const careerBatch = writeBatch(db);
    for (const career of CAREER_CATALOG) {
      careerBatch.set(doc(db, 'careerRoles', career.careerId), career);
    }
    await careerBatch.commit();

    // Seed Data Sources
    const sourceBatch = writeBatch(db);
    for (const ds of CAREER_DATA_SOURCES) {
      sourceBatch.set(doc(db, 'dataSources', ds.sourceId), ds);
    }
    await sourceBatch.commit();

    // Seed Skills
    const uniqueSkills = getAllUniqueSkills();
    const skillBatch = writeBatch(db);
    for (const s of uniqueSkills.slice(0, 150)) {
      skillBatch.set(doc(db, 'skills', s.skillId), {
        skillId: s.skillId,
        name: s.name,
        category: s.category,
        description: s.description,
        estimatedLearningHours: s.estimatedLearningHours,
        sourceReferences: ['ESCO v1.2', 'O*NET 29.1'],
      });
    }
    await skillBatch.commit();

    // Seed Career-Skill Mappings & Resources & Projects
    const metaBatch = writeBatch(db);
    let resourcesCount = 0;
    const allProjects = getAllProjectTemplates();
    for (const career of CAREER_CATALOG) {
      for (const sk of career.essentialSkills.slice(0, 4)) {
        const mapId = `${career.careerId}__${sk.skillId}`.slice(0, 120);
        metaBatch.set(doc(db, 'careerSkills', mapId), {
          careerId: career.careerId,
          skillId: sk.skillId,
          importance: sk.importance,
          requiredProficiency: sk.requiredProficiency,
          skillType: sk.category,
        });
      }
      for (const res of career.learningResources) {
        resourcesCount++;
        metaBatch.set(doc(db, 'learningResources', res.resourceId), {
          ...res,
          careerId: career.careerId,
          source: 'CareerPilot Verified Docs',
        });
      }
    }
    for (const proj of allProjects) {
      metaBatch.set(doc(db, 'projects', proj.projectId), proj);
    }
    await metaBatch.commit();

    return {
      careersCount: CAREER_CATALOG.length,
      skillsCount: uniqueSkills.length,
      resourcesCount,
      projectsCount: allProjects.length,
      sourcesCount: CAREER_DATA_SOURCES.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'careerRoles');
  }
}

// ============================================================================
// SAVED CAREERS
// ============================================================================

export async function getSavedCareers(userId: string): Promise<SavedCareerRecord[]> {
  if (!isActiveAuthUser(userId)) return [];
  try {
    const q = query(collection(db, 'savedCareers'), where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SavedCareerRecord);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'savedCareers');
  }
}

export async function toggleSavedCareer(userId: string, careerId: string): Promise<boolean> {
  const savedId = `${userId}_${careerId}`.replace(/[^a-zA-Z0-9_-]/g, '');
  const ref = doc(db, 'savedCareers', savedId);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        tx.delete(ref);
        return false;
      }
      tx.set(ref, {
        savedId,
        userId,
        careerId,
        savedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
      return true;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `savedCareers/${savedId}`);
  }
}

// ============================================================================
// ASSESSMENTS
// ============================================================================

export async function getUserAssessments(userId: string): Promise<AssessmentRecord[]> {
  if (!isActiveAuthUser(userId)) return [];
  try {
    const q = query(collection(db, 'assessments'), where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AssessmentRecord)
      .sort((a, b) => getTimestampMs(b.completedAt) - getTimestampMs(a.completedAt));
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'assessments');
  }
}

export async function saveAssessmentRecord(
  record: Omit<AssessmentRecord, 'assessmentId' | 'completedAt' | 'createdAt'>
): Promise<AssessmentRecord> {
  const assessmentId = makeSafeId('asmt');
  const ref = doc(db, 'assessments', assessmentId);
  const payload = {
    assessmentId,
    userId: record.userId,
    careerId: record.careerId,
    careerTitle: truncate(record.careerTitle, 140),
    questions: record.questions.slice(0, 30),
    answers: record.answers.slice(0, 30),
    score: Math.min(100, Math.max(0, Number(record.score))),
    correctCount: Math.max(0, Math.round(record.correctCount)),
    totalQuestions: Math.max(1, Math.round(record.totalQuestions)),
    skillWiseResults: record.skillWiseResults.slice(0, 30),
    strengths: (record.strengths || []).slice(0, 20),
    weaknesses: (record.weaknesses || []).slice(0, 20),
    aiFeedback: truncate(record.aiFeedback, 3000),
    completedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return { ...payload, completedAt: new Date().toISOString(), createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `assessments/${assessmentId}`);
  }
}

// ============================================================================
// ROADMAPS & PROGRESS RECORDS
// ============================================================================

export async function getUserRoadmaps(userId: string): Promise<RoadmapRecord[]> {
  if (!isActiveAuthUser(userId)) return [];
  try {
    const [primarySnap, legacySnap] = await Promise.all([
      getDocs(query(collection(db, 'learningRoadmaps'), where('uid', '==', userId))),
      getDocs(query(collection(db, 'roadmaps'), where('userId', '==', userId))).catch(() => null),
    ]);

    const merged = new Map<string, RoadmapRecord>();
    for (const d of primarySnap.docs) {
      const rec = d.data() as RoadmapRecord;
      merged.set(rec.roadmapId || d.id, {
        ...rec,
        tasks: rec.tasks || rec.weeklyTasks || [],
        durationWeeks: rec.durationWeeks || rec.totalWeeks || 12,
      });
    }
    if (legacySnap) {
      for (const d of legacySnap.docs) {
        const rec = d.data() as RoadmapRecord;
        const id = rec.roadmapId || d.id;
        if (!merged.has(id)) {
          merged.set(id, rec);
        }
      }
    }

    return Array.from(merged.values()).sort(
      (a, b) => getTimestampMs(b.generatedAt || b.createdAt) - getTimestampMs(a.generatedAt || a.createdAt)
    );
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'learningRoadmaps');
  }
}

export async function createRoadmapRecord(
  userId: string,
  data: Omit<RoadmapRecord, 'roadmapId' | 'userId' | 'generatedAt' | 'createdAt' | 'updatedAt' | 'version' | 'status'>
): Promise<RoadmapRecord> {
  const existing = await getUserRoadmaps(userId);
  const safeCareerId =
    data.careerId.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) ||
    'career';

  // Version per career and NEVER archive or overwrite roadmaps belonging to other careers!
  const sameCareerRoadmaps = existing.filter((r) => r.careerId === safeCareerId);
  const nextVersion =
    sameCareerRoadmaps.length > 0
      ? Math.max(...sameCareerRoadmaps.map((r) => r.version || 1)) + 1
      : 1;

  const roadmapId = makeSafeId(`rmap_${safeCareerId.slice(0, 18)}`);
  const ref = doc(db, 'learningRoadmaps', roadmapId);
  const totalWeeks = Math.min(104, Math.max(1, Math.round(data.durationWeeks || data.totalWeeks || 12)));
  const boundedTasks = (data.tasks || data.weeklyTasks || []).slice(0, 120);
  const boundedMilestones = data.milestones.slice(0, 40);

  const uniqueResources = Array.from(
    new Map(
      [
        ...(data.resources || []),
        ...boundedTasks.flatMap((t) => t.resources || []),
      ].map((r) => [r.url, r])
    ).values()
  ).slice(0, 40);

  const derivedProjects = (
    data.projects && data.projects.length > 0
      ? data.projects
      : [
          ...(data.finalProject?.title ? [data.finalProject.title] : []),
          ...boundedTasks.filter((t) => t.taskType === 'project').map((t) => t.title),
        ]
  ).slice(0, 20);

  const careerTitle = truncate(data.careerTitle || data.targetCareer || 'Target Career', 140);
  const roadmapTitle = truncate(
    data.roadmapTitle || `${careerTitle} — ${totalWeeks}-Week Personalized Roadmap`,
    180
  );

  const payload = {
    roadmapId,
    uid: userId,
    userId,
    careerId: safeCareerId,
    careerTitle,
    ...(data.careerOfficialTitle
      ? { careerOfficialTitle: truncate(data.careerOfficialTitle, 160) }
      : {}),
    ...(data.careerSource ? { careerSource: truncate(data.careerSource, 200) } : {}),
    ...(data.careerUri ? { careerUri: truncate(data.careerUri, 400) } : {}),
    ...(data.careerDescription
      ? { careerDescription: truncate(data.careerDescription, 2500) }
      : {}),
    targetCareer: careerTitle,
    roadmapTitle,
    totalWeeks,
    durationWeeks: totalWeeks,
    weeklyStudyHours: Math.min(80, Math.max(1, Number(data.weeklyStudyHours) || 10)),
    overview: truncate(data.overview, 2000),
    aiReasoning: truncate(data.aiReasoning, 2000),
    weeklyTasks: boundedTasks,
    tasks: boundedTasks,
    resources: uniqueResources,
    projects: derivedProjects,
    ...(data.finalProject ? { finalProject: data.finalProject } : {}),
    milestones: boundedMilestones,
    status: 'active' as const,
    version: nextVersion,
    generatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return {
      ...payload,
      generatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `learningRoadmaps/${roadmapId}`);
  }
}

export async function updateRoadmapRecord(
  roadmapId: string,
  updates: Partial<Pick<RoadmapRecord, 'tasks' | 'milestones' | 'status' | 'weeklyStudyHours' | 'durationWeeks' | 'overview'>>
): Promise<void> {
  const primaryRef = doc(db, 'learningRoadmaps', roadmapId);
  try {
    const primarySnap = await getDoc(primaryRef);
    if (primarySnap.exists()) {
      await updateDoc(primaryRef, {
        ...updates,
        ...(updates.tasks ? { weeklyTasks: updates.tasks } : {}),
        ...(updates.durationWeeks ? { totalWeeks: updates.durationWeeks } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'roadmaps', roadmapId), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `learningRoadmaps/${roadmapId}`);
  }
}

export async function deleteRoadmapRecord(userId: string, roadmapId: string): Promise<void> {
  try {
    const primaryRef = doc(db, 'learningRoadmaps', roadmapId);
    const primarySnap = await getDoc(primaryRef);
    if (primarySnap.exists()) {
      await deleteDoc(primaryRef);
    } else {
      const legacyRef = doc(db, 'roadmaps', roadmapId);
      const legacySnap = await getDoc(legacyRef);
      if (legacySnap.exists()) {
        await deleteDoc(legacyRef);
      }
    }

    // Remove progressRecords belonging exclusively to this deleted roadmap
    const progressSnap = await getDocs(
      query(collection(db, 'progressRecords'), where('userId', '==', userId))
    );
    for (const d of progressSnap.docs) {
      const rec = d.data() as ProgressRecord;
      if (rec.roadmapId === roadmapId) {
        await deleteDoc(d.ref);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `learningRoadmaps/${roadmapId}`);
  }
}

export async function getUserProgressSummary(uid: string): Promise<UserProgressSummary | null> {
  if (!isActiveAuthUser(uid)) return null;
  const ref = doc(db, 'progress', uid);
  try {
    const snap = await getDoc(ref);
    return snap.exists() ? (snap.data() as UserProgressSummary) : null;
  } catch (error) {
    if (!auth.currentUser) return null;
    handleFirestoreError(error, OperationType.GET, `progress/${uid}`);
  }
}

export async function syncUserProgressSummary(
  uid: string,
  summary: Omit<UserProgressSummary, 'uid' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const ref = doc(db, 'progress', uid);
  const mutableFields = {
    completedTasks: Array.from(new Set(summary.completedTasks.filter(Boolean))).slice(0, 300),
    completedProjects: Array.from(new Set(summary.completedProjects.filter(Boolean))).slice(0, 100),
    completedMilestones: Array.from(new Set(summary.completedMilestones.filter(Boolean))).slice(0, 100),
    learningHours: Math.max(0, Math.min(5000, Math.round((Number(summary.learningHours) || 0) * 10) / 10)),
    completionPercentage: Math.max(0, Math.min(100, Math.round(Number(summary.completionPercentage) || 0))),
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        tx.update(ref, mutableFields);
      } else {
        tx.set(ref, {
          uid,
          ...mutableFields,
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `progress/${uid}`);
  }
}

export async function getUserProgressRecords(userId: string): Promise<ProgressRecord[]> {
  if (!isActiveAuthUser(userId)) return [];
  try {
    const q = query(collection(db, 'progressRecords'), where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ProgressRecord);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'progressRecords');
  }
}

export async function upsertProgressRecord(input: {
  userId: string;
  roadmapId: string;
  taskId: string;
  completionStatus: 'not_started' | 'in_progress' | 'completed';
  learningHours: number;
  notes?: string;
}): Promise<void> {
  const safeTaskId = input.taskId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'task';
  const recordId = `${input.roadmapId}_${safeTaskId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  const ref = doc(db, 'progressRecords', recordId);
  const completedAt =
    input.completionStatus === 'completed' ? new Date().toISOString() : '';
  const learningHours = Math.max(0, Math.min(500, Number(input.learningHours) || 0));
  const notes = truncate(input.notes, 2000);

  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        tx.update(ref, {
          completionStatus: input.completionStatus,
          learningHours,
          notes,
          completedAt,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          recordId,
          userId: input.userId,
          roadmapId: input.roadmapId,
          taskId: safeTaskId,
          completionStatus: input.completionStatus,
          learningHours,
          notes,
          completedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `progressRecords/${recordId}`);
  }
}

// ============================================================================
// USER PROJECTS
// ============================================================================

export async function getUserProjects(userId: string): Promise<UserProjectRecord[]> {
  if (!isActiveAuthUser(userId)) return [];
  try {
    const q = query(collection(db, 'userProjects'), where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProjectRecord);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'userProjects');
  }
}

export async function upsertUserProject(input: {
  userId: string;
  projectId: string;
  careerId?: string;
  title: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  status: 'not_started' | 'in_progress' | 'completed';
  githubUrl?: string;
  notes?: string;
}): Promise<void> {
  const safeProjId = input.projectId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const userProjectId = `${input.userId.slice(0, 24)}_${safeProjId}`.replace(/[^a-zA-Z0-9_-]/g, '');
  const ref = doc(db, 'userProjects', userProjectId);
  const nowIso = new Date().toISOString();
  const startedAt =
    input.status === 'in_progress' || input.status === 'completed' ? nowIso : '';
  const completedAt = input.status === 'completed' ? nowIso : '';

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        const prev = snap.data() as UserProjectRecord;
        tx.update(ref, {
          status: input.status,
          githubUrl: truncate(input.githubUrl, 400),
          notes: truncate(input.notes, 2000),
          startedAt: prev.startedAt || startedAt,
          completedAt: input.status === 'completed' ? prev.completedAt || nowIso : '',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          userProjectId,
          userId: input.userId,
          projectId: safeProjId,
          careerId: truncate(input.careerId, 128),
          title: truncate(input.title, 160),
          difficulty: input.difficulty,
          status: input.status,
          githubUrl: truncate(input.githubUrl, 400),
          notes: truncate(input.notes, 2000),
          startedAt,
          completedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userProjects/${userProjectId}`);
  }
}

export async function deleteUserProject(userId: string, projectId: string): Promise<void> {
  const safeProjId = projectId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const userProjectId = `${userId.slice(0, 24)}_${safeProjId}`.replace(/[^a-zA-Z0-9_-]/g, '');
  try {
    await deleteDoc(doc(db, 'userProjects', userProjectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `userProjects/${userProjectId}`);
  }
}

// ============================================================================
// DEDICATED SKILL GAP ANALYSES COLLECTION (skillGapAnalyses)
// ============================================================================

export async function getUserSkillGapAnalyses(userId: string): Promise<SkillGapAnalysisRecord[]> {
  if (!isActiveAuthUser(userId)) return [];
  try {
    const q = query(collection(db, 'skillGapAnalyses'), where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as SkillGapAnalysisRecord)
      .sort((a, b) => getTimestampMs(b.updatedAt) - getTimestampMs(a.updatedAt));
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'skillGapAnalyses');
  }
}

export async function getSkillGapAnalysisForCareer(
  userId: string,
  careerId: string
): Promise<SkillGapAnalysisRecord | null> {
  if (!isActiveAuthUser(userId)) return null;
  const analysisId = `${userId.slice(0, 28)}_${careerId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  const ref = doc(db, 'skillGapAnalyses', analysisId);
  try {
    const snap = await getDoc(ref);
    return snap.exists() ? (snap.data() as SkillGapAnalysisRecord) : null;
  } catch (error) {
    if (!auth.currentUser) return null;
    handleFirestoreError(error, OperationType.GET, `skillGapAnalyses/${analysisId}`);
  }
}

export async function saveSkillGapAnalysisRecord(input: {
  userId: string;
  careerId: string;
  careerTitle: string;
  careerOfficialTitle?: string;
  careerSource?: string;
  careerUri?: string;
  coverageScore: number;
  acquiredCount: number;
  partialCount: number;
  missingCount: number;
  remainingHours: number;
  items: SkillGapAnalysisRecord['items'];
  aiExplanation?: Record<string, unknown>;
}): Promise<SkillGapAnalysisRecord> {
  const safeCareerId =
    input.careerId.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'career';
  const analysisId = `${input.userId.slice(0, 28)}_${safeCareerId}`
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 120);
  const ref = doc(db, 'skillGapAnalyses', analysisId);

  const boundedItems = input.items.slice(0, 60);
  const existingSkills = boundedItems
    .filter((i) => i.currentProficiency !== 'None')
    .map((i) => `${i.skillName} (${i.currentProficiency})`)
    .slice(0, 60);
  const requiredSkills = boundedItems
    .map((i) => `${i.skillName} (${i.requiredProficiency})`)
    .slice(0, 60);
  const acquiredSkills = boundedItems
    .filter((i) => i.gapStatus === 'Already Acquired')
    .map((i) => i.skillName)
    .slice(0, 60);
  const partialSkills = boundedItems
    .filter((i) => i.gapStatus === 'Needs Improvement')
    .map((i) => i.skillName)
    .slice(0, 60);
  const missingSkills = boundedItems
    .filter((i) => i.gapStatus === 'Not Yet Learned')
    .map((i) => i.skillName)
    .slice(0, 60);
  const recommendations = boundedItems
    .filter((i) => i.gapStatus !== 'Already Acquired')
    .map((i) => `${i.skillName}: ${i.actionableNextStep}`)
    .slice(0, 60);

  const careerTitle = truncate(input.careerTitle, 140);
  const sanitized = {
    uid: input.userId,
    careerId: safeCareerId,
    careerTitle,
    ...(input.careerOfficialTitle
      ? { careerOfficialTitle: truncate(input.careerOfficialTitle, 160) }
      : {}),
    ...(input.careerSource ? { careerSource: truncate(input.careerSource, 200) } : {}),
    ...(input.careerUri ? { careerUri: truncate(input.careerUri, 400) } : {}),
    targetCareer: careerTitle,
    coverageScore: Math.min(100, Math.max(0, Number(input.coverageScore) || 0)),
    acquiredCount: Math.max(0, Math.round(input.acquiredCount)),
    partialCount: Math.max(0, Math.round(input.partialCount)),
    missingCount: Math.max(0, Math.round(input.missingCount)),
    remainingHours: Math.max(0, Math.min(5000, Number(input.remainingHours) || 0)),
    existingSkills,
    requiredSkills,
    acquiredSkills,
    missingSkills,
    partialSkills,
    recommendations,
    items: boundedItems,
    ...(input.aiExplanation ? { aiExplanation: input.aiExplanation } : {}),
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        tx.update(ref, sanitized);
      } else {
        tx.set(ref, {
          analysisId,
          userId: input.userId,
          ...sanitized,
          createdAt: serverTimestamp(),
        });
      }
    });

    return {
      analysisId,
      uid: input.userId,
      userId: input.userId,
      careerId: sanitized.careerId,
      careerTitle: sanitized.careerTitle,
      careerOfficialTitle: sanitized.careerOfficialTitle,
      careerSource: sanitized.careerSource,
      careerUri: sanitized.careerUri,
      targetCareer: sanitized.targetCareer,
      coverageScore: sanitized.coverageScore,
      acquiredCount: sanitized.acquiredCount,
      partialCount: sanitized.partialCount,
      missingCount: sanitized.missingCount,
      remainingHours: sanitized.remainingHours,
      existingSkills,
      requiredSkills,
      acquiredSkills,
      missingSkills,
      partialSkills,
      recommendations,
      items: sanitized.items,
      aiExplanation: input.aiExplanation,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `skillGapAnalyses/${analysisId}`);
  }
}

export async function deleteSkillGapAnalysis(analysisId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'skillGapAnalyses', analysisId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `skillGapAnalyses/${analysisId}`);
  }
}

// ============================================================================
// PERSISTED AI RECOMMENDATIONS & SKILL GAP ANALYSES
// ============================================================================

export type PersistedAiRecommendationType =
  | 'career_recommendations'
  | 'skill_gap_analysis'
  | 'project_recommendations'
  | 'interview_prep';

export async function getLatestAiRecommendation<T = Record<string, unknown>>(
  userId: string,
  type: PersistedAiRecommendationType,
  careerId?: string
): Promise<T | null> {
  if (!isActiveAuthUser(userId)) return null;
  const recId = careerId
    ? `${userId.slice(0, 28)}_${type}_${careerId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120)
    : `${userId.slice(0, 28)}_${type}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  const ref = doc(db, 'aiRecommendations', recId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return (snap.data() as { payload: T }).payload;
  } catch (error) {
    if (!auth.currentUser) return null;
    handleFirestoreError(error, OperationType.GET, `aiRecommendations/${recId}`);
  }
}

export async function saveAiRecommendation(
  userId: string,
  type: PersistedAiRecommendationType,
  payload: Record<string, unknown>,
  careerId?: string
): Promise<void> {
  const recId = careerId
    ? `${userId.slice(0, 28)}_${type}_${careerId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120)
    : `${userId.slice(0, 28)}_${type}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  const ref = doc(db, 'aiRecommendations', recId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        tx.update(ref, {
          payload,
          ...(careerId ? { careerId } : {}),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          recId,
          userId,
          type,
          ...(careerId ? { careerId } : {}),
          payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `aiRecommendations/${recId}`);
  }
}

// ============================================================================
// AI MENTOR CONVERSATIONS
// ============================================================================

export async function getUserConversations(userId: string): Promise<AiConversationRecord[]> {
  if (!isActiveAuthUser(userId)) return [];
  try {
    const q = query(collection(db, 'aiConversations'), where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AiConversationRecord)
      .sort((a, b) => getTimestampMs(b.updatedAt) - getTimestampMs(a.updatedAt));
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'aiConversations');
  }
}

export async function saveConversation(
  userId: string,
  conversationId: string | null,
  title: string,
  messages: AiConversationRecord['messages']
): Promise<string> {
  const id = conversationId || makeSafeId('conv');
  const ref = doc(db, 'aiConversations', id);
  try {
    const bounded = messages.slice(-100);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        tx.update(ref, {
          title: truncate(title, 140),
          messages: bounded,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          conversationId: id,
          userId,
          title: truncate(title, 140),
          messages: bounded,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `aiConversations/${id}`);
  }
}

export async function deleteConversation(conversationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'aiConversations', conversationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `aiConversations/${conversationId}`);
  }
}

// ============================================================================
// JOB APPLICATION TRACKER (jobApplications)
// ============================================================================

export async function getUserJobApplications(userId: string): Promise<JobApplicationRecord[]> {
  if (!isActiveAuthUser(userId)) return [];
  try {
    const q = query(collection(db, 'jobApplications'), where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as JobApplicationRecord)
      .sort((a, b) => getTimestampMs(b.updatedAt || b.createdAt) - getTimestampMs(a.updatedAt || a.createdAt));
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'jobApplications');
  }
}

export async function createJobApplication(input: {
  userId: string;
  company: string;
  roleTitle: string;
  status: JobApplicationStatus;
  location?: string;
  workMode?: JobWorkMode;
  jobUrl?: string;
  salaryRange?: string;
  appliedDate?: string;
  nextStep?: string;
  notes?: string;
  careerId?: string;
}): Promise<JobApplicationRecord> {
  const applicationId = makeSafeId('jobapp');
  const ref = doc(db, 'jobApplications', applicationId);
  const payload = {
    applicationId,
    userId: input.userId,
    company: truncate(input.company.trim(), 120),
    roleTitle: truncate(input.roleTitle.trim(), 140),
    status: input.status,
    location: truncate(input.location?.trim(), 120),
    workMode: input.workMode || ('Remote' as JobWorkMode),
    jobUrl: truncate(input.jobUrl?.trim(), 500),
    salaryRange: truncate(input.salaryRange?.trim(), 80),
    appliedDate: truncate(input.appliedDate?.trim(), 40),
    nextStep: truncate(input.nextStep?.trim(), 200),
    notes: truncate(input.notes?.trim(), 2000),
    careerId: truncate(input.careerId?.trim(), 128),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `jobApplications/${applicationId}`);
  }
}

export async function updateJobApplication(
  applicationId: string,
  updates: Partial<{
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
    careerId: string;
  }>
): Promise<void> {
  const ref = doc(db, 'jobApplications', applicationId);
  const sanitized: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.company !== undefined) sanitized.company = truncate(updates.company.trim(), 120);
  if (updates.roleTitle !== undefined) sanitized.roleTitle = truncate(updates.roleTitle.trim(), 140);
  if (updates.status !== undefined) sanitized.status = updates.status;
  if (updates.location !== undefined) sanitized.location = truncate(updates.location.trim(), 120);
  if (updates.workMode !== undefined) sanitized.workMode = updates.workMode;
  if (updates.jobUrl !== undefined) sanitized.jobUrl = truncate(updates.jobUrl.trim(), 500);
  if (updates.salaryRange !== undefined) sanitized.salaryRange = truncate(updates.salaryRange.trim(), 80);
  if (updates.appliedDate !== undefined) sanitized.appliedDate = truncate(updates.appliedDate.trim(), 40);
  if (updates.nextStep !== undefined) sanitized.nextStep = truncate(updates.nextStep.trim(), 200);
  if (updates.notes !== undefined) sanitized.notes = truncate(updates.notes.trim(), 2000);
  if (updates.careerId !== undefined) sanitized.careerId = truncate(updates.careerId.trim(), 128);

  try {
    await updateDoc(ref, sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `jobApplications/${applicationId}`);
  }
}

export async function deleteJobApplication(applicationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'jobApplications', applicationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `jobApplications/${applicationId}`);
  }
}

export async function deleteUserAccountData(userId: string): Promise<void> {
  try {
    const singleDocs = [
      doc(db, 'users', userId),
      doc(db, 'userProfiles', userId),
      doc(db, 'studentProfiles', userId),
      doc(db, 'progress', userId),
    ];
    for (const ref of singleDocs) {
      try {
        await deleteDoc(ref);
      } catch {
        // Ignore missing doc
      }
    }

    const uidScopedCollections = ['learningRoadmaps'];
    for (const colName of uidScopedCollections) {
      const snap = await getDocs(query(collection(db, colName), where('uid', '==', userId)));
      for (const d of snap.docs) {
        await deleteDoc(d.ref);
      }
    }

    const userOwnedCollections = [
      'assessments',
      'roadmaps',
      'progressRecords',
      'userProjects',
      'savedCareers',
      'skillGapAnalyses',
      'aiRecommendations',
      'aiConversations',
      'jobApplications',
    ];

    for (const colName of userOwnedCollections) {
      const snap = await getDocs(query(collection(db, colName), where('userId', '==', userId)));
      for (const d of snap.docs) {
        await deleteDoc(d.ref);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userId}`);
  }
}

export function getTimestampMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return Number((ts as { seconds: number }).seconds) * 1000;
  }
  return 0;
}
