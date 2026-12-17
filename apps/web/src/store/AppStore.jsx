// The signed-in user's working set (profile, jobs, applications, resumes, notifications), loaded from the API and kept
// fresh over the socket. Writes go through the API: the store updates optimistically, then takes the server's result,
// or rolls back and shows the server's message if the request fails. Pages fetch everything else with react-query.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { connectRealtime } from '../api/realtime';
import { useQueryClient } from '@tanstack/react-query';
import { registerServerMatches } from '../lib/matching';
import { useAuth } from '../auth/AuthProvider';
import { TODAY } from '../lib/format';

const Ctx = createContext(null);
let seq = 100;
const uid = (p) => `${p}-${++seq}`;

const upsert = (list, item, matchId = item.id) => (list.some((x) => x.id === matchId) ? list.map((x) => (x.id === matchId ? item : x)) : [item, ...list]);
const JOB_FIELDS = ['title', 'department', 'location', 'workMode', 'type', 'seniority', 'salary', 'openings', 'deadline', 'hiringManager', 'recruiter', 'summary', 'responsibilities', 'focus', 'requirements', 'weights', 'screening', 'requirementsConfirmed', 'pipelineTemplateId'];
const jobBody = (job) => Object.fromEntries(JOB_FIELDS.filter((k) => job[k] !== undefined).map((k) => [k, k === 'salary' ? { min: +job.salary.min || 0, max: +job.salary.max || 0 } : k === 'deadline' ? job.deadline || null : job[k]]));

