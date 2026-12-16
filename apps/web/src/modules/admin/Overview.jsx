// Platform overview: every figure is computed by the API from the database at request time.
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Users, Building2, Briefcase, FileText, Wallet, Cpu, ShieldAlert, Flag, LifeBuoy, ArrowRight, RefreshCw, TrendingUp, AlertTriangle, Info } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { api } from '../../api';
import { Card, CardHeader, Stat, AIPanel, Button, Badge, StatusBadge, Skeleton, EmptyState } from '../../components/ui';
import { useTrustBadges } from './TrustLive';

const ax = { tick: { fontSize: 11, fill: '#71717f' }, axisLine: false, tickLine: false };
export const pct = (a, b) => (b ? `${a - b >= 0 ? '+' : ''}${Math.round(((a - b) / b) * 100)}%` : undefined);
export const pkr = (n) => (n >= 1e6 ? `PKR ${(n / 1e6).toFixed(2)}M` : `PKR ${Math.round(n).toLocaleString()}`);
const TONE_ICON = { good: [TrendingUp, 'text-emerald-700'], warn: [AlertTriangle, 'text-amber-500'], info: [Info, 'text-sky-600'] };

export function Insights({ data, loading, testid }) {
  if (loading) return <div className="grid gap-3 md:grid-cols-2">{[1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>;
  if (!data || data.source === 'unavailable') return <p className="text-sm text-ink-500">Insights need the AI service, which isn’t reachable right now. The figures on this page are unaffected.</p>;
  return (
    <div className="grid gap-3 md:grid-cols-2" data-testid={testid}>
      {data.insights.map((i) => { const [Icon, c] = TONE_ICON[i.tone] || TONE_ICON.info; return (
        <div key={i.title} className="flex gap-3 rounded-lg bg-white p-3 ring-1 ring-ink-100"><Icon className={`mt-0.5 h-4 w-4 shrink-0 ${c}`} /><div><p className="text-sm font-medium">{i.title}</p><p className="mt-0.5 text-xs text-ink-600">{i.body}</p></div></div>
      ); })}
    </div>
  );
}

export default function Overview() {
  const m = useQuery({ queryKey: ['admin', 'metrics'], queryFn: () => api.admin.metrics(6), staleTime: 30_000 });
  const brief = useQuery({ queryKey: ['admin', 'briefing'], queryFn: () => api.admin.briefing(false), staleTime: 5 * 60_000 });
  const ai = useQuery({ queryKey: ['admin', 'ai-services'], queryFn: () => api.admin.aiServices(), staleTime: 60_000 });
  const verif = useQuery({ queryKey: ['trust', 'companies', 'queue'], queryFn: () => api.trust.companies({ view: 'queue' }), staleTime: 30_000 });
  const badges = useTrustBadges();
  const refresh = async () => { const r = await api.admin.briefing(true); brief.refetch(); return r; };
  const k = m.data?.kpis;
  const queue = [
    { label: 'Companies awaiting verification', n: badges.verifications, to: '/admin/companies', icon: Building2 },
    { label: 'Job posts held for review', n: badges.moderation, to: '/admin/moderation', icon: Flag },
    { label: 'Open risk alerts', n: badges.risk, to: '/admin/risk', icon: ShieldAlert },
    { label: 'Unresolved support tickets', n: badges.tickets, to: '/admin/support', icon: LifeBuoy },
  ];
  const now = new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' });
  return (
    <div className="space-y-6">
      <div><h1 className="h-page">Platform overview</h1><p className="mt-1 text-sm text-ink-500">HireMind AI · {now} · all organizations</p></div>
      {m.isError ? <Card><EmptyState title="Couldn’t load platform metrics" body={m.error.message} /></Card> : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-6" data-testid="admin-kpis">
          <Stat label="Students" value={k ? k.students.toLocaleString() : '—'} icon={Users} />
          <Stat label="Recruiters" value={k ? k.recruiters.toLocaleString() : '—'} icon={Users} />
          <Stat label="Companies" value={k ? k.companies : '—'} icon={Building2} />
          <Stat label="Open jobs" value={k ? k.openJobs : '—'} hint="visible to students" icon={Briefcase} />
          <Stat label="Applications this month" value={k ? k.applicationsThisMonth.toLocaleString() : '—'} delta={k ? pct(k.applicationsThisMonth, k.applicationsLastMonth) : undefined} hint="vs last month" icon={FileText} />
          <Stat label="MRR" value={k ? pkr(k.mrr) : '—'} hint={k ? `${k.payingCompanies} paying` : ''} icon={Wallet} />
        </div>
      )}

      <AIPanel title="Daily admin briefing" subtitle={brief.data?.generatedAt ? `Written ${new Date(brief.data.generatedAt).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })} from this week’s numbers and the review queues` : 'From this week’s numbers and the review queues'}
        action={<Button size="sm" variant="aiSoft" icon={RefreshCw} onClick={refresh} disabled={brief.isFetching}>Refresh</Button>}>
        <Insights data={brief.data} loading={brief.isLoading} testid="briefing" />
      </AIPanel>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {queue.map((q) => (
          <Link key={q.label} to={q.to} className="card flex items-center gap-4 p-4 hover:shadow-pop">
            <div className="rounded-lg bg-ink-100 p-2.5"><q.icon className="h-5 w-5 text-ink-600" /></div>
            <div className="flex-1"><p className="text-2xl font-semibold">{q.n ?? '—'}</p><p className="text-xs text-ink-500">{q.label}</p></div>
            <ArrowRight className="h-4 w-4 text-ink-400" />
          </Link>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Platform growth" subtitle="Applications per month and students on the platform" />
          <div className="h-72 px-2 pb-3">
            {m.data && (
              <ResponsiveContainer>
                <AreaChart data={m.data.series} margin={{ left: -6, right: 10 }}>
                  <defs>
                    <linearGradient id="gs" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1f7a72" stopOpacity={0.25} /><stop offset="100%" stopColor="#1f7a72" stopOpacity={0} /></linearGradient>
                    <linearGradient id="gp" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7c3aed" stopOpacity={0.18} /><stop offset="100%" stopColor="#7c3aed" stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis allowDecimals={false} {...ax} /><Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} /><Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="applications" name="Applications" stroke="#7c3aed" fill="url(#gp)" strokeWidth={2} />
                  <Area type="monotone" dataKey="students" name="Students" stroke="#1f7a72" fill="url(#gs)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="AI services" subtitle="Last 24 hours" action={<Link to="/admin/ai-ops" className="text-xs font-medium text-brand-700">Details</Link>} />
          <div className="divide-y divide-ink-100">
            {(ai.data?.services || []).slice(0, 6).map((s) => (
              <div key={s.name} className="flex items-center justify-between px-5 py-2.5"><div><p className="text-sm">{s.name}</p><p className="text-xs text-ink-500">{s.calls} calls · p95 {Math.round(s.p95Ms)} ms · {s.errorRate}% errors</p></div><StatusBadge status={s.status} /></div>
            ))}
            {ai.data && !ai.data.services.length && <p className="px-5 py-4 text-sm text-ink-500">No AI calls in the last 24 hours.</p>}
          </div>
          {ai.data && <div className="border-t border-ink-100 px-5 py-3 text-xs text-ink-600"><Cpu className="mr-1 inline h-3.5 w-3.5" />LLM spend this month: <b>US$ {ai.data.month.costUsd}</b> of US$ {ai.data.month.budgetUsd} · provider {ai.data.llmProvider || 'unknown'}</div>}
        </Card>
      </div>

      <Card>
        <CardHeader title="Pending company verifications" action={<Link to="/admin/companies" className="text-xs font-medium text-brand-700">Review all</Link>} />
        <div className="divide-y divide-ink-100">
          {(verif.data?.items || []).slice(0, 5).map((c) => (
            <div key={c.id} className="flex items-center gap-4 px-5 py-3"><div className="flex-1"><p className="text-sm font-medium">{c.name}</p><p className="text-xs text-ink-500">{[c.industry, c.location].filter(Boolean).join(' · ')}</p></div>{c.verification?.risk != null && <Badge tone={c.verification.risk >= 70 ? 'bad' : c.verification.risk >= 40 ? 'warn' : 'good'}>AI risk {c.verification.risk}</Badge>}</div>
          ))}
          {verif.data && !verif.data.items.length && <p className="px-5 py-4 text-sm text-ink-500">No companies waiting.</p>}
        </div>
      </Card>
    </div>
  );
}
