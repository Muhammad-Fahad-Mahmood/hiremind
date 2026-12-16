// Platform administration: plans and subscriptions, configuration and feature flags, roles and permissions,
// announcements and email delivery, audit log, system activity and security settings. Everything here is saved
// through the API and every change is written to the audit log.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { Pencil, Download, Send, Server, Database, Cpu, Mail, Check, Lock, RotateCcw, ListTodo } from 'lucide-react';
import { api } from '../../api';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, StatusBadge, Table, Th, Td, Modal, Field, Select, Toggle, Tabs, PageHeader, SearchInput, Bar, Pagination, Segmented, Skeleton, EmptyState } from '../../components/ui';
import { cx, fmtDate } from '../../lib/format';
import { pkr } from './Overview';

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const Loading = () => <div className="space-y-2 p-5">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full" />)}</div>;
const Failed = ({ error }) => <EmptyState title="Couldn’t load this page" body={error?.message} />;
const Saved = ({ meta }) => (meta?.updatedAt ? <span>Last changed {when(meta.updatedAt)}{meta.updatedBy ? ` by ${meta.updatedBy}` : ''}</span> : <span>Using the defaults</span>);

// ---------- subscriptions ----------

const SUB_LABEL = { active: 'Active', trial: 'Trial', past_due: 'Past due', cancelled: 'Cancelled' };

