import { useState } from 'react';
import { UserPlus, MoreHorizontal, FileText, Download, Clock, Plus, GripVertical, Trash2, Mail, CheckCircle2 } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, Avatar, Field, Select, Modal, Toggle, Tabs, PageHeader, Table, Th, Td, Menu, CompanyLogo, AITag } from '../../components/ui';
import { team as seedTeam, emailTemplates, STAGES } from '../../data/activity';
import { companyById } from '../../data/companies';
import { ROLES } from '../../data/admin';

export function CompanyPage() {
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

export function TeamPage() {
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

export function SettingsPage() {
  const { toast } = useApp();
  const [tab, setTab] = useState('pipeline');
  const [stages, setStages] = useState([...STAGES.slice(0, 3), 'Technical interview', 'Final interview', ...STAGES.slice(4)]);
  const [newStage, setNewStage] = useState('');
  const [ai, setAi] = useState({ autoRank: true, summaries: true, blind: false, knockout: true, kit: true, insights: true });
  const move = (i, d) => { const s = [...stages]; [s[i], s[i + d]] = [s[i + d], s[i]]; setStages(s); };
  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader title="Settings" />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'pipeline', label: 'Pipeline stages' }, { key: 'ai', label: 'AI settings', ai: true }, { key: 'templates', label: 'Email templates' }, { key: 'notifications', label: 'Notifications' }]} />
      {tab === 'pipeline' && (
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
          <div className="divide-y divide-ink-100">
            <Toggle label="Rank applicants automatically" desc="Score and tier every new applicant with the explainable matching engine" checked={ai.autoRank} onChange={(v) => setAi({ ...ai, autoRank: v })} />
            <Toggle label="Generate evaluation summaries" desc="Evidence-cited summaries for Strong and Possible tiers" checked={ai.summaries} onChange={(v) => setAi({ ...ai, summaries: v })} />
            <Toggle label="Blind review by default" desc="Hide names until a candidate is shortlisted" checked={ai.blind} onChange={(v) => setAi({ ...ai, blind: v })} />
            <Toggle label="Flag knockout answers" desc="Flags candidates who fail a knockout question. HireMind never auto-rejects." checked={ai.knockout} onChange={(v) => setAi({ ...ai, knockout: v })} />
            <Toggle label="Attach AI interview kits" desc="Add generated questions to every interview scorecard" checked={ai.kit} onChange={(v) => setAi({ ...ai, kit: v })} />
            <Toggle label="Weekly AI insights email" checked={ai.insights} onChange={(v) => setAi({ ...ai, insights: v })} />
          </div>
          <div className="mt-4 rounded-lg bg-ink-50 p-3 text-xs text-ink-600">AI usage this month: <b>1,214 of 3,000</b> screenings on the Growth plan.</div>
        </Card>
      )}
      {tab === 'templates' && (
        <div className="space-y-3">{emailTemplates.map((t) => (
          <Card key={t.id} className="p-5"><div className="flex items-center justify-between"><p className="text-sm font-semibold">{t.name}</p><Button size="sm" onClick={() => toast('Template saved')}>Save</Button></div>
            <Field label="Subject"><input className="input mt-2" defaultValue={t.subject} /></Field>
            <div className="mt-2"><Field label="Body" hint="Variables: {{first_name}}, {{job_title}}, {{company}}, {{date}}, {{time}}, {{recruiter_name}}"><textarea rows={5} className="input font-mono text-xs" defaultValue={t.body} /></Field></div>
          </Card>
        ))}</div>
      )}
      {tab === 'notifications' && (
        <Card className="divide-y divide-ink-100 p-5">
          {['New Strong-tier applicant', 'Candidate replies to a message', 'Interview confirmed or rescheduled', 'Scorecard submitted', 'Job deadline in 5 days', 'Daily digest (8:00)'].map((n, i) => <Toggle key={n} label={n} checked={i !== 5} onChange={() => toast('Preference saved')} />)}
        </Card>
      )}
    </div>
  );
}
