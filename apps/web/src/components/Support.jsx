// Help & support for students and recruiters (Phase 9): contact support, follow replies, see what happened to reports.
// ReportButton: report a job, company or user from wherever it's shown.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag, LifeBuoy, Send, Plus, ShieldAlert } from 'lucide-react';
import { api, isLive } from '../api';
import { useApp } from '../store/AppStore';
import { Card, CardHeader, Button, Badge, StatusBadge, Modal, Field, Select, PageHeader, EmptyState, Skeleton } from './ui';
import { cx } from '../lib/format';

export const supportLive = () => isLive('support');

const REASONS = {
  job: ['Asks for money', 'Fake or misleading', 'Discriminatory', 'Spam', 'Other'],
  company: ['Asks for money', 'Fake or misleading', 'No response after interview', 'Abusive messages', 'Other'],
  user: ['Abusive messages', 'Fake or misleading', 'Spam', 'Other'],
};
const fmt = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

export function ReportButton({ targetType, targetId, label, name, size = 'sm', variant = 'ghost' }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[targetType][0]);
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  if (!supportLive() || !targetId) return null;
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.support.report({ targetType, targetId, reason, detail: detail.trim() || undefined });
      toast(r.duplicate ? 'You already reported this. We’re looking into it.' : 'Thanks. Our team will review your report.');
      qc.invalidateQueries({ queryKey: ['my-support'] });
      setOpen(false); setDetail('');
    } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  return (
    <>
      <Button size={size} variant={variant} icon={Flag} onClick={() => setOpen(true)}>{label || 'Report'}</Button>
      <Modal open={open} onClose={() => setOpen(false)} size="sm" title={`Report ${name ? `“${name}”` : `this ${targetType}`}`} subtitle="Reports go to the HireMind trust & safety team. The other side isn’t told who reported them."
        footer={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="danger" icon={Flag} disabled={busy} onClick={submit}>{busy ? 'Sending…' : 'Send report'}</Button></>}>
        <div className="space-y-3">
          {targetType !== 'user' && <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200"><ShieldAlert className="h-4 w-4 shrink-0" />Employers on HireMind never ask candidates to pay. If anyone asks you for a fee, don’t pay and report it here.</p>}
          <Field label="What’s wrong?"><Select value={reason} onChange={setReason} options={REASONS[targetType]} /></Field>
          <Field label="Details (optional)" hint="What happened, and when? Don’t include passwords or card numbers."><textarea aria-label="Details" rows={4} className="input" maxLength={2000} value={detail} onChange={(e) => setDetail(e.target.value)} /></Field>
        </div>
      </Modal>
    </>
  );
}

