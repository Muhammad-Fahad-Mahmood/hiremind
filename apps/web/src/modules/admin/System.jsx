import { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { api, isLive } from '../../api';
import { Skeleton, EmptyState } from '../../components/ui';
import { Pencil, Download, Send, Server, Database, Cpu, Mail, Check } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, StatusBadge, Table, Th, Td, Modal, Field, Select, Toggle, Tabs, PageHeader, SearchInput, Bar, Pagination, usePaged, Segmented } from '../../components/ui';
import { plans as seedPlans, subscriptions, PERMISSIONS, ROLES, auditLogs, systemEvents } from '../../data/admin';
import { cx, fmtDate } from '../../lib/format';

export function SubscriptionsPage() {
  const { toast } = useApp();
  const [plans, setPlans] = useState(seedPlans);
  const [edit, setEdit] = useState(null);
  return (
    <div className="space-y-6">
      <PageHeader title="Subscriptions & pricing" subtitle="Plans, limits and company subscriptions (Stripe test mode)." />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {plans.map((p) => (
          <Card key={p.id} className="flex flex-col p-5">
            <div className="flex items-center justify-between"><p className="font-semibold">{p.name}</p><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit({ ...p })} /></div>
            <p className="mt-2 text-2xl font-semibold">{p.price ? `PKR ${p.price.toLocaleString()}` : 'Free'}<span className="text-sm font-normal text-ink-500">{p.price ? '/mo' : ''}</span></p>
            <p className="mt-1 text-xs text-ink-500">{p.companies} companies</p>
            <ul className="mt-4 flex-1 space-y-1.5 text-sm text-ink-700">{p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 text-brand-600" />{f}</li>)}</ul>
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-ink-100 pt-3 text-center text-xs"><div><p className="font-semibold">{p.jobs}</p><p className="text-ink-500">jobs</p></div><div><p className="font-semibold">{p.seats}</p><p className="text-ink-500">seats</p></div><div><p className="font-semibold">{p.aiScreens}</p><p className="text-ink-500">AI screens</p></div></div>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader title="Company subscriptions" />
        <Table head={<><Th>Company</Th><Th>Plan</Th><Th>Status</Th><Th>Amount</Th><Th>Renews</Th><Th>AI usage</Th></>}>
          {subscriptions.map((s) => <tr key={s.company}><Td className="font-medium">{s.company}</Td><Td>{s.plan}</Td><Td><StatusBadge status={s.status} /></Td><Td>{s.amount ? `PKR ${s.amount.toLocaleString()}` : '—'}</Td><Td className="text-ink-600">{fmtDate(s.renews)}</Td><Td><div className="flex items-center gap-2"><Bar value={s.usage} className="w-24" color={s.usage > 85 ? 'bg-rose-500' : 'bg-brand-500'} /><span className="text-xs">{s.usage}%</span></div></Td></tr>)}
        </Table>
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} size="sm" title={`Edit ${edit?.name} plan`} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={() => { setPlans(plans.map((p) => (p.id === edit.id ? edit : p))); setEdit(null); toast('Plan updated · applies to new subscriptions'); }}>Save</Button></>}>
        {edit && <div className="space-y-4"><Field label="Price (PKR/month)"><input type="number" className="input" value={edit.price} onChange={(e) => setEdit({ ...edit, price: +e.target.value })} /></Field><Field label="Active jobs"><input className="input" value={edit.jobs} onChange={(e) => setEdit({ ...edit, jobs: e.target.value })} /></Field><Field label="AI screenings / month"><input className="input" value={edit.aiScreens} onChange={(e) => setEdit({ ...edit, aiScreens: e.target.value })} /></Field></div>}
      </Modal>
    </div>
  );
}

export function ConfigPage() {
  const { toast } = useApp();
  const [w, setW] = useState({ skills: 40, semantic: 25, experience: 20, education: 10, constraints: 5 });
  const [flags, setFlags] = useState({ recs: true, nlsearch: true, rewrite: true, kits: true, fraud: true, blindDefault: false, ollama: false });
  const sum = Object.values(w).reduce((a, b) => a + b, 0);
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Platform configuration" actions={<Button variant="primary" onClick={() => toast('Configuration saved · change written to audit log')}>Save changes</Button>} />
      <Card>
        <CardHeader title="Default matching weights" subtitle="Used for new jobs. Recruiters can adjust per job." />
        <div className="space-y-3 px-5 pb-5">
          {Object.entries(w).map(([k, v]) => <div key={k} className="flex items-center gap-3"><span className="w-28 text-sm capitalize text-ink-600">{k === 'constraints' ? 'Location' : k}</span><input type="range" min={0} max={60} value={v} onChange={(e) => setW({ ...w, [k]: +e.target.value })} className="flex-1 accent-brand-600" /><span className="w-12 text-right text-sm font-medium">{Math.round((v / sum) * 100)}%</span></div>)}
          <div className="grid gap-4 pt-2 sm:grid-cols-3"><Field label="Strong tier from"><input className="input" defaultValue="80" /></Field><Field label="Possible tier from"><input className="input" defaultValue="65" /></Field><Field label="Cap when 2+ must-haves missing"><input className="input" defaultValue="69" /></Field></div>
        </div>
      </Card>
      <Card>
        <CardHeader title="Feature flags" />
        <div className="divide-y divide-ink-100 px-5 pb-3">
          <Toggle label="AI job recommendations" checked={flags.recs} onChange={(v) => setFlags({ ...flags, recs: v })} />
          <Toggle label="Natural-language candidate search" checked={flags.nlsearch} onChange={(v) => setFlags({ ...flags, nlsearch: v })} />
          <Toggle label="AI resume rewriting" checked={flags.rewrite} onChange={(v) => setFlags({ ...flags, rewrite: v })} />
          <Toggle label="AI interview kits" checked={flags.kits} onChange={(v) => setFlags({ ...flags, kits: v })} />
          <Toggle label="Auto-hide jobs with fraud risk ≥ 85" checked={flags.fraud} onChange={(v) => setFlags({ ...flags, fraud: v })} />
          <Toggle label="Blind review on by default for all companies" checked={flags.blindDefault} onChange={(v) => setFlags({ ...flags, blindDefault: v })} />
          <Toggle label="Fallback to local LLM (Ollama) when provider is down" checked={flags.ollama} onChange={(v) => setFlags({ ...flags, ollama: v })} />
        </div>
      </Card>
      <Card className="p-5">
        <p className="text-sm font-semibold">LLM provider</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-3"><Field label="Primary"><Select value="Anthropic Claude" onChange={() => {}} options={['Anthropic Claude', 'OpenAI', 'Google Gemini']} /></Field><Field label="Monthly budget (PKR)"><input className="input" defaultValue="400,000" /></Field><Field label="PII redaction before LLM calls"><Select value="On" onChange={() => {}} options={['On', 'Off']} /></Field></div>
      </Card>
    </div>
  );
}

