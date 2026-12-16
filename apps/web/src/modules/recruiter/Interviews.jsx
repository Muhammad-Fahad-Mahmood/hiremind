import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Video, Star, ClipboardCheck, ChevronLeft, ChevronRight, CalendarClock, XCircle, Download } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useApp } from '../../store/AppStore';
import { api } from '../../api';
import { useApplicants } from './helpers';
import { Card, CardHeader, Button, Badge, Avatar, Segmented, Modal, Field, Select, PageHeader, StatusBadge, AITag, EmptyState } from '../../components/ui';
import { ScheduleModal } from './CandidateProfile';
import { interviewKit } from '../../lib/aiText';
import { useInterviews, useRefreshInterviews, hiringLive, downloadIcs } from '../../lib/hiring';
import { cx, fmtDate, TODAY } from '../../lib/format';

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const mondayOf = (iso) => { const d = new Date(`${iso}T00:00:00Z`); return addDays(iso, -((d.getUTCDay() + 6) % 7)); };
const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });

export default function Interviews() {
  const { interviews: ivs, loading } = useInterviews();
  const { toast } = useApp();
  const refresh = useRefreshInterviews();
  const live = hiringLive();
  const all = useApplicants();
  const today = live ? todayIso() : TODAY;
  const [view, setView] = useState('Week');
  const [week, setWeek] = useState(() => mondayOf(live ? todayIso() : '2026-11-30'));
  const [pick, setPick] = useState(false);
  const [pickApp, setPickApp] = useState('');
  const [schedFor, setSchedFor] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const mine = useMemo(() => ivs.map((i) => ({ ...i, x: all.find((y) => y.app.id === i.applicationId) })).filter((i) => i.x || i.candidateName)
    .map((i) => ({ ...i, name: i.candidateName || i.x?.cand.name, jobTitle: i.jobTitle || i.x?.job.title }))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), [ivs, all]);
  const upcoming = mine.filter((i) => !['Completed', 'Cancelled'].includes(i.status));
  const past = mine.filter((i) => ['Completed', 'Cancelled'].includes(i.status));
  const started = (iv) => Date.parse(iv.startsAt || `${iv.date}T${iv.time}:00+05:00`) <= Date.now() + 15 * 60000;

  const act = async (fn, ok) => { try { await fn(); refresh(); toast(ok); } catch (e) { toast(e.message, 'bad'); } };

  const Row = ({ iv }) => (
    <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center" data-testid={`iv-${iv.id}`}>
      <div className="w-28 shrink-0 text-sm"><p className="font-semibold">{fmtDate(iv.date).replace(/, \d{4}$/, '')}</p><p className="text-xs text-ink-500">{iv.time} · {iv.duration}m</p></div>
      <Avatar name={iv.name} size="sm" />
      <div className="min-w-0 flex-1">
        <Link to={`/recruiter/candidates/${iv.applicationId}`} className="text-sm font-medium hover:text-brand-700">{iv.name}</Link>
        <p className="text-xs text-ink-500">{iv.type} · {iv.jobTitle} · {iv.interviewers.join(', ')}</p>
        <p className="flex items-center gap-1 text-xs text-ink-500"><Video className="h-3 w-3" />{iv.mode}{iv.location ? ` · ${iv.location}` : ''}{iv.link && <a className="text-brand-700" href={iv.link} target="_blank" rel="noreferrer"> · join link</a>}</p>
        {iv.rescheduleRequest && <p className="mt-1 text-xs text-amber-700">Candidate asked for {iv.rescheduleRequest.date} at {iv.rescheduleRequest.time}: “{iv.rescheduleRequest.reason}”</p>}
      </div>
      <StatusBadge status={iv.status} />
      <div className="flex flex-wrap gap-2">
        {live && iv.status === 'Reschedule requested' && <Button size="sm" icon={CalendarClock} onClick={() => act(() => api.hiring.updateInterview(iv.id, { date: iv.rescheduleRequest.date, time: iv.rescheduleRequest.time }), 'New time confirmed · updated invite sent')}>Accept new time</Button>}
        {live && !['Completed', 'Cancelled'].includes(iv.status) && <Button size="sm" variant="ghost" icon={Download} aria-label="Download calendar file" onClick={() => downloadIcs(iv.id)} />}
        {live && !['Completed', 'Cancelled'].includes(iv.status) && !started(iv) && <Button size="sm" variant="ghost" icon={XCircle} onClick={() => act(() => api.hiring.updateInterview(iv.id, { status: 'Cancelled' }), 'Interview cancelled · candidate notified')}>Cancel</Button>}
        {iv.status !== 'Cancelled' && (iv.status === 'Completed' ? <Badge tone="good">{iv.scorecards?.length || iv.scorecardCount || 0} scorecards</Badge>
          : <Button size="sm" icon={ClipboardCheck} disabled={live && !started(iv)} title={live && !started(iv) ? 'Available once the interview starts' : undefined} onClick={() => setFeedback(iv)}>Submit feedback</Button>)}
        {iv.status === 'Completed' && <Button size="sm" variant="ghost" onClick={() => setFeedback(iv)}>Update mine</Button>}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <PageHeader title="Interviews" subtitle="Schedule interviews, attach AI question kits and collect structured feedback. Times are Pakistan time."
        actions={<><Segmented options={['Week', 'List']} value={view} onChange={setView} /><Button variant="primary" icon={CalendarPlus} onClick={() => setPick(true)}>Schedule interview</Button></>} />

      {view === 'Week' && (
        <Card className="overflow-x-auto scroll-thin">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-2 text-sm">
            <Button size="sm" variant="ghost" icon={ChevronLeft} aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))} />
            <span className="font-medium">{fmtDate(days[0])} – {fmtDate(days[6])}</span>
            <Button size="sm" variant="ghost" icon={ChevronRight} aria-label="Next week" onClick={() => setWeek(addDays(week, 7))} />
          </div>
          <div className="grid min-w-[840px] grid-cols-7 divide-x divide-ink-100">
            {days.map((d, i) => (
              <div key={d} className="min-h-[220px]">
                <div className={cx('border-b border-ink-100 px-3 py-2 text-xs', d === today ? 'bg-brand-50 font-semibold text-brand-800' : 'text-ink-500')}>{DAY[i]} <span className="text-ink-900">{+d.slice(8)}</span>{d === today && ' · Today'}</div>
                <div className="space-y-2 p-2">
                  {mine.filter((iv) => iv.date === d && iv.status !== 'Cancelled').map((iv) => (
                    <Link key={iv.id} to={`/recruiter/candidates/${iv.applicationId}`} className={cx('block rounded-lg border-l-4 p-2 text-xs', iv.status === 'Completed' ? 'border-ink-300 bg-ink-50' : 'border-ai-500 bg-ai-50 hover:bg-ai-100')}>
                      <p className="font-semibold text-ink-900">{iv.time} · {iv.name}</p><p className="text-ink-600">{iv.type}</p><p className="truncate text-ink-500">{iv.jobTitle}</p>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title="Upcoming" subtitle={loading ? 'Loading…' : `${upcoming.length} interview${upcoming.length === 1 ? '' : 's'}`} />
        {upcoming.length ? <div className="divide-y divide-ink-100">{upcoming.map((iv) => <Row key={iv.id} iv={iv} />)}</div> : <EmptyState icon={CalendarPlus} title="No upcoming interviews" body="Schedule one from a candidate’s profile or with the button above." />}
      </Card>
      {past.length > 0 && <Card><CardHeader title="Completed & cancelled" /><div className="divide-y divide-ink-100">{past.slice().reverse().map((iv) => <Row key={iv.id} iv={iv} />)}</div></Card>}

      <Modal open={pick} onClose={() => setPick(false)} size="sm" title="Who are you interviewing?" footer={<><Button onClick={() => setPick(false)}>Cancel</Button><Button variant="primary" disabled={!pickApp} onClick={() => { setSchedFor(all.find((x) => x.app.id === pickApp)); setPick(false); }}>Continue</Button></>}>
        <Select value={pickApp} onChange={setPickApp} options={[{ value: '', label: 'Select a candidate…' }, ...all.filter((x) => ['Applied', 'Screening', 'Shortlisted', 'Interview'].includes(x.app.stage)).map((x) => ({ value: x.app.id, label: `${x.cand.name} · ${x.job.title} (${x.ev.match.total}%)` }))]} />
      </Modal>
      {schedFor && <ScheduleModal open onClose={() => setSchedFor(null)} app={schedFor.app} cand={schedFor.cand} job={schedFor.job} />}
      {feedback && <FeedbackModal iv={feedback} onClose={() => setFeedback(null)} />}
    </div>
  );
}

function FeedbackModal({ iv, onClose }) {
  const { submitScorecard, toast, user } = useApp();
  const refresh = useRefreshInterviews();
  const live = hiringLive();
  const kitQ = useQuery({ queryKey: ['interview-kit', iv.applicationId], queryFn: () => api.hiring.kit(iv.applicationId), enabled: live, retry: false });
  const kit = live ? kitQ.data?.kit : interviewKit(iv.x.cand, iv.x.job);
  // Live: the criteria come from the job's must-have skills (via the kit), so the form waits for them; if the AI service
  // is down, a short generic scorecard is used instead.
  const criteria = live ? (kit?.criteria || (kitQ.isError ? ['Problem solving', 'Communication', 'Role fit'] : null)) : ['Technical depth', 'Problem solving', 'Communication', 'Role fit'];
  const mineBefore = (iv.scorecards || []).find((s) => s.by === user?.name);
  const [ratings, setRatings] = useState(mineBefore?.ratings || {});
  const [rec, setRec] = useState(mineBefore?.recommendation || 'Yes');
  const [notes, setNotes] = useState(mineBefore?.notes || '');
  const [busy, setBusy] = useState(false);
  const complete = !!criteria && criteria.every((c) => ratings[c]);
  const submit = async () => {
    if (!live) { submitScorecard(iv.id, { by: 'Bilal Ahmed', recommendation: rec, ratings, notes }); toast('Scorecard submitted'); return onClose(); }
    setBusy(true);
    try {
      await api.hiring.scorecard(iv.id, { ratings: Object.fromEntries(criteria.map((c) => [c, ratings[c]])), recommendation: rec, notes });
      refresh(); toast('Scorecard submitted'); onClose();
    } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="lg" title={`Scorecard · ${iv.name}`} subtitle={`${iv.type} · ${iv.jobTitle}`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!complete || busy} onClick={submit}>Submit scorecard</Button></>}>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4">
          {!criteria && <p className="text-sm text-ink-500">Loading the scorecard…</p>}
          {(criteria || []).map((c) => (
            <div key={c} className="flex items-center justify-between"><span className="text-sm">{c}</span><span className="flex">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${c}: ${n} of 5`} onClick={() => setRatings({ ...ratings, [c]: n })}><Star className={cx('h-5 w-5', n <= (ratings[c] || 0) ? 'fill-amber-400 text-amber-400' : 'text-ink-200 hover:text-amber-300')} /></button>)}</span></div>
          ))}
          <Field label="Overall recommendation"><Select value={rec} onChange={setRec} options={['Strong yes', 'Yes', 'No', 'Strong no']} /></Field>
          <Field label="Evidence-based notes"><textarea aria-label="Scorecard notes" rows={4} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What did the candidate say or do that supports your ratings?" /></Field>
        </div>
        <div className="rounded-xl bg-ai-50/60 p-4 ring-1 ring-ai-100">
          <p className="flex items-center gap-2 text-sm font-semibold"><AITag />Questions for this interview</p>
          {!kit ? <p className="mt-3 text-sm text-ink-500">Loading the kit…</p> : <ol className="mt-3 space-y-2.5 text-sm">{kit.technical.slice(0, 4).map((q, i) => <li key={i}><p className="text-ink-800">{i + 1}. {q.q}</p><p className="text-xs text-ink-500">{q.rubric}</p></li>)}</ol>}
        </div>
      </div>
    </Modal>
  );
}
