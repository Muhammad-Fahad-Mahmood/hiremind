// Interviews and messages (Phase 8), from the API through react-query.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { useApp } from '../store/AppStore';

export function useInterviews() {
  const { user } = useApp();
  const q = useQuery({ queryKey: ['interviews'], queryFn: () => api.hiring.interviews(), enabled: !!user, staleTime: 15_000 });
  return { interviews: q.data?.interviews || [], loading: q.isLoading, error: q.error, refetch: q.refetch };
}

export function useRefreshInterviews() {
  const qc = useQueryClient();
  return () => { qc.invalidateQueries({ queryKey: ['interviews'] }); qc.invalidateQueries({ queryKey: ['recruiter-dashboard'] }); };
}

export function useUnreadMessages() {
  const { user } = useApp();
  const q = useQuery({ queryKey: ['unread-messages'], queryFn: () => api.hiring.unread(), enabled: !!user, refetchInterval: 60_000 });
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
