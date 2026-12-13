import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, isLive } from '../../api';
import { useAuth } from '../../auth/AuthProvider';
import { fmtDate, daysAgo } from '../../lib/format';
import { UserPlus, MoreHorizontal, FileText, Download, Clock, Plus, GripVertical, Trash2, Mail, CheckCircle2, Upload } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { useBlind } from './shared';
import { cx } from '../../lib/format';
import { Card, CardHeader, Button, Badge, Avatar, Field, Select, Modal, Toggle, Tabs, PageHeader, Table, Th, Td, Menu, CompanyLogo, AITag, Skeleton, EmptyState } from '../../components/ui';
import { team as seedTeam, emailTemplates, STAGES } from '../../data/activity';
import { companyById } from '../../data/companies';
import { ROLES } from '../../data/admin';

export function CompanyPage() {
  return isLive('companies') ? <LiveCompanyPage /> : <MockCompanyPage />;
}

function LiveCompanyPage() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const { can } = useAuth();
  const { data, isLoading, error } = useQuery({ queryKey: ['company', 'me'], queryFn: api.companies.mine });
  const [f, setF] = useState(null);
  const [docs, setDocs] = useState([]);
  const [uploading, setUploading] = useState(false);
  const c = data?.company;
  if (isLoading) return <div className="max-w-4xl space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full" /></div>;
  if (error) return <Card><EmptyState title="Couldn’t load your company" body={error.message} /></Card>;
  const form = f || { name: c.name || '', website: c.website || '', industry: c.industry || '', size: c.size || '', location: c.location || '', founded: c.founded || '', about: c.about || '', benefits: (c.benefits || []).join('\n'), techStack: (c.techStack || []).join(', ') };
  const set = (k, v) => setF({ ...form, [k]: v });
  const editable = can('company.manage');
  const save = async () => {
    try {
      await api.companies.update({ name: form.name, website: form.website, industry: form.industry, size: form.size, location: form.location, about: form.about, ...(form.founded ? { founded: Number(form.founded) } : {}), benefits: form.benefits.split('\n').map((x) => x.trim()).filter(Boolean), techStack: form.techStack.split(',').map((x) => x.trim()).filter(Boolean) });
      await qc.invalidateQueries({ queryKey: ['company', 'me'] }); setF(null); toast('Company profile saved');
    } catch (e) { toast(e.message, 'bad'); }
  };
  const upload = async (file) => {
    if (!file) return;
    setUploading(true);
    try { const r = await api.files.upload(file, 'verification-document'); setDocs((d) => [...d, r.file]); } catch (e) { toast(e.message, 'bad'); } finally { setUploading(false); }
  };
  const submit = async () => {
    try { await api.companies.submitVerification(docs.map((d) => d.id)); setDocs([]); await qc.invalidateQueries({ queryKey: ['company', 'me'] }); toast('Submitted for verification · usually reviewed within 1 business day'); } catch (e) { toast(e.message, 'bad'); }
  };
  const status = c.verification?.status || c.verificationStatus;
  const STATUS = { verified: ['good', 'Verified'], pending: ['warn', 'Under review'], unverified: ['default', 'Not verified'], rejected: ['bad', 'Rejected'] }[status] || ['default', status];
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Company profile" subtitle="Shown to candidates on every job and on your public company page." actions={editable && <Button variant="primary" disabled={!f} onClick={save}>Save changes</Button>} />
      <Card className="p-5">
        <div className="flex items-center gap-4"><CompanyLogo company={{ initials: c.initials || '?', color: c.color || 'bg-ink-500' }} size="lg" /><div><p className="font-semibold">{c.name}</p><Badge tone={STATUS[0]}>{STATUS[1]}</Badge></div></div>
        <fieldset disabled={!editable} className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Company name"><input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Website"><input className="input" value={form.website} onChange={(e) => set('website', e.target.value)} /></Field>
          <Field label="Industry"><input className="input" value={form.industry} onChange={(e) => set('industry', e.target.value)} /></Field>
          <Field label="Company size"><Select value={form.size} onChange={(v) => set('size', v)} options={['', '1–10 employees', '20–50 employees', '50–100 employees', '120–200 employees', '200–500 employees', '500+ employees']} /></Field>
          <Field label="Headquarters"><input className="input" value={form.location} onChange={(e) => set('location', e.target.value)} /></Field>
          <Field label="Founded"><input className="input" inputMode="numeric" value={form.founded} onChange={(e) => set('founded', e.target.value.replace(/\D/g, '').slice(0, 4))} /></Field>
          <div className="sm:col-span-2"><Field label="About"><textarea rows={4} className="input" value={form.about} onChange={(e) => set('about', e.target.value)} /></Field></div>
          <div className="sm:col-span-2"><Field label="Benefits (one per line)"><textarea rows={4} className="input" value={form.benefits} onChange={(e) => set('benefits', e.target.value)} /></Field></div>
          <div className="sm:col-span-2"><Field label="Tech stack (comma-separated)"><input className="input" value={form.techStack} onChange={(e) => set('techStack', e.target.value)} /></Field></div>
        </fieldset>
        {!editable && <p className="mt-3 text-xs text-ink-500">Only the company owner can edit this profile.</p>}
      </Card>
      <Card className="p-5">
        <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Verification</h3><Badge tone={STATUS[0]}>{STATUS[1]}</Badge></div>
        <p className="mt-1 text-sm text-ink-600">{status === 'verified' ? 'Your company is verified. Candidates see a verified badge on your jobs.' : status === 'pending' ? 'Your documents are with the HireMind team for review.' : c.verification?.note ? `${status === 'rejected' ? 'Your last request was rejected' : 'The HireMind team asked for more information'}: ${c.verification.note} Upload the documents below and submit again.` : 'Upload your SECP incorporation certificate, NTN certificate or a utility bill for your office (PDF, PNG or JPG, up to 5 MB each). Jobs can be published once you’re verified.'}</p>
        {c.verification?.documents?.length > 0 && <ul className="mt-3 space-y-1 text-sm">{c.verification.documents.map((d) => <li key={d.id} className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" />{d.name}</li>)}</ul>}
        {editable && status !== 'verified' && status !== 'pending' && (
          <div className="mt-4 space-y-3">
            {docs.map((d) => <p key={d.id} className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-emerald-600" />{d.name} <span className="text-xs text-ink-400">({Math.round(d.size / 1024)} KB)</span></p>)}
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-ink-200 px-3 py-2 text-sm font-medium hover:bg-ink-50"><Upload className="h-4 w-4" />{uploading ? 'Uploading…' : 'Upload document'}<input type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" disabled={uploading} onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} /></label>
              <Button variant="primary" disabled={!docs.length} onClick={submit}>Submit for verification</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

const ROLE_OPTIONS = [{ value: 'owner', label: 'Company Owner' }, { value: 'recruiter', label: 'Recruiter' }, { value: 'hiringManager', label: 'Hiring Manager' }, { value: 'interviewer', label: 'Interviewer' }];

export function TeamPage() {
  return isLive('companies') ? <LiveTeamPage /> : <MockTeamPage />;
}

function LiveTeamPage() {
  const { toast } = useApp();
  const { can } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['company', 'members'], queryFn: api.companies.members });
  const [invite, setInvite] = useState(false);
  const [form, setForm] = useState({ email: '', companyRole: 'interviewer' });
  const [remove, setRemove] = useState(null);
  const manage = can('team.manage');
  const refresh = () => qc.invalidateQueries({ queryKey: ['company', 'members'] });
  const run = async (fn, msg) => { try { await fn(); await refresh(); toast(msg); return true; } catch (e) { toast(e.message, 'bad'); return false; } };
  const ago = (d) => (d ? daysAgo(d.slice(0, 10)) : 'Never signed in');
  return (
    <div className="space-y-6">
      <PageHeader title="Team" subtitle="Invite colleagues and control what they can do." actions={manage && <Button variant="primary" icon={UserPlus} onClick={() => setInvite(true)}>Invite member</Button>} />
      <Card>
        {isLoading ? <div className="space-y-2 p-5">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div> : error ? <EmptyState title="Couldn’t load your team" body={error.message} /> : (
          <Table head={<><Th>Member</Th><Th>Role</Th><Th>Assigned jobs</Th><Th>Last active</Th><Th /></>}>
            {data.members.map((m) => (
              <tr key={m.id}>
                <Td><div className="flex items-center gap-3"><Avatar name={m.name} size="sm" /><div><p className="font-medium">{m.name}{m.isYou && <span className="ml-1 text-xs text-ink-400">(you)</span>}</p><p className="text-xs text-ink-500">{m.title ? `${m.title} · ` : ''}{m.email}</p></div></div></Td>
                <Td>{manage && !m.isYou ? <Select value={m.companyRole} onChange={(v) => run(() => api.companies.setRole(m.id, v), `${m.name} is now ${ROLE_OPTIONS.find((r) => r.value === v).label}`)} options={ROLE_OPTIONS} className="w-44" /> : m.role}</Td>
                <Td>{m.jobs}</Td>
                <Td className="text-ink-600">{ago(m.lastActive)}</Td>
                <Td>{manage && !m.isYou && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setRemove(m)}>Remove</Button>}</Td>
              </tr>
            ))}
            {data.invitations.map((i) => (
              <tr key={i.id} className="bg-ink-50/50">
                <Td><div className="flex items-center gap-3"><div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-100"><Mail className="h-4 w-4 text-ink-500" /></div><div><p className="font-medium">{i.email}</p><p className="text-xs text-ink-500">Invitation pending · expires {fmtDate(i.expiresAt.slice(0, 10))}</p></div></div></Td>
                <Td>{i.role}</Td><Td>—</Td><Td className="text-ink-600">Invited</Td>
                <Td>{manage && <Button size="sm" variant="ghost" onClick={() => run(() => api.companies.revokeInvite(i.id), 'Invitation revoked')}>Revoke</Button>}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Card>
        <CardHeader title="What each role can do" />
        <div className="grid gap-3 px-5 pb-5 md:grid-cols-4">
          {['Company Owner', 'Recruiter', 'Hiring Manager', 'Interviewer'].map((r) => <div key={r} className="rounded-lg border border-ink-200 p-3"><p className="text-sm font-semibold">{r}</p><ul className="mt-2 space-y-1 text-xs text-ink-600">{ROLES[r].map((p) => <li key={p}>· {p.replace('.', ': ')}</li>)}</ul></div>)}
        </div>
      </Card>
      <Modal open={invite} onClose={() => setInvite(false)} size="sm" title="Invite a team member" footer={<><Button onClick={() => setInvite(false)}>Cancel</Button><Button variant="primary" disabled={!/^\S+@\S+\.\S+$/.test(form.email)} onClick={async () => { if (await run(() => api.companies.invite(form.email.trim(), form.companyRole), `Invitation sent to ${form.email}`)) { setInvite(false); setForm({ email: '', companyRole: 'interviewer' }); } }}>Send invite</Button></>}>
        <div className="space-y-4"><Field label="Work email"><input className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@company.com" /></Field><Field label="Role"><Select value={form.companyRole} onChange={(v) => setForm({ ...form, companyRole: v })} options={ROLE_OPTIONS.slice(1)} /></Field><p className="text-xs text-ink-500">They get an email link valid for 7 days to create their account and join your team.</p></div>
      </Modal>
      <Modal open={!!remove} onClose={() => setRemove(null)} size="sm" title={`Remove ${remove?.name}?`} footer={<><Button onClick={() => setRemove(null)}>Cancel</Button><Button variant="danger" onClick={async () => { if (await run(() => api.companies.remove(remove.id), `${remove.name} removed from the team`)) setRemove(null); }}>Remove</Button></>}>
        <p className="text-sm text-ink-600">They’ll be signed out and lose access to your company’s jobs and candidates. Their past notes and scorecards stay.</p>
      </Modal>
    </div>
  );
}

function MockCompanyPage() {
  const { toast } = useApp();
  const c = companyById('comp-001');
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Company profile" subtitle="Shown to candidates on every job and on your public company page." actions={<Button variant="primary" onClick={() => toast('Company profile saved')}>Save changes</Button>} />
      <Card className="p-5">
        <div className="flex items-center gap-4"><CompanyLogo company={c} size="lg" /><div><p className="font-semibold">{c.name}</p><p className="flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Verified by HireMind on Feb 14, 2025</p></div><Button size="sm" className="ml-auto">Change logo</Button></div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Company name"><input className="input" defaultValue={c.name} /></Field>
          <Field label="Website"><input className="input" defaultValue={c.website} /></Field>
          <Field label="Industry"><input className="input" defaultValue={c.industry} /></Field>
          <Field label="Company size"><Select value={c.size} onChange={() => {}} options={['1–10 employees', '20–50 employees', '50–100 employees', '120–200 employees', '200–500 employees']} /></Field>
          <Field label="Headquarters"><input className="input" defaultValue={c.location} /></Field>
          <Field label="Founded"><input className="input" defaultValue={c.founded} /></Field>
          <div className="sm:col-span-2"><Field label="About"><textarea rows={4} className="input" defaultValue={c.about} /></Field></div>
          <div className="sm:col-span-2"><Field label="Benefits (one per line)"><textarea rows={4} className="input" defaultValue={c.benefits.join('\n')} /></Field></div>
          <div className="sm:col-span-2"><Field label="Tech stack"><input className="input" defaultValue={c.techStack.join(', ')} /></Field></div>
        </div>
      </Card>
    </div>
  );
}

function MockTeamPage() {
  const { toast } = useApp();
  const [team, setTeam] = useState(seedTeam);
  const [invite, setInvite] = useState(false);
  const [form, setForm] = useState({ email: '', role: 'Interviewer' });
  return (
    <div className="space-y-6">
      <PageHeader title="Team" subtitle="Invite colleagues and control what they can do." actions={<Button variant="primary" icon={UserPlus} onClick={() => setInvite(true)}>Invite member</Button>} />
      <Card>
        <Table head={<><Th>Member</Th><Th>Role</Th><Th>Assigned jobs</Th><Th>Last active</Th><Th /></>}>
          {team.map((m) => (
            <tr key={m.id}>
              <Td><div className="flex items-center gap-3"><Avatar name={m.name} size="sm" /><div><p className="font-medium">{m.name}</p><p className="text-xs text-ink-500">{m.title} · {m.email}</p></div></div></Td>
              <Td><Select value={m.role} onChange={(v) => { setTeam(team.map((x) => (x.id === m.id ? { ...x, role: v } : x))); toast(`${m.name} is now ${v}`); }} options={['Company Owner', 'Recruiter', 'Hiring Manager', 'Interviewer']} className="w-44" /></Td>
              <Td>{m.jobs}</Td>
              <Td className="text-ink-600">{m.lastActive}</Td>
              <Td><Menu trigger={<Button size="sm" variant="ghost" icon={MoreHorizontal} />} items={[{ label: 'Resend invite', icon: Mail, onClick: () => toast('Invite resent') }, '-', { label: 'Remove from team', icon: Trash2, danger: true, onClick: () => { setTeam(team.filter((x) => x.id !== m.id)); toast(`${m.name} removed`); } }]} /></Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card>
        <CardHeader title="What each role can do" />
        <div className="grid gap-3 px-5 pb-5 md:grid-cols-4">
          {['Company Owner', 'Recruiter', 'Hiring Manager', 'Interviewer'].map((r) => <div key={r} className="rounded-lg border border-ink-200 p-3"><p className="text-sm font-semibold">{r}</p><ul className="mt-2 space-y-1 text-xs text-ink-600">{ROLES[r].map((p) => <li key={p}>· {p.replace('.', ': ')}</li>)}</ul></div>)}
        </div>
      </Card>
      <Modal open={invite} onClose={() => setInvite(false)} size="sm" title="Invite a team member" footer={<><Button onClick={() => setInvite(false)}>Cancel</Button><Button variant="primary" disabled={!form.email.includes('@')} onClick={() => { setTeam([...team, { id: `u-${Date.now()}`, name: form.email.split('@')[0].replace('.', ' ').replace(/\b\w/g, (c) => c.toUpperCase()), email: form.email, role: form.role, title: 'Invited', jobs: 0, lastActive: 'Invite pending' }]); setInvite(false); toast('Invitation sent'); }}>Send invite</Button></>}>
        <div className="space-y-4"><Field label="Work email"><input className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@nexora.example.com" /></Field><Field label="Role"><Select value={form.role} onChange={(v) => setForm({ ...form, role: v })} options={['Recruiter', 'Hiring Manager', 'Interviewer']} /></Field></div>
      </Modal>
    </div>
  );
}

export function ReportsPage() {
  const { toast } = useApp();
  const reports = [
    { name: 'Hiring funnel by job', desc: 'Stage counts and conversion for every job', schedule: 'Weekly · Monday 9:00' },
    { name: 'Time to hire & time to shortlist', desc: 'Per job and per recruiter', schedule: null },
    { name: 'Source effectiveness', desc: 'Applications, shortlists and hires by source', schedule: 'Monthly' },
    { name: 'AI screening report', desc: 'Tier distribution, AI–recruiter agreement, overrides', schedule: null, ai: true },
    { name: 'Fairness (adverse impact) report', desc: 'Selection rates by self-declared group with 4/5 rule check', schedule: 'Monthly', ai: true },
    { name: 'Rejection reasons', desc: 'Breakdown of reason codes by job and stage', schedule: null },
    { name: 'Interviewer activity', desc: 'Interviews conducted and scorecards submitted on time', schedule: null },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Reports" subtitle="Export or schedule reports for your team." />
      <Card className="divide-y divide-ink-100">
        {reports.map((r) => (
          <div key={r.name} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
            <div className="rounded-lg bg-ink-100 p-2"><FileText className="h-4 w-4 text-ink-600" /></div>
            <div className="flex-1"><p className="flex items-center gap-2 text-sm font-medium">{r.name}{r.ai && <AITag />}</p><p className="text-xs text-ink-500">{r.desc}</p></div>
            {r.schedule ? <Badge tone="brand"><Clock className="h-3 w-3" />{r.schedule}</Badge> : <Button size="sm" variant="ghost" icon={Clock} onClick={() => toast('Schedule set: weekly')}>Schedule</Button>}
            <div className="flex gap-1"><Button size="sm" icon={Download} onClick={() => toast(`${r.name} exported as CSV`)}>CSV</Button><Button size="sm" icon={Download} onClick={() => toast(`${r.name} exported as PDF`)}>PDF</Button></div>
          </div>
        ))}
      </Card>
    </div>
  );
}

const BASES = ['Screening', 'Shortlisted', 'Interview', 'Offer'];
const DemoNote = ({ children = 'Prototype: these settings aren’t saved yet.' }) => <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">{children}</p>;

// Company pipelines (live): Standard plus your own templates. Each custom stage counts as one of HireMind's fixed
// steps, which keeps the rules (allowed moves, what the candidate sees) the same for every company.
function LivePipelineSettings() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const { can } = useAuth();
  const q = useQuery({ queryKey: ['company-pipeline'], queryFn: () => api.recruiting.pipeline() });
  const [draft, setDraft] = useState(null);
  const [pick, setPick] = useState(null);
  const [saving, setSaving] = useState(false);
  if (q.isLoading) return <Card className="p-5"><Skeleton className="h-40" /></Card>;
  if (q.isError) return <Card className="p-5 text-sm text-rose-700">Couldn’t load pipelines: {q.error.message}</Card>;
  const d = draft || { templates: q.data.templates.filter((t) => t.id !== 'standard'), defaultTemplateId: q.data.defaultTemplateId };
  const set = (patch) => setDraft({ ...d, ...patch });
  const editable = can?.('company.manage');
  const current = d.templates.find((t) => t.id === pick) || d.templates[0] || null;
  const middle = current ? current.stages.filter((x) => !['Applied', 'Hired'].includes(x.base)) : [];
  const setMiddle = (m) => set({ templates: d.templates.map((t) => (t === current ? { ...t, stages: [t.stages[0] || { key: 'applied', label: 'Applied', base: 'Applied' }, ...m, { key: 'hired', label: 'Hired', base: 'Hired' }] } : t)) });
  const addTemplate = () => {
    const t = { id: undefined, tmp: `new-${Date.now()}`, name: 'New pipeline', stages: [{ key: 'applied', label: 'Applied', base: 'Applied' }, ...BASES.map((b) => ({ label: b, base: b })), { key: 'hired', label: 'Hired', base: 'Hired' }] };
    setDraft({ ...d, templates: [...d.templates, t] }); setPick(undefined);
  };
  const save = async () => {
    setSaving(true);
    try {
      const body = { defaultTemplateId: d.defaultTemplateId, templates: d.templates.map((t) => ({ ...(t.id ? { id: t.id } : {}), name: t.name, stages: t.stages.filter((x) => !['Applied', 'Hired'].includes(x.base)).map(({ key, label, base }) => ({ ...(key ? { key } : {}), label, base })) })) };
      const r = await api.recruiting.savePipeline(body);
      qc.setQueryData(['company-pipeline'], (old) => ({ ...old, ...r }));
      qc.invalidateQueries({ queryKey: ['job-pipeline'] });
      setDraft(null);
      toast('Pipelines saved');
    } catch (e) { toast(e.message || 'Couldn’t save', 'error'); } finally { setSaving(false); }
  };
  const move = (i, dir) => { const m = [...middle]; [m[i], m[i + dir]] = [m[i + dir], m[i]]; setMiddle(m); };
  return (
    <Card className="p-5">
      <p className="text-sm text-ink-600">Use your own stage names. Applied and Hired are fixed; every stage in between counts as Screening, Shortlisted, Interview or Offer (in that order), which decides the allowed moves and what the candidate sees.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Badge>Standard: {q.data.templates[0].stages.map((x) => x.label).join(' → ')}</Badge>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {d.templates.map((t) => <button key={t.id || t.tmp} onClick={() => setPick(t.id)} className={cx('rounded-lg border px-3 py-1.5 text-sm', t === current ? 'border-brand-400 bg-brand-50 text-brand-800' : 'border-ink-200')}>{t.name}</button>)}
        {editable && <Button size="sm" icon={Plus} onClick={addTemplate}>New pipeline</Button>}
      </div>
      {current ? (
        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Pipeline name"><input aria-label="Pipeline name" className="input" disabled={!editable} value={current.name} onChange={(e) => set({ templates: d.templates.map((t) => (t === current ? { ...t, name: e.target.value } : t)) })} /></Field>
            <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" disabled={!editable || !current.id} checked={d.defaultTemplateId === current.id} onChange={(e) => set({ defaultTemplateId: e.target.checked ? current.id : 'standard' })} className="accent-brand-600" />Default for jobs{!current.id && <span className="text-xs text-ink-400">(save first)</span>}</label>
          </div>
          <div className="rounded-lg border border-dashed border-ink-200 px-3 py-2 text-sm text-ink-500">Applied</div>
          {middle.map((x, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg border border-ink-200 bg-white px-3 py-2"><GripVertical className="h-4 w-4 text-ink-300" />
              <input aria-label={`Stage ${i + 1} name`} className="min-w-0 flex-1 bg-transparent text-sm outline-none" disabled={!editable} value={x.label} maxLength={40} onChange={(e) => setMiddle(middle.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
              <select aria-label={`Stage ${i + 1} counts as`} disabled={!editable} value={x.base} onChange={(e) => setMiddle(middle.map((y, j) => (j === i ? { ...y, base: e.target.value } : y)))} className="rounded-md border border-ink-200 px-2 py-1 text-xs">{BASES.map((b) => <option key={b}>{b}</option>)}</select>
              {editable && <><Button size="sm" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)}>↑</Button><Button size="sm" variant="ghost" disabled={i === middle.length - 1} onClick={() => move(i, 1)}>↓</Button><Button size="sm" variant="ghost" icon={Trash2} aria-label="Remove stage" onClick={() => setMiddle(middle.filter((_, j) => j !== i))} /></>}
            </div>
          ))}
          <div className="rounded-lg border border-dashed border-ink-200 px-3 py-2 text-sm text-ink-500">Hired</div>
          {editable && <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={Plus} onClick={() => setMiddle([...middle, { label: 'New stage', base: middle.at(-1)?.base || 'Screening' }])}>Add stage</Button>
            <Button size="sm" variant="ghost" icon={Trash2} onClick={() => { set({ templates: d.templates.filter((t) => t !== current), defaultTemplateId: d.defaultTemplateId === current.id ? 'standard' : d.defaultTemplateId }); setPick(null); }}>Delete pipeline</Button>
          </div>}
          <p className="text-xs text-ink-500">Deleting a stage doesn’t lose anyone: applicants in it show in the first remaining stage of the same step.</p>
        </div>
      ) : <p className="mt-4 text-sm text-ink-500">No custom pipelines yet — every job uses Standard.</p>}
      {editable ? <Button variant="primary" className="mt-4" disabled={!draft || saving} onClick={save}>{saving ? 'Saving…' : 'Save pipelines'}</Button> : <p className="mt-4 text-xs text-ink-500">Only the company owner can change pipelines.</p>}
    </Card>
  );
}

function LiveBlindSettings() {
  const { toast, reload } = useApp();
  const qc = useQueryClient();
  const auth = useAuth();
  const [blind, setBlind] = useBlind();
  const q = useQuery({ queryKey: ['company-pipeline'], queryFn: () => api.recruiting.pipeline() });
  const editable = auth.can?.('company.manage');
  const mine = auth.user?.recruiterPrefs?.blind ?? null;
  return (
    <div className="divide-y divide-ink-100">
      <Toggle label="Blind review for me" desc={mine === null ? `Following the company default (${q.data?.blindByDefault ? 'on' : 'off'})` : 'Your own choice — overrides the company default'} checked={blind} onChange={(v) => setBlind(v)} />
      {mine !== null && <div className="py-3"><Button size="sm" variant="ghost" onClick={async () => { await api.recruiting.setBlind(null); await auth.refresh(); await reload(); toast('Following the company default'); }}>Follow the company default instead</Button></div>}
      <Toggle label="Blind review by default (company)" desc={editable ? 'For everyone on the team who hasn’t made their own choice. Names, contact details, links, location and résumé files are hidden by the server.' : 'Set by the company owner'} checked={!!q.data?.blindByDefault} disabled={!editable || !q.data} onChange={async (v) => {
        try { await api.recruiting.savePipeline({ templates: q.data.templates.filter((t) => t.id !== 'standard').map((t) => ({ id: t.id, name: t.name, stages: t.stages.filter((x) => !['Applied', 'Hired'].includes(x.base)) })), defaultTemplateId: q.data.defaultTemplateId, blindByDefault: v }); await qc.invalidateQueries({ queryKey: ['company-pipeline'] }); await auth.refresh(); await reload(); toast(`Company default: blind review ${v ? 'on' : 'off'}`); } catch (e) { toast(e.message, 'error'); }
      }} />
    </div>
  );
}

export function SettingsPage() {
  const { toast } = useApp();
  const live = isLive('pipeline');
  const [tab, setTab] = useState('pipeline');
  const [stages, setStages] = useState([...STAGES.slice(0, 3), 'Technical interview', 'Final interview', ...STAGES.slice(4)]);
  const [newStage, setNewStage] = useState('');
  const [ai, setAi] = useState({ autoRank: true, summaries: true, blind: false, knockout: true, kit: true, insights: true });
  const move = (i, d) => { const s = [...stages]; [s[i], s[i + d]] = [s[i + d], s[i]]; setStages(s); };
  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader title="Settings" />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'pipeline', label: 'Pipeline stages' }, { key: 'ai', label: 'AI settings', ai: true }, { key: 'templates', label: 'Email templates' }, { key: 'notifications', label: 'Notifications' }]} />
      {tab === 'pipeline' && live && <LivePipelineSettings />}
      {tab === 'pipeline' && !live && (
        <Card className="p-5">
          <p className="text-sm text-ink-600">Default stages for new jobs. Applied and Hired are fixed; everything between can be renamed and reordered.</p>
          <div className="mt-4 space-y-2">{stages.map((s, i) => (
            <div key={s + i} className="flex items-center gap-2 rounded-lg border border-ink-200 bg-white px-3 py-2"><GripVertical className="h-4 w-4 text-ink-300" />
              <input className="min-w-0 flex-1 bg-transparent text-sm outline-none" value={s} disabled={i === 0 || i === stages.length - 1} onChange={(e) => setStages(stages.map((x, j) => (j === i ? e.target.value : x)))} />
              {i > 0 && i < stages.length - 1 && <><Button size="sm" variant="ghost" disabled={i === 1} onClick={() => move(i, -1)}>↑</Button><Button size="sm" variant="ghost" disabled={i === stages.length - 2} onClick={() => move(i, 1)}>↓</Button><Button size="sm" variant="ghost" icon={Trash2} onClick={() => setStages(stages.filter((_, j) => j !== i))} /></>}
            </div>
          ))}</div>
          <div className="mt-3 flex gap-2"><input className="input" value={newStage} onChange={(e) => setNewStage(e.target.value)} placeholder="New stage, e.g. Take-home assignment" /><Button icon={Plus} onClick={() => { if (newStage) { setStages([...stages.slice(0, -1), newStage, stages.at(-1)]); setNewStage(''); } }}>Add</Button></div>
          <Button variant="primary" className="mt-4" onClick={() => toast('Pipeline stages saved')}>Save</Button>
        </Card>
      )}
      {tab === 'ai' && (
        <Card className="p-5">
          {live && <><p className="text-sm font-semibold">Blind review</p><LiveBlindSettings /><p className="mb-2 mt-5 text-sm font-semibold">Other AI settings</p><DemoNote>Prototype: the toggles below aren’t saved yet. Ranking and cited summaries are always on; HireMind never rejects anyone automatically.</DemoNote></>}
          <div className="divide-y divide-ink-100">
            <Toggle label="Rank applicants automatically" desc="Score and tier every new applicant with the explainable matching engine" checked={ai.autoRank} onChange={(v) => setAi({ ...ai, autoRank: v })} />
            <Toggle label="Generate evaluation summaries" desc="Evidence-cited summaries for Strong and Possible tiers" checked={ai.summaries} onChange={(v) => setAi({ ...ai, summaries: v })} />
            {!live && <Toggle label="Blind review by default" desc="Hide names until a candidate is shortlisted" checked={ai.blind} onChange={(v) => setAi({ ...ai, blind: v })} />}
            <Toggle label="Flag knockout answers" desc="Flags candidates who fail a knockout question. HireMind never auto-rejects." checked={ai.knockout} onChange={(v) => setAi({ ...ai, knockout: v })} />
            <Toggle label="Attach AI interview kits" desc="Add generated questions to every interview scorecard" checked={ai.kit} onChange={(v) => setAi({ ...ai, kit: v })} />
            <Toggle label="Weekly AI insights email" checked={ai.insights} onChange={(v) => setAi({ ...ai, insights: v })} />
          </div>
          <div className="mt-4 rounded-lg bg-ink-50 p-3 text-xs text-ink-600">AI usage this month: <b>1,214 of 3,000</b> screenings on the Growth plan.</div>
        </Card>
      )}
      {tab === 'templates' && (live ? <LiveTemplates /> : (
        <div className="space-y-3"><DemoNote>Prototype: email templates aren’t saved here.</DemoNote>{emailTemplates.map((t) => (
          <Card key={t.id} className="p-5"><div className="flex items-center justify-between"><p className="text-sm font-semibold">{t.name}</p><Button size="sm" onClick={() => toast('Template saved')}>Save</Button></div>
            <Field label="Subject"><input className="input mt-2" defaultValue={t.subject} /></Field>
            <div className="mt-2"><Field label="Body" hint="Variables: {{first_name}}, {{job_title}}, {{company}}, {{date}}, {{time}}, {{recruiter_name}}"><textarea rows={5} className="input font-mono text-xs" defaultValue={t.body} /></Field></div>
          </Card>
        ))}</div>
      ))}
      {tab === 'notifications' && (
        <Card className="divide-y divide-ink-100 p-5"><DemoNote>Prototype: these team notification settings aren’t saved yet. Your own email preferences are in your account settings.</DemoNote>
          {['New Strong-tier applicant', 'Candidate replies to a message', 'Interview confirmed or rescheduled', 'Scorecard submitted', 'Job deadline in 5 days', 'Daily digest (8:00)'].map((n, i) => <Toggle key={n} label={n} checked={i !== 5} onChange={() => toast('Preference saved')} />)}
        </Card>
      )}
    </div>
  );
}

// Company email templates (live, Phase 8): used from Messages → Insert template.
function LiveTemplates() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['email-templates'], queryFn: () => api.hiring.templates() });
  const [edits, setEdits] = useState({});
  const save = async (t) => {
    try { await api.hiring.saveTemplate({ ...t, ...edits[t.id || 'new'] }); setEdits((e) => ({ ...e, [t.id || 'new']: undefined })); qc.invalidateQueries({ queryKey: ['email-templates'] }); toast('Template saved'); } catch (e) { toast(e.message, 'bad'); }
  };
  const remove = async (t) => { try { await api.hiring.deleteTemplate(t.id); qc.invalidateQueries({ queryKey: ['email-templates'] }); toast('Template deleted'); } catch (e) { toast(e.message, 'bad'); } };
  if (q.isLoading) return <Card className="p-5"><Skeleton className="h-32" /></Card>;
  const list = [...(q.data?.templates || []), ...(edits.new ? [{ id: null, name: '', subject: '', body: '' }] : [])];
  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-500">Insert these from Messages. Variables: {'{{first_name}}, {{job_title}}, {{company}}, {{recruiter_name}}, {{interview_type}}, {{date}}, {{time}}'}.</p>
      {list.map((t) => {
        const k = t.id || 'new'; const v = { ...t, ...edits[k] };
        const set = (patch) => setEdits((e) => ({ ...e, [k]: { ...v, ...patch } }));
        return (
          <Card key={k} className="p-5" data-testid="template">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input aria-label="Template name" className="input max-w-xs text-sm font-semibold" value={v.name} onChange={(e) => set({ name: e.target.value })} placeholder="Template name" />
              <div className="flex gap-2">{t.id && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => remove(t)}>Delete</Button>}<Button size="sm" variant="primary" disabled={!edits[k] || v.name.trim().length < 2 || v.body.trim().length < 5} onClick={() => save(v)}>Save</Button></div>
            </div>
            <Field label="Subject"><input aria-label="Template subject" className="input mt-2" value={v.subject} onChange={(e) => set({ subject: e.target.value })} /></Field>
            <div className="mt-2"><Field label="Body"><textarea aria-label="Template body" rows={5} className="input font-mono text-xs" value={v.body} onChange={(e) => set({ body: e.target.value })} /></Field></div>
          </Card>
        );
      })}
      {!edits.new && <Button icon={Plus} onClick={() => setEdits((e) => ({ ...e, new: { name: '', subject: '', body: '' } }))}>New template</Button>}
    </div>
  );
}
