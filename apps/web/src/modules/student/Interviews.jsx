import { useState } from 'react';
import { CalendarDays, Clock, Video, Users, CalendarPlus, RefreshCw, Lightbulb } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, CompanyLogo, AIPanel, Modal, Field, PageHeader, EmptyState, Tabs } from '../../components/ui';
import { interviewKit } from '../../lib/aiText';
import { companyOf } from '../../lib/lookup';
import { fmtDate, daysUntil, cx } from '../../lib/format';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api';
import { useInterviews, useRefreshInterviews, hiringLive, downloadIcs } from '../../lib/hiring';

export default function Interviews() {
  return hiringLive() ? <LiveInterviews /> : <DemoInterviews />;
}

function DemoInterviews() {
  const { me, applications, interviews, jobs, toast } = useApp();
  const mine = interviews.filter((i) => applications.some((a) => a.id === i.applicationId && a.candidateId === me.id));
  const [sel, setSel] = useState(mine[0]?.id);
  const [resched, setResched] = useState(false);
  const [tab, setTab] = useState('technical');
  const [confirmed, setConfirmed] = useState({});
  const iv = mine.find((i) => i.id === sel);
  if (!mine.length) return <><PageHeader title="Interviews" /><Card><EmptyState icon={CalendarDays} title="No interviews yet" body="When a recruiter schedules an interview it will appear here with AI prep." /></Card></>;
  const app = applications.find((a) => a.id === iv.applicationId); const job = jobs.find((j) => j.id === app.jobId); const co = companyOf(job);
  const kit = interviewKit(me, job);

  return (
    <div>
      <PageHeader title="Interviews" subtitle="Your schedule and AI-generated preparation for each interview." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3">
          {mine.map((i) => { const a = applications.find((x) => x.id === i.applicationId); const j = jobs.find((x) => x.id === a.jobId); const c = companyOf(j); return (
            <button key={i.id} onClick={() => setSel(i.id)} className={`card w-full p-4 text-left ${sel === i.id ? 'ring-2 ring-brand-300' : ''}`}>
              <div className="flex items-center gap-3"><CompanyLogo company={c} size="sm" /><div className="min-w-0"><p className="truncate text-sm font-medium">{j.title}</p><p className="text-xs text-ink-500">{c.name}</p></div></div>
              <div className="mt-3 flex items-center justify-between text-xs"><span className="flex items-center gap-1.5 text-ink-600"><CalendarDays className="h-3.5 w-3.5" />{fmtDate(i.date)} · {i.time}</span><Badge tone={confirmed[i.id] ? 'good' : 'brand'}>{confirmed[i.id] ? 'Confirmed' : `In ${daysUntil(i.date)} days`}</Badge></div>
            </button>
          ); })}
        </div>
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3"><CompanyLogo company={co} /><div><p className="font-semibold">{iv.type} interview · {job.title}</p><p className="text-sm text-ink-500">{co.name}</p></div></div>
              <div className="flex gap-2"><Button size="sm" icon={RefreshCw} onClick={() => setResched(true)}>Request new time</Button><Button size="sm" variant="primary" onClick={() => { setConfirmed({ ...confirmed, [iv.id]: true }); toast('Attendance confirmed'); }}>{confirmed[iv.id] ? 'Confirmed' : 'Confirm attendance'}</Button></div>
            </div>
            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <p className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-ink-400" />{fmtDate(iv.date)}</p>
              <p className="flex items-center gap-2"><Clock className="h-4 w-4 text-ink-400" />{iv.time} · {iv.duration} min</p>
              <p className="flex items-center gap-2"><Video className="h-4 w-4 text-ink-400" />{iv.mode}{iv.link && <span className="text-brand-700"> · {iv.link}</span>}</p>
              <p className="flex items-center gap-2"><Users className="h-4 w-4 text-ink-400" />{iv.interviewers.join(', ')}</p>
            </div>
            <Button size="sm" variant="ghost" icon={CalendarPlus} className="mt-3" onClick={() => toast('Calendar file downloaded (.ics)')}>Add to calendar</Button>
          </Card>
          <AIPanel title="AI interview prep" subtitle={`Likely questions based on the ${job.title} requirements and your resume`}>
            <Tabs value={tab} onChange={setTab} tabs={[{ key: 'technical', label: 'Technical' }, { key: 'behavioral', label: 'Behavioral' }, { key: 'tips', label: 'Focus areas' }]} />
            <div className="pt-3">
              {tab !== 'tips' ? (
                <ol className="space-y-3">{kit[tab].map((q, i) => (
                  <li key={i} className="rounded-lg bg-white p-3 ring-1 ring-ink-100"><p className="text-sm font-medium">{i + 1}. {q.q}</p><p className="mt-1 text-xs text-ink-500">Why it may come up: {q.why}</p><p className="mt-1 text-xs text-ink-600"><span className="font-medium">A strong answer: </span>{q.rubric.replace(/^Strong: /, '').split(' Weak:')[0]}</p></li>
                ))}</ol>
              ) : (
                <ul className="space-y-2 text-sm text-ink-700">
                  <li className="flex gap-2"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />Prepare a 2-minute story about the MongoDB report optimization (9s → 2s): problem, what you measured, what you changed.</li>
                  <li className="flex gap-2"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />Be ready to talk about {kit.technical[0]?.why.replace('Gap: ', '').replace(' (must-have)', '') || 'your gaps'} honestly: what you know, and how you’d learn the rest.</li>
                  <li className="flex gap-2"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />{co.name} works in {co.industry.toLowerCase()}. Read their product page and prepare one question about their scale.</li>
                </ul>
              )}
            </div>
          </AIPanel>
        </div>
      </div>
      <Modal open={resched} onClose={() => setResched(false)} title="Request a new time" footer={<><Button onClick={() => setResched(false)}>Cancel</Button><Button variant="primary" onClick={() => { setResched(false); toast('Request sent to the recruiter'); }}>Send request</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Preferred date"><input type="date" className="input" defaultValue="2026-12-07" /></Field>
          <Field label="Preferred time"><input type="time" className="input" defaultValue="11:00" /></Field>
          <div className="sm:col-span-2"><Field label="Reason"><textarea rows={3} className="input" defaultValue="I have a university exam at that time. Any time on Dec 7 or 8 works for me." /></Field></div>
        </div>
      </Modal>
    </div>
  );
}

const daysTo = (d) => Math.ceil((Date.parse(`${d}T00:00:00+05:00`) - Date.parse(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }) + 'T00:00:00+05:00')) / 864e5);