export function SubscriptionsPage() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: ['admin', 'plans'], queryFn: () => api.admin.plans() });
  const [filter, setFilter] = useState({ q: '', status: '' });
  const subs = useQuery({ queryKey: ['admin', 'subscriptions', filter], queryFn: () => api.admin.subscriptions({ q: filter.q.trim() || undefined, status: filter.status || undefined }), placeholderData: keepPreviousData });
  const [edit, setEdit] = useState(null);
  const [sub, setSub] = useState(null);
  const savePlan = async () => {
    try {
      await api.admin.savePlan(edit.id, { price: +edit.price, jobs: +edit.jobs, seats: +edit.seats, aiScreens: +edit.aiScreens, features: edit.features.split('\n').map((f) => f.trim()).filter(Boolean) });
      await qc.invalidateQueries({ queryKey: ['admin', 'plans'] }); await qc.invalidateQueries({ queryKey: ['admin', 'subscriptions'] });
      toast(`${edit.id} plan saved · limits apply immediately`); setEdit(null);
    } catch (e) { toast(e.message, 'bad'); }
  };
  const saveSub = async () => {
    try {
      await api.admin.saveSubscription(sub.companyId, { plan: sub.plan, status: sub.status, renewsAt: sub.renewsAt || null, note: sub.note });
      await qc.invalidateQueries({ queryKey: ['admin', 'subscriptions'] }); await qc.invalidateQueries({ queryKey: ['admin', 'plans'] }); await qc.invalidateQueries({ queryKey: ['admin', 'metrics'] });
      toast(`${sub.company}: ${sub.plan} · ${SUB_LABEL[sub.status]}`); setSub(null);
    } catch (e) { toast(e.message, 'bad'); }
  };
  const usage = (u, limit) => <div className="flex items-center gap-2"><Bar value={Math.min(100, (u / limit) * 100)} className="w-20" color={u / limit > 0.85 ? 'bg-rose-500' : 'bg-brand-500'} /><span className="text-xs">{u}/{limit}</span></div>;
  return (
    <div className="space-y-6">
      <PageHeader title="Subscriptions & plans" subtitle="Plans and their limits, and each company’s subscription. Payments are recorded here by hand (no payment provider is connected)." />
      {plans.isError ? <Card><Failed error={plans.error} /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {(plans.data?.plans || []).map((p) => (
            <Card key={p.id} className="flex flex-col p-5" data-testid={`plan-${p.id}`}>
              <div className="flex items-center justify-between"><p className="font-semibold">{p.id}</p><Button size="sm" variant="ghost" icon={Pencil} aria-label={`Edit ${p.id} plan`} onClick={() => setEdit({ ...p, features: p.features.join('\n') })} /></div>
              <p className="mt-2 text-2xl font-semibold">{p.price ? `PKR ${p.price.toLocaleString()}` : 'Free'}<span className="text-sm font-normal text-ink-500">{p.price ? '/mo' : ''}</span></p>
              <p className="mt-1 text-xs text-ink-500">{p.companies} compan{p.companies === 1 ? 'y' : 'ies'}</p>
              <ul className="mt-4 flex-1 space-y-1.5 text-sm text-ink-700">{p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 text-brand-600" />{f}</li>)}</ul>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-ink-100 pt-3 text-center text-xs"><div><p className="font-semibold">{p.jobs}</p><p className="text-ink-500">active jobs</p></div><div><p className="font-semibold">{p.seats}</p><p className="text-ink-500">seats</p></div><div><p className="font-semibold">{p.aiScreens.toLocaleString()}</p><p className="text-ink-500">AI screens</p></div></div>
            </Card>
          ))}
        </div>
      )}
      <Card>
        <CardHeader title="Company subscriptions" action={<div className="flex flex-wrap gap-2"><SearchInput value={filter.q} onChange={(q) => setFilter({ ...filter, q })} placeholder="Company" className="w-48" /><Select label="Filter subscriptions" value={filter.status} onChange={(status) => setFilter({ ...filter, status })} options={[{ value: '', label: 'All statuses' }, ...Object.entries(SUB_LABEL).map(([value, label]) => ({ value, label }))]} className="w-40" /></div>} />
        {subs.isError ? <Failed error={subs.error} /> : subs.isLoading ? <Loading /> : (
          <Table head={<><Th>Company</Th><Th>Plan</Th><Th>Status</Th><Th>Amount</Th><Th>Renews</Th><Th>Active jobs</Th><Th>Seats</Th><Th>AI screens (month)</Th><Th /></>}>
            {subs.data.items.map((s) => (
              <tr key={s.companyId} data-testid="subscription-row">
                <Td className="font-medium">{s.company}{s.companyStatus === 'suspended' && <Badge tone="bad" className="ml-2">Suspended</Badge>}</Td><Td>{s.plan}</Td><Td><StatusBadge status={SUB_LABEL[s.status]} /></Td>
                <Td>{s.amount ? pkr(s.amount) : '—'}</Td><Td className="text-ink-600">{s.renewsAt ? fmtDate(s.renewsAt.slice(0, 10)) : '—'}</Td>
                <Td>{usage(s.usage.activeJobs, s.limits.jobs)}</Td><Td>{usage(s.usage.seats, s.limits.seats)}</Td><Td>{usage(s.usage.aiScreens, s.limits.aiScreens)}</Td>
                <Td><Button size="sm" onClick={() => setSub({ ...s, renewsAt: s.renewsAt ? s.renewsAt.slice(0, 10) : '' })}>Edit</Button></Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} size="sm" title={`Edit ${edit?.id} plan`} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={savePlan}>Save</Button></>}>
        {edit && <div className="space-y-4"><Field label="Price (PKR per month)"><input type="number" min={0} className="input" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} /></Field><div className="grid grid-cols-3 gap-3"><Field label="Active jobs"><input type="number" min={1} className="input" value={edit.jobs} onChange={(e) => setEdit({ ...edit, jobs: e.target.value })} /></Field><Field label="Seats"><input type="number" min={1} className="input" value={edit.seats} onChange={(e) => setEdit({ ...edit, seats: e.target.value })} /></Field><Field label="AI screens / month"><input type="number" min={0} className="input" value={edit.aiScreens} onChange={(e) => setEdit({ ...edit, aiScreens: e.target.value })} /></Field></div><Field label="Features (one per line)"><textarea rows={4} className="input" value={edit.features} onChange={(e) => setEdit({ ...edit, features: e.target.value })} /></Field><p className="text-xs text-ink-500">Lower limits don’t close existing jobs; they stop new publishing and invitations above the limit.</p></div>}
      </Modal>
      <Modal open={!!sub} onClose={() => setSub(null)} size="sm" title={`Subscription · ${sub?.company}`} footer={<><Button onClick={() => setSub(null)}>Cancel</Button><Button variant="primary" onClick={saveSub}>Save</Button></>}>
        {sub && <div className="space-y-4"><div className="grid grid-cols-2 gap-3"><Field label="Plan"><Select aria-label="Plan" value={sub.plan} onChange={(plan) => setSub({ ...sub, plan })} options={(plans.data?.plans || []).map((p) => p.id)} /></Field><Field label="Status"><Select aria-label="Status" value={sub.status} onChange={(status) => setSub({ ...sub, status })} options={Object.entries(SUB_LABEL).map(([value, label]) => ({ value, label }))} /></Field></div><Field label="Renews on"><input type="date" className="input" value={sub.renewsAt} onChange={(e) => setSub({ ...sub, renewsAt: e.target.value })} /></Field><Field label="Note (internal)"><input className="input" value={sub.note} onChange={(e) => setSub({ ...sub, note: e.target.value })} placeholder="e.g. Paid by bank transfer, ref 1234" /></Field><p className="text-xs text-ink-500">A cancelled subscription falls back to the Free plan’s limits.</p></div>}
      </Modal>
    </div>
  );
}

// ---------- configuration ----------

const FLAGS = [
  ['recommendations', 'AI job recommendations', 'Students’ recommended jobs and the weekly digest email.'],
  ['nlSearch', 'Natural-language talent search', 'Recruiters’ AI search of the talent pool.'],
  ['resumeRewrite', 'AI resume rewriting', 'Students’ summary and bullet rewrites.'],
  ['interviewKits', 'AI interview kits', 'Generated questions and scorecard criteria for interviews.'],
  ['fraudHold', 'Hold risky job posts for review', 'Off: risky posts go live and are only listed for review.'],
  ['blindDefault', 'Blind review on by default', 'For companies that haven’t chosen their own default.'],
];
const WEIGHTS = [['skills', 'Skills'], ['semantic', 'Semantic fit'], ['experience', 'Experience'], ['education', 'Education'], ['constraints', 'Location']];

export function ConfigPage() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'config'], queryFn: () => api.admin.config() });
  const [d, setD] = useState(null);
  useEffect(() => { if (q.data && !d) setD({ matching: q.data.matching, features: q.data.features, moderation: q.data.moderation, ai: q.data.ai }); }, [q.data, d]);
  if (q.isError) return <div className="space-y-5"><PageHeader title="Platform configuration" /><Card><Failed error={q.error} /></Card></div>;
  if (!d) return <div className="space-y-5"><PageHeader title="Platform configuration" /><Card><Loading /></Card></div>;
  const sum = Object.values(d.matching.weights).reduce((a, b) => a + b, 0) || 1;
  const dirty = JSON.stringify(d) !== JSON.stringify({ matching: q.data.matching, features: q.data.features, moderation: q.data.moderation, ai: q.data.ai });
  const save = async () => {
    try { const r = await api.admin.saveConfig(d); qc.setQueryData(['admin', 'config'], { ...q.data, ...r }); setD({ matching: r.matching, features: r.features, moderation: r.moderation, ai: r.ai }); toast('Configuration saved · change written to the audit log'); } catch (e) { toast(e.message, 'bad'); }
  };
  const set = (section, patch) => setD({ ...d, [section]: { ...d[section], ...patch } });
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Platform configuration" subtitle={<Saved meta={q.data.meta} />} actions={<><Button disabled={!dirty} onClick={() => setD(null)}>Discard</Button><Button variant="primary" disabled={!dirty} onClick={save}>Save changes</Button></>} />
      <Card>
        <CardHeader title="Feature flags" subtitle="Turned-off features disappear for users and their API endpoints answer “turned off by the administrator”." />
        <div className="divide-y divide-ink-100 px-5 pb-3" data-testid="feature-flags">
          {FLAGS.map(([k, label, desc]) => <Toggle key={k} label={label} desc={desc} checked={d.features[k]} onChange={(v) => set('features', { [k]: v })} />)}
        </div>
      </Card>
      <Card>
        <CardHeader title="Default matching weights" subtitle="Used for new jobs. Recruiters can adjust them per job." />
        <div className="space-y-3 px-5 pb-5">
          {WEIGHTS.map(([k, label]) => <div key={k} className="flex items-center gap-3"><span className="w-28 text-sm text-ink-600">{label}</span><input aria-label={`${label} weight`} type="range" min={0} max={60} value={d.matching.weights[k]} onChange={(e) => set('matching', { weights: { ...d.matching.weights, [k]: +e.target.value } })} className="flex-1 accent-brand-600" /><span className="w-12 text-right text-sm font-medium">{Math.round((d.matching.weights[k] / sum) * 100)}%</span></div>)}
          <p className="pt-2 text-xs text-ink-500">Fixed by the matching engine (v{q.data.fixed ? '2' : ''}): Strong from {q.data.fixed.tiers.strong}, Possible from {q.data.fixed.tiers.possible}. {q.data.fixed.caps.join('. ')}.</p>
        </div>
      </Card>
      <Card>
        <CardHeader title="Job moderation thresholds" subtitle="Risk scores from the fraud rules and model (0–100)." />
        <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
          <Field label="Hold for review from" hint="Hidden from students until an admin decides."><input type="number" min={1} max={100} className="input" value={d.moderation.holdThreshold} onChange={(e) => set('moderation', { holdThreshold: +e.target.value })} disabled={!!q.data.envOverrides.holdThreshold} /></Field>
          <Field label="List for review from" hint="Stays public, appears in the moderation queue."><input type="number" min={1} max={100} className="input" value={d.moderation.reviewThreshold} onChange={(e) => set('moderation', { reviewThreshold: +e.target.value })} disabled={!!q.data.envOverrides.reviewThreshold} /></Field>
          {(q.data.envOverrides.holdThreshold || q.data.envOverrides.reviewThreshold) && <p className="text-xs text-amber-700 sm:col-span-2">Set by environment variables on the server (MODERATION_*_THRESHOLD), which take precedence.</p>}
        </div>
      </Card>
      <Card>
        <CardHeader title="AI provider and budget" />
        <div className="grid gap-4 px-5 pb-5 sm:grid-cols-3">
          <Field label="LLM provider" hint="Set in the AI service’s .env (LLM_PROVIDER and its API key)."><input className="input bg-ink-50" readOnly value={q.data.llm.provider ? (q.data.llm.provider === 'mock' ? 'mock (no key: templates)' : q.data.llm.provider) : 'AI service offline'} /></Field>
          <Field label="Monthly LLM budget (US$)" hint="AI operations and the briefing warn at 80%."><input type="number" min={0} className="input" value={d.ai.monthlyBudgetUsd} onChange={(e) => set('ai', { monthlyBudgetUsd: +e.target.value })} /></Field>
          <Field label="US$ to PKR" hint="For showing costs in rupees."><input type="number" min={1} className="input" value={d.ai.usdToPkr} onChange={(e) => set('ai', { usdToPkr: +e.target.value })} /></Field>
        </div>
      </Card>
    </div>
  );
}

