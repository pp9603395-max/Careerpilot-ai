import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { auth, formatFirestoreErrorMessage } from '../firebase/firebase';
import {
  fetchCareerCatalogFromFirestore,
  getSavedCareers,
  getUserAssessments,
  getUserJobApplications,
  getUserProgressRecords,
  getUserProgressSummary,
  getUserProjects,
  getUserRoadmaps,
  getUserSkillGapAnalyses,
} from '../firebase/firestore';
import { CAREER_CATALOG, getCareerById } from '../data/careerCatalog';
import {
  computeActivityAndBadges,
  computeCareerReadiness,
  computeSkillGap,
} from '../utils/careerAnalytics';

export function useCareerCatalog() {
  return useQuery({
    queryKey: ['career-catalog'],
    queryFn: fetchCareerCatalogFromFirestore,
    staleTime: 1000 * 60 * 15,
    initialData: { careers: CAREER_CATALOG, source: 'embedded_verified' as const },
  });
}

export function useStudentWorkspace() {
  const { user, studentProfile, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const uid = user?.uid;
  const isAuthReady = Boolean(uid && !authLoading && auth.currentUser?.uid === uid);

  const catalogQuery = useCareerCatalog();
  const careers = catalogQuery.data?.careers || CAREER_CATALOG;

  const savedCareersQuery = useQuery({
    queryKey: ['savedCareers', uid],
    queryFn: () => (uid && auth.currentUser?.uid === uid ? getSavedCareers(uid) : Promise.resolve([])),
    enabled: isAuthReady,
    retry: false,
    staleTime: 1000 * 60 * 5,
  });

  const assessmentsQuery = useQuery({
    queryKey: ['assessments', uid],
    queryFn: () => (uid && auth.currentUser?.uid === uid ? getUserAssessments(uid) : Promise.resolve([])),
    enabled: isAuthReady,
    retry: false,
    staleTime: 1000 * 60 * 2,
  });

  const roadmapsQuery = useQuery({
    queryKey: ['roadmaps', uid],
    queryFn: () => (uid && auth.currentUser?.uid === uid ? getUserRoadmaps(uid) : Promise.resolve([])),
    enabled: isAuthReady,
    retry: false,
    staleTime: 1000 * 60 * 2,
  });

  const progressQuery = useQuery({
    queryKey: ['progressRecords', uid],
    queryFn: () => (uid && auth.currentUser?.uid === uid ? getUserProgressRecords(uid) : Promise.resolve([])),
    enabled: isAuthReady,
    retry: false,
    staleTime: 1000 * 60 * 2,
  });

  const progressSummaryQuery = useQuery({
    queryKey: ['progressSummary', uid],
    queryFn: () => (uid && auth.currentUser?.uid === uid ? getUserProgressSummary(uid) : Promise.resolve(null)),
    enabled: isAuthReady,
    retry: false,
    staleTime: 1000 * 60 * 2,
  });

  const userProjectsQuery = useQuery({
    queryKey: ['userProjects', uid],
    queryFn: () => (uid && auth.currentUser?.uid === uid ? getUserProjects(uid) : Promise.resolve([])),
    enabled: isAuthReady,
    retry: false,
    staleTime: 1000 * 60 * 2,
  });

  const skillGapAnalysesQuery = useQuery({
    queryKey: ['skillGapAnalyses', uid],
    queryFn: () => (uid && auth.currentUser?.uid === uid ? getUserSkillGapAnalyses(uid) : Promise.resolve([])),
    enabled: isAuthReady,
    retry: false,
    staleTime: 1000 * 60 * 2,
  });

  const jobApplicationsQuery = useQuery({
    queryKey: ['jobApplications', uid],
    queryFn: () => (uid && auth.currentUser?.uid === uid ? getUserJobApplications(uid) : Promise.resolve([])),
    enabled: isAuthReady,
    retry: false,
    staleTime: 1000 * 60 * 2,
  });

  const savedCareers = savedCareersQuery.data || [];
  const assessments = assessmentsQuery.data || [];
  const roadmaps = roadmapsQuery.data || [];
  const progressRecords = progressQuery.data || [];
  const progressSummary = progressSummaryQuery.data || null;
  const userProjects = userProjectsQuery.data || [];
  const skillGapAnalyses = skillGapAnalysesQuery.data || [];
  const jobApplications = jobApplicationsQuery.data || [];

  const firstQueryError =
    isAuthReady
      ? roadmapsQuery.error ||
        progressQuery.error ||
        progressSummaryQuery.error ||
        skillGapAnalysesQuery.error ||
        userProjectsQuery.error ||
        assessmentsQuery.error ||
        savedCareersQuery.error ||
        jobApplicationsQuery.error ||
        null
      : null;

  const workspaceError = firstQueryError
    ? formatFirestoreErrorMessage(firstQueryError)
    : null;

  const targetCareerId =
    studentProfile?.careerGoals?.targetCareerId || 'full-stack-developer';
  const targetCareerTitle =
    studentProfile?.careerGoals?.targetCareerTitle ||
    careers.find((c) => c.careerId === targetCareerId)?.title ||
    getCareerById(targetCareerId)?.title ||
    'Full Stack Developer';

  const catalogMatch =
    careers.find((c) => c.careerId === targetCareerId) ||
    getCareerById(targetCareerId);

  const targetCareer = catalogMatch || {
    ...careers[0],
    careerId: targetCareerId,
    title: targetCareerTitle,
    shortDescription: `Dynamic ESCO/O*NET career track for ${targetCareerTitle}.`,
    description: `Dynamic career profile for ${targetCareerTitle} powered by live ESCO/O*NET competencies.`,
    essentialSkills: [],
    optionalSkills: [],
    learningResources: [],
    projectRecommendations: [],
  };

  const savedTargetGapAnalysis =
    skillGapAnalyses.find((a) => a.careerId === targetCareer.careerId) || null;

  const skillGapSummary =
    savedTargetGapAnalysis && savedTargetGapAnalysis.items.length > 0
      ? {
          items: savedTargetGapAnalysis.items,
          coverageScore: savedTargetGapAnalysis.coverageScore,
          acquiredCount: savedTargetGapAnalysis.acquiredCount,
          needsImprovementCount: savedTargetGapAnalysis.partialCount,
          missingCount: savedTargetGapAnalysis.missingCount,
          remainingHours: savedTargetGapAnalysis.remainingHours,
          personalizedWeeks: Math.max(
            2,
            Math.ceil(
              savedTargetGapAnalysis.remainingHours /
                Math.max(4, studentProfile?.weeklyStudyHours || 10)
            )
          ),
        }
      : computeSkillGap(studentProfile, targetCareer, assessments, userProjects);

  const readiness = computeCareerReadiness(
    studentProfile,
    targetCareer,
    assessments,
    roadmaps,
    progressRecords,
    userProjects,
    skillGapSummary
  );

  const activity = computeActivityAndBadges(
    studentProfile,
    assessments,
    roadmaps,
    progressRecords,
    userProjects
  );

  // Strictly scope activeRoadmap to the target career so switching target careers never displays another career's roadmap as active
  const activeRoadmap =
    roadmaps.find((r) => r.careerId === targetCareer.careerId && r.status === 'active') ||
    roadmaps.find((r) => r.careerId === targetCareer.careerId) ||
    null;

  const invalidateWorkspace = async () => {
    if (!uid || auth.currentUser?.uid !== uid) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['savedCareers', uid] }),
      queryClient.invalidateQueries({ queryKey: ['assessments', uid] }),
      queryClient.invalidateQueries({ queryKey: ['roadmaps', uid] }),
      queryClient.invalidateQueries({ queryKey: ['progressRecords', uid] }),
      queryClient.invalidateQueries({ queryKey: ['progressSummary', uid] }),
      queryClient.invalidateQueries({ queryKey: ['userProjects', uid] }),
      queryClient.invalidateQueries({ queryKey: ['skillGapAnalyses', uid] }),
      queryClient.invalidateQueries({ queryKey: ['jobApplications', uid] }),
    ]);
  };

  return {
    careers,
    catalogSource: catalogQuery.data?.source || 'embedded_verified',
    targetCareer,
    savedCareers,
    assessments,
    roadmaps,
    activeRoadmap,
    progressRecords,
    progressSummary,
    userProjects,
    skillGapAnalyses,
    jobApplications,
    savedTargetGapAnalysis,
    skillGapSummary,
    readiness,
    activity,
    workspaceError,
    isLoading:
      savedCareersQuery.isLoading ||
      assessmentsQuery.isLoading ||
      roadmapsQuery.isLoading ||
      progressQuery.isLoading ||
      progressSummaryQuery.isLoading ||
      userProjectsQuery.isLoading ||
      skillGapAnalysesQuery.isLoading ||
      jobApplicationsQuery.isLoading,
    invalidateWorkspace,
  };
}
