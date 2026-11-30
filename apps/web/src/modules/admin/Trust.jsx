import { useState } from 'react';
import { EyeOff, Check, Trash2, ShieldAlert, Send, Wand2, Link2, Flag } from 'lucide-react';
import { AreaChart, Area, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, ComposedChart, Bar } from 'recharts';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, StatusBadge, Avatar, Segmented, Select, PageHeader, AITag, AIPanel, Modal, Field, Table, Th, Td } from '../../components/ui';
import { anomalySeries } from '../../data/admin';
import { cx } from '../../lib/format';

const riskTone = (r) => (r >= 70 ? 'bad' : r >= 40 ? 'warn' : 'default');

export function ModerationPage() {
  const { moderation, moderate, toast } = useApp();
  const [filter, setFilter] = useState('Pending');
  const list = moderation.filter((m) => (filter === 'Pending' ? !m.decision : filter === 'All' ? true : m.decision)).sort((a, b) => b.risk - a.risk);
  return (
    <div className="space-y-5">
      <PageHeader title="Job moderation" subtitle="Every new job is scored by the fraud classifier and bias checker. High-risk posts are hidden until reviewed." />
      <Segmented options={['Pending', 'Reviewed', 'All']} value={filter} onChange={setFilter} />
      <div className="space-y-4">
        {list.map((m) => (
          <Card key={m.id} className={cx('p-5', m.decision && 'opacity-60')}>
            <div className="flex flex-col gap-4 lg:flex-row">
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{m.title}</p>{m.decision && <StatusBadge status={m.decision} />}</div>
                <p className="text-xs text-ink-500">{m.company} · posted {m.posted}</p>
                <blockquote className="mt-3 border-l-2 border-ink-200 pl-3 text-sm italic text-ink-600">{m.excerpt}</blockquote>
              </div>
              <div className="w-full rounded-xl bg-ai-50/50 p-4 ring-1 ring-ai-100 lg:w-80">
                <div className="flex items-center justify-between"><AITag>{m.category}</AITag><Badge tone={riskTone(m.risk)}>Risk {m.risk}</Badge></div>
                <ul className="mt-3 space-y-1.5 text-xs text-ink-700">{m.signals.map((s) => <li key={s} className="flex gap-1.5"><Flag className="mt-0.5 h-3 w-3 shrink-0 text-rose-400" />{s}</li>)}</ul>
                {!m.decision && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button size="sm" icon={Check} onClick={() => { moderate(m.id, 'Approved'); toast('Job approved and published'); }}>Approve</Button>
                    <Button size="sm" icon={EyeOff} onClick={() => { moderate(m.id, 'Hidden'); toast('Job hidden · company asked to edit'); }}>Hide & request edit</Button>
                    <Button size="sm" variant="danger" icon={Trash2} onClick={() => { moderate(m.id, 'Removed'); toast('Job removed · applicants notified'); }}>Remove</Button>
                  </div>
                )}
              </div>
            </div>
          </Card>
        ))}
        {!list.length && <Card className="p-8 text-center text-sm text-ink-500">Nothing to review.</Card>}
      </div>
    </div>
  );
}

export function RiskPage() {
  const { riskFlags, resolveRisk, toast } = useApp();
  return (
    <div className="space-y-5">
      <PageHeader title="Risk center" subtitle="Unusual activity detected by anomaly models. Alerts go to review — nothing is banned automatically." />
      <Card>
        <CardHeader title="Signups vs flagged accounts (14 days)" subtitle="The Nov 29 spike combines a marketing campaign with a coordinated fake-company signup" />
        <div className="h-60 px-2 pb-3">
          <ResponsiveContainer>
            <ComposedChart data={anomalySeries} margin={{ left: -10, right: 0 }}>
              <CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="day" tick={{ fontSize: 11, fill: '#71717f' }} axisLine={false} tickLine={false} /><YAxis yAxisId="l" tick={{ fontSize: 11, fill: '#71717f' }} axisLine={false} tickLine={false} /><YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: '#71717f' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} /><Legend wrapperStyle={{ fontSize: 11 }} />
              <Area yAxisId="l" dataKey="signups" name="Signups" stroke="#1f7a72" fill="#d7f2ee" />
              <Bar yAxisId="r" dataKey="flagged" name="Flagged" fill="#f43f5e" radius={[3, 3, 0, 0]} barSize={10} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <div className="space-y-3">
        {riskFlags.map((r) => (
          <Card key={r.id} className={cx('flex flex-col gap-4 p-5 md:flex-row md:items-center', r.status !== 'Open' && 'opacity-60')}>
            <div className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-lg font-semibold', r.score >= 70 ? 'bg-rose-50 text-rose-700' : r.score >= 45 ? 'bg-amber-50 text-amber-700' : 'bg-ink-100 text-ink-600')}>{r.score}</div>
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold">{r.subject}</p><Badge tone="ai">{r.type}</Badge><StatusBadge status={r.status} /></div>
              <p className="text-xs text-ink-500">Detected {r.detected}</p>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-700">{r.signals.map((s) => <li key={s}>· {s}</li>)}</ul>
            </div>
            {r.status === 'Open' && <div className="flex gap-2"><Button size="sm" variant="danger" icon={ShieldAlert} onClick={() => { resolveRisk(r.id, 'Action taken'); toast('Account restricted · audit entry created'); }}>Restrict</Button><Button size="sm" onClick={() => { resolveRisk(r.id, 'Resolved'); toast('Marked as false positive · model feedback recorded'); }}>False positive</Button></div>}
          </Card>
        ))}
      </div>
    </div>
  );
}