function LiveInterviews() {
  const { toast } = useApp();
  const { interviews, loading } = useInterviews();
  const refresh = useRefreshInterviews();
  const list = [...interviews].sort((a, b) => (['Completed', 'Cancelled'].includes(a.status) - ['Completed', 'Cancelled'].includes(b.status)) || (a.date + a.time).localeCompare(b.date + b.time));
  const [sel, setSel] = useState(null);
  const iv = list.find((i) => i.id === sel) || list[0];
  const [resched, setResched] = useState(false);
  const [req, setReq] = useState({ date: '', time: '', reason: '' });
  const [tab, setTab] = useState('technical');
  const prep = useQuery({ queryKey: ['interview-prep', iv?.id], queryFn: () => api.hiring.prep(iv.id), enabled: !!iv && !['Cancelled'].includes(iv.status), retry: false, staleTime: 300_000 });
  const act = async (fn, ok) => { try { await fn(); refresh(); toast(ok); return true; } catch (e) { toast(e.message, 'bad'); return false; } };
  if (loading) return <><PageHeader title="Interviews" /><Card className="p-8 text-center text-sm text-ink-500">Loading…</Card></>;
  if (!iv) return <><PageHeader title="Interviews" /><Card><EmptyState icon={CalendarDays} title="No interviews yet" body="When a recruiter schedules an interview it will appear here with AI prep." /></Card></>;
  const open = !['Completed', 'Cancelled'].includes(iv.status);
  const d = daysTo(iv.date);
  return (
    <div>
      <PageHeader title="Interviews" subtitle="Your schedule and AI-generated preparation for each interview. Times are Pakistan time." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3">
          {list.map((i) => (
            <button key={i.id} onClick={() => setSel(i.id)} className={`card w-full p-4 text-left ${iv.id === i.id ? 'ring-2 ring-brand-300' : ''}`}>
              <div className="flex items-center gap-3"><CompanyLogo company={i.company || {}} size="sm" /><div className="min-w-0"><p className="truncate text-sm font-medium">{i.jobTitle}</p><p className="text-xs text-ink-500">{i.company?.name}</p></div></div>
              <div className="mt-3 flex items-center justify-between text-xs"><span className="flex items-center gap-1.5 text-ink-600"><CalendarDays className="h-3.5 w-3.5" />{fmtDate(i.date)} · {i.time}</span><Badge tone={i.status === 'Confirmed' ? 'good' : i.status === 'Reschedule requested' ? 'warn' : ['Completed', 'Cancelled'].includes(i.status) ? 'default' : 'brand'}>{['Scheduled'].includes(i.status) ? (daysTo(i.date) <= 0 ? 'Today' : `In ${daysTo(i.date)} day${daysTo(i.date) === 1 ? '' : 's'}`) : i.status}</Badge></div>
            </button>
          ))}
        </div>
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5" data-testid="interview-detail">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3"><CompanyLogo company={iv.company || {}} /><div><p className="font-semibold">{iv.type} interview · {iv.jobTitle}</p><p className="text-sm text-ink-500">{iv.company?.name} · <span className={cx(iv.status === 'Cancelled' && 'text-rose-600')}>{iv.status}</span></p></div></div>
              {open && <div className="flex gap-2">
                <Button size="sm" icon={RefreshCw} disabled={iv.status === 'Reschedule requested'} onClick={() => { setReq({ date: iv.date, time: iv.time, reason: '' }); setResched(true); }}>Request new time</Button>
                <Button size="sm" variant="primary" disabled={iv.status === 'Confirmed'} onClick={() => act(() => api.hiring.confirm(iv.id), 'Attendance confirmed · the recruiter has been told')}>{iv.status === 'Confirmed' ? 'Confirmed' : 'Confirm attendance'}</Button>
              </div>}
            </div>
            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <p className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-ink-400" />{fmtDate(iv.date)}{open && d >= 0 && <span className="text-ink-400">({d === 0 ? 'today' : `in ${d} day${d === 1 ? '' : 's'}`})</span>}</p>
              <p className="flex items-center gap-2"><Clock className="h-4 w-4 text-ink-400" />{iv.time} · {iv.duration} min</p>
              <p className="flex items-center gap-2"><Video className="h-4 w-4 text-ink-400" />{iv.mode}{iv.location ? ` · ${iv.location}` : ''}{iv.link && <a className="text-brand-700" href={iv.link} target="_blank" rel="noreferrer">· join link</a>}</p>
              <p className="flex items-center gap-2"><Users className="h-4 w-4 text-ink-400" />{iv.interviewers.join(', ')}</p>
            </div>
            {iv.rescheduleRequest && iv.status === 'Reschedule requested' && <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">You asked for {iv.rescheduleRequest.date} at {iv.rescheduleRequest.time}. The recruiter will confirm a new time.</p>}
            {open && <Button size="sm" variant="ghost" icon={CalendarPlus} className="mt-3" onClick={() => downloadIcs(iv.id).catch((e) => toast(e.message, 'bad'))}>Add to calendar (.ics)</Button>}
          </Card>
          {iv.status !== 'Cancelled' && (
            <AIPanel title="AI interview prep" subtitle={`Likely questions based on the ${iv.jobTitle} requirements and your resume`}>
              <Tabs value={tab} onChange={setTab} tabs={[{ key: 'technical', label: 'Technical' }, { key: 'behavioral', label: 'Behavioral' }, { key: 'tips', label: 'Focus areas' }]} />
              <div className="pt-3">
                {prep.isLoading ? <p className="text-sm text-ink-500">Preparing questions…</p> : prep.isError ? <p className="text-sm text-rose-700">{prep.error.message}</p> : tab !== 'tips' ? (
                  <ol className="space-y-3">{prep.data.prep[tab].map((q, i) => (
                    <li key={i} className="rounded-lg bg-white p-3 ring-1 ring-ink-100"><p className="text-sm font-medium">{i + 1}. {q.q}</p><p className="mt-1 text-xs text-ink-500">Why it may come up: {q.why}</p><p className="mt-1 text-xs text-ink-600"><span className="font-medium">A strong answer: </span>{q.strong}</p></li>
                  ))}</ol>
                ) : (
                  <ul className="space-y-2 text-sm text-ink-700">{prep.data.prep.tips.map((t) => <li key={t} className="flex gap-2"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />{t}</li>)}</ul>
                )}
              </div>
            </AIPanel>
          )}
        </div>
      </div>
      <Modal open={resched} onClose={() => setResched(false)} title="Request a new time" footer={<><Button onClick={() => setResched(false)}>Cancel</Button><Button variant="primary" disabled={!req.date || !req.time || req.reason.trim().length < 3} onClick={async () => { if (await act(() => api.hiring.requestReschedule(iv.id, req), 'Request sent to the recruiter')) setResched(false); }}>Send request</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Preferred date"><input type="date" aria-label="Preferred date" className="input" value={req.date} onChange={(e) => setReq({ ...req, date: e.target.value })} /></Field>
          <Field label="Preferred time"><input type="time" aria-label="Preferred time" className="input" value={req.time} onChange={(e) => setReq({ ...req, time: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Reason"><textarea aria-label="Reason" rows={3} className="input" value={req.reason} onChange={(e) => setReq({ ...req, reason: e.target.value })} placeholder="e.g. I have a university exam at that time." /></Field></div>
        </div>
      </Modal>
    </div>
  );
}