export function RolesPage() {
  const { toast } = useApp();
  const [roles, setRoles] = useState(ROLES);
  const names = Object.keys(roles);
  const toggle = (r, p) => setRoles({ ...roles, [r]: roles[r].includes(p) ? roles[r].filter((x) => x !== p) : [...roles[r], p] });
  return (
    <div className="space-y-5">
      <PageHeader title="Roles & permissions" subtitle="Routes check permissions, not role names, so roles can be edited safely." actions={<Button variant="primary" onClick={() => toast('Permissions saved')}>Save</Button>} />
      <Card className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="border-b border-ink-100 bg-ink-50/60"><tr><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-500">Permission</th>{names.map((n) => <th key={n} className="px-2 py-3 text-center text-[11px] font-semibold text-ink-600">{n}</th>)}</tr></thead>
          <tbody className="divide-y divide-ink-100">
            {PERMISSIONS.map((p) => (
              <tr key={p.key}><td className="px-4 py-2.5"><p className="font-medium">{p.label}</p><code className="text-[11px] text-ink-400">{p.key}</code></td>
                {names.map((n) => <td key={n} className="px-2 text-center"><input type="checkbox" checked={roles[n].includes(p.key)} onChange={() => toggle(n, p.key)} disabled={n === 'Super Admin' && p.key === 'platform.config'} className="h-4 w-4 accent-brand-600" /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export function NotificationsAdminPage() {
  const { toast } = useApp();
  const [tab, setTab] = useState('broadcast');
  const emails = [
    { name: 'Email verification', trigger: 'On signup', sent: 1284 }, { name: 'Application status changed', trigger: 'Stage change', sent: 9420 },
    { name: 'Interview invitation', trigger: 'Interview scheduled', sent: 611 }, { name: 'Weekly job digest', trigger: 'Mondays 09:00', sent: 8214 },
    { name: 'Company verification result', trigger: 'Admin decision', sent: 23 }, { name: 'Account suspended', trigger: 'Admin action', sent: 4 },
  ];
  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader title="Notifications & email" />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'broadcast', label: 'Announcements' }, { key: 'emails', label: 'System emails' }, { key: 'channels', label: 'Channels' }]} />
      {tab === 'broadcast' && (
        <Card className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Audience"><Select value="All students" onChange={() => {}} options={['All users', 'All students', 'All recruiters', 'Company owners', 'Free-plan companies']} /></Field><Field label="Channel"><Select value="In-app + email" onChange={() => {}} options={['In-app', 'Email', 'In-app + email']} /></Field></div>
          <Field label="Title"><input className="input" defaultValue="Two-column resumes now parse correctly" /></Field>
          <Field label="Message"><textarea rows={4} className="input" defaultValue="We’ve improved resume parsing for two-column templates (e.g. Canva). If your profile looked wrong, re-upload your resume to refresh your match scores." /></Field>
          <div className="flex gap-2"><Button variant="primary" icon={Send} onClick={() => toast('Announcement scheduled for 8,460 students')}>Send</Button><Button onClick={() => toast('Test sent to sana.mirza@hiremind.example.com')}>Send test to me</Button></div>
        </Card>
      )}
      {tab === 'emails' && (
        <Card><Table head={<><Th>Email</Th><Th>Trigger</Th><Th>Sent (30 days)</Th><Th /></>}>{emails.map((e) => <tr key={e.name}><Td className="font-medium"><Mail className="mr-2 inline h-4 w-4 text-ink-400" />{e.name}</Td><Td className="text-ink-600">{e.trigger}</Td><Td>{e.sent.toLocaleString()}</Td><Td><Button size="sm" icon={Pencil}>Edit</Button></Td></tr>)}</Table></Card>
      )}
      {tab === 'channels' && (
        <Card className="divide-y divide-ink-100 p-5"><Toggle label="Email (Resend)" desc="Delivery rate 99.1% · 3 bounces today" checked onChange={() => {}} /><Toggle label="In-app real-time (Socket.IO)" checked onChange={() => {}} /><Toggle label="SMS (not configured)" checked={false} onChange={() => toast('SMS provider not configured')} /></Card>
      )}
    </div>
  );
}

export function AuditPage() {
  return isLive('audit') ? <LiveAuditPage /> : <MockAuditPage />;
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
      <div className="flex flex-col gap-3 sm:flex-row"><SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Actor, action or target" className="flex-1" /><Select value={role} onChange={(v) => { setRole(v); setPage(1); }} options={ROLE_FILTERS} className="sm:w-52" /></div>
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

function MockAuditPage() {
  const { toast } = useApp();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('All');
  const list = auditLogs.filter((l) => (role === 'All' || l.role === role) && `${l.actor} ${l.action} ${l.target}`.toLowerCase().includes(q.toLowerCase()));
  const paged = usePaged(list, 8);
  return (
    <div className="space-y-5">
      <PageHeader title="Audit logs" subtitle="Append-only record of sensitive actions. Retained for 2 years." actions={<Button icon={Download} onClick={() => toast('Audit log exported (CSV)')}>Export</Button>} />
      <div className="flex flex-col gap-3 sm:flex-row"><SearchInput value={q} onChange={setQ} placeholder="Actor, action or target" className="flex-1" /><Select value={role} onChange={setRole} options={['All', 'Super Admin', 'Support Admin', 'Company Owner', 'Hiring Manager', 'System']} className="sm:w-48" /></div>
      <Card>
        <Table head={<><Th>Time</Th><Th>Actor</Th><Th>Action</Th><Th>Target</Th><Th>IP</Th></>}>
          {paged.rows.map((l, i) => <tr key={i}><Td className="whitespace-nowrap font-mono text-xs text-ink-600">{l.at}</Td><Td><p className="font-medium">{l.actor}</p><p className="text-xs text-ink-500">{l.role}</p></Td><Td><code className={cx('rounded px-1.5 py-0.5 text-xs', l.action.includes('impersonate') || l.action.includes('hide') ? 'bg-amber-50 text-amber-800' : 'bg-ink-100')}>{l.action}</code></Td><Td className="text-ink-700">{l.target}</Td><Td className="font-mono text-xs text-ink-500">{l.ip}</Td></tr>)}
        </Table>
        <Pagination {...paged} onChange={paged.setPage} label="entries" />
      </Card>
    </div>
  );
}

export function ActivityPage() {
  const [level, setLevel] = useState('All');
  const health = [{ name: 'API (Express)', icon: Server, v: '42 ms p50', ok: true }, { name: 'MongoDB Atlas', icon: Database, v: '61% storage', ok: true }, { name: 'Redis / queues', icon: Cpu, v: '14 jobs waiting', ok: true }, { name: 'AI service', icon: Cpu, v: '1 degraded model', ok: false }];
  return (
    <div className="space-y-5">
      <PageHeader title="System activity" subtitle="Service health and recent events" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{health.map((h) => <Card key={h.name} className="flex items-center gap-3 p-4"><div className={cx('rounded-lg p-2', h.ok ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600')}><h.icon className="h-5 w-5" /></div><div><p className="text-sm font-medium">{h.name}</p><p className="text-xs text-ink-500">{h.v}</p></div></Card>)}</div>
      <Card>
        <CardHeader title="Event stream · today" action={<Segmented options={['All', 'info', 'warn', 'error']} value={level} onChange={setLevel} />} />
        <div className="divide-y divide-ink-100 font-mono text-xs">
          {systemEvents.filter((e) => level === 'All' || e.level === level).map((e, i) => (
            <div key={i} className="flex gap-4 px-5 py-2.5"><span className="text-ink-400">{e.at}</span><span className={cx('w-12 font-semibold uppercase', e.level === 'error' ? 'text-rose-600' : e.level === 'warn' ? 'text-amber-600' : 'text-sky-600')}>{e.level}</span><span className="w-24 text-ink-500">{e.service}</span><span className="flex-1 font-sans text-sm text-ink-800">{e.text}</span></div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function SecurityPage() {
  const { toast } = useApp();
  const [s, setS] = useState({ adminMfa: true, recruiterMfa: false, lockout: true, newDevice: true, ipAllow: false });
  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title="Security settings" actions={<Button variant="primary" onClick={() => toast('Security settings saved')}>Save</Button>} />
      <Card className="p-5">
        <p className="text-sm font-semibold">Authentication</p>
        <div className="mt-2 divide-y divide-ink-100">
          <Toggle label="Require 2FA for admins" checked={s.adminMfa} onChange={(v) => setS({ ...s, adminMfa: v })} />
          <Toggle label="Require 2FA for recruiters" desc="Currently 71% of recruiters have 2FA on" checked={s.recruiterMfa} onChange={(v) => setS({ ...s, recruiterMfa: v })} />
          <Toggle label="Lock account after 5 failed logins (15 min)" checked={s.lockout} onChange={(v) => setS({ ...s, lockout: v })} />
          <Toggle label="Email users on new-device login" checked={s.newDevice} onChange={(v) => setS({ ...s, newDevice: v })} />
          <Toggle label="Restrict admin panel to office IPs" checked={s.ipAllow} onChange={(v) => setS({ ...s, ipAllow: v })} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3"><Field label="Access token lifetime"><Select value="15 minutes" onChange={() => {}} options={['5 minutes', '15 minutes', '30 minutes']} /></Field><Field label="Refresh token lifetime"><Select value="7 days" onChange={() => {}} options={['1 day', '7 days', '30 days']} /></Field><Field label="Min password length"><input className="input" defaultValue="10" /></Field></div>
      </Card>
      <Card className="p-5">
        <p className="text-sm font-semibold">Rate limits & data</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2"><Field label="API requests / min / user"><input className="input" defaultValue="120" /></Field><Field label="AI requests / min / company"><input className="input" defaultValue="30" /></Field><Field label="Anonymize rejected applications after"><Select value="12 months" onChange={() => {}} options={['6 months', '12 months', '24 months']} /></Field><Field label="Audit log retention"><Select value="2 years" onChange={() => {}} options={['1 year', '2 years', '5 years']} /></Field></div>
      </Card>
    </div>
  );
}
