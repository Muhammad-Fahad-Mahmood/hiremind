// Recruitment analytics for the company. Every number is computed by the API from applications, stage history,
// match results and recruiter decisions; the AI only words the insights and computes the fairness statistics.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import { FileText, ShieldCheck, AlertTriangle, Info } from 'lucide-react';
import { api } from '../../api';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Stat, AIPanel, Tabs, Select, Button, PageHeader, Badge, Skeleton, EmptyState } from '../../components/ui';
import { Insights } from '../admin/Overview';

const ax = { tick: { fontSize: 11, fill: '#71717f' }, axisLine: false, tickLine: false };
const tip = { contentStyle: { fontSize: 12, borderRadius: 8, border: '1px solid #dddde3' } };
const delta = (a, b, lowerIsBetter) => {
  if (a == null || b == null || !b) return undefined;
  const d = Math.round(((a - b) / b) * 100);
  return `${d >= 0 ? '+' : ''}${d}%${lowerIsBetter ? (d <= 0 ? ' (better)' : '') : ''}`;
};

export default function Analytics() {
  const { company } = useApp();
  const [tab, setTab] = useState('overview');
  const [weeks, setWeeks] = useState('12');
  const [jobId, setJobId] = useState('');
  const q = useQuery({ queryKey: ['analytics', weeks, jobId], queryFn: () => api.analytics.recruiter({ weeks, jobId: jobId || undefined }), staleTime: 30_000 });
  const d = q.data;
  const c = d?.kpis.current; const p = d?.kpis.previous;
  return (
    <div className="space-y-5">
      <PageHeader title="Recruitment analytics" subtitle={`${company?.name || 'Your company'} · last ${weeks} weeks · ${jobId ? d?.jobs.find((j) => j.id === jobId)?.title || 'one job' : 'all jobs'}`}
        actions={<>
          <Select aria-label="Period" value={weeks} onChange={setWeeks} options={[{ value: '4', label: 'Last 4 weeks' }, { value: '12', label: 'Last 12 weeks' }, { value: '26', label: 'Last 26 weeks' }, { value: '52', label: 'Last 52 weeks' }]} className="w-40" />
          <Select aria-label="Job" value={jobId} onChange={setJobId} options={[{ value: '', label: 'All jobs' }, ...(d?.jobs || []).map((j) => ({ value: j.id, label: j.title }))]} className="w-56" />
          <Link to="/recruiter/reports"><Button icon={FileText}>Reports</Button></Link>
        </>} />
      {q.isError && <Card><EmptyState title="Couldn’t load analytics" body={q.error.message} /></Card>}
      {q.isLoading && <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24" />)}</div>}
      {d && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" data-testid="analytics-kpis">
            <Stat label="Applications" value={c.applications} delta={delta(c.applications, p.applications)} hint={`vs previous ${weeks} weeks`} />
            <Stat label="Time to shortlist" value={c.timeToShortlistDays != null ? `${c.timeToShortlistDays} d` : '—'} delta={delta(c.timeToShortlistDays, p.timeToShortlistDays, true)} hint="median, applied → shortlisted" ai />
            <Stat label="Shortlist rate" value={c.shortlistRate != null ? `${c.shortlistRate}%` : '—'} hint={`${c.shortlisted} of ${c.applications}`} />
            <Stat label="Offer acceptance" value={c.offerAcceptance != null ? `${c.offerAcceptance}%` : '—'} hint={c.offersResolved ? `${c.hired} of ${c.offersResolved} decided offers` : 'no decided offers yet'} />
          </div>
          <AIPanel title="AI insights" subtitle={`Written from the figures on this page${d.insights.source === 'template' ? ' (template wording: no LLM configured)' : ''}`}>
            <Insights data={d.insights} testid="recruiter-insights" />
          </AIPanel>
          <Tabs value={tab} onChange={setTab} tabs={[{ key: 'overview', label: 'Pipeline & trends' }, { key: 'screening', label: 'Screening efficiency', ai: true }, { key: 'quality', label: 'Candidate quality', ai: true }, { key: 'fairness', label: 'Fairness report', ai: true }]} />
          {tab === 'overview' && <OverviewCharts d={d} />}
          {tab === 'screening' && <Screening s={d.screening} />}
          {tab === 'quality' && <Quality d={d} />}
          {tab === 'fairness' && <Fairness weeks={weeks} jobId={jobId} />}
        </>
      )}
    </div>
  );
}

