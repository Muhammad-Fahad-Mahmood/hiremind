import { useState } from 'react';
import { CalendarDays, Clock, Video, Users, CalendarPlus, RefreshCw, Lightbulb } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, CompanyLogo, AIPanel, Modal, Field, PageHeader, EmptyState, Tabs } from '../../components/ui';
import { interviewKit } from '../../lib/aiText';
import { companyById } from '../../data/companies';
import { fmtDate, daysUntil } from '../../lib/format';

export default function Interviews() {
  const { me, applications, interviews, jobs, toast } = useApp();
  const mine = interviews.filter((i) => applications.some((a) => a.id === i.applicationId && a.candidateId === me.id));
  const [sel, setSel] = useState(mine[0]?.id);
  const [resched, setResched] = useState(false);
  const [tab, setTab] = useState('technical');
  const [confirmed, setConfirmed] = useState({});
  const iv = mine.find((i) => i.id === sel);
  if (!mine.length) return <><PageHeader title="Interviews" /><Card><EmptyState icon={CalendarDays} title="No interviews yet" body="When a recruiter schedules an interview it will appear here with AI prep." /></Card></>;
  const app = applications.find((a) => a.id === iv.applicationId); const job = jobs.find((j) => j.id === app.jobId); const co = companyById(job.companyId);
  const kit = interviewKit(me, job);

  return (
    <div>
      <PageHeader title="Interviews" subtitle="Your schedule and AI-generated preparation for each interview." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3">
          {mine.map((i) => { const a = applications.find((x) => x.id === i.applicationId); const j = jobs.find((x) => x.id === a.jobId); const c = companyById(j.companyId); return (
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
