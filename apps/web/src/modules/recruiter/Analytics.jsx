import { useState } from 'react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, Cell, ReferenceLine } from 'recharts';
import { TrendingUp, AlertTriangle, Info, Download } from 'lucide-react';
import { useApplicants, useMyJobs } from './helpers';
import { Card, CardHeader, Stat, AIPanel, Tabs, Select, Button, PageHeader, Badge } from '../../components/ui';
import { weeklyApplications, funnel, timeToShortlist, sources, aiAgreement, insights, fairness } from '../../data/analytics';
import { useApp } from '../../store/AppStore';

const ax = { tick: { fontSize: 11, fill: '#71717f' }, axisLine: false, tickLine: false };
const tip = { contentStyle: { fontSize: 12, borderRadius: 8, border: '1px solid #dddde3' } };

export default function Analytics() {
  const [tab, setTab] = useState('overview');
  const { toast, company } = useApp();
  return (
    <div className="space-y-5">
      <PageHeader title="Recruitment analytics" subtitle={`${company?.name || 'Nexora Technologies'} · last 12 weeks · all jobs`} actions={<Button icon={Download} onClick={() => toast('Report exported (PDF)')}>Export</Button>} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Applications (12 wks)" value="602" delta="+41%" hint="vs previous 12 wks" />
        <Stat label="Time to shortlist" value="2.6 d" delta="-72%" hint="vs 9.2 d before AI" ai />
        <Stat label="Shortlist rate" value="16%" hint="96 of 602" />
        <Stat label="Offer acceptance" value="78%" hint="7 of 9 offers" />
      </div>
      <AIPanel title="AI insights" subtitle="What changed and what to do about it">
        <div className="grid gap-3 md:grid-cols-2">
          {insights.map((i) => (
            <div key={i.title} className="flex gap-3 rounded-lg bg-white p-3 ring-1 ring-ink-100">
              {i.tone === 'good' ? <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : i.tone === 'warn' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />}
              <div><p className="text-sm font-medium">{i.title}</p><p className="mt-0.5 text-xs text-ink-600">{i.body}</p></div>
            </div>
          ))}
        </div>
      </AIPanel>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'overview', label: 'Pipeline & trends' }, { key: 'screening', label: 'Screening efficiency', ai: true }, { key: 'quality', label: 'Candidate quality', ai: true }, { key: 'fairness', label: 'Fairness report', ai: true }]} />
      {tab === 'overview' && <OverviewCharts />}
      {tab === 'screening' && <Screening />}
      {tab === 'quality' && <Quality />}
      {tab === 'fairness' && <Fairness />}
    </div>
  );
}

