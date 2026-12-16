import { Link } from 'react-router-dom';
import { Briefcase, Users, CalendarDays, Timer, ArrowRight, AlertTriangle, Sparkles, CheckCircle2 } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useApp } from '../../store/AppStore';
import { useAuth } from '../../auth/AuthProvider';
import { useApplicants, useMyJobs, RECRUITER } from './helpers';
import { Card, CardHeader, Stat, AIPanel, Button, Avatar, Badge, StatusBadge } from '../../components/ui';
import { MatchPill } from '../../components/ai/Match';
import { STAGES } from '../../data/activity';
import { weeklyApplications } from '../../data/analytics';
import { fmtDate, daysAgo, daysUntil, TODAY } from '../../lib/format';
import { tierStyle } from '../../lib/matching';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api';
import { useInterviews, hiringLive } from '../../lib/hiring';

export default function Overview() {
  const { interviews: demoIvs, company } = useApp();
  const live = hiringLive();
  const { interviews: liveIvs } = useInterviews();
  const interviews = live ? liveIvs : demoIvs;
  const dash = useQuery({ queryKey: ['recruiter-dashboard'], queryFn: () => api.hiring.dashboard(), enabled: live, retry: false, staleTime: 30_000 }).data;
  const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Karachi' }));
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const { user } = useAuth();
  const jobs = useMyJobs();
  const all = useApplicants();
  const open = jobs.filter((j) => j.status === 'Open');
  const thisWeek = all.filter((x) => daysAgo(x.app.appliedAt) !== '' && Date.parse(TODAY) - Date.parse(x.app.appliedAt) <= 7 * 864e5);
  const waiting = all.filter((x) => ['Applied', 'Screening'].includes(x.app.stage) && x.ev.match.tier !== 'Weak');
  const myIvs = interviews.filter((i) => all.some((x) => x.app.id === i.applicationId) && ['Scheduled', 'Confirmed', 'Reschedule requested'].includes(i.status)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const pct = (a, b) => (b ? `${a - b >= 0 ? '+' : ''}${Math.round(((a - b) / b) * 100)}%` : undefined);

  return (
    <div className="space-y-6">
      <div><h1 className="h-page">{live ? greet : 'Good evening'}, {(user?.name || RECRUITER.name).split(' ')[0]}</h1><p className="mt-1 text-sm text-ink-500">{company?.name || 'Nexora Technologies'} · {open.length} open jobs · {all.filter((x) => !['Rejected', 'Hired'].includes(x.app.stage)).length} active candidates</p></div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Open jobs" value={open.length} hint={`${jobs.filter((j) => j.status === 'Draft').length} draft`} icon={Briefcase} />
        <Stat label="New applicants (7 days)" value={live ? dash?.newApplicants.thisWeek ?? '—' : thisWeek.length} delta={live ? (dash ? pct(dash.newApplicants.thisWeek, dash.newApplicants.lastWeek) : undefined) : '+18%'} hint="vs last week" icon={Users} />
        <Stat label="Interviews this week" value={live ? dash?.interviewsThisWeek.count ?? '—' : myIvs.length} hint={live ? (dash?.interviewsThisWeek.next ? `Next: ${fmtDate(dash.interviewsThisWeek.next.date)} ${dash.interviewsThisWeek.next.time}` : 'None in the next 7 days') : myIvs[0] ? `Next: ${fmtDate(myIvs[0].date)}` : ''} icon={CalendarDays} />
        <Stat label="Median time to shortlist" value={live ? (dash?.medianDaysToShortlist != null ? `${dash.medianDaysToShortlist} days` : '—') : '2.6 days'} delta={live ? undefined : '-72%'} hint={live ? 'from applying to shortlisted' : 'since AI ranking'} icon={Timer} ai />
      </div>

      {live ? <LivePriorities p={dash?.priorities} /> : (
      <AIPanel title="Today’s priorities" subtitle="Generated from your pipeline at 08:00">
        <div className="grid gap-3 md:grid-cols-3">
          <Link to="/recruiter/jobs/job-101" className="rounded-lg bg-white p-3 ring-1 ring-ink-100 hover:ring-ai-300">
            <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Review</p>
            <p className="mt-1 text-sm font-semibold">{waiting.length} good-fit candidates awaiting review</p>
            <p className="mt-1 text-xs text-ink-600">{waiting.slice(0, 3).map((x) => `${x.cand.name} (${x.ev.match.total}%)`).join(', ')}.</p>
          </Link>
          <Link to="/recruiter/jobs/job-103" className="rounded-lg bg-white p-3 ring-1 ring-ink-100 hover:ring-ai-300">
            <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700"><AlertTriangle className="h-3.5 w-3.5" />At risk</p>
            <p className="mt-1 text-sm font-semibold">Senior DevOps closes in {daysUntil('2026-12-05')} days</p>
            <p className="mt-1 text-xs text-ink-600">Only 1 Strong applicant. 2 talent-pool profiles score above 70 — consider inviting them.</p>
          </Link>
          <Link to="/recruiter/jobs/job-101" className="rounded-lg bg-white p-3 ring-1 ring-ink-100 hover:ring-ai-300">
            <p className="flex items-center gap-1.5 text-xs font-medium text-ai-700"><Sparkles className="h-3.5 w-3.5" />Insight</p>
            <p className="mt-1 text-sm font-semibold">Docker is the top gap for Backend</p>
            <p className="mt-1 text-xs text-ink-600">Missing for {all.filter((x) => x.job.id === 'job-101' && x.ev.match.missingMust.includes('Docker')).length} of {all.filter((x) => x.job.id === 'job-101').length} applicants. Making it nice-to-have would lift several into Possible.</p>
          </Link>
        </div>
      </AIPanel>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Pipeline by job" action={<Link to="/recruiter/pipeline" className="flex items-center gap-1 text-xs font-medium text-brand-700">Open pipeline <ArrowRight className="h-3.5 w-3.5" /></Link>} />
          <div className="space-y-4 px-5 pb-5">
            {open.map((j) => {
              const apps = all.filter((x) => x.job.id === j.id);
              return (
                <Link to={`/recruiter/jobs/${j.id}`} key={j.id} className="block rounded-lg p-2 hover:bg-ink-50">
                  <div className="flex items-center justify-between text-sm"><span className="font-medium">{j.title}</span><span className="text-xs text-ink-500">{apps.length} applicants</span></div>
                  <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-ink-100">
                    {[...STAGES, 'Rejected'].map((s, i) => { const n = apps.filter((x) => x.app.stage === s).length; return n ? <div key={s} title={`${s}: ${n}`} style={{ width: `${(n / apps.length) * 100}%` }} className={['bg-ink-300', 'bg-sky-400', 'bg-brand-500', 'bg-ai-500', 'bg-emerald-500', 'bg-emerald-700', 'bg-rose-300'][i]} /> : null; })}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-ink-500">{[...STAGES, 'Rejected'].map((s) => { const n = apps.filter((x) => x.app.stage === s).length; return n ? <span key={s}>{s} {n}</span> : null; })}</div>
                </Link>
              );
            })}
          </div>
        </Card>
        <Card>
          <CardHeader title="Upcoming interviews" action={<Link to="/recruiter/interviews" className="text-xs font-medium text-brand-700">All</Link>} />
          <div className="divide-y divide-ink-100">
            {myIvs.slice(0, 6).map((iv) => { const x = all.find((y) => y.app.id === iv.applicationId); const name = iv.candidateName || x.cand.name; return (
              <Link key={iv.id} to={`/recruiter/candidates/${iv.applicationId}`} className="flex items-center gap-3 px-5 py-3 hover:bg-ink-50">
                <Avatar name={name} size="sm" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{name}</p><p className="truncate text-xs text-ink-500">{iv.type} · {iv.jobTitle || x.job.title}</p></div>
                <div className="text-right text-xs"><p className="font-medium">{fmtDate(iv.date).replace(/, \d{4}$/, '')}</p><p className="text-ink-500">{iv.time}</p></div>
              </Link>
            ); })}
            {!myIvs.length && <p className="px-5 py-4 text-sm text-ink-500">No upcoming interviews.</p>}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Applications & candidate quality" subtitle="Weekly applications and average AI match of new applicants" />
          <div className="h-56 px-2 pb-3">
            <ResponsiveContainer>
              <AreaChart data={live ? (dash?.weekly || []).map((w) => ({ ...w, week: fmtDate(w.week).replace(/, \d{4}$/, '') })) : weeklyApplications} margin={{ left: -18, right: 8 }}>
                <defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1f7a72" stopOpacity={0.25} /><stop offset="100%" stopColor="#1f7a72" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid stroke="#eeeef1" vertical={false} />
                <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#71717f' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="l" tick={{ fontSize: 11, fill: '#71717f' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="r" orientation="right" domain={[0, 100]} tick={{ fontSize: 11, fill: '#71717f' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                <Area yAxisId="l" type="monotone" dataKey="applications" name="Applications" stroke="#1f7a72" fill="url(#ga)" strokeWidth={2} />
                <Area yAxisId="r" type="monotone" dataKey="avgMatch" name="Avg match %" stroke="#7c3aed" fill="none" strokeWidth={2} strokeDasharray="4 3" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardHeader title="Top-ranked new applicants" />
          <div className="divide-y divide-ink-100">
            {all.filter((x) => x.app.stage === 'Applied' || x.app.stage === 'Screening').sort((a, b) => b.ev.match.total - a.ev.match.total).slice(0, 5).map((x) => (
              <Link key={x.app.id} to={`/recruiter/candidates/${x.app.id}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-ink-50">
                <Avatar name={x.cand.name} size="sm" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{x.cand.name}</p><p className="truncate text-xs text-ink-500">{x.job.title}</p></div>
                <MatchPill value={x.ev.match.total} />
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

// Today's priorities from the company's real pipeline (computed by the API, no fixed text).
function LivePriorities({ p }) {
  if (!p) return <AIPanel title="Today’s priorities" subtitle="From your pipeline"><p className="text-sm text-ink-500">Loading…</p></AIPanel>;
  return (
    <AIPanel title="Today’s priorities" subtitle="From your pipeline, updated when you open this page">
      <div className="grid gap-3 md:grid-cols-3" data-testid="priorities">
        <Link to={p.review.top[0] ? `/recruiter/jobs/${p.review.top[0].jobId}` : '/recruiter/jobs'} className="rounded-lg bg-white p-3 ring-1 ring-ink-100 hover:ring-ai-300">
          <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Review</p>
          <p className="mt-1 text-sm font-semibold">{p.review.count} good-fit candidate{p.review.count === 1 ? '' : 's'} awaiting review</p>
          <p className="mt-1 text-xs text-ink-600">{p.review.top.length ? `${p.review.top.map((x) => `${x.name} (${x.total}%)`).join(', ')}.` : 'Nothing waiting: you’re up to date.'}</p>
        </Link>
        {p.atRisk ? (
          <Link to={`/recruiter/candidates?job=${p.atRisk.jobId}`} className="rounded-lg bg-white p-3 ring-1 ring-ink-100 hover:ring-ai-300">
            <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700"><AlertTriangle className="h-3.5 w-3.5" />At risk</p>
            <p className="mt-1 text-sm font-semibold">{p.atRisk.jobTitle} closes {fmtDate(p.atRisk.deadline)}</p>
            <p className="mt-1 text-xs text-ink-600">{p.atRisk.strong} strong applicant{p.atRisk.strong === 1 ? '' : 's'}.{p.atRisk.talentPoolFits ? ` ${p.atRisk.talentPoolFits} talent-pool profile${p.atRisk.talentPoolFits === 1 ? '' : 's'} already fit: consider inviting them.` : ''}</p>
          </Link>
        ) : (
          <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100"><p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Deadlines</p><p className="mt-1 text-sm font-semibold">No job at risk this week</p><p className="mt-1 text-xs text-ink-600">Every job closing in the next 7 days has at least 2 strong applicants.</p></div>
        )}
        {p.insight ? (
          <Link to={`/recruiter/jobs/${p.insight.jobId}`} className="rounded-lg bg-white p-3 ring-1 ring-ink-100 hover:ring-ai-300">
            <p className="flex items-center gap-1.5 text-xs font-medium text-ai-700"><Sparkles className="h-3.5 w-3.5" />Insight</p>
            <p className="mt-1 text-sm font-semibold">{p.insight.skill} is the top gap for {p.insight.jobTitle}</p>
            <p className="mt-1 text-xs text-ink-600">Missing for {p.insight.missing} of {p.insight.of} scored applicants. If it isn’t essential, making it nice-to-have would widen the pool.</p>
          </Link>
        ) : (
          <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100"><p className="flex items-center gap-1.5 text-xs font-medium text-ai-700"><Sparkles className="h-3.5 w-3.5" />Insight</p><p className="mt-1 text-sm font-semibold">No common skill gap yet</p><p className="mt-1 text-xs text-ink-600">Needs at least 3 scored applicants on a job.</p></div>
        )}
      </div>
    </AIPanel>
  );
}
