import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Video, Star, ClipboardCheck } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { useApplicants } from './helpers';
import { Card, CardHeader, Button, Badge, Avatar, Segmented, Modal, Field, Select, PageHeader, StatusBadge, AITag } from '../../components/ui';
import { ScheduleModal } from './CandidateProfile';
import { interviewKit } from '../../lib/aiText';
import { cx, fmtDate } from '../../lib/format';

const WEEK = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function Interviews() {
  const { interviews } = useApp();
  const all = useApplicants();
  const [view, setView] = useState('Week');
  const [pick, setPick] = useState(false);
  const [pickApp, setPickApp] = useState('');
  const [schedFor, setSchedFor] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const mine = interviews.map((i) => ({ ...i, x: all.find((y) => y.app.id === i.applicationId) })).filter((i) => i.x).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  return (
    <div className="space-y-5">
      <PageHeader title="Interviews" subtitle="Schedule interviews, attach AI question kits and collect structured feedback."
        actions={<><Segmented options={['Week', 'List']} value={view} onChange={setView} /><Button variant="primary" icon={CalendarPlus} onClick={() => setPick(true)}>Schedule interview</Button></>} />

      {view === 'Week' ? (
        <Card className="overflow-x-auto scroll-thin">
          <div className="grid min-w-[840px] grid-cols-7 divide-x divide-ink-100">
            {WEEK.map((d, i) => (
              <div key={d} className="min-h-[260px]">
                <div className={cx('border-b border-ink-100 px-3 py-2 text-xs', d === '2026-11-30' ? 'bg-brand-50 font-semibold text-brand-800' : 'text-ink-500')}>{DAY[i]} <span className="text-ink-900">{+d.slice(8)}</span>{d === '2026-11-30' && ' · Today'}</div>
                <div className="space-y-2 p-2">
                  {mine.filter((iv) => iv.date === d).map((iv) => (
                    <Link key={iv.id} to={`/recruiter/candidates/${iv.x.app.id}`} className="block rounded-lg border-l-4 border-ai-500 bg-ai-50 p-2 text-xs hover:bg-ai-100">
                      <p className="font-semibold text-ink-900">{iv.time} · {iv.x.cand.name}</p><p className="text-ink-600">{iv.type}</p><p className="truncate text-ink-500">{iv.x.job.title}</p>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader title={view === 'Week' ? 'All interviews' : 'Interviews'} />
        <div className="divide-y divide-ink-100">
          {mine.map((iv) => (
            <div key={iv.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
              <div className="w-24 shrink-0 text-sm"><p className="font-semibold">{fmtDate(iv.date).replace(', 2026', '')}</p><p className="text-xs text-ink-500">{iv.time} · {iv.duration}m</p></div>
              <Avatar name={iv.x.cand.name} size="sm" />
              <div className="min-w-0 flex-1"><Link to={`/recruiter/candidates/${iv.x.app.id}`} className="text-sm font-medium hover:text-brand-700">{iv.x.cand.name}</Link><p className="text-xs text-ink-500">{iv.type} · {iv.x.job.title} · {iv.interviewers.join(', ')}</p><p className="flex items-center gap-1 text-xs text-ink-500"><Video className="h-3 w-3" />{iv.mode}</p></div>
              <StatusBadge status={iv.status} />
              {iv.status === 'Scheduled' ? <Button size="sm" icon={ClipboardCheck} onClick={() => setFeedback(iv)}>Submit feedback</Button> : <Badge tone="good">{iv.scorecards?.length || 0} scorecards</Badge>}
            </div>
          ))}
        </div>
      </Card>

      <Modal open={pick} onClose={() => setPick(false)} size="sm" title="Who are you interviewing?" footer={<><Button onClick={() => setPick(false)}>Cancel</Button><Button variant="primary" disabled={!pickApp} onClick={() => { setSchedFor(all.find((x) => x.app.id === pickApp)); setPick(false); }}>Continue</Button></>}>
        <Select value={pickApp} onChange={setPickApp} options={[{ value: '', label: 'Select a candidate…' }, ...all.filter((x) => ['Screening', 'Shortlisted', 'Interview'].includes(x.app.stage)).map((x) => ({ value: x.app.id, label: `${x.cand.name} · ${x.job.title} (${x.ev.match.total}%)` }))]} />
      </Modal>
      {schedFor && <ScheduleModal open onClose={() => setSchedFor(null)} app={schedFor.app} cand={schedFor.cand} job={schedFor.job} />}
      {feedback && <FeedbackModal iv={feedback} onClose={() => setFeedback(null)} />}
    </div>
  );
}

function FeedbackModal({ iv, onClose }) {
  const { submitScorecard, toast } = useApp();
  const kit = interviewKit(iv.x.cand, iv.x.job);
  const criteria = ['Technical depth', 'Problem solving', 'Communication', 'Role fit'];
  const [ratings, setRatings] = useState(Object.fromEntries(criteria.map((c) => [c, 0])));
  const [rec, setRec] = useState('Yes');
  const [notes, setNotes] = useState('');
  return (
    <Modal open onClose={onClose} size="lg" title={`Scorecard · ${iv.x.cand.name}`} subtitle={`${iv.type} · ${iv.x.job.title}`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={Object.values(ratings).some((v) => !v)} onClick={() => { submitScorecard(iv.id, { by: 'Bilal Ahmed', recommendation: rec, ratings, notes }); toast('Scorecard submitted'); onClose(); }}>Submit scorecard</Button></>}>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4">
          {criteria.map((c) => (
            <div key={c} className="flex items-center justify-between"><span className="text-sm">{c}</span><span className="flex">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => setRatings({ ...ratings, [c]: n })}><Star className={cx('h-5 w-5', n <= ratings[c] ? 'fill-amber-400 text-amber-400' : 'text-ink-200 hover:text-amber-300')} /></button>)}</span></div>
          ))}
          <Field label="Overall recommendation"><Select value={rec} onChange={setRec} options={['Strong yes', 'Yes', 'No', 'Strong no']} /></Field>
          <Field label="Evidence-based notes"><textarea rows={4} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What did the candidate say or do that supports your ratings?" /></Field>
        </div>
        <div className="rounded-xl bg-ai-50/60 p-4 ring-1 ring-ai-100">
          <p className="flex items-center gap-2 text-sm font-semibold"><AITag />Questions for this interview</p>
          <ol className="mt-3 space-y-2.5 text-sm">{kit.technical.slice(0, 4).map((q, i) => <li key={i}><p className="text-ink-800">{i + 1}. {q.q}</p><p className="text-xs text-ink-500">{q.why}</p></li>)}</ol>
        </div>
      </div>
    </Modal>
  );
}