function OverviewCharts() {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card><CardHeader title="Applications per week" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><BarChart data={weeklyApplications} margin={{ left: -20 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="week" {...ax} /><YAxis {...ax} /><Tooltip {...tip} /><Bar dataKey="applications" name="Applications" fill="#1f7a72" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
      <Card>
        <CardHeader title="Hiring funnel" subtitle="Conversion between stages" />
        <div className="space-y-2 px-5 pb-5">
          {funnel.map((f, i) => (
            <div key={f.stage} className="flex items-center gap-3">
              <span className="w-24 text-xs text-ink-600">{f.stage}</span>
              <div className="h-6 flex-1 rounded bg-ink-50"><div className="flex h-6 items-center rounded bg-brand-600 px-2 text-[11px] font-medium text-white" style={{ width: `${Math.max(6, (f.count / funnel[0].count) * 100)}%` }}>{f.count}</div></div>
              <span className="w-12 text-right text-xs text-ink-500">{i ? `${Math.round((f.count / funnel[i - 1].count) * 100)}%` : ''}</span>
            </div>
          ))}
        </div>
      </Card>
      <Card><CardHeader title="Applicant sources" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><BarChart data={sources} layout="vertical" margin={{ left: 40, right: 30 }}><XAxis type="number" hide /><YAxis type="category" dataKey="name" width={150} {...ax} /><Tooltip {...tip} /><Bar dataKey="value" name="Applications" radius={[0, 4, 4, 0]} label={{ position: 'right', fontSize: 11 }}>{sources.map((s, i) => <Cell key={s.name} fill={i === 1 || i === 4 ? '#7c3aed' : '#1f7a72'} />)}</Bar></BarChart></ResponsiveContainer></div><p className="px-5 pb-4 text-xs text-ink-500">Violet = sourced by AI (recommendations and talent-pool rediscovery): 24% of applications.</p></Card>
      <Card><CardHeader title="Time to shortlist (days)" subtitle="AI ranking enabled in August" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><LineChart data={timeToShortlist} margin={{ left: -20, right: 10 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis {...ax} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /><ReferenceLine x="Aug" stroke="#c4b5fd" strokeDasharray="4 4" /><Line dataKey="beforeAI" name="Pre-AI average" stroke="#c2c2cc" strokeDasharray="4 3" dot={false} /><Line dataKey="days" name="Nexora" stroke="#7c3aed" strokeWidth={2} /></LineChart></ResponsiveContainer></div></Card>
    </div>
  );
}

function Screening() {
  const agree = [{ name: 'Strong', v: aiAgreement.shortlistedFromStrong }, { name: 'Possible', v: aiAgreement.shortlistedFromPossible }, { name: 'Weak', v: aiAgreement.shortlistedFromWeak }];
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2"><CardHeader title="Where shortlisted candidates came from" subtitle="Share of shortlisted candidates by AI tier at the time of review" /><div className="h-60 px-2 pb-3"><ResponsiveContainer><BarChart data={agree} margin={{ left: -20 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="name" {...ax} /><YAxis unit="%" {...ax} /><Tooltip {...tip} /><Bar dataKey="v" name="% of shortlisted" radius={[4, 4, 0, 0]}>{agree.map((a, i) => <Cell key={a.name} fill={['#10b981', '#f59e0b', '#9a9aa8'][i]} />)}</Bar></BarChart></ResponsiveContainer></div></Card>
      <Card className="p-5">
        <p className="text-sm font-semibold">AI–recruiter agreement</p>
        <p className="mt-3 text-3xl font-semibold">95%</p><p className="text-xs text-ink-500">of shortlisted candidates were rated Strong or Possible by AI</p>
        <p className="mt-4 text-3xl font-semibold">{aiAgreement.overridesThisMonth}</p><p className="text-xs text-ink-500">recruiter overrides this month (shortlisted a Weak or rejected a Strong). Each override is logged and used to improve ranking.</p>
        <Badge tone="ai" className="mt-4">5% of shortlists came from the Weak tier — keep reviewing it</Badge>
      </Card>
      <Card className="lg:col-span-3"><CardHeader title="Recruiter time saved" /><div className="grid gap-4 px-5 pb-5 sm:grid-cols-3">
        <div className="rounded-lg bg-ink-50 p-4"><p className="text-2xl font-semibold">≈ 41 h</p><p className="text-xs text-ink-500">saved this month, at 4 minutes per resume previously read in full</p></div>
        <div className="rounded-lg bg-ink-50 p-4"><p className="text-2xl font-semibold">1.2 min</p><p className="text-xs text-ink-500">average time spent per applicant (was 4.1 min)</p></div>
        <div className="rounded-lg bg-ink-50 p-4"><p className="text-2xl font-semibold">63%</p><p className="text-xs text-ink-500">of Weak-tier applicants were closed within 3 days, each with a reason code</p></div>
      </div></Card>
    </div>
  );
}

function Quality() {
  const jobs = useMyJobs().filter((j) => j.status !== 'Draft');
  const [jobId, setJobId] = useState('job-101');
  const apps = useApplicants(jobId);
  const bins = ['<50', '50–59', '60–69', '70–79', '80–89', '90+'].map((b, i) => ({ b, n: apps.filter((x) => { const s = x.ev.match.total; return i === 0 ? s < 50 : i === 5 ? s >= 90 : s >= 40 + i * 10 && s < 50 + i * 10; }).length }));
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card><CardHeader title="Average match of new applicants" subtitle="A rising line means better-targeted applicants" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><LineChart data={weeklyApplications} margin={{ left: -20, right: 10 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="week" {...ax} /><YAxis domain={[50, 75]} {...ax} /><Tooltip {...tip} /><Line dataKey="avgMatch" name="Avg match %" stroke="#7c3aed" strokeWidth={2} /></LineChart></ResponsiveContainer></div></Card>
      <Card><CardHeader title="Match score distribution" subtitle="Computed from current applicants" action={<Select value={jobId} onChange={setJobId} options={jobs.map((j) => ({ value: j.id, label: j.title }))} className="w-56" />} /><div className="h-64 px-2 pb-3"><ResponsiveContainer><BarChart data={bins} margin={{ left: -20 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="b" {...ax} /><YAxis allowDecimals={false} {...ax} /><Tooltip {...tip} /><Bar dataKey="n" name="Applicants" radius={[4, 4, 0, 0]}>{bins.map((x, i) => <Cell key={x.b} fill={i >= 4 ? '#10b981' : i === 3 ? '#f59e0b' : '#c2c2cc'} />)}</Bar></BarChart></ResponsiveContainer></div></Card>
      <Card className="lg:col-span-2"><CardHeader title="Strong-tier applicants per week" /><div className="h-56 px-2 pb-3"><ResponsiveContainer><BarChart data={weeklyApplications} margin={{ left: -20 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="week" {...ax} /><YAxis {...ax} /><Tooltip {...tip} /><Bar dataKey="strong" name="Strong applicants" fill="#10b981" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
    </div>
  );
}

function Fairness() {
  const top = Math.max(...fairness.map((f) => f.rate));
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Shortlisting rate by self-declared group" subtitle="Optional, consented diversity data · stored separately · never used in matching" />
        <table className="w-full text-sm">
          <thead className="border-y border-ink-100 bg-ink-50/60 text-left text-[11px] uppercase tracking-wide text-ink-500"><tr><th className="px-5 py-2">Group</th><th className="px-5 py-2">Applied</th><th className="px-5 py-2">Shortlisted</th><th className="px-5 py-2">Rate</th><th className="px-5 py-2">Impact ratio</th><th className="px-5 py-2">4/5 rule</th></tr></thead>
          <tbody className="divide-y divide-ink-100">{fairness.map((f) => { const r = f.rate / top; return (
            <tr key={f.group}><td className="px-5 py-3 font-medium">{f.group}</td><td className="px-5 py-3">{f.applied}</td><td className="px-5 py-3">{f.shortlisted}</td><td className="px-5 py-3">{f.rate}%</td><td className="px-5 py-3">{r.toFixed(2)}</td><td className="px-5 py-3"><Badge tone={r >= 0.8 ? 'good' : 'bad'}>{r >= 0.8 ? 'Pass' : 'Review'}</Badge></td></tr>
          ); })}</tbody>
        </table>
      </Card>
      <AIPanel title="Fairness summary">
        <p className="text-sm text-ink-700">All groups are within the four-fifths (80%) rule over the last 12 weeks; the lowest impact ratio is {(Math.min(...fairness.map((f) => f.rate)) / top).toFixed(2)}. Group labels are anonymized in this prototype. The report is computed from recruiter decisions, so it also checks human screening, not just the AI.</p>
      </AIPanel>
    </div>
  );
}
