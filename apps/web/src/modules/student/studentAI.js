// Data hooks for the student AI pages (Phase 7). Live: the API's AI endpoints. Keys include the profile version,
// so anything the student changes (a rewrite applied, a skill added) refetches the analysis, matches and picks.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, isLive } from '../../api';
import { useApp } from '../../store/AppStore';

export const studentAILive = () => isLive('student-ai');
const opts = { retry: false, staleTime: 30_000 };

export function useAnalysis(resumeId) {
  const { me } = useApp();
  return useQuery({ queryKey: ['resume-analysis', resumeId || 'default', me?.profileVersion], queryFn: () => api.studentAI.analysis(resumeId), enabled: studentAILive() && !!me, ...opts });
}
export function useAnalysisHistory() {
  const { me } = useApp();
  return useQuery({ queryKey: ['resume-analysis-history', me?.profileVersion], queryFn: () => api.studentAI.history(), enabled: studentAILive(), ...opts });
}
export function useRecommendations(limit = 20) {
  const { me } = useApp();
  return useQuery({ queryKey: ['recommendations', limit, me?.profileVersion], queryFn: () => api.studentAI.recommendations(limit), enabled: studentAILive() && !!me, ...opts });
}
export function useCareer(whatIf = []) {
  const { me } = useApp();
  return useQuery({ queryKey: ['career', whatIf.join(','), me?.profileVersion], queryFn: () => api.studentAI.career(whatIf), enabled: studentAILive() && !!me, placeholderData: (prev) => prev, ...opts });
}
export function useDashboard() {
  const { me } = useApp();
  return useQuery({ queryKey: ['student-dashboard', me?.profileVersion], queryFn: () => api.studentAI.dashboard(), enabled: studentAILive() && !!me, ...opts });
}

// After the profile changed on the server: refresh everything derived from it.
export function useRefreshStudentAI() {
  const qc = useQueryClient();
  return () => ['resume-analysis', 'resume-analysis-history', 'recommendations', 'career', 'student-dashboard', 'rewrites'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
}

// Thumbs up / down on a recommended job; the list refetches without the hidden job.
export function useRecoFeedback() {
  const qc = useQueryClient();
  const { toast } = useApp();
  return async (jobId, value) => {
    try {
      await api.studentAI.feedback(jobId, value);
      qc.invalidateQueries({ queryKey: ['recommendations'] });
      qc.invalidateQueries({ queryKey: ['student-dashboard'] });
      toast(value === 'down' ? 'Got it: we’ll show fewer jobs like this' : value === 'up' ? 'Thanks: we’ll show more jobs like this' : 'Feedback removed');
    } catch (e) { toast(e.message, 'bad'); }
  };
}