export function SupportPage({ role }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const live = supportLive();
  const { data, isLoading, error } = useQuery({ queryKey: ['my-support'], queryFn: () => api.support.mine(), enabled: live });
  const [compose, setCompose] = useState(false);
  const [form, setForm] = useState({ subject: '', body: '' });
  const [sel, setSel] = useState(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const items = data?.items || [];
  const t = items.find((x) => x.id === sel) || null;
  const refresh = () => qc.invalidateQueries({ queryKey: ['my-support'] });

  const create = async () => {
    setBusy(true);
    try {
      const r = await api.support.create({ subject: form.subject.trim(), body: form.body.trim(), context: window.location.hash.slice(1, 200) });
      toast(`Ticket ${r.item.id} sent. We’ll reply here and by email.`);
      setForm({ subject: '', body: '' }); setCompose(false); setSel(r.item.id);
      await refresh();
    } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  const send = async () => {
    setBusy(true);
    try { await api.support.message(t.id, reply.trim()); setReply(''); await refresh(); } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };

  if (!live) return <div className="space-y-5"><PageHeader title="Help & support" /><EmptyState icon={LifeBuoy} title="Support isn’t connected" body="Turn on the support module to contact the HireMind team from here." /></div>;
  return (
    <div className="space-y-5">
      <PageHeader title="Help & support" subtitle={`Ask the HireMind team about your account${role === 'recruiter' ? ', verification or billing' : ', resumes or applications'}. We usually reply within a working day.`}
        actions={<Button variant="primary" icon={Plus} onClick={() => setCompose(true)}>Contact support</Button>} />
      {error ? <EmptyState title="Couldn’t load your tickets" body={error.message} /> : (
        <div className="grid gap-5 lg:grid-cols-5">
          <Card className="lg:col-span-2">
            <CardHeader title="Your tickets" />
            {isLoading ? <div className="space-y-2 p-4">{[1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
              : items.length === 0 ? <EmptyState icon={LifeBuoy} title="No tickets yet" body="Questions about your account, a bug, or a job that looks wrong? Contact support." />
                : <div className="divide-y divide-ink-100">{items.map((x) => (
                  <button key={x.id} onClick={() => setSel(x.id)} className={cx('w-full px-4 py-3 text-left', sel === x.id ? 'bg-brand-50' : 'hover:bg-ink-50')}>
                    <div className="flex items-center justify-between gap-2"><span className="text-xs text-ink-500">{x.id} · {x.created}</span><StatusBadge status={x.status} /></div>
                    <p className="mt-1 truncate text-sm font-medium">{x.subject}</p>
                    <p className="text-xs text-ink-500">{x.messages.length ? `${x.messages.length} repl${x.messages.length > 1 ? 'ies' : 'y'}` : 'Waiting for a reply'}</p>
                  </button>
                ))}</div>}
          </Card>
          <div className="space-y-4 lg:col-span-3">
            {t ? (
              <Card className="p-5">
                <div className="flex items-start justify-between gap-3"><div><p className="text-xs text-ink-500">{t.id} · {t.created}</p><p className="text-base font-semibold">{t.subject}</p></div><StatusBadge status={t.status} /></div>
                <p className="mt-4 whitespace-pre-line rounded-lg bg-ink-50 p-4 text-sm text-ink-800">{t.body}</p>
                <div className="mt-4 space-y-3">
                  {t.messages.map((m, i) => (
                    <div key={i} className={cx('rounded-lg p-3 text-sm', m.role === 'agent' ? 'bg-brand-50 ring-1 ring-brand-100' : 'bg-white ring-1 ring-ink-100')}>
                      <p className="text-xs font-medium text-ink-600">{m.role === 'agent' ? `${m.from} · HireMind support` : 'You'} · {fmt(m.at)}</p>
                      <p className="mt-1 whitespace-pre-line text-ink-800">{m.text}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4">
                  <textarea aria-label="Your reply" rows={3} className="input" value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t.status === 'Resolved' ? 'Reply to reopen this ticket…' : 'Add more details…'} />
                  <div className="mt-2 flex justify-end"><Button variant="primary" icon={Send} disabled={busy || reply.trim().length < 2} onClick={send}>Send</Button></div>
                </div>
              </Card>
            ) : <Card className="p-8 text-center text-sm text-ink-500">Select a ticket to see the conversation.</Card>}
            <Card>
              <CardHeader title="Your reports" subtitle="Jobs, companies or people you reported" />
              {(data?.reports || []).length === 0 ? <p className="px-5 pb-5 text-sm text-ink-500">You haven’t reported anything. Use “Report” on a job, company or profile if something looks wrong.</p> : (
                <ul className="divide-y divide-ink-100">{data.reports.map((r) => (
                  <li key={r.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm"><div><p className="font-medium">{r.against}</p><p className="text-xs text-ink-500">{r.id} · {r.type} · {r.date}</p>{r.note && <p className="mt-1 text-xs text-ink-700">{r.note}</p>}</div><StatusBadge status={r.status} /></li>
                ))}</ul>
              )}
            </Card>
          </div>
        </div>
      )}
      <Modal open={compose} onClose={() => setCompose(false)} title="Contact support" subtitle="Tell us what you need. Don’t include passwords or card numbers."
        footer={<><Button onClick={() => setCompose(false)}>Cancel</Button><Button variant="primary" icon={Send} disabled={busy || form.subject.trim().length < 4 || form.body.trim().length < 10} onClick={create}>{busy ? 'Sending…' : 'Send'}</Button></>}>
        <div className="space-y-3">
          <Field label="Subject"><input aria-label="Subject" className="input" maxLength={200} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="e.g. My resume shows the wrong job titles" /></Field>
          <Field label="Message" hint="At least 10 characters"><textarea aria-label="Message" rows={6} className="input" maxLength={5000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
          <p className="flex items-center gap-1.5 text-xs text-ink-500"><Badge tone="ai">AI</Badge>Your ticket is sorted automatically so it reaches the right person faster. A person always replies.</p>
        </div>
      </Modal>
    </div>
  );
}
