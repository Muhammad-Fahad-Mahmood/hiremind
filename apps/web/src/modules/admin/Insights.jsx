import { useState } from 'react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, ComposedChart } from 'recharts';
import { Download, TrendingUp, AlertTriangle, Check, X } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Stat, AIPanel, Tabs, Button, Badge, StatusBadge, Table, Th, Td, PageHeader } from '../../components/ui';
import { platformMonthly, aiOps, kpis, subscriptions } from '../../data/admin';

const ax = { tick: { fontSize: 11, fill: '#71717f' }, axisLine: false, tickLine: false };
const tip = { contentStyle: { fontSize: 12, borderRadius: 8 } };

export function AnalyticsPage() {
  const { toast } = useApp();
  const [tab, setTab] = useState('growth');
  const perJob = platformMonthly.map((m) => ({ month: m.month, apj: +(m.applications / m.jobs).toFixed(1), callsPerApp: +(m.aiCalls / m.applications).toFixed(1) }));
  const revenue = [{ m: 'Jun', mrr: 1.21 }, { m: 'Jul', mrr: 1.33 }, { m: 'Aug', mrr: 1.46 }, { m: 'Sep', mrr: 1.58 }, { m: 'Oct', mrr: 1.74 }, { m: 'Nov', mrr: 1.85 }];
  return (
    <div className="space-y-5">
      <PageHeader title="Analytics & reports" subtitle="Platform-wide usage, engagement, AI and revenue" actions={<Button icon={Download} onClick={() => toast('Monthly platform report exported (PDF)')}>Export report</Button>} />
      <AIPanel title="Operational trends" subtitle="What changed in the last 30 days and why it matters">
        <div className="grid gap-3 md:grid-cols-3">
          {[
            { icon: TrendingUp, c: 'text-emerald-600', t: 'Applications per job up 10%', b: '21.0 vs 19.1 last month. AI recommendations drive the rise; manual search applications are flat.' },
            { icon: AlertTriangle, c: 'text-amber-500', t: 'Recruiter response time slipping at 3 companies', b: 'Finlytic, Datavine and Orbit Labs take 9+ days to move applicants. Consider an SLA reminder email.' },
            { icon: TrendingUp, c: 'text-emerald-600', t: 'Student activation healthy', b: '71% of new students upload a resume in their first session (up from 58% in August, after the auto-fill launch).' },
          ].map((i) => <div key={i.t} className="flex gap-3 rounded-lg bg-white p-3 ring-1 ring-ink-100"><i.icon className={`mt-0.5 h-4 w-4 shrink-0 ${i.c}`} /><div><p className="text-sm font-medium">{i.t}</p><p className="mt-0.5 text-xs text-ink-600">{i.b}</p></div></div>)}
        </div>
      </AIPanel>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'growth', label: 'Growth' }, { key: 'engagement', label: 'Engagement' }, { key: 'revenue', label: 'Revenue' }]} />
      {tab === 'growth' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card><CardHeader title="Students and recruiters" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><ComposedChart data={platformMonthly} margin={{ left: -6, right: 0 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis yAxisId="l" {...ax} /><YAxis yAxisId="r" orientation="right" {...ax} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar yAxisId="l" dataKey="students" name="Students" fill="#1f7a72" radius={[4, 4, 0, 0]} /><Line yAxisId="r" dataKey="recruiters" name="Recruiters" stroke="#f59e0b" strokeWidth={2} /></ComposedChart></ResponsiveContainer></div></Card>
          <Card><CardHeader title="Jobs posted per month" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><BarChart data={platformMonthly} margin={{ left: -20 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis {...ax} /><Tooltip {...tip} /><Bar dataKey="jobs" name="Jobs" fill="#565664" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
        </div>
      )}
      {tab === 'engagement' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card><CardHeader title="Applications per job" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><LineChart data={perJob} margin={{ left: -20, right: 10 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis {...ax} /><Tooltip {...tip} /><Line dataKey="apj" name="Applications / job" stroke="#1f7a72" strokeWidth={2} /></LineChart></ResponsiveContainer></div></Card>
          <Card><CardHeader title="AI calls per application" subtitle="Stable ratio = predictable AI cost" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><LineChart data={perJob} margin={{ left: -20, right: 10 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis domain={[6, 10]} {...ax} /><Tooltip {...tip} /><Line dataKey="callsPerApp" name="AI calls / application" stroke="#7c3aed" strokeWidth={2} /></LineChart></ResponsiveContainer></div></Card>
        </div>
      )}
      {tab === 'revenue' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2"><CardHeader title="Monthly recurring revenue (PKR millions)" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><BarChart data={revenue} margin={{ left: -20 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="m" {...ax} /><YAxis {...ax} /><Tooltip {...tip} /><Bar dataKey="mrr" name="MRR (M PKR)" fill="#1f7a72" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
          <div className="space-y-4"><Stat label="Paying companies" value="76" hint="of 137" /><Stat label="LLM cost as % of MRR" value="16.9%" hint={`PKR ${kpis.aiCostMonth / 1000}k / ${kpis.mrr / 1e6}M`} /><Stat label="Past due" value={subscriptions.filter((s) => s.status === 'Past due').length} hint="subscriptions" /></div>
        </div>
      )}
    </div>
  );
}

export function AIOpsPage() {
  const { toast } = useApp();
  const [queue, setQueue] = useState(aiOps.unmappedSkills);
  return (
    <div className="space-y-6">
      <PageHeader title="AI operations" subtitle="Health, cost and versions of every AI service. Every AI result stores the model and prompt version that produced it." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="AI calls (Nov)" value="121,300" delta="+16%" />
        <Stat label="LLM spend (Nov)" value="PKR 312k" delta="+16%" hint="in line with volume" />
        <Stat label="Resume parse failures" value="2.1%" hint="11% on two-column templates" />
        <Stat label="Summary faithfulness" value="97.4%" hint="claims with valid citation (sampled)" />
      </div>
      <Card>
        <CardHeader title="Services" />
        <Table head={<><Th>Service</Th><Th>Version</Th><Th>Calls (24h)</Th><Th>p95 latency</Th><Th>Error rate</Th><Th>Status</Th></>}>
          {aiOps.services.map((s) => <tr key={s.name}><Td className="font-medium">{s.name}</Td><Td><code className="rounded bg-ink-100 px-1.5 py-0.5 text-xs">{s.version}</code></Td><Td>{s.calls.toLocaleString()}</Td><Td>{s.p95}</Td><Td>{s.errorRate}%</Td><Td><StatusBadge status={s.status} /></Td></tr>)}
        </Table>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Daily LLM cost (PKR) and summary latency (s)" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><ComposedChart data={aiOps.daily} margin={{ left: -6, right: 0 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="day" {...ax} /><YAxis yAxisId="l" {...ax} /><YAxis yAxisId="r" orientation="right" domain={[3, 6]} {...ax} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar yAxisId="l" dataKey="cost" name="Cost (PKR)" fill="#c4b5fd" radius={[4, 4, 0, 0]} /><Line yAxisId="r" dataKey="latency" name="p95 latency (s)" stroke="#7c3aed" strokeWidth={2} /></ComposedChart></ResponsiveContainer></div></Card>
        <Card>
          <CardHeader title="Skill taxonomy review queue" subtitle="Raw skills from resumes and jobs that the normalizer couldn’t map confidently" />
          <div className="divide-y divide-ink-100">
            {queue.map((u) => (
              <div key={u.raw} className="flex items-center gap-3 px-5 py-3">
                <div className="flex-1"><p className="text-sm"><code className="rounded bg-ink-100 px-1.5">{u.raw}</code> <span className="text-xs text-ink-500">· seen {u.count}×</span></p><p className="mt-0.5 text-xs text-ai-700">Suggested: {u.suggestion}</p></div>
                <Button size="sm" icon={Check} onClick={() => { setQueue(queue.filter((x) => x.raw !== u.raw)); toast(`Mapped “${u.raw}”`); }}>Accept</Button>
                <Button size="sm" variant="ghost" icon={X} onClick={() => setQueue(queue.filter((x) => x.raw !== u.raw))} />
              </div>
            ))}
            {!queue.length && <p className="px-5 py-6 text-sm text-ink-500">Queue is empty.</p>}
          </div>
        </Card>
      </div>
      <Card className="p-5">
        <p className="text-sm font-semibold">Evaluation benchmarks (last CI run)</p>
        <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {[['Parsing F1 (skills)', '0.89', 'target ≥ 0.85'], ['Matching NDCG@10', '0.81', 'TF-IDF baseline 0.62'], ['JD skill extraction F1', '0.86', 'target ≥ 0.80'], ['NL search parse accuracy', '0.90', '40 test queries']].map(([k, v, h]) => <div key={k} className="rounded-lg bg-ink-50 p-3"><p className="text-xs text-ink-500">{k}</p><p className="text-xl font-semibold">{v}</p><p className="text-[11px] text-ink-400">{h}</p></div>)}
        </div>
      </Card>
    </div>
  );
}
