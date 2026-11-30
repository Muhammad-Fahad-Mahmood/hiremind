// One in-memory store shared by all three panels, so an action in one panel shows up in the others
// (e.g. a student applies → the recruiter sees a new ranked applicant → admin counts update).
// In the real app each slice maps to an API module; components only call these actions.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { CURRENT_STUDENT_ID } from '../data/candidates';
import { api, isLive } from '../api';
import { TODAY } from '../lib/format';

const Ctx = createContext(null);
let seq = 100;
const uid = (p) => `${p}-${++seq}`;

export function AppProvider({ children, user }) {
  const [candidates, setCandidates] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [applications, setApplications] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [notes, setNotes] = useState({});
  const [notifications, setNotifications] = useState({ student: [], recruiter: [], admin: [] });
  const [threads, setThreads] = useState([]);
  const [savedJobIds, setSaved] = useState(['job-208', 'job-206', 'job-102']);
  const [resumes, setResumes] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [students, setStudents] = useState([]);
  const [recruiters, setRecruiters] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [moderation, setModeration] = useState([]);
  const [riskFlags, setRiskFlags] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [status, setStatus] = useState({ ready: false, error: null });
  const [meId, setMeId] = useState(CURRENT_STUDENT_ID);

  // Load initial data through the API layer (mock adapter until each module goes live).
  useEffect(() => {
    let cancelled = false;
    api.bootstrap(user).then((d) => {
      if (cancelled) return;
      if (d.meId) setMeId(d.meId);
      setCandidates(d.candidates); setJobs(d.jobs); setApplications(d.applications); setInterviews(d.interviews);
      setNotes(d.notes); setNotifications(d.notifications); setThreads(d.threads); setResumes(d.resumes);
      setTickets(d.tickets); setStudents(d.students); setRecruiters(d.recruiters); setRiskFlags(d.riskFlags); setComplaints(d.complaints);
      setVerifications(d.verifications.map((v) => ({ ...v, decision: null })));
      setModeration(d.moderation.map((m) => ({ ...m, decision: null })));
      setStatus({ ready: true, error: null });
    }).catch((e) => !cancelled && setStatus({ ready: false, error: e.message }));
    return () => { cancelled = true; };
  }, []);

  const toast = useCallback((text, tone = 'default') => {
    const id = uid('t');
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const notify = (role, n) => setNotifications((all) => ({ ...all, [role]: [{ id: uid('n'), at: TODAY, read: false, ...n }, ...all[role]] }));

  const actions = {
    toast,
    moveApplication(appId, stage, rejectionReason) {
      setApplications((list) => list.map((a) => (a.id === appId ? { ...a, stage, rejectionReason: stage === 'Rejected' ? rejectionReason : undefined, updatedAt: TODAY } : a)));
      const a = applications.find((x) => x.id === appId);
      if (a?.candidateId === meId) {
        const job = jobs.find((j) => j.id === a.jobId);
        notify('student', { type: 'status', title: stage === 'Rejected' ? 'Application update' : `Application moved to ${stage}`, body: `${job?.title}`, to: '/student/applications' });
      }
    },
    apply(jobId, resumeName, answers) {
      const id = uid('app');
      setApplications((list) => [...list, { id, jobId, candidateId: meId, stage: 'Applied', appliedAt: TODAY, updatedAt: TODAY, source: 'Platform', resume: resumeName, answers }]);
      const job = jobs.find((j) => j.id === jobId);
      notify('recruiter', { type: 'ai', title: 'New applicant ranked: Ayesha Khan', body: `${job?.title} · AI screening complete`, to: `/recruiter/jobs/${jobId}` });
      return id;
    },
    withdraw(appId) { setApplications((list) => list.map((a) => (a.id === appId ? { ...a, stage: 'Withdrawn', updatedAt: TODAY } : a))); },
    toggleSave(jobId) { setSaved((s) => (s.includes(jobId) ? s.filter((x) => x !== jobId) : [...s, jobId])); },
    addNote(appId, by, text) { setNotes((n) => ({ ...n, [appId]: [...(n[appId] || []), { by, at: TODAY, text }] })); },
    markRead(role, id) { setNotifications((all) => ({ ...all, [role]: all[role].map((n) => (id === 'all' || n.id === id ? { ...n, read: true } : n)) })); },
    saveJob(job) {
      setJobs((list) => (list.some((j) => j.id === job.id) ? list.map((j) => (j.id === job.id ? job : j)) : [job, ...list]));
    },
    newJobId: () => uid('job'),
    setJobStatus(jobId, status) { setJobs((list) => list.map((j) => (j.id === jobId ? { ...j, status, posted: status === 'Open' && !j.posted ? TODAY : j.posted } : j))); },
    scheduleInterview(iv) {
      setInterviews((l) => [...l, { id: uid('int'), status: 'Scheduled', ...iv }]);
      const a = applications.find((x) => x.id === iv.applicationId);
      if (a?.candidateId === meId) notify('student', { type: 'interview', title: 'New interview scheduled', body: `${iv.type} interview on ${iv.date} at ${iv.time}`, to: '/student/interviews' });
    },
    submitScorecard(intId, card) { setInterviews((l) => l.map((i) => (i.id === intId ? { ...i, status: 'Completed', scorecards: [...(i.scorecards || []), card] } : i))); },
    // Live profiles: saves through the API (skills get normalized there) and returns the server's result.
    async updateCandidate(id, patch) {
      if (isLive('profiles') && id === meId) {
        const prev = candidates;
        setCandidates((l) => l.map((c) => (c.id === id ? { ...c, ...patch } : c)));
        try {
          const r = await api.profiles.update(patch);
          setCandidates((l) => l.map((c) => (c.id === id ? r.profile : c)));
          return r;
        } catch (e) { setCandidates(prev); toast(e.message, 'bad'); throw e; }
      }
      setCandidates((l) => l.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      return null;
    },
    addResume(r) { setResumes((l) => [r, ...l.map((x) => (r.isDefault ? { ...x, isDefault: false } : x))]); },
    setDefaultResume(id) { setResumes((l) => l.map((x) => ({ ...x, isDefault: x.id === id }))); },
    deleteResume(id) { setResumes((l) => l.filter((x) => x.id !== id)); },
    sendMessage(threadId, from, text) { setThreads((l) => l.map((t) => (t.id === threadId ? { ...t, unread: false, messages: [...t.messages, { from, at: `${TODAY} now`, text }] } : t))); },
    updateTicket(id, patch) { setTickets((l) => l.map((t) => (t.id === id ? { ...t, ...patch } : t))); },
    setStudentStatus(id, status) { setStudents((l) => l.map((u) => (u.id === id ? { ...u, status } : u))); },
    setRecruiterStatus(id, status) { setRecruiters((l) => l.map((u) => (u.id === id ? { ...u, status } : u))); },
    decideVerification(id, decision) { setVerifications((l) => l.map((v) => (v.id === id ? { ...v, decision } : v))); },
    moderate(id, decision) { setModeration((l) => l.map((m) => (m.id === id ? { ...m, decision } : m))); },
    resolveRisk(id, status) { setRiskFlags((l) => l.map((r) => (r.id === id ? { ...r, status } : r))); },
    updateComplaint(id, status) { setComplaints((l) => l.map((c) => (c.id === id ? { ...c, status } : c))); },
  };

  const value = useMemo(() => ({
    candidates, jobs, applications, interviews, notes, notifications, threads, savedJobIds, resumes, tickets,
    students, recruiters, verifications, moderation, riskFlags, complaints, toasts, me: candidates.find((c) => c.id === meId), meId, user, ...actions,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [candidates, jobs, applications, interviews, notes, notifications, threads, savedJobIds, resumes, tickets, students, recruiters, verifications, moderation, riskFlags, complaints, toasts, meId, user]);

  if (!status.ready) return <BootScreen error={status.error} />;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useApp = () => useContext(Ctx);

function BootScreen({ error }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50">
      <div className="text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-brand-200 border-t-brand-700" />
        <p className="mt-3 text-sm text-ink-600">{error ? `Couldn’t load data: ${error}` : 'Loading HireMind…'}</p>
      </div>
    </div>
  );
}
