// Platform analytics and AI operations. Figures come from the database (API aggregations) and the AI call log.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, ComposedChart } from 'recharts';
import { Download, Check, X, Plus } from 'lucide-react';
import { api } from '../../api';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Stat, AIPanel, Tabs, Button, Badge, StatusBadge, Table, Th, Td, PageHeader, Skeleton, EmptyState, Menu, Modal, Field } from '../../components/ui';
import { saveBlob } from '../../lib/download';
import { Insights, pkr } from './Overview';

const ax = { tick: { fontSize: 11, fill: '#71717f' }, axisLine: false, tickLine: false };
const tip = { contentStyle: { fontSize: 12, borderRadius: 8 } };

export function AnalyticsPage() {
  const { toast } = useApp();
  const [tab, setTab] = useState('growth');
  const m = useQuery({ queryKey: ['admin', 'metrics', 12], queryFn: () => api.admin.metrics(12), staleTime: 30_000 });
  const brief = useQuery({ queryKey: ['admin', 'briefing'], queryFn: () => api.admin.briefing(false), staleTime: 5 * 60_000 });
  const exportCsv = async (type, label) => {
    try { saveBlob(await api.admin.report(type), `hiremind-${type}.csv`); toast(`${label} downloaded (CSV)`); } catch (e) { toast(e.message, 'bad'); }
  };
  const d = m.data;
  return (
    <div className="space-y-5">
      <PageHeader title="Analytics & reports" subtitle="Platform-wide usage, engagement, AI and revenue, computed from the database"
        actions={<Menu trigger={<Button icon={Download}>Export CSV</Button>} items={[
          { label: 'Platform growth by month', onClick: () => exportCsv('monthly', 'Platform growth by month') },
          { label: 'Companies, plans and usage', onClick: () => exportCsv('companies', 'Companies, plans and usage') },
          { label: 'AI usage and cost (30 days)', onClick: () => exportCsv('ai-usage', 'AI usage and cost') },
        ]} />} />
      <AIPanel title="Operational trends" subtitle="This week against last week, and what needs attention">
        <Insights data={brief.data} loading={brief.isLoading} />
      </AIPanel>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'growth', label: 'Growth' }, { key: 'engagement', label: 'Engagement' }, { key: 'revenue', label: 'Revenue' }]} />
      {m.isError && <Card><EmptyState title="Couldn’t load analytics" body={m.error.message} /></Card>}
      {m.isLoading && <Skeleton className="h-64" />}
      {d && tab === 'growth' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card><CardHeader title="New students and recruiters per month" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><ComposedChart data={d.series} margin={{ left: -6, right: 0 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis yAxisId="l" allowDecimals={false} {...ax} /><YAxis yAxisId="r" orientation="right" allowDecimals={false} {...ax} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar yAxisId="l" dataKey="newStudents" name="New students" fill="#1f7a72" radius={[4, 4, 0, 0]} /><Line yAxisId="r" dataKey="newRecruiters" name="New recruiters" stroke="#f59e0b" strokeWidth={2} /></ComposedChart></ResponsiveContainer></div></Card>
          <Card><CardHeader title="Jobs posted per month" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><BarChart data={d.series} margin={{ left: -20 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis allowDecimals={false} {...ax} /><Tooltip {...tip} /><Bar dataKey="jobs" name="Jobs" fill="#565664" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
        </div>
      )}
      {d && tab === 'engagement' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card><CardHeader title="Applications per job posted" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><LineChart data={d.series} margin={{ left: -20, right: 10 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis {...ax} /><Tooltip {...tip} /><Line dataKey="appsPerJob" name="Applications / job" stroke="#1f7a72" strokeWidth={2} connectNulls /></LineChart></ResponsiveContainer></div></Card>
          <Card><CardHeader title="AI calls per application" subtitle="A stable ratio means predictable AI cost" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><LineChart data={d.series} margin={{ left: -20, right: 10 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="month" {...ax} /><YAxis {...ax} /><Tooltip {...tip} /><Line dataKey="aiCallsPerApp" name="AI calls / application" stroke="#7c3aed" strokeWidth={2} connectNulls /></LineChart></ResponsiveContainer></div></Card>
        </div>
      )}
      {d && tab === 'revenue' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2"><CardHeader title="Monthly recurring revenue by plan (PKR)" subtitle="Active and past-due subscriptions at today’s plan prices" /><div className="h-64 px-2 pb-3"><ResponsiveContainer><BarChart data={d.revenue.byPlan} margin={{ left: 0 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="plan" {...ax} /><YAxis {...ax} /><Tooltip {...tip} /><Bar dataKey="mrr" name="MRR (PKR)" fill="#1f7a72" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
          <div className="space-y-4"><Stat label="MRR" value={pkr(d.kpis.mrr)} /><Stat label="Paying companies" value={d.kpis.payingCompanies} hint={`of ${d.kpis.companies}`} /><Stat label="Past due" value={d.kpis.pastDue} hint="subscriptions" /><Stat label="LLM spend this month" value={`US$ ${d.ai.costUsdThisMonth}`} hint={`≈ ${pkr(d.ai.costUsdThisMonth * d.ai.usdToPkr)} · budget US$ ${d.ai.budgetUsd}`} /></div>
        </div>
      )}
    </div>
  );
}

export function AIOpsPage() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'ai-services'], queryFn: () => api.admin.aiServices(), staleTime: 30_000 });
  const tax = useQuery({ queryKey: ['admin', 'taxonomy'], queryFn: () => api.admin.taxonomyQueue() });
  const [mapTo, setMapTo] = useState(null);
  const decide = async (item, body, msg) => {
    try { await api.admin.decideSkill(item.id, body); await qc.invalidateQueries({ queryKey: ['admin', 'taxonomy'] }); toast(msg); setMapTo(null); } catch (e) { toast(e.message, 'bad'); }
  };
  const d = q.data;
  if (q.isError) return <div className="space-y-6"><PageHeader title="AI operations" /><Card><EmptyState title="Couldn’t load AI operations" body={q.error.message} /></Card></div>;
  return (
    <div className="space-y-6">
      <PageHeader title="AI operations" subtitle="Health, cost and versions of every AI feature. Every AI call is logged with its duration, outcome and LLM tokens." />
      {!d ? <Skeleton className="h-24" /> : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" data-testid="ai-ops-stats">
          <Stat label="AI calls this month" value={d.month.calls.toLocaleString()} hint={`${d.month.failures} failed · ${d.month.llmCalls} used an LLM`} />
          <Stat label="LLM spend this month" value={`US$ ${d.month.costUsd}`} hint={d.month.budgetUsd ? `${d.month.budgetUsedPct}% of US$ ${d.month.budgetUsd} budget` : 'no budget set'} />
          <Stat label="Resume parse failures" value={d.month.parseFailureRate == null ? '—' : `${d.month.parseFailureRate}%`} hint={`${d.month.parseCalls} parses this month`} />
          <Stat label="AI service" value={d.status === 'up' ? 'Online' : 'Offline'} hint={`v${d.version || '?'} · LLM: ${d.llmProvider || 'unknown'}${d.llmProvider === 'mock' ? ' (templates, no key)' : ''}`} />
        </div>
      )}
      <Card>
        <CardHeader title="Services" subtitle="Last 24 hours, from the API’s call log" />
        {d && (d.services.length ? (
          <Table head={<><Th>Feature</Th><Th>Calls</Th><Th>p95 latency</Th><Th>Error rate</Th><Th>Last error</Th><Th>Status</Th></>}>
            {d.services.map((s) => <tr key={s.name}><Td className="font-medium">{s.name}</Td><Td>{s.calls.toLocaleString()}</Td><Td>{Math.round(s.p95Ms)} ms</Td><Td>{s.errorRate}%</Td><Td className="text-xs text-ink-500">{s.lastError ? `${new Date(s.lastError.at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit' })} · ${s.lastError.code || 'error'}` : '—'}</Td><Td><StatusBadge status={s.status} /></Td></tr>)}
          </Table>
        ) : <EmptyState title="No AI calls in the last 24 hours" />)}
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Daily AI calls and p95 latency" subtitle="Last 14 days" /><div className="h-64 px-2 pb-3">{d && <ResponsiveContainer><ComposedChart data={d.daily} margin={{ left: -6, right: 0 }}><CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="day" {...ax} /><YAxis yAxisId="l" allowDecimals={false} {...ax} /><YAxis yAxisId="r" orientation="right" {...ax} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /><Bar yAxisId="l" dataKey="calls" name="Calls" fill="#c4b5fd" radius={[4, 4, 0, 0]} /><Line yAxisId="r" dataKey="p95Ms" name="p95 latency (ms)" stroke="#7c3aed" strokeWidth={2} /></ComposedChart></ResponsiveContainer>}</div></Card>
        <Card>
          <CardHeader title="Skill taxonomy review queue" subtitle="Skills from resumes and jobs the normalizer couldn’t map. Your decision applies to every later profile and job." />
          <div className="divide-y divide-ink-100" data-testid="taxonomy-queue">
            {(tax.data?.items || []).map((u) => (
              <div key={u.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1"><p className="text-sm"><code className="rounded bg-ink-100 px-1.5">{u.raw}</code> <span className="text-xs text-ink-500">· seen {u.count}×</span></p>{u.suggestions[0] && <p className="mt-0.5 text-xs text-ai-700">Suggested: {u.suggestions.join(', ')}</p>}</div>
                {u.suggestions[0] && <Button size="sm" icon={Check} onClick={() => decide(u, { action: 'map', canonical: u.suggestions[0] }, `“${u.raw}” → ${u.suggestions[0]}`)}>Map</Button>}
                <Menu trigger={<Button size="sm" variant="ghost" aria-label={`More actions for ${u.raw}`}>More</Button>} items={[
                  { label: 'Map to another skill…', onClick: () => setMapTo({ item: u, value: '' }) },
                  { label: 'Accept as a new skill', icon: Plus, onClick: () => decide(u, { action: 'new' }, `“${u.raw}” added as a skill`) },
                  { label: 'Dismiss', icon: X, onClick: () => decide(u, { action: 'dismiss' }, 'Dismissed') },
                ]} />
              </div>
            ))}
            {tax.data && !tax.data.items.length && <p className="px-5 py-6 text-sm text-ink-500">Queue is empty.</p>}
          </div>
        </Card>
      </div>
      <Card className="p-5">
        <p className="text-sm font-semibold">Component versions</p>
        <p className="mt-0.5 text-xs text-ink-500">Stored results carry the version that produced them, so any score or summary can be traced and reproduced.</p>
        <div className="mt-3 flex flex-wrap gap-2">{Object.entries(d?.versions || {}).map(([k, v]) => <Badge key={k}>{k}: {v}</Badge>)}</div>
        {!!d?.benchmarks?.length && (
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {d.benchmarks.map((b) => <div key={b.name} className="rounded-lg bg-ink-50 p-3"><p className="text-xs text-ink-500">{b.name}</p><p className="text-xl font-semibold">P {b.precision} · R {b.recall}</p><p className="text-[11px] text-ink-400">{b.note} ({b.n} posts)</p></div>)}
          </div>
        )}
        {d?.evaluation ? (
          <div className="mt-5" data-testid="ai-evaluation">
            <p className="text-sm font-semibold">Offline evaluation ({d.evaluation.set})</p>
            <p className="mt-0.5 text-xs text-ink-500">Run {d.evaluation.ranAt} · engine {d.evaluation.engine} · {d.evaluation.mode} · labels: {d.evaluation.labels}. Re-run on every pull request; details in docs/reports/AI-EVALUATION.md.</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-ink-500"><th className="py-1.5 pr-3">Feature</th><th className="py-1.5 pr-3">Measure</th><th className="py-1.5 pr-3">Result</th><th className="py-1.5 pr-3">Target</th><th className="py-1.5" /></tr></thead>
                <tbody>{d.evaluation.rows.map((r) => (
                  <tr key={r.feature} className="border-t border-ink-100"><td className="py-1.5 pr-3 font-medium">{r.feature}</td><td className="py-1.5 pr-3 text-ink-600">{r.measure}</td><td className="py-1.5 pr-3 tabular-nums">{r.value}</td><td className="py-1.5 pr-3 text-ink-600">{r.target}</td>
                    <td className="py-1.5"><Badge tone={r.met ? 'good' : 'bad'}>{r.met ? 'Met' : 'Not met'}</Badge></td></tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        ) : <p className="mt-4 rounded-lg bg-ink-50 p-3 text-xs text-ink-500">No evaluation results ship with this AI service build. Run services/ai/eval/run_eval.py.</p>}
      </Card>
      <Modal open={!!mapTo} onClose={() => setMapTo(null)} size="sm" title={`Map “${mapTo?.item.raw}”`} footer={<><Button onClick={() => setMapTo(null)}>Cancel</Button><Button variant="primary" disabled={!mapTo?.value.trim()} onClick={() => decide(mapTo.item, { action: 'map', canonical: mapTo.value.trim() }, `“${mapTo.item.raw}” → ${mapTo.value.trim()}`)}>Map</Button></>}>
        {mapTo && <Field label="Canonical skill"><input className="input" value={mapTo.value} onChange={(e) => setMapTo({ ...mapTo, value: e.target.value })} placeholder="e.g. Kubernetes" /></Field>}
      </Modal>
    </div>
  );
}