const REPLIES = {
  'Resume parsing': 'Hi {name}, thanks for reporting this. Two-column templates (often from Canva) can confuse our parser. We’ve re-processed your resume with layout detection, and you can correct any field under Resumes → Review extracted info. Your match scores update immediately after corrections.',
  'Account & verification': 'Hi {name}, your company’s verification expired after 12 months and needs a quick renewal. Please upload a current NTN certificate under Company → Verification; we review renewals within 4 business hours.',
  Billing: 'Hi {name}, sorry about this. I can see two charges of PKR 999 on Nov 29. The second is a duplicate and has been refunded; it will appear on your statement within 5–7 business days.',
  'Fraud report': 'Hi {name}, thank you for reporting this — please don’t pay anything. HireMind employers never ask for fees. We have hidden this company’s jobs and are investigating the account.',
  'Product question': 'Hi {name}, your match score combines skills (40%), semantic fit (25%), experience (20%), education (10%) and location (5%). Open any job and click a row in the breakdown to see exactly what was counted.',
};

export function TicketsPage() {
  const { tickets, updateTicket, toast } = useApp();
  const [cat, setCat] = useState('All');
  const [sel, setSel] = useState(tickets[0].id);
  const [reply, setReply] = useState('');
  const t = tickets.find((x) => x.id === sel);
  const cats = ['All', ...new Set(tickets.map((x) => x.aiCategory))];
  const order = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
  const list = tickets.filter((x) => cat === 'All' || x.aiCategory === cat).sort((a, b) => (a.status === 'Resolved') - (b.status === 'Resolved') || order[a.aiPriority] - order[b.aiPriority]);
  return (
    <div className="space-y-5">
      <PageHeader title="Support tickets" subtitle="AI categorizes and prioritizes every ticket on arrival and drafts a reply. Agents review before sending." />
      <div className="flex flex-wrap gap-2">{cats.map((c) => <button key={c} onClick={() => setCat(c)} className={cx('rounded-full px-3 py-1 text-xs font-medium ring-1', cat === c ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-ink-600 ring-ink-200')}>{c}</button>)}</div>
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="divide-y divide-ink-100 lg:col-span-2">
          {list.map((x) => (
            <button key={x.id} onClick={() => { setSel(x.id); setReply(''); }} className={cx('w-full px-4 py-3 text-left', sel === x.id ? 'bg-brand-50' : 'hover:bg-ink-50')}>
              <div className="flex items-center justify-between gap-2"><span className="text-xs text-ink-500">{x.id} · {x.created.slice(5)}</span><Badge tone={x.aiPriority === 'Urgent' ? 'bad' : x.aiPriority === 'High' ? 'warn' : x.aiPriority === 'Medium' ? 'info' : 'default'}>{x.aiPriority}</Badge></div>
              <p className="mt-1 truncate text-sm font-medium">{x.subject}</p>
              <div className="mt-1 flex items-center gap-2 text-xs"><span className="text-ai-700">{x.aiCategory}</span><span className="text-ink-400">· {x.from} ({x.role})</span>{x.status === 'Resolved' && <Badge tone="good">Resolved</Badge>}</div>
            </button>
          ))}
        </Card>
        <div className="space-y-4 lg:col-span-3">
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-ink-500">{t.id} · {t.created}</p><p className="text-base font-semibold">{t.subject}</p><p className="text-sm text-ink-500">{t.from} · {t.role}</p></div><StatusBadge status={t.status} /></div>
            <p className="mt-4 rounded-lg bg-ink-50 p-4 text-sm text-ink-800">{t.body}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Field label="Status"><Select value={t.status} onChange={(v) => { updateTicket(t.id, { status: v }); toast(`Ticket ${v.toLowerCase()}`); }} options={['Open', 'In progress', 'Resolved']} /></Field>
              <Field label="Assignee"><Select value={t.assignee || ''} onChange={(v) => updateTicket(t.id, { assignee: v })} options={[{ value: '', label: 'Unassigned' }, 'Sana Mirza', 'Usama Tahir', 'Hiba Rauf']} /></Field>
              <Field label="Category (correct the AI)"><Select value={t.aiCategory} onChange={(v) => { updateTicket(t.id, { aiCategory: v }); toast('Category corrected · used to retrain triage', 'ai'); }} options={Object.keys(REPLIES)} /></Field>
            </div>
          </Card>
          <AIPanel title="AI triage" subtitle={`Model triage-zs-0.4 · confidence ${Math.round(t.confidence * 100)}%`}>
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100"><p className="text-xs text-ink-500">Category</p><p className="font-medium">{t.aiCategory}</p></div>
              <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100"><p className="text-xs text-ink-500">Priority</p><p className="font-medium">{t.aiPriority}</p><p className="text-[11px] text-ink-500">{t.aiPriority === 'Urgent' ? 'Possible fraud affecting users' : t.aiPriority === 'High' ? 'Money or blocked work' : 'Standard'}</p></div>
              <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100"><p className="text-xs text-ink-500">Sentiment</p><p className="font-medium">{t.sentiment}</p></div>
            </div>
            {t.similar.length > 0 && <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-600"><Link2 className="h-3.5 w-3.5" />Similar resolved tickets: {t.similar.join(', ')}</p>}
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between"><p className="text-xs font-semibold">Reply</p><Button size="sm" variant="aiSoft" icon={Wand2} onClick={() => setReply(REPLIES[t.aiCategory].replace('{name}', t.from.split(' ')[0]))}>Draft reply</Button></div>
              <textarea rows={5} className="input" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply or let AI draft one from the ticket and help-center articles…" />
              <div className="mt-2 flex justify-end"><Button variant="primary" icon={Send} disabled={!reply} onClick={() => { updateTicket(t.id, { status: 'In progress' }); setReply(''); toast('Reply sent'); }}>Send reply</Button></div>
            </div>
          </AIPanel>
        </div>
      </div>
    </div>
  );
}

export function ComplaintsPage() {
  const { complaints, updateComplaint, toast } = useApp();
  const [open, setOpen] = useState(null);
  return (
    <div className="space-y-5">
      <PageHeader title="Complaints" subtitle="Reports about users, companies and job posts." />
      <Card>
        <Table head={<><Th>ID</Th><Th>Against</Th><Th>Reported by</Th><Th>Type</Th><Th>Date</Th><Th>Status</Th><Th /></>}>
          {complaints.map((c) => <tr key={c.id} className="hover:bg-ink-50/50"><Td className="font-mono text-xs">{c.id}</Td><Td className="font-medium">{c.against}</Td><Td>{c.by}</Td><Td>{c.type}</Td><Td className="text-ink-600">{c.date}</Td><Td><StatusBadge status={c.status} /></Td><Td><Button size="sm" onClick={() => setOpen(c)}>Review</Button></Td></tr>)}
        </Table>
      </Card>
      <Modal open={!!open} onClose={() => setOpen(null)} title={`${open?.id} · ${open?.type}`} subtitle={`Against ${open?.against} · reported by ${open?.by}`}
        footer={<><Button onClick={() => { updateComplaint(open.id, 'Investigating'); setOpen(null); toast('Marked as investigating'); }}>Investigate</Button><Button variant="danger" onClick={() => { updateComplaint(open.id, 'Action taken'); setOpen(null); toast('Action recorded'); }}>Take action</Button><Button variant="primary" onClick={() => { updateComplaint(open.id, 'Resolved'); setOpen(null); toast('Complaint resolved'); }}>Resolve</Button></>}>
        <p className="text-sm text-ink-700">{open?.detail}</p>
        <Field label="Resolution note"><textarea rows={3} className="input mt-3" /></Field>
      </Modal>
    </div>
  );
}