export function AppProvider({ children, user }) {
  const qc = useQueryClient();
  const auth = useAuth();
  const role = user?.role || 'student';
  const [candidates, setCandidates] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [applications, setApplications] = useState([]);
  const [notifications, setNotifications] = useState({ student: [], recruiter: [], admin: [] });
  const [savedJobIds, setSaved] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [status, setStatus] = useState({ ready: false, error: null });
  const [meId, setMeId] = useState(null);
  const [matchesRev, setMatchesRev] = useState(0); // bumps when server match scores arrive, so pages re-render

  // Loads the initial data. reload() runs it again, e.g. after blind review is switched (the API redacts candidates).
  const loadSeq = useRef(0);
  const load = useCallback(() => {
    const seq = ++loadSeq.current;
    const cancelled = () => seq !== loadSeq.current;
    return api.bootstrap(user).then((d) => {
      if (cancelled()) return;
      if (d.meId) setMeId(d.meId);
      setCandidates(d.candidates); setJobs(d.jobs); setApplications(d.applications);
      setNotifications(d.notifications); setResumes(d.resumes); setSaved(d.savedJobIds);
      setStatus({ ready: true, error: null });
      // Recruiters: applicant scores come with the applications list.
      if (d.applicantMatches) {
        registerServerMatches(d.applications.map((a) => ({ match: d.applicantMatches[a.id], cand: d.candidates.find((c) => c.id === a.candidateId), job: d.jobs.find((j) => j.id === a.jobId) })).filter((x) => x.cand && x.job));
        setMatchesRev((r) => r + 1);
      }
    }).catch((e) => !cancelled() && setStatus({ ready: false, error: e.message }));
  }, [user?.id]);
  useEffect(() => { load(); return () => { loadSeq.current += 1; }; }, []);

  const toast = useCallback((text, tone = 'default') => {
    const id = uid('t');
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  // Live updates: new notifications and application changes arrive over the socket.
  const candsRef = useRef(candidates); candsRef.current = candidates;
  const loadRef = useRef(load); loadRef.current = load;
  const profileQueue = useRef(Promise.resolve());
  useEffect(() => {
    if (!status.ready || !user || auth?.status !== 'authed') return undefined;
    return connectRealtime({
      'resume.progress': (p) => setResumes((l) => l.map((r) => (r.id === p.resumeId ? { ...r, step: p.step, ...(p.state ? { state: p.state } : {}), ...(p.error ? { error: p.error } : {}) } : r))),
      resume: (r) => setResumes((l) => upsert(l, r)),
      'matches.updated': async (e) => {
        if (e.scope === 'me') { refreshMatches(); return; }
        if (e.scope === 'job' && e.jobId) {
          const r = await api.jobs.applicants(e.jobId).catch(() => null);
          if (!r) return;
          setCandidates((l) => r.candidates.reduce((acc, c) => upsert(acc, c), l));
          registerServerMatches(r.applications.map((a) => ({ match: r.matches?.[a.id], cand: r.candidates.find((c) => c.id === a.candidateId), job: jobsRef.current.find((j) => j.id === a.jobId) })).filter((x) => x.cand && x.job));
          setMatchesRev((x) => x + 1);
        }
      },
      notification: (n) => {
        setNotifications((all) => (all[role]?.some((x) => x.id === n.id) ? all : { ...all, [role]: [n, ...(all[role] || [])] }));
        // Pages that read from react-query refresh when something relevant happens on the other side.
        if (n.type === 'interview') { qc.invalidateQueries({ queryKey: ['interviews'] }); qc.invalidateQueries({ queryKey: ['recruiter-dashboard'] }); }
        if (n.type === 'message') { qc.invalidateQueries({ queryKey: ['threads'] }); qc.invalidateQueries({ queryKey: ['thread'] }); qc.invalidateQueries({ queryKey: ['unread-messages'] }); }
        if (n.type === 'invitation') qc.invalidateQueries({ queryKey: ['my-invitations'] });
      },
      interview: () => qc.invalidateQueries({ queryKey: ['interviews'] }),
      application: async (a) => {
        setApplications((list) => upsert(list, a));
        // A recruiter may see an applicant for the first time: fetch their profile once.
        if (role === 'recruiter' && !candsRef.current.some((c) => c.id === a.candidateId)) {
          const r = await api.applications.get(a.id).catch(() => null);
          if (r?.candidate) setCandidates((l) => upsert(l, r.candidate));
        }
      },
    }, { onResume: () => { loadRef.current(); qc.invalidateQueries(); } });
  }, [status.ready, user, role, auth?.status]);

  // Students: fetch server scores (C4) for every open job; again whenever the profile changes.
  const isStudent = role === 'student' && !!user;
  const meRef = useRef(null);
  const jobsRef = useRef(jobs); jobsRef.current = jobs;
  const refreshMatches = useCallback(async () => {
    if (!isStudent) return;
    try {
      const { matches, profileVersion } = await api.matching.mine();
      const cand = meRef.current;
      // Scores computed for an older profile version (edits happened while the request was in flight) are dropped;
      // the newer version triggers its own refresh.
      if (!cand || profileVersion !== cand.profileVersion) return;
      registerServerMatches(matches.map((m) => ({ match: m.match, cand, job: jobsRef.current.find((j) => j.id === m.jobId) })).filter((x) => x.job && x.match && x.job.version === matches.find((y) => y.jobId === x.job.id).jobVersion));
      setMatchesRev((r) => r + 1);
    } catch { /* the in-browser formula keeps working until the server answers */ }
  }, [isStudent]);
  const me = candidates.find((c) => c.id === meId);
  meRef.current = me;
  useEffect(() => { if (status.ready && me) refreshMatches(); }, [status.ready, me?.profileVersion, refreshMatches]);

  const fail = (e, rollback) => { rollback?.(); toast(e.message || 'Something went wrong', 'bad'); throw e; };

  const actions = {
    toast,
    reload: load,
    // The server already changed it (e.g. scheduling an interview moves the application to Interview): mirror it here.
    setApplicationStage(appId, stage) { setApplications((l) => l.map((a) => (a.id === appId ? { ...a, stage, updatedAt: TODAY } : a))); },
    // subStage: a stage key from the job's pipeline template (custom stages); the server works out the fixed stage.
    async moveApplication(appId, stage, rejectionReason, subStage) {
      const prev = applications;
      setApplications((list) => list.map((a) => (a.id === appId ? { ...a, ...(stage ? { stage } : {}), subStage: subStage || null, rejectionReason: stage === 'Rejected' ? rejectionReason : undefined, updatedAt: TODAY } : a)));
      try {
        const { application } = await api.applications.move(appId, stage, rejectionReason, subStage);
        setApplications((list) => upsert(list, application));
        return application;
      } catch (e) { return fail(e, () => setApplications(prev)); }
    },
    async apply(jobId, resumeName, answers = []) {
      try {
        const { application } = await api.applications.apply(jobId, resumeName, answers);
        setApplications((list) => upsert(list, application));
        return application.id;
      } catch (e) { return fail(e); }
    },
    async withdraw(appId) {
      const prev = applications;
      setApplications((list) => list.map((a) => (a.id === appId ? { ...a, stage: 'Withdrawn', updatedAt: TODAY } : a)));
      try { const { application } = await api.applications.withdraw(appId); setApplications((list) => upsert(list, application)); } catch (e) { fail(e, () => setApplications(prev)); }
    },
    async toggleSave(jobId) {
      const was = savedJobIds.includes(jobId);
      setSaved((s) => (was ? s.filter((x) => x !== jobId) : [...s, jobId]));
      // Fire-and-forget from the UI: show the error and roll back, but don't rethrow.
      try { await (was ? api.savedJobs.unsave(jobId) : api.savedJobs.save(jobId)); } catch (e) { try { fail(e, () => setSaved((s) => (was ? [...s, jobId] : s.filter((x) => x !== jobId)))); } catch { /* shown */ } }
    },
    async markRead(role, id) {
      setNotifications((all) => ({ ...all, [role]: all[role].map((n) => (id === 'all' || n.id === id ? { ...n, read: true } : n)) }));
      await (id === 'all' ? api.notifications.readAll() : api.notifications.read(id)).catch(() => {});
    },
    // Creates or updates a job (and publishes it when status is Open). Returns the saved job.
    async saveJob(job) {
      try {
        const exists = job.id && jobs.some((j) => j.id === job.id && !String(j.id).startsWith('job-new-'));
        let saved = exists ? (await api.jobs.update(job.id, jobBody(job))).job : (await api.jobs.create(jobBody(job))).job;
        if (job.status === 'Open' && saved.status !== 'Open') {
          setJobs((list) => upsert(list, { ...saved, applicants: 0 }));
          saved = (await api.jobs.setStatus(saved.id, 'Open')).job;
        }
        const withCount = { ...saved, applicants: jobs.find((j) => j.id === saved.id)?.applicants ?? 0 };
        setJobs((list) => upsert(list, withCount));
        return withCount;
      } catch (e) { return fail(e); }
    },
    // A job that isn't in the store yet (e.g. opened from a link): fetch it once.
    async loadJob(id) {
      try { const { job } = await api.jobs.get(id); setJobs((list) => upsert(list, job)); return job; } catch { return null; }
    },
    newJobId: () => `job-new-${++seq}`,
    async setJobStatus(jobId, status) {
      const prev = jobs;
      setJobs((list) => list.map((j) => (j.id === jobId ? { ...j, status, posted: status === 'Open' && !j.posted ? TODAY : j.posted } : j)));
      try { const { job } = await api.jobs.setStatus(jobId, status); setJobs((list) => list.map((j) => (j.id === jobId ? { ...job, applicants: j.applicants } : j))); return job; } catch (e) { return fail(e, () => setJobs(prev)); }
    },
    // Saves the student's own profile through the API (skills get normalized there) and returns the server's result.
    // Saves run one at a time, each built from the latest saved profile, so quick successive edits (e.g. adding several
    // skills) never overwrite each other. `patch` may be a function of the current profile.
    updateCandidate(id, patch) {
      const resolve = (c) => (typeof patch === 'function' ? patch(c) : patch);
      if (id !== meId) return Promise.resolve(null);
      const run = profileQueue.current.then(async () => {
        const current = candsRef.current.find((c) => c.id === id);
        const body = resolve(current);
        setCandidates((l) => l.map((c) => (c.id === id ? { ...c, ...body } : c)));
        try {
          const r = await api.profiles.update(body);
          candsRef.current = candsRef.current.map((c) => (c.id === id ? r.profile : c)); // next queued save builds on this
          setCandidates((l) => l.map((c) => (c.id === id ? r.profile : c)));
          return r;
        } catch (e) {
          setCandidates((l) => l.map((c) => (c.id === id ? current : c)));
          toast(e.message, 'bad');
          throw e;
        }
      });
      profileQueue.current = run.catch(() => {});
      return run;
    },
    // A profile the server already saved (e.g. after applying an AI rewrite): replace the local copy.
    setMyProfile(profile) {
      candsRef.current = candsRef.current.map((c) => (c.id === profile.id ? profile : c));
      setCandidates((l) => l.map((c) => (c.id === profile.id ? profile : c)));
    },
    // Resumes: upload starts background parsing; progress and the result arrive over the socket.
    async uploadResume(file) {
      try { const { resume } = await api.resumes.upload(file); setResumes((l) => upsert(l, resume)); return resume; } catch (e) { return fail(e); }
    },
    async reparseResume(id) {
      try { const { resume } = await api.resumes.reparse(id); setResumes((l) => upsert(l, resume)); return resume; } catch (e) { return fail(e); }
    },
    async confirmResume(id, patch) {
      try {
        const r = await api.resumes.confirm(id, patch);
        setCandidates((l) => l.map((c) => (c.id === meId ? r.profile : c)));
        setResumes((l) => upsert(l, r.resume));
        return r;
      } catch (e) { return fail(e); }
    },
    async setDefaultResume(id) {
      const prev = resumes;
      setResumes((l) => l.map((x) => ({ ...x, isDefault: x.id === id })));
      try { await api.resumes.setDefault(id); } catch (e) { fail(e, () => setResumes(prev)); }
    },
    async deleteResume(id) {
      const prev = resumes;
      setResumes((l) => l.filter((x) => x.id !== id));
      try { await api.resumes.remove(id); setResumes((await api.resumes.list()).resumes); } catch (e) { fail(e, () => setResumes(prev)); }
    },
  };

  const value = useMemo(() => ({
    candidates, jobs, applications, notifications, savedJobIds, resumes, toasts, me, meId, user, matchesRev,
    company: auth?.company || null, myCompanyId: auth?.company ? (auth.company.legacyId || auth.company.id) : null, ...actions,
  }), [candidates, jobs, applications, notifications, savedJobIds, resumes, toasts, meId, user, auth?.company, matchesRev]);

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
