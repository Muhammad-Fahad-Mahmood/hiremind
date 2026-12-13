import { useState } from 'react';
import { Send, Wand2, FileText } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { RECRUITER, useApplicants } from './helpers';
import Conversations from '../../components/Conversations';
import { hiringLive } from '../../lib/hiring';
import { Card, Button, Avatar, PageHeader, Select, AITag, SearchInput } from '../../components/ui';
import { emailTemplates } from '../../data/activity';
import { cx } from '../../lib/format';

export default function Messages() {
  const applicants = useApplicants();
  return hiringLive() ? <Conversations role="recruiter" applicants={applicants} /> : <DemoMessages />;
}

function DemoMessages() {
  const { threads, candidates, applications, jobs, sendMessage, toast, myCompanyId, company } = useApp();
  const [sel, setSel] = useState(threads[0].id);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const t = threads.find((x) => x.id === sel);
  const cand = candidates.find((c) => c.id === t.candidateId);
  const app = applications.find((a) => a.candidateId === cand.id && jobs.find((j) => j.id === a.jobId)?.companyId === myCompanyId);
  const job = jobs.find((j) => j.id === app?.jobId);

  const fill = (tpl) => setText(tpl.body.replace(/{{first_name}}/g, cand.name.split(' ')[0]).replace(/{{job_title}}/g, job?.title || '').replace(/{{company}}/g, company?.name || 'Nexora Technologies').replace(/{{recruiter_name}}/g, RECRUITER.name).replace(/{{interview_type}}/g, 'technical').replace(/{{date}}/g, 'Dec 7').replace(/{{time}}/g, '11:00 AM'));
  const aiDraft = () => {
    const first = cand.name.split(' ')[0];
    const drafts = {
      Offer: `Hi ${first}, thanks again for your time with the team. I’ve attached the offer letter for the ${job.title} role. Happy to walk you through it on a call this week — what time suits you?`,
      Interview: `Hi ${first}, looking forward to speaking on the 3rd. The session is about 60 minutes with Faisal (Engineering Manager): a walkthrough of an API you built, then a small design discussion about real-time tracking. No preparation needed beyond being ready to talk about your past work.`,
      Screening: `Hi ${first}, thanks for applying for ${job?.title}. Your MongoDB work stood out. Could we do a 20-minute call this week? I’d also like to hear about any experience with Docker.`,
    };
    setText(drafts[app?.stage] || drafts.Screening);
    toast('Draft written from the candidate’s stage and profile — edit before sending', 'ai');
  };

  return (
    <div>
      <PageHeader title="Messages" subtitle="Talk to candidates. Messages appear in their HireMind inbox and email." />
      <Card className="grid overflow-hidden md:h-[640px] md:grid-cols-3">
        <div className="flex max-h-72 flex-col border-b border-ink-100 md:max-h-none md:border-b-0 md:border-r">
          <div className="p-3"><SearchInput value={q} onChange={setQ} placeholder="Search conversations" /></div>
          <div className="flex-1 overflow-y-auto scroll-thin">
            {threads.filter((th) => candidates.find((c) => c.id === th.candidateId).name.toLowerCase().includes(q.toLowerCase())).map((th) => {
              const c = candidates.find((x) => x.id === th.candidateId);
              return (
                <button key={th.id} onClick={() => setSel(th.id)} className={cx('flex w-full gap-3 border-b border-ink-50 px-4 py-3 text-left', sel === th.id ? 'bg-brand-50' : 'hover:bg-ink-50')}>
                  <Avatar name={c.name} size="sm" />
                  <div className="min-w-0 flex-1"><div className="flex items-center justify-between"><p className={cx('truncate text-sm', th.unread ? 'font-semibold' : 'font-medium')}>{c.name}</p>{th.unread && <span className="h-2 w-2 rounded-full bg-brand-600" />}</div><p className="truncate text-xs text-ink-500">{th.subject}</p><p className="truncate text-xs text-ink-400">{th.messages.at(-1).text}</p></div>
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex min-h-0 flex-col md:col-span-2">
          <div className="border-b border-ink-100 px-5 py-3"><p className="text-sm font-semibold">{cand.name}</p><p className="text-xs text-ink-500">{t.subject}{job && ` · ${job.title} · ${app.stage}`}</p></div>
          <div className="max-h-[420px] flex-1 space-y-4 overflow-y-auto bg-ink-50/40 p-5 scroll-thin md:max-h-none">
            {t.messages.map((m, i) => {
              const mine = m.from === RECRUITER.name;
              return (
                <div key={i} className={cx('flex', mine && 'justify-end')}>
                  <div className={cx('max-w-[80%] rounded-2xl px-4 py-2.5 text-sm', mine ? 'rounded-br-sm bg-brand-700 text-white' : 'rounded-bl-sm bg-white ring-1 ring-ink-200')}>
                    <p className="whitespace-pre-line">{m.text}</p><p className={cx('mt-1 text-[10px]', mine ? 'text-brand-100' : 'text-ink-400')}>{m.from} · {m.at}</p>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="border-t border-ink-100 p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Button size="sm" variant="aiSoft" icon={Wand2} onClick={aiDraft}>AI draft</Button>
              <select className="rounded-md border border-ink-200 px-2 py-1 text-xs" value="" onChange={(e) => { const tpl = emailTemplates.find((x) => x.id === e.target.value); tpl && fill(tpl); }}>
                <option value="">Insert template…</option>{emailTemplates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </div>
            <div className="flex gap-2"><textarea rows={3} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message…" /><Button variant="primary" icon={Send} disabled={!text.trim()} onClick={() => { sendMessage(t.id, RECRUITER.name, text); setText(''); toast('Message sent'); }} /></div>
          </div>
        </div>
      </Card>
    </div>
  );
}
