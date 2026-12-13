// Interviews and messages (Phase 8). Live: from the API (react-query); prototype: the store's demo data.
// The live interview shape matches the demo one (date, time, interviewers, scorecards…) plus jobTitle, company,
// candidateName and rescheduleRequest, so pages work with either.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, isLive } from '../api';
import { useApp } from '../store/AppStore';

export const hiringLive = () => isLive('hiring');

export function useInterviews() {
  const { interviews, user } = useApp();
  const live = hiringLive();
  const q = useQuery({ queryKey: ['interviews'], queryFn: () => api.hiring.interviews(), enabled: live && !!user, staleTime: 15_000 });
  return live ? { interviews: q.data?.interviews || [], loading: q.isLoading, error: q.error, refetch: q.refetch } : { interviews, loading: false };
}

export function useRefreshInterviews() {
  const qc = useQueryClient();
  return () => { qc.invalidateQueries({ queryKey: ['interviews'] }); qc.invalidateQueries({ queryKey: ['recruiter-dashboard'] }); };
}

export function useUnreadMessages() {
  const { user } = useApp();
  const q = useQuery({ queryKey: ['unread-messages'], queryFn: () => api.hiring.unread(), enabled: hiringLive() && !!user, refetchInterval: 60_000 });
  return q.data?.unread || 0;
}

// Downloads an interview's .ics file (signed-in request, then a local blob link).
export async function downloadIcs(id) {
  const res = await api.hiring.ics(id);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: `interview-${id}.ics` });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
