import { Link } from 'react-router-dom';
import { ArrowRight, Gauge, Briefcase, CalendarDays, UserCheck, TrendingUp, Video } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useApp } from '../../store/AppStore';
import { useStudentMatches, useSkillGaps } from '../../lib/hooks';
import { Card, CardHeader, Stat, AIPanel, Button, StatusBadge, Bar, CompanyLogo } from '../../components/ui';
import { MatchPill } from '../../components/ai/Match';
import JobCard from './JobCard';
import { companyOf } from '../../lib/lookup';
import { studentStatus } from '../../data/activity';
import { scoreHistory as DEMO_HISTORY, resumeReport } from '../../data/studentAI';
import { useInterviews, hiringLive } from '../../lib/hiring';
import { studentAILive, useDashboard, useCareer, useAnalysis, useAnalysisHistory, useRecommendations } from './studentAI';
import { fmtDate, daysAgo } from '../../lib/format';

export default function Overview() {
  const { me, applications, interviews: demoIvs, jobs } = useApp();
  const { interviews: liveIvs } = useInterviews();
  const interviews = hiringLive() ? liveIvs : demoIvs;
  const matches = useStudentMatches();
  const gaps = useSkillGaps();
  const myApps = applications.filter((a) => a.candidateId === me.id);
  const active = myApps.filter((a) => !['Rejected', 'Withdrawn'].includes(a.stage));
  const myInterviews = interviews.filter((i) => (hiringLive() || myApps.some((a) => a.id === i.applicationId)) && ['Scheduled', 'Confirmed', 'Reschedule requested'].includes(i.status)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const live = studentAILive();
  const dash = useDashboard().data;
  const career = useCareer().data;
  const analysis = useAnalysis().data?.report;
  const history = useAnalysisHistory().data?.history;
  const reco = useRecommendations(4).data;
  const strong = matches.filter((m) => m.match.tier === 'Strong');
  const profileChecks = [!!me.summary, me.experience.length > 0, me.education.length > 0, me.skills.length >= 8, me.projects.length > 0, me.certifications.length > 0, !!me.links?.github, false];
  const profilePct = live && dash ? dash.completeness.pct : Math.round((profileChecks.filter(Boolean).length / profileChecks.length) * 100);
  const missingProfile = live && dash ? dash.completeness.missing : ['Add your LinkedIn URL', 'Add links to your projects'];
  // Live: score history per resume version, the score shown is the latest analysis.
  const scoreHistory = live ? (history || []).map((h) => ({ version: h.version ? `v${h.version}` : 'Profile', overall: h.overall, ats: h.ats })) : DEMO_HISTORY;
  const score = live ? analysis?.overall : resumeReport.overall;
  const prev = scoreHistory.length > 1 ? scoreHistory[scoreHistory.length - 2].overall : null;
  const delta = live ? (score != null && prev != null ? `${score - prev >= 0 ? '+' : ''}${score - prev}` : undefined) : '+7';
  const topFix = live ? analysis?.recommendations?.[0] : null;
  const weakest = live && analysis ? [...analysis.sections].filter((x) => x.score != null).sort((a, b) => a.score - b.score)[0] : null;
  const picks = live && reco ? reco.items.map((r) => matches.find((x) => x.job.id === r.jobId) && { ...matches.find((x) => x.job.id === r.jobId), reco: r }).filter(Boolean) : matches.slice(0, 4);
  const topGap = live ? career?.gaps?.[0] : gaps[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-page">Good evening, {me.name.split(' ')[0]}</h1>
        <p className="mt-1 text-sm text-ink-500">Here’s where your job search stands today.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Resume score" value={score ?? '—'} delta={delta} hint={delta ? 'vs previous version' : 'from the 30-check rubric'} icon={Gauge} ai />
        <Stat label="Strong job matches" value={strong.length} hint={`of ${matches.length} open jobs`} icon={TrendingUp} ai />
        <Stat label="Active applications" value={active.length} hint={`${myApps.length} total`} icon={Briefcase} />
        <Stat label="Upcoming interviews" value={myInterviews.length} hint={myInterviews[0] ? `Next: ${fmtDate(myInterviews[0].date)}` : 'None scheduled'} icon={CalendarDays} />
      </div>

      <AIPanel title="Your career snapshot" subtitle={`From your profile and the ${matches.length} open jobs on HireMind.`}
        action={<Link to="/student/career"><Button size="sm" variant="aiSoft">Open Career Assistant</Button></Link>}>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100">
            <p className="text-xs font-medium text-ink-500">Best-fit direction</p>
            <p className="mt-1 text-sm font-semibold">{live ? career?.direction?.label || '—' : 'Backend Engineer (Node.js)'}</p>
            <p className="mt-1 text-xs text-ink-600">{live ? career?.direction?.why || 'Loading…' : 'Your strongest evidence is 14 production APIs and MongoDB performance work.'} {matches[0] && `${matches[0].job.title} at ${matches[0].company.name} is your top match (${matches[0].match.total}%).`}</p>
          </div>
          <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100">
            <p className="text-xs font-medium text-ink-500">Highest-impact skill to learn</p>
            <p className="mt-1 text-sm font-semibold">{topGap?.skill || 'None right now'}</p>
            <p className="mt-1 text-xs text-ink-600">{topGap ? `Missing in ${topGap.jobs.length} jobs where you are otherwise a near fit, and a must-have in ${topGap.must} of them.` : 'No near-fit job is held back by a single missing skill.'}</p>
          </div>
          <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100">
            <p className="text-xs font-medium text-ink-500">Quick win on your resume</p>
            <p className="mt-1 text-sm font-semibold">{live ? (topFix ? topFix.text : 'Every check passes') : 'Rewrite your summary'}</p>
            <p className="mt-1 text-xs text-ink-600">{live ? (topFix ? `${topFix.fix}${weakest ? ` Your lowest section is ${weakest.name.toLowerCase()} (${weakest.score}).` : ''}` : 'Nothing to fix in the rubric.') : 'Summary is your lowest section (64). A specific, role-targeted summary is the fastest way to lift your score.'}</p>
          </div>
        </div>
      </AIPanel>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="Recommended for you" subtitle="Ranked by explainable match score" action={<Link to="/student/jobs" className="flex items-center gap-1 text-xs font-medium text-brand-700">All jobs <ArrowRight className="h-3.5 w-3.5" /></Link>} />
            <div className="grid gap-3 px-5 pb-5 md:grid-cols-2">
              {picks.map((m) => <JobCard key={m.job.id} {...m} />)}
            </div>
          </Card>
          <Card>
            <CardHeader title="Applications" action={<Link to="/student/applications" className="text-xs font-medium text-brand-700">View all</Link>} />
            <div className="divide-y divide-ink-100">
              {myApps.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4).map((a) => {
                const job = jobs.find((j) => j.id === a.jobId); const co = companyOf(job);
                const m = matches.find((x) => x.job.id === job.id);
                return (
                  <div key={a.id} className="flex items-center gap-3 px-5 py-3">
                    <CompanyLogo company={co} size="sm" />
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{job.title}</p><p className="text-xs text-ink-500">{co.name} · updated {daysAgo(a.updatedAt)}</p></div>
                    {m && <MatchPill value={m.match.total} />}
                    <StatusBadge status={studentStatus[a.stage] || a.stage} />
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          {myInterviews[0] && (() => {
            const iv = myInterviews[0]; const a = myApps.find((x) => x.id === iv.applicationId); const job = jobs.find((j) => j.id === a?.jobId) || { title: iv.jobTitle }; const co = iv.company || companyOf(job);
            return (
              <Card className="p-5">
                <p className="text-xs font-medium text-ink-500">Next interview</p>
                <div className="mt-2 flex items-center gap-3"><CompanyLogo company={co} /><div><p className="text-sm font-semibold">{job.title}</p><p className="text-xs text-ink-500">{co.name}</p></div></div>
                <p className="mt-3 flex items-center gap-2 text-sm"><Video className="h-4 w-4 text-ink-400" />{fmtDate(iv.date)} · {iv.time} · {iv.mode}</p>
                <Link to="/student/interviews"><Button className="mt-4 w-full" variant="aiSoft">Prepare with AI</Button></Link>
              </Card>
            );
          })()}
          <Card>
            <CardHeader title="Resume score over versions" subtitle="AI rubric score and ATS compatibility" />
            <div className="h-44 px-2 pb-3">
              <ResponsiveContainer>
                <LineChart data={scoreHistory} margin={{ left: -20, right: 12, top: 4 }}>
                  <CartesianGrid stroke="#eeeef1" vertical={false} />
                  <XAxis dataKey="version" tick={{ fontSize: 11, fill: '#71717f' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[40, 100]} tick={{ fontSize: 11, fill: '#71717f' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                  <Line type="monotone" dataKey="overall" name="Overall" stroke="#7c3aed" strokeWidth={2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="ats" name="ATS" stroke="#1f7a72" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center justify-between"><p className="flex items-center gap-2 text-sm font-semibold"><UserCheck className="h-4 w-4 text-ink-500" />Profile strength</p><span className="text-sm font-semibold">{profilePct}%</span></div>
            <Bar value={profilePct} className="mt-2" color="bg-brand-600" />
            <ul className="mt-3 space-y-1 text-xs text-ink-600">{missingProfile.map((x) => <li key={x}>· {live ? `Add your ${x}` : x}</li>)}</ul>
            <Link to="/student/profile"><Button size="sm" className="mt-3">Complete profile</Button></Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
