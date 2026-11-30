import { Link } from 'react-router-dom';
import { Users, Building2, Briefcase, FileText, Wallet, Cpu, ShieldAlert, Flag, LifeBuoy, ArrowRight, RefreshCw } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Stat, AIPanel, Button, Badge, StatusBadge, useAIJob, AIProgress } from '../../components/ui';
import { platformMonthly, kpis, adminSummary, aiOps } from '../../data/admin';
import { companyById } from '../../data/companies';

const ax = { tick: { fontSize: 11, fill: '#71717f' }, axisLine: false, tickLine: false };

export default function Overview() {
  const { verifications, moderation, tickets, riskFlags, applications } = useApp();
  const [state, run] = useAIJob();
  const queue = [
    { label: 'Companies awaiting verification', n: verifications.filter((v) => !v.decision).length, to: '/admin/companies', icon: Building2, tone: 'warn' },
    { label: 'Job posts flagged by AI', n: moderation.filter((m) => !m.decision).length, to: '/admin/moderation', icon: Flag, tone: 'bad' },
    { label: 'Open risk alerts', n: riskFlags.filter((r) => r.status === 'Open').length, to: '/admin/risk', icon: ShieldAlert, tone: 'bad' },
    { label: 'Unresolved support tickets', n: tickets.filter((t) => t.status !== 'Resolved').length, to: '/admin/support', icon: LifeBuoy, tone: 'info' },
  ];
  return (
    <div className="space-y-6">
      <div><h1 className="h-page">Platform overview</h1><p className="mt-1 text-sm text-ink-500">HireMind AI · November 2026 · all organizations</p></div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <Stat label="Students" value={kpis.students.toLocaleString()} delta="+17%" hint="MoM" icon={Users} />
        <Stat label="Recruiters" value={kpis.recruiters} delta="+10%" icon={Users} />
        <Stat label="Companies" value={kpis.companies} delta="+8" icon={Building2} />
        <Stat label="Open jobs" value={kpis.openJobs} delta="+10%" icon={Briefcase} />
        <Stat label="Applications (Nov)" value={kpis.applicationsMonth.toLocaleString()} delta="+14%" icon={FileText} />
        <Stat label="MRR" value={`PKR ${(kpis.mrr / 1e6).toFixed(2)}M`} delta="+6%" icon={Wallet} />
      </div>

      <AIPanel title="Daily admin briefing" subtitle={`Generated ${adminSummary.generated} from platform metrics, risk signals and tickets`} action={<Button size="sm" variant="aiSoft" icon={RefreshCw} onClick={() => run(['Collecting metrics', 'Comparing with last 30 days', 'Summarizing risk and support signals'])}>Refresh</Button>}>
        <AIProgress state={state} />
        {!state.running && <ul className="space-y-2.5">{adminSummary.bullets.map((b) => <li key={b} className="flex gap-2.5 text-sm text-ink-700"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ai-500" />{b}</li>)}</ul>}
      </AIPanel>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {queue.map((q) => (
          <Link key={q.label} to={q.to} className="card flex items-center gap-4 p-4 hover:shadow-pop">
            <div className="rounded-lg bg-ink-100 p-2.5"><q.icon className="h-5 w-5 text-ink-600" /></div>
            <div className="flex-1"><p className="text-2xl font-semibold">{q.n}</p><p className="text-xs text-ink-500">{q.label}</p></div>
            <ArrowRight className="h-4 w-4 text-ink-400" />
          </Link>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Platform growth" subtitle="Monthly active students and applications" />
          <div className="h-72 px-2 pb-3">
            <ResponsiveContainer>
              <AreaChart data={platformMonthly} margin={{ left: -6, right: 10 }}>
                <defs>
                  <linearGradient id="gs" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1f7a72" stopOpacity={0.25} /><stop offset="100%" stopColor="#1f7a72" stopOpacity={0} /></linearGradient>
                  <linearGradient id="gp" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7c3aed" stopOpacity={0.18} /><stop offset="100%" stopColor="#7c3aed" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis {...ax} /><Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} /><Legend wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="applications" name="Applications" stroke="#7c3aed" fill="url(#gp)" strokeWidth={2} />
                <Area type="monotone" dataKey="students" name="Students" stroke="#1f7a72" fill="url(#gs)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardHeader title="AI services" subtitle="Last 24 hours" action={<Link to="/admin/ai-ops" className="text-xs font-medium text-brand-700">Details</Link>} />
          <div className="divide-y divide-ink-100">
            {aiOps.services.slice(0, 6).map((s) => (
              <div key={s.name} className="flex items-center justify-between px-5 py-2.5"><div><p className="text-sm">{s.name}</p><p className="text-xs text-ink-500">p95 {s.p95} · {s.errorRate}% errors</p></div><StatusBadge status={s.status} /></div>
            ))}
          </div>
          <div className="border-t border-ink-100 px-5 py-3 text-xs text-ink-600"><Cpu className="mr-1 inline h-3.5 w-3.5" />LLM spend this month: <b>PKR {(kpis.aiCostMonth / 1000).toFixed(0)}k</b> · uptime {kpis.uptime}%</div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Pending company verifications" action={<Link to="/admin/companies" className="text-xs font-medium text-brand-700">Review all</Link>} />
        <div className="divide-y divide-ink-100">
          {verifications.filter((v) => !v.decision).map((v) => { const c = companyById(v.companyId); return (
            <div key={v.id} className="flex items-center gap-4 px-5 py-3"><div className="flex-1"><p className="text-sm font-medium">{c.name}</p><p className="text-xs text-ink-500">{c.industry} · submitted {v.submitted}</p></div><Badge tone={v.risk >= 70 ? 'bad' : v.risk >= 40 ? 'warn' : 'good'}>AI risk {v.risk}</Badge></div>
          ); })}
        </div>
      </Card>
    </div>
  );
}