function OverviewCharts({ d }) {
  const top = d.funnel[0].count || 1;
  const aiShare = d.sources.reduce((s, x) => s + (x.ai ? x.value : 0), 0);
  const total = d.sources.reduce((s, x) => s + x.value, 0);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card><CardHeader title="Applications per week" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><BarChart data={d.weekly} margin={{ left: -20 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="week" {...ax} /><YAxis allowDecimals={false} {...ax} /><Tooltip {...tip} /><Bar dataKey="applications" name="Applications" fill="#1f7a72" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
      <Card>
        <CardHeader title="Hiring funnel" subtitle="Applications in the period, by the furthest stage they reached" />
        <div className="space-y-2 px-5 pb-5" data-testid="funnel">
          {d.funnel.map((f, i) => (
            <div key={f.stage} className="flex items-center gap-3">
              <span className="w-24 text-xs text-ink-600">{f.stage}</span>
              <div className="h-6 flex-1 rounded bg-ink-50"><div className="flex h-6 items-center rounded bg-brand-600 px-2 text-[11px] font-medium text-white" style={{ width: `${Math.max(6, (f.count / top) * 100)}%` }}>{f.count}</div></div>
              <span className="w-12 text-right text-xs text-ink-500">{i && d.funnel[i - 1].count ? `${Math.round((f.count / d.funnel[i - 1].count) * 100)}%` : ''}</span>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <CardHeader title="Applicant sources" />
        {d.sources.length ? <div className="h-64 px-2 pb-3"><ResponsiveContainer><BarChart data={d.sources} layout="vertical" margin={{ left: 40, right: 30 }}><XAxis type="number" hide allowDecimals={false} /><YAxis type="category" dataKey="name" width={150} {...ax} /><Tooltip {...tip} /><Bar dataKey="value" name="Applications" radius={[0, 4, 4, 0]} label={{ position: 'right', fontSize: 11 }}>{d.sources.map((s) => <Cell key={s.name} fill={s.ai ? '#7c3aed' : '#1f7a72'} />)}</Bar></BarChart></ResponsiveContainer></div> : <EmptyState title="No applications in this period" />}
        {total > 0 && <p className="px-5 pb-4 text-xs text-ink-500">Violet = found by AI (recommendations, talent search, rediscovery): {Math.round((aiShare / total) * 100)}% of applications.</p>}
      </Card>
      <Card><CardHeader title="Time to shortlist (median days)" subtitle="By the month candidates applied" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><LineChart data={d.timeToShortlist} margin={{ left: -20, right: 10 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis {...ax} /><Tooltip {...tip} /><Line dataKey="days" name="Median days" stroke="#7c3aed" strokeWidth={2} connectNulls /></LineChart></ResponsiveContainer></div></Card>
    </div>
  );
}

function Screening({ s }) {
  const colors = ['#10b981', '#f59e0b', '#9a9aa8'];
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title="Where shortlisted candidates came from" subtitle="AI tier shown when the recruiter shortlisted them" />
        {s.shortlists ? <div className="h-60 px-2 pb-3"><ResponsiveContainer><BarChart data={s.shortlistedByTier} margin={{ left: -20 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="tier" {...ax} /><YAxis allowDecimals={false} {...ax} /><Tooltip {...tip} /><Bar dataKey="count" name="Shortlisted" radius={[4, 4, 0, 0]}>{s.shortlistedByTier.map((a, i) => <Cell key={a.tier} fill={colors[i]} />)}</Bar></BarChart></ResponsiveContainer></div> : <EmptyState title="No shortlists in this period" body="Shortlist candidates from a job’s applicants to see how decisions compare with the AI tiers." />}
      </Card>
      <Card className="p-5" data-testid="agreement">
        <p className="text-sm font-semibold">AI–recruiter agreement</p>
        <p className="mt-3 text-3xl font-semibold">{s.agreement != null ? `${s.agreement}%` : '—'}</p><p className="text-xs text-ink-500">of shortlisted candidates were Strong or Possible in the AI ranking</p>
        <p className="mt-4 text-3xl font-semibold">{s.overrides}</p><p className="text-xs text-ink-500">overrides: a Weak candidate shortlisted or a Strong one rejected ({s.decisions} decisions in the period). Each one is logged for the ranking evaluation.</p>
        {s.shortlistedByTier[2].count > 0 && <Badge tone="ai" className="mt-4">{s.shortlistedByTier[2].count} shortlist{s.shortlistedByTier[2].count === 1 ? '' : 's'} came from the Weak tier: keep reviewing it</Badge>}
      </Card>
      <Card className="lg:col-span-3"><CardHeader title="Review speed and accountability" /><div className="grid gap-4 px-5 pb-5 sm:grid-cols-3">
        <div className="rounded-lg bg-ink-50 p-4"><p className="text-2xl font-semibold">{s.medianDaysToFirstDecision != null ? `${s.medianDaysToFirstDecision} d` : '—'}</p><p className="text-xs text-ink-500">median time from applying to the first decision</p></div>
        <div className="rounded-lg bg-ink-50 p-4"><p className="text-2xl font-semibold">{s.rejectionsWithReason != null ? `${s.rejectionsWithReason}%` : '—'}</p><p className="text-xs text-ink-500">of rejections recorded a reason code</p></div>
        <div className="rounded-lg bg-ink-50 p-4"><p className="text-2xl font-semibold">{s.weakClosedWithin3Days != null ? `${s.weakClosedWithin3Days}%` : '—'}</p><p className="text-xs text-ink-500">of {s.weakApplicants} Weak-tier applicants got a decision within 3 days</p></div>
      </div></Card>
    </div>
  );
}

function Quality({ d }) {
  const [jobId, setJobId] = useState(d.distribution[0]?.jobId || '');
  const dist = d.distribution.find((x) => x.jobId === jobId);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card><CardHeader title="Average match of new applicants" subtitle="A rising line means better-targeted applicants" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><LineChart data={d.weekly} margin={{ left: -20, right: 10 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="week" {...ax} /><YAxis domain={[0, 100]} {...ax} /><Tooltip {...tip} /><Line dataKey="avgMatch" name="Avg match %" stroke="#7c3aed" strokeWidth={2} connectNulls /></LineChart></ResponsiveContainer></div></Card>
      <Card>
        <CardHeader title="Match score distribution" subtitle="Current applicants of one job" action={d.distribution.length > 0 && <Select aria-label="Job for distribution" value={jobId} onChange={setJobId} options={d.distribution.map((j) => ({ value: j.jobId, label: j.title }))} className="w-56" />} />
        {dist ? <div className="h-64 px-2 pb-3"><ResponsiveContainer><BarChart data={dist.bins} margin={{ left: -20 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="b" {...ax} /><YAxis allowDecimals={false} {...ax} /><Tooltip {...tip} /><Bar dataKey="n" name="Applicants" radius={[4, 4, 0, 0]}>{dist.bins.map((x, i) => <Cell key={x.b} fill={i >= 4 ? '#10b981' : i === 3 ? '#f59e0b' : '#c2c2cc'} />)}</Bar></BarChart></ResponsiveContainer></div> : <EmptyState title="No published jobs yet" />}
      </Card>
      <Card className="lg:col-span-2"><CardHeader title="Strong-tier applicants per week" /><div className="h-56 px-2 pb-3"><ResponsiveContainer><BarChart data={d.weekly} margin={{ left: -20 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="week" {...ax} /><YAxis allowDecimals={false} {...ax} /><Tooltip {...tip} /><Bar dataKey="strong" name="Strong applicants" fill="#10b981" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
    </div>
  );
}

const VERDICT = { pass: ['good', ShieldCheck, 'Within the four-fifths rule'], review: ['bad', AlertTriangle, 'Review needed'], insufficient: ['default', Info, 'Not enough declared data'] };

function Fairness({ weeks, jobId }) {
  const [dimension, setDimension] = useState('gender');
  const q = useQuery({ queryKey: ['fairness', weeks, jobId, dimension], queryFn: () => api.analytics.fairness({ weeks, jobId: jobId || undefined, dimension }) });
  const r = q.data;
  if (q.isError) return <Card><EmptyState title="Couldn’t load the fairness report" body={q.error.message} /></Card>;
  if (!r) return <Skeleton className="h-48" />;
  const [tone, Icon, label] = VERDICT[r.verdict] || VERDICT.insufficient;
  return (
    <div className="space-y-6" data-testid="fairness">
      <Card>
        <CardHeader title={`Selection rate by self-declared ${r.dimensionLabel?.toLowerCase() || 'group'}`} subtitle={`Selected = shortlisted or further · ${r.applicants} applicants, ${r.declared} shared this data · optional, consented, stored separately and never used in matching`}
          action={<Select aria-label="Dimension" value={dimension} onChange={setDimension} options={Object.entries(r.dimensions).map(([value, l]) => ({ value, label: l }))} className="w-56" />} />
        {!r.available && <p className="mx-5 mb-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">{r.message}</p>}
        <table className="w-full text-sm">
          <thead className="border-y border-ink-100 bg-ink-50/60 text-left text-[11px] uppercase tracking-wide text-ink-500"><tr><th className="px-5 py-2">Group</th><th className="px-5 py-2">Applied</th><th className="px-5 py-2">Selected</th><th className="px-5 py-2">Rate</th><th className="px-5 py-2">Impact ratio</th><th className="px-5 py-2">4/5 rule</th></tr></thead>
          <tbody className="divide-y divide-ink-100">{r.groups.map((g) => (
            <tr key={g.group}><td className="px-5 py-3 font-medium">{g.group}{r.reference === g.group && <Badge className="ml-2">reference</Badge>}</td><td className="px-5 py-3">{g.applied}</td><td className="px-5 py-3">{g.selected}</td>
              <td className="px-5 py-3">{g.suppressed ? <span className="text-xs text-ink-500">fewer than {r.minGroup}: not reported</span> : g.rate != null ? `${g.rate}%` : '—'}</td>
              <td className="px-5 py-3">{g.impactRatio != null ? g.impactRatio.toFixed(2) : '—'}</td>
              <td className="px-5 py-3">{g.passes == null ? <span className="text-xs text-ink-400">{g.undisclosed ? 'not judged' : '—'}</span> : <Badge tone={g.passes ? 'good' : 'bad'}>{g.passes ? 'Pass' : 'Review'}</Badge>}{g.significant && !g.passes && <span className="ml-1 text-[11px] text-rose-600">p={g.pValue}</span>}</td></tr>
          ))}</tbody>
        </table>
      </Card>
      <AIPanel title="Fairness summary" subtitle={r.method ? `Method ${r.method}: four-fifths rule with a two-proportion test` : undefined}>
        <p className="flex items-center gap-2"><Badge tone={tone}><Icon className="h-3 w-3" />{label}</Badge></p>
        <p className="mt-2 text-sm text-ink-700">{r.summary || 'Not available.'}</p>
        <p className="mt-2 text-xs text-ink-500">The report covers human decisions as well as the AI ranking. A low impact ratio on a small group may be chance; check the criteria and decisions behind it before drawing conclusions.</p>
      </AIPanel>
    </div>
  );
}