// ---------- roles and permissions ----------

export function RolesPage() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'roles'], queryFn: () => api.admin.roles() });
  const [draft, setDraft] = useState(null);
  if (q.isError) return <div className="space-y-5"><PageHeader title="Roles & permissions" /><Card><Failed error={q.error} /></Card></div>;
  if (!q.data) return <div className="space-y-5"><PageHeader title="Roles & permissions" /><Card><Loading /></Card></div>;
  const roles = q.data.roles.map((r) => ({ ...r, permissions: draft?.[r.key] || r.permissions }));
  const toggle = (r, p) => setDraft({ ...(draft || {}), [r.key]: r.permissions.includes(p) ? r.permissions.filter((x) => x !== p) : [...r.permissions, p] });
  const save = async (body, msg) => {
    try { const r = await api.admin.saveRoles(body); qc.setQueryData(['admin', 'roles'], r); setDraft(null); toast(msg); } catch (e) { toast(e.message, 'bad'); }
  };
  return (
    <div className="space-y-5">
      <PageHeader title="Roles & permissions" subtitle="Routes check permissions, not role names, so changes take effect on the next request. Each role can only be given its own panel’s permissions."
        actions={<><Button icon={RotateCcw} disabled={!q.data.roles.some((r) => r.customized)} onClick={() => save(null, 'All roles reset to the built-in permissions')}>Reset all</Button><Button disabled={!draft} onClick={() => setDraft(null)}>Discard</Button><Button variant="primary" disabled={!draft} onClick={() => save(draft, 'Permissions saved')}>Save</Button></>} />
      <Card className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[860px] text-sm" data-testid="roles-matrix">
          <thead className="border-b border-ink-100 bg-ink-50/60"><tr><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-500">Permission</th>{roles.map((r) => <th key={r.key} className="px-2 py-3 text-center text-[11px] font-semibold text-ink-600">{r.label}{r.customized && <span className="block font-normal text-ai-700">custom</span>}</th>)}</tr></thead>
          <tbody className="divide-y divide-ink-100">
            {q.data.permissions.map((p) => (
              <tr key={p.key}><td className="px-4 py-2.5"><p className="font-medium">{p.label}</p><code className="text-[11px] text-ink-400">{p.key}</code></td>
                {roles.map((r) => {
                  const allowed = r.allowed.includes(p.key); const locked = r.locked.includes(p.key);
                  return <td key={r.key} className="px-2 text-center">{allowed ? <input type="checkbox" aria-label={`${r.label}: ${p.key}`} checked={r.permissions.includes(p.key)} disabled={locked} title={locked ? 'Always on, so nobody is locked out' : undefined} onChange={() => toggle(r, p.key)} className="h-4 w-4 accent-brand-600" /> : <span className="text-ink-300">·</span>}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="text-xs text-ink-500">Greyed boxes are always on so nobody is locked out (an admin keeps configuration and user management; a company owner keeps company and team management). A dot means the permission belongs to another panel.</p>
    </div>
  );
}

// ---------- announcements and email ----------

export function NotificationsAdminPage() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [tab, setTab] = useState('broadcast');
  const b = useQuery({ queryKey: ['admin', 'broadcasts'], queryFn: () => api.admin.broadcasts() });
  const emails = useQuery({ queryKey: ['admin', 'emails'], queryFn: () => api.admin.emails(), enabled: tab === 'emails' });
  const [f, setF] = useState({ audience: 'students', channel: 'inapp', title: '', message: '' });
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const audience = b.data?.audiences.find((a) => a.value === f.audience);
  const ok = f.title.trim().length >= 3 && f.message.trim().length >= 5;
  const send = async (test) => {
    setBusy(true);
    try {
      const r = await api.admin.sendBroadcast({ ...f, title: f.title.trim(), message: f.message.trim(), test });
      if (test) toast(`Test sent to ${r.to}`); else { toast(`Announcement sent to ${r.recipients} ${r.recipients === 1 ? 'person' : 'people'}`); setF({ ...f, title: '', message: '' }); setConfirm(false); await qc.invalidateQueries({ queryKey: ['admin', 'broadcasts'] }); }
    } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader title="Notifications & email" />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'broadcast', label: 'Announcements' }, { key: 'emails', label: 'System emails' }]} />
      {tab === 'broadcast' && (
        <>
          <Card className="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Audience"><Select aria-label="Audience" value={f.audience} onChange={(audience) => setF({ ...f, audience })} options={(b.data?.audiences || [{ value: 'students', label: 'All students' }]).map((a) => ({ value: a.value, label: a.count != null ? `${a.label} (${a.count})` : a.label }))} /></Field><Field label="Channel"><Select aria-label="Channel" value={f.channel} onChange={(channel) => setF({ ...f, channel })} options={[{ value: 'inapp', label: 'In-app' }, { value: 'email', label: 'Email' }, { value: 'both', label: 'In-app + email' }]} /></Field></div>
            <Field label="Title"><input aria-label="Title" className="input" value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Planned maintenance on Sunday" /></Field>
            <Field label="Message"><textarea aria-label="Message" rows={4} className="input" value={f.message} maxLength={2000} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
            <div className="flex gap-2"><Button variant="primary" icon={Send} disabled={!ok || busy} onClick={() => setConfirm(true)}>Send</Button><Button disabled={!ok || busy} onClick={() => send(true)}>Send test email to me</Button></div>
          </Card>
          <Card>
            <CardHeader title="Sent announcements" />
            {b.isLoading ? <Loading /> : b.isError ? <Failed error={b.error} /> : !b.data.items.length ? <EmptyState title="No announcements yet" /> : (
              <Table head={<><Th>When</Th><Th>Title</Th><Th>Audience</Th><Th>Channel</Th><Th>Recipients</Th><Th>By</Th></>}>
                {b.data.items.map((x) => <tr key={x.id}><Td className="whitespace-nowrap text-xs text-ink-600">{when(x.at)}</Td><Td className="font-medium">{x.title}</Td><Td>{x.audience}</Td><Td>{{ inapp: 'In-app', email: 'Email', both: 'In-app + email' }[x.channel]}</Td><Td>{x.recipients}{x.emailed ? ` (${x.emailed} emailed)` : ''}</Td><Td className="text-ink-600">{x.by}</Td></tr>)}
              </Table>
            )}
          </Card>
        </>
      )}
      {tab === 'emails' && (
        <Card>
          <CardHeader title="System emails" subtitle={emails.data ? `Sent in the last 30 days · delivery: ${emails.data.driver === 'smtp' ? 'SMTP' : emails.data.driver === 'log' ? 'printed to the API log (MAIL_DRIVER=log, not delivered)' : emails.data.driver}` : ''} />
          {emails.isLoading ? <Loading /> : emails.isError ? <Failed error={emails.error} /> : (
            <Table head={<><Th>Email</Th><Th>Trigger</Th><Th>Sent (30 days)</Th><Th>Failed</Th><Th>Last sent</Th></>}>
              {emails.data.items.map((e) => <tr key={e.kind}><Td className="font-medium"><Mail className="mr-2 inline h-4 w-4 text-ink-400" />{e.name}</Td><Td className="text-ink-600">{e.trigger}</Td><Td>{e.sent.toLocaleString()}</Td><Td className={e.failed ? 'text-rose-700' : ''}>{e.failed}</Td><Td className="text-xs text-ink-500">{when(e.lastAt)}</Td></tr>)}
            </Table>
          )}
        </Card>
      )}
      <Modal open={confirm} onClose={() => setConfirm(false)} size="sm" title="Send this announcement?" footer={<><Button onClick={() => setConfirm(false)}>Cancel</Button><Button variant="primary" disabled={busy} onClick={() => send(false)}>Send to {audience?.count ?? '…'}</Button></>}>
        <p className="text-sm text-ink-700">“{f.title}” goes to <b>{audience?.label}</b> ({audience?.count ?? '…'} people) by {{ inapp: 'in-app notification', email: 'email', both: 'in-app notification and email' }[f.channel]}. This can’t be undone.</p>
      </Modal>
    </div>
  );
}

// ---------- audit ----------

export function AuditPage() {
  return <LiveAuditPage />;
}

const ROLE_FILTERS = [{ value: '', label: 'All actors' }, { value: 'admin', label: 'Super Admin' }, { value: 'recruiter:owner', label: 'Company Owner' }, { value: 'recruiter:recruiter', label: 'Recruiter' }, { value: 'recruiter:hiringManager', label: 'Hiring Manager' }, { value: 'student', label: 'Student' }, { value: 'system', label: 'System' }];

function LiveAuditPage() {
  const { toast } = useApp();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const params = { q: q.trim() || undefined, actorRole: role || undefined, page, pageSize: 15 };
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'audit', params], queryFn: () => api.admin.audit(params), placeholderData: keepPreviousData });
  const fmt = (iso) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const exportCsv = () => {
    const rows = [['Time (PKT)', 'Actor', 'Role', 'Action', 'Target', 'IP'], ...(data?.items || []).map((l) => [fmt(l.at), l.actor, l.role, l.action, l.target, l.ip || ''])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'audit-log.csv'; a.click();
    toast('Exported this page of the audit log');
  };
  return (
    <div className="space-y-5">
      <PageHeader title="Audit logs" subtitle="Append-only record of sensitive actions. Retained for 2 years." actions={<Button icon={Download} onClick={exportCsv} disabled={!data?.items?.length}>Export CSV</Button>} />
      <div className="flex flex-col gap-3 sm:flex-row"><SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Actor, action or target" className="flex-1" /><Select label="Actor role" value={role} onChange={(v) => { setRole(v); setPage(1); }} options={ROLE_FILTERS} className="sm:w-52" /></div>
      <Card>
        {error ? <EmptyState title="Couldn’t load the audit log" body={error.message} /> : isLoading ? <div className="space-y-2 p-5">{[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-8 w-full" />)}</div> : !data.items.length ? <EmptyState title="No entries match" /> : (
          <Table head={<><Th>Time (PKT)</Th><Th>Actor</Th><Th>Action</Th><Th>Target</Th><Th>IP</Th></>}>
            {data.items.map((l) => <tr key={l.id}><Td className="whitespace-nowrap font-mono text-xs text-ink-600">{fmt(l.at)}</Td><Td><p className="font-medium">{l.actor}</p><p className="text-xs text-ink-500">{l.role}</p></Td><Td><code className={cx('rounded px-1.5 py-0.5 text-xs', /impersonate|suspend|hide|remove|delete/.test(l.action) ? 'bg-amber-50 text-amber-800' : 'bg-ink-100')}>{l.action}</code></Td><Td className="text-ink-700">{l.target}{l.meta?.reason && <span className="block text-xs text-ink-500">Reason: {l.meta.reason}</span>}</Td><Td className="font-mono text-xs text-ink-500">{l.ip || '—'}</Td></tr>)}
          </Table>
        )}
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} label="entries" />}
      </Card>
    </div>
  );
}

