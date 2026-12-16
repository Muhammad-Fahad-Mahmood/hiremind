// Live messaging (Phase 8) for both sides. Recruiters: start conversations with applicants, insert company templates,
// ask for an AI draft (edit before sending). Students: read and reply.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Wand2, MessageSquarePlus, MessagesSquare } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../store/AppStore';
import { Card, Button, Avatar, PageHeader, SearchInput, Modal, Select, EmptyState, StatusBadge, Badge } from './ui';
import { useInterviews } from '../lib/hiring';
import { cx, fmtDate } from '../lib/format';

const when = (d) => { const t = new Date(d); return `${fmtDate(t.toISOString().slice(0, 10))} ${t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })}`; };

export default function Conversations({ role, applicants = [] }) {
  const { toast, user, company } = useApp();
  const qc = useQueryClient();
  const recruiter = role === 'recruiter';
  const threadsQ = useQuery({ queryKey: ['threads'], queryFn: () => api.hiring.threads(), refetchInterval: 15_000 });
  const threads = threadsQ.data?.threads || [];
  const [sel, setSel] = useState(null);
  const [q, setQ] = useState('');
  const [text, setText] = useState('');
  const [aiDrafted, setAiDrafted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [compose, setCompose] = useState(false);
  const current = threads.find((t) => t.id === sel) || threads[0];
  const msgsQ = useQuery({ queryKey: ['thread', current?.id], queryFn: () => api.hiring.thread(current.id), enabled: !!current, refetchInterval: 10_000 });
  const tplQ = useQuery({ queryKey: ['email-templates'], queryFn: () => api.hiring.templates(), enabled: recruiter, staleTime: 60_000 });
  const { interviews } = useInterviews();
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgsQ.data?.messages?.length]);
  useEffect(() => { if (msgsQ.data) { qc.invalidateQueries({ queryKey: ['unread-messages'] }); } }, [msgsQ.data, qc]);

  const visible = threads.filter((t) => `${t.candidate.name} ${t.company.name} ${t.subject}`.toLowerCase().includes(q.toLowerCase()));
  const other = (t) => (recruiter ? t.candidate.name : t.company.name);

  const send = async () => {
    if (!text.trim() || !current) return;
    setBusy(true);
    try {
      await api.hiring.send(current.id, text.trim(), aiDrafted);
      setText(''); setAiDrafted(false);
      qc.invalidateQueries({ queryKey: ['thread', current.id] }); qc.invalidateQueries({ queryKey: ['threads'] });
    } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  const draft = async () => {
    if (!current?.application) return toast('AI drafts need an application to write about.', 'bad');
    try {
      const r = await api.hiring.draft(current.application.id);
      setText(r.draft.body); setAiDrafted(true);
      toast(`Draft written for the ${r.kind} stage. Edit it before sending.`, 'ai');
    } catch (e) { toast(e.message, 'bad'); }
  };
  const fill = (tpl) => {
    const iv = interviews.filter((i) => i.applicationId === current?.application?.id && !['Completed', 'Cancelled'].includes(i.status)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
    const vars = { first_name: (current?.candidate.name || '').split(' ')[0], job_title: current?.application?.jobTitle || 'the role', company: company?.name || '', recruiter_name: user?.name || '',
      interview_type: (iv?.type || 'technical').toLowerCase(), date: iv ? fmtDate(iv.date) : '[date]', time: iv?.time || '[time]' };
    setText(tpl.body.replace(/{{(\w+)}}/g, (m, k) => vars[k] ?? m)); setAiDrafted(false);
  };

  return (
    <div>
      <PageHeader title="Messages" subtitle={recruiter ? 'Talk to candidates. Messages appear in their HireMind inbox and email.' : 'Messages from companies about your applications.'}
        actions={recruiter && <Button variant="primary" icon={MessageSquarePlus} onClick={() => setCompose(true)}>New message</Button>} />
      {!threads.length && !threadsQ.isLoading ? <Card><EmptyState icon={MessagesSquare} title="No conversations yet" body={recruiter ? 'Start one with an applicant using “New message”.' : 'When a recruiter writes to you, it appears here.'} /></Card> : (
        <Card className="grid overflow-hidden md:h-[640px] md:grid-cols-3">
          <div className="flex max-h-72 flex-col border-b border-ink-100 md:max-h-none md:border-b-0 md:border-r">
            <div className="p-3"><SearchInput value={q} onChange={setQ} placeholder="Search conversations" /></div>
            <div className="flex-1 overflow-y-auto scroll-thin">
              {visible.map((t) => (
                <button key={t.id} onClick={() => { setSel(t.id); setText(''); }} className={cx('flex w-full gap-3 border-b border-ink-50 px-4 py-3 text-left', current?.id === t.id ? 'bg-brand-50' : 'hover:bg-ink-50')}>
                  <Avatar name={other(t)} size="sm" />
                  <div className="min-w-0 flex-1"><div className="flex items-center justify-between"><p className={cx('truncate text-sm', t.unread ? 'font-semibold' : 'font-medium')}>{other(t)}</p>{t.unread && <span className="h-2 w-2 rounded-full bg-brand-600" aria-label="unread" />}</div><p className="truncate text-xs text-ink-500">{t.subject}</p><p className="truncate text-xs text-ink-400">{t.lastText}</p></div>
                </button>
              ))}
            </div>
          </div>
          <div className="flex min-h-0 flex-col md:col-span-2">
            {current && <>
              <div className="flex items-center justify-between border-b border-ink-100 px-5 py-3">
                <div><p className="text-sm font-semibold">{other(current)}</p><p className="text-xs text-ink-500">{current.subject}{current.application && ` · ${current.application.jobTitle}`}</p></div>
                {current.application && <StatusBadge status={current.application.stage} />}
              </div>
              <div className="max-h-[420px] flex-1 space-y-4 overflow-y-auto bg-ink-50/40 p-5 scroll-thin md:max-h-none" data-testid="messages">
                {(msgsQ.data?.messages || []).map((m) => (
                  <div key={m.id} className={cx('flex', m.mine && 'justify-end')}>
                    <div className={cx('max-w-[80%] rounded-2xl px-4 py-2.5 text-sm', m.mine ? 'rounded-br-sm bg-brand-700 text-white' : 'rounded-bl-sm bg-white ring-1 ring-ink-200')}>
                      <p className="whitespace-pre-line">{m.text}</p><p className={cx('mt-1 text-[10px]', m.mine ? 'text-brand-100' : 'text-ink-400')}>{m.from} · {when(m.at)}{m.aiDrafted && recruiter ? ' · AI draft, edited' : ''}</p>
                    </div>
                  </div>
                ))}
                <div ref={end} />
              </div>
              <div className="border-t border-ink-100 p-3">
                {recruiter && (
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="aiSoft" icon={Wand2} onClick={draft} disabled={!current.application}>AI draft</Button>
                    <select aria-label="Insert template" className="rounded-md border border-ink-200 px-2 py-1 text-xs" value="" onChange={(e) => { const t = tplQ.data?.templates.find((x) => x.id === e.target.value); if (t) fill(t); }}>
                      <option value="">Insert template…</option>{(tplQ.data?.templates || []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                    {aiDrafted && <Badge tone="ai">AI draft: check it before sending</Badge>}
                  </div>
                )}
                <div className="flex gap-2"><textarea aria-label="Message" rows={3} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message…" /><Button variant="primary" icon={Send} aria-label="Send message" disabled={!text.trim() || busy} onClick={send} /></div>
              </div>
            </>}
          </div>
        </Card>
      )}
      {recruiter && <NewMessage open={compose} onClose={() => setCompose(false)} applicants={applicants} onStarted={(id) => { setSel(id); qc.invalidateQueries({ queryKey: ['threads'] }); }} />}
    </div>
  );
}

function NewMessage({ open, onClose, applicants, onStarted }) {
  const { toast } = useApp();
  const [appId, setAppId] = useState('');
  const [text, setText] = useState('');
  const [aiDrafted, setAiDrafted] = useState(false);
  const options = useMemo(() => applicants.filter((x) => !['Withdrawn'].includes(x.app.stage)).map((x) => ({ value: x.app.id, label: `${x.cand.name} · ${x.job.title} (${x.app.stage})` })), [applicants]);
  if (!open) return null;
  return (
    <Modal open onClose={onClose} title="New message" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!appId || !text.trim()} onClick={async () => {
      try { const r = await api.hiring.startThread({ applicationId: appId, text: text.trim(), aiDrafted }); toast('Message sent'); onStarted(r.thread.id); onClose(); setText(''); setAppId(''); } catch (e) { toast(e.message, 'bad'); }
    }}>Send</Button></>}>
      <Select label="Applicant" value={appId} onChange={setAppId} options={[{ value: '', label: 'Choose an applicant…' }, ...options]} />
      <div className="mt-3 flex items-center gap-2"><Button size="sm" variant="aiSoft" icon={Wand2} disabled={!appId} onClick={async () => { try { const r = await api.hiring.draft(appId); setText(r.draft.body); setAiDrafted(true); } catch (e) { toast(e.message, 'bad'); } }}>AI draft</Button>{aiDrafted && <span className="text-xs text-ai-700">Edit before sending.</span>}</div>
      <textarea aria-label="New message text" rows={6} className="input mt-2" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message…" />
    </Modal>
  );
}