// ---------- system activity ----------

const SERVICE_ICON = { api: Server, mongodb: Database, queues: ListTodo, ai: Cpu, email: Mail };
const serviceDetail = (s) => {
  if (s.key === 'api') return `${s.detail.p50Ms} ms p50 · ${s.detail.p95Ms} ms p95 · ${s.detail.count} requests/h · up ${Math.round(s.detail.uptimeSeconds / 3600)} h`;
  if (s.key === 'mongodb') return s.status === 'up' ? `${s.pingMs} ms ping · ${s.collections ?? '?'} collections · ${s.dataSizeMb ?? '?'} MB` : s.error || 'Not connected';
  if (s.key === 'queues') return `${s.driver} · ${s.queues.reduce((n, q) => n + (q.waiting || 0), 0)} waiting · ${s.queues.reduce((n, q) => n + (q.failed || 0), 0)} failed`;
  if (s.key === 'ai') return s.status === 'up' ? `v${s.version} · LLM ${s.llmProvider} · ${s.pingMs} ms` : 'Not reachable';
  return `Delivery: ${s.driver}`;
};

export function ActivityPage() {
  const [level, setLevel] = useState('All');
  const q = useQuery({ queryKey: ['admin', 'system'], queryFn: () => api.admin.system(), refetchInterval: 30_000 });
  if (q.isError) return <div className="space-y-5"><PageHeader title="System activity" /><Card><Failed error={q.error} /></Card></div>;
  const events = (q.data?.events || []).filter((e) => level === 'All' || e.level === level);
  return (
    <div className="space-y-5">
      <PageHeader title="System activity" subtitle="Service health right now, and notable events (refreshes every 30 seconds)" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5" data-testid="service-health">
        {(q.data?.services || []).map((s) => { const Icon = SERVICE_ICON[s.key] || Server; const ok = s.status === 'up'; return (
          <Card key={s.key} className="flex items-start gap-3 p-4"><div className={cx('rounded-lg p-2', ok ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')}><Icon className="h-5 w-5" /></div><div className="min-w-0"><p className="flex items-center gap-2 text-sm font-medium">{s.name}<Badge tone={ok ? 'good' : 'warn'}>{s.status}</Badge></p><p className="mt-0.5 text-xs text-ink-500">{serviceDetail(s)}</p></div></Card>
        ); })}
        {q.isLoading && [1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-20" />)}
      </div>
      <Card>
        <CardHeader title="Event stream · last 24 hours" action={<Segmented options={['All', 'info', 'warn', 'error']} value={level} onChange={setLevel} />} />
        <div className="divide-y divide-ink-100 font-mono text-xs">
          {events.map((e, i) => (
            <div key={`${e.at}-${i}`} className="flex flex-wrap gap-x-4 gap-y-0.5 px-5 py-2.5 sm:flex-nowrap"><span className="whitespace-nowrap text-ink-400">{when(e.at)}</span><span className={cx('w-12 font-semibold uppercase', e.level === 'error' ? 'text-rose-700' : e.level === 'warn' ? 'text-amber-700' : 'text-sky-700')}>{e.level}</span><span className="w-24 text-ink-500">{e.service}</span><span className="min-w-0 basis-full break-words font-sans text-sm text-ink-800 [overflow-wrap:anywhere] sm:basis-auto sm:flex-1">{e.text}</span></div>
          ))}
          {q.data && !events.length && <p className="px-5 py-6 font-sans text-sm text-ink-500">No events{level !== 'All' ? ` at level ${level}` : ''}. Failures of background jobs, the AI service, email and server errors appear here.</p>}
        </div>
      </Card>
    </div>
  );
}

// ---------- security ----------

export function SecurityPage() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'security'], queryFn: () => api.admin.security() });
  const [d, setD] = useState(null);
  useEffect(() => { if (q.data && !d) setD(q.data.security); }, [q.data, d]);
  if (q.isError) return <div className="space-y-5"><PageHeader title="Security settings" /><Card><Failed error={q.error} /></Card></div>;
  if (!d) return <div className="space-y-5"><PageHeader title="Security settings" /><Card><Loading /></Card></div>;
  const dirty = JSON.stringify(d) !== JSON.stringify(q.data.security);
  const save = async () => {
    try { const r = await api.admin.saveSecurity(d); qc.setQueryData(['admin', 'security'], { ...q.data, ...r }); setD(r.security); toast('Security settings saved · change written to the audit log'); } catch (e) { toast(e.message, 'bad'); }
  };
  const num = (k, label, hint, min, max) => <Field label={label} hint={hint}><input type="number" aria-label={label} min={min} max={max} className="input" value={d[k]} onChange={(e) => setD({ ...d, [k]: +e.target.value })} /></Field>;
  const s = q.data.stats;
  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title="Security settings" subtitle={<Saved meta={q.data.meta} />} actions={<><Button disabled={!dirty} onClick={() => setD(q.data.security)}>Discard</Button><Button variant="primary" icon={Lock} disabled={!dirty} onClick={save}>Save</Button></>} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4"><p className="text-xs text-ink-500">Failed sign-ins (24 h)</p><p className="text-2xl font-semibold">{s.failedLogins24h}</p></Card>
        <Card className="p-4"><p className="text-xs text-ink-500">Accounts locked (24 h)</p><p className="text-2xl font-semibold">{s.lockouts24h}</p></Card>
        <Card className="p-4"><p className="text-xs text-ink-500">Locked right now</p><p className="text-2xl font-semibold">{s.lockedNow}</p><p className="text-[11px] text-ink-400">Unlock in Students & recruiters (user menu), or the user resets their password</p></Card>
      </div>
      <Card className="p-5">
        <p className="text-sm font-semibold">Sign-in</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {num('lockoutAttempts', 'Lock after failed sign-ins in a row', '0 turns locking off. A password reset unlocks the account.', 0, 20)}
          {num('lockoutMinutes', 'Lock for (minutes)', 'Also the window in which failures are counted.', 1, 1440)}
          {num('minPasswordLength', 'Minimum password length', 'Applies to new passwords (8–64). Letters and a number are always required.', 8, 64)}
          {num('accessTokenMinutes', 'Access token lifetime (minutes)', 'Sessions renew silently with the refresh token.', 5, 60)}
        </div>
      </Card>
      <Card className="p-5">
        <p className="text-sm font-semibold">Rate limits</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">{num('apiRatePerMinute', 'API requests per minute per IP', 'Users on one network share it, so keep it generous.', 60, 1000000)}</div>
      </Card>
      <Card className="p-5 text-sm text-ink-700">
        <p className="text-sm font-semibold">Fixed by the server</p>
        <ul className="mt-2 space-y-1 text-xs text-ink-600">
          <li>· Passwords are hashed with {q.data.fixed.passwordHash}; refresh tokens last {q.data.fixed.refreshTokenDays} days and are rotated on every use.</li>
          <li>· Sign-in, registration and password reset: {q.data.fixed.authRateLimit} attempts per 15 minutes per IP (AUTH_RATE_LIMIT).</li>
          <li>· Two-factor authentication: {q.data.fixed.twoFactor.toLowerCase()}.</li>
          <li>· Every admin action and every sign-in failure is in the audit log.</li>
        </ul>
      </Card>
    </div>
  );
}
