import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Mail, Phone, MapPin, CalendarPlus, MessageSquare, Check, X, Download, RefreshCw, Copy, Star, Send } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApp } from '../../store/AppStore';
import { api, isLive } from '../../api';
import { RECRUITER } from './helpers';
import { Card, CardHeader, Button, Badge, Avatar, Tabs, AIPanel, AITag, Bar, StatusBadge, useAIJob, AIProgress, Modal, Field, Select } from '../../components/ui';
import { MatchScore, MatchBreakdown, SkillEvidence } from '../../components/ai/Match';
import { RejectModal, StageSelect, EvidenceList, RecBadge, useEvaluation, useBlind } from './shared';
import ResumeDocument from '../../components/ResumeDocument';
import { interviewKit } from '../../lib/aiText';
import { fmtDate, fmtMonth, daysAgo, cx, pkr } from '../../lib/format';

export default function CandidateProfile() {
  const { appId } = useParams();
  const nav = useNavigate();
  const { applications, jobs, candidates, notes, interviews, moveApplication, toast, myCompanyId } = useApp();
  const [blind] = useBlind();
  const app = applications.find((a) => a.id === appId);
  const [tab, setTab] = useState('eval');
  const [reject, setReject] = useState(null);
  const [schedule, setSchedule] = useState(false);
  // Only applications to your own company's jobs (the browser also holds other companies' demo data).
  if (!app || jobs.find((j) => j.id === app.jobId)?.companyId !== myCompanyId) return <p>Application not found.</p>;
  const job = jobs.find((j) => j.id === app.jobId);
  const cand = candidates.find((c) => c.id === app.candidateId);
  return <Profile {...{ app, job, cand, nav, tab, setTab, reject, setReject, schedule, setSchedule, applications, jobs, notes, interviews, moveApplication, toast, myCompanyId, blind }} />;
}

function Profile({ app, job, cand, nav, tab, setTab, reject, setReject, schedule, setSchedule, applications, jobs, notes, interviews, moveApplication, toast, myCompanyId, blind }) {
  const { ev, loading: evLoading, unavailable } = useEvaluation(app, cand, job);
  const m = ev.match;
  const hidden = blind || cand.blind;
  const myIvs = interviews.filter((i) => i.applicationId === app.id);
  const otherApps = applications.filter((a) => a.candidateId === cand.id && a.id !== app.id && jobs.find((j) => j.id === a.jobId)?.companyId === myCompanyId);

  return (
    <div className="space-y-5">
      <button onClick={() => nav(-1)} className="flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" />Back</button>
      <Card className="p-5">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <div className="flex flex-1 gap-4">
            {hidden ? <div className="flex h-14 w-14 items-center justify-center rounded-full bg-ink-200 text-lg text-ink-500">?</div> : <Avatar name={cand.name} size="lg" />}
            <div className="min-w-0">
              <h1 className="text-xl font-semibold">{cand.name}</h1>
              <p className="text-sm text-ink-600">{cand.headline}</p>
              {hidden ? <p className="mt-2 text-xs text-ink-500">Blind review is on: name, contact details, links and location are hidden.</p> : (
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-500">
                  <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{cand.location}{cand.relocate && ' · open to relocate'}</span>
                  {cand.email && <span className="flex items-center gap-1"><Mail className="h-3.5 w-3.5" />{cand.email}</span>}
                  {cand.phone && <span className="flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{cand.phone}</span>}
                </div>
              )}
              <p className="mt-2 text-xs text-ink-500">Applied for <Link to={`/recruiter/jobs/${job.id}`} className="font-medium text-brand-700">{job.title}</Link> · {fmtDate(app.appliedAt)} · via {app.source} · expects {pkr(cand.expectedSalary)}/mo</p>
            </div>
          </div>
          <MatchScore match={m} size={80} />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-4">
          <span className="text-xs text-ink-500">Stage</span><StageSelect app={app} onReject={() => setReject([{ app, cand, ev }])} />
          <div className="flex-1" />
          <Button size="sm" icon={Check} onClick={() => moveApplication(app.id, 'Shortlisted').then(() => toast(`${cand.name} shortlisted`)).catch(() => {})}>Shortlist</Button>
          <Button size="sm" icon={CalendarPlus} onClick={() => setSchedule(true)}>Schedule interview</Button>
          <Link to="/recruiter/messages"><Button size="sm" icon={MessageSquare}>Message</Button></Link>
          <Button size="sm" variant="danger" icon={X} onClick={() => setReject([{ app, cand, ev }])}>Reject</Button>
        </div>
      </Card>

      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'eval', label: 'AI evaluation', ai: true }, { key: 'match', label: 'Match breakdown', ai: true }, { key: 'parsed', label: 'Parsed profile', ai: true }, { key: 'resume', label: 'Resume' }, { key: 'kit', label: 'Interview kit', ai: true }, { key: 'feedback', label: 'Scorecards', count: myIvs.flatMap((i) => i.scorecards || []).length }, { key: 'notes', label: 'Notes & activity', count: isLive('pipeline') ? undefined : (notes[app.id] || []).length }]} />

      {tab === 'eval' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <AIPanel className="lg:col-span-2" title="Candidate evaluation" subtitle={`For ${job.title} · every point cites the resume`}>
            {evLoading && <p className="mb-2 text-xs text-ink-400">Loading the cited evaluation…</p>}
            {unavailable && <p className="mb-2 rounded-md bg-amber-50 p-2 text-xs text-amber-800">The AI service isn’t available right now, so this is the in-browser version. The scores are the same.</p>}
            <p className="text-sm leading-relaxed text-ink-800">{ev.summary}</p>
            <div className="mt-5 grid gap-6 md:grid-cols-2">
              <div><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">Strengths</p><EvidenceList items={ev.strengths} kind="good" /></div>
              <div><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-700">Weaknesses & gaps</p>{ev.weaknesses.length ? <EvidenceList items={ev.weaknesses} kind="gap" /> : <p className="text-sm text-ink-500">No significant gaps found.</p>}</div>
            </div>
            {ev.server && (
              <details className="mt-5 rounded-lg bg-white p-3 text-xs ring-1 ring-ink-100">
                <summary className="cursor-pointer font-medium text-ink-700">Evidence used ({ev.evidence.length} items){ev.removed ? ` · ${ev.removed} unsupported point${ev.removed > 1 ? 's' : ''} removed by the checker` : ''}</summary>
                <ul className="mt-2 space-y-1">{ev.evidence.map((e) => <li key={e.id} className="text-ink-600"><span className="font-mono text-ink-400">{e.id}</span> <span className="text-ink-500">[{e.where}]</span> {e.text}</li>)}</ul>
                <p className="mt-2 text-ink-400">Written {ev.meta?.method === 'llm' ? `by ${ev.meta.provider}` : 'from a template (no AI key configured)'} · every point must cite these items; numbers must appear in what they cite.</p>
              </details>
            )}
          </AIPanel>
          <div className="space-y-6">
            <Card className="p-5">
              <p className="flex items-center gap-2 text-sm font-semibold"><AITag />Screening recommendation</p>
              <div className="mt-3"><RecBadge rec={ev.recommendation} /></div>
              <p className="mt-2 text-sm text-ink-700">{ev.recommendation.reason}</p>
              <p className="mt-3 rounded-md bg-ink-50 p-2 text-[11px] text-ink-500">A recommendation, not a decision. You choose the next step.</p>
            </Card>
            <Card className="p-5">
              <p className="text-sm font-semibold">Relevant experience</p>
              <ul className="mt-3 space-y-3">{cand.experience.map((e) => (
                <li key={e.title + e.company} className="text-sm"><p className="font-medium">{e.title}</p><p className="text-xs text-ink-500">{e.company} · {fmtMonth(e.start)} – {fmtMonth(e.end)}</p>
                  <Bar className="mt-1.5" value={/intern/i.test(e.title) ? 35 : job.focus.filter((f) => cand.focus.includes(f)).length / job.focus.length * 100} color="bg-ai-400" /></li>
              ))}</ul>
              <p className="mt-2 text-[11px] text-ink-400">Bar = relevance of each role to this job</p>
            </Card>
            {otherApps.length > 0 && <Card className="p-5"><p className="text-sm font-semibold">Other applications here</p>{otherApps.map((a) => <Link key={a.id} to={`/recruiter/candidates/${a.id}`} className="mt-2 flex items-center justify-between text-sm"><span>{jobs.find((j) => j.id === a.jobId).title}</span><StatusBadge status={a.stage} /></Link>)}</Card>}
          </div>
        </div>
      )}

      {tab === 'match' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card><CardHeader title="Score components" subtitle={`Weights set for this job · total ${m.total}%`} /><div className="px-5 pb-5"><MatchBreakdown match={m} /></div></Card>
          <Card><CardHeader title="Skill-by-skill evidence" subtitle="Where each requirement was found in the resume" /><div className="px-5 pb-3"><SkillEvidence match={m} /></div></Card>
        </div>
      )}

      {tab === 'parsed' && <ParsedProfile cand={cand} app={app} />}

      {tab === 'resume' && <ResumeTab app={app} cand={cand} job={job} />}

      {tab === 'kit' && <InterviewKit cand={cand} job={job} />}

      {tab === 'feedback' && (
        <div className="space-y-4">
          {isLive('pipeline') && <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800"><b>Demo.</b> Scorecards are sample data until Phase 8 (interviews).</p>}
          {myIvs.flatMap((i) => (i.scorecards || []).map((s) => ({ ...s, iv: i }))).length === 0 ? <Card className="p-8 text-center text-sm text-ink-500">No scorecards yet. They appear here after interviewers submit feedback.</Card> :
            myIvs.flatMap((i) => (i.scorecards || []).map((s) => ({ ...s, iv: i }))).map((s) => (
              <Card key={s.by} className="p-5">
                <div className="flex items-center justify-between"><div className="flex items-center gap-3"><Avatar name={s.by} size="sm" /><div><p className="text-sm font-medium">{s.by}</p><p className="text-xs text-ink-500">{s.iv.type} interview · {fmtDate(s.iv.date)}</p></div></div><Badge tone={s.recommendation.includes('yes') || s.recommendation.includes('Yes') ? 'good' : 'warn'}>{s.recommendation}</Badge></div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">{Object.entries(s.ratings).map(([k, v]) => <div key={k} className="flex items-center justify-between text-sm"><span className="text-ink-600">{k}</span><span className="flex">{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={cx('h-4 w-4', n <= v ? 'fill-amber-400 text-amber-400' : 'text-ink-200')} />)}</span></div>)}</div>
                <p className="mt-3 text-sm text-ink-700">{s.notes}</p>
              </Card>
            ))}
          {myIvs.some((i) => i.scorecards?.length > 1) && (
            <AIPanel title="Interview panel summary"><p className="text-sm text-ink-700">Both interviewers recommend hiring. They agree on strong Node.js depth and testing habits (avg 4.5/5). The only divergence is MongoDB indexing trade-offs (Talha rated lower) — worth one follow-up question before the offer.</p></AIPanel>
          )}
        </div>
      )}

      {tab === 'notes' && <Notes app={app} />}

      <RejectModal target={reject} onClose={() => setReject(null)} />
      <ScheduleModal open={schedule} onClose={() => setSchedule(false)} app={app} cand={cand} job={job} />
    </div>
  );
}

function ParsedProfile({ cand, app }) {
  // Confidence comes from the parse of the résumé this applicant applied with; profiles typed in by hand have none.
  const q = useQuery({ queryKey: ['application-resume', app.id], queryFn: () => api.applications.resume(app.id), enabled: isLive('resumes'), retry: false });
  const fc = q.data?.resume?.parse?.fieldConfidence || null;
  const conf = (k) => (fc ? Math.round((fc[{ name: 'contact', email: 'contact', phone: 'contact', location: 'contact', title: 'experience', dates: 'experience', degree: 'education', gpa: 'education', skills: 'skills' }[k]] || 0) * 100) : null);
  const Row = ({ k, v, c }) => <div className="flex items-start justify-between gap-3 py-2 text-sm"><span className="w-28 shrink-0 text-ink-500">{k}</span><span className="flex-1 font-medium">{v || '—'}</span>{c != null && <span className={cx('text-xs', c < 90 ? 'text-amber-600' : 'text-ink-400')}>{c}%</span>}</div>;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <p className="text-xs text-ink-500 lg:col-span-3">{fc ? `Extracted from ${q.data.resume.name} · percentages are the parser’s confidence per section.` : 'No parse confidence for this profile: the candidate entered (or confirmed) these details themselves.'}</p>
      <Card><CardHeader title="Contact & basics" action={fc ? <AITag>Extracted</AITag> : null} /><div className="divide-y divide-ink-100 px-5 pb-3">
        <Row k="Name" v={cand.name} c={conf('name')} /><Row k="Email" v={cand.email} c={conf('email')} /><Row k="Phone" v={cand.phone} c={conf('phone')} /><Row k="Location" v={cand.location} c={conf('location')} /><Row k="Experience" v={`${cand.experience.length} roles`} c={conf('dates')} />
      </div></Card>
      <Card className="lg:col-span-2"><CardHeader title="Experience (structured)" /><div className="divide-y divide-ink-100 px-5 pb-3">
        {cand.experience.map((e) => <div key={e.title + e.company} className="grid gap-1 py-3 text-sm sm:grid-cols-4"><span className="font-medium sm:col-span-2">{e.title}</span><span>{e.company}</span><span className="text-ink-500">{fmtMonth(e.start)} – {fmtMonth(e.end)}</span><span className="text-xs text-ink-500 sm:col-span-4">{e.bullets.length} achievement lines · {e.bullets.filter((b) => /\d/.test(b)).length} quantified</span></div>)}
      </div></Card>
      <Card><CardHeader title="Education" /><div className="px-5 pb-4">{cand.education.map((e) => <div key={e.school} className="text-sm"><Row k="Degree" v={`${e.degree} ${e.field}`} c={conf('degree')} /><Row k="Institution" v={e.school} c={conf('degree')} /><Row k="Years" v={`${e.start}–${e.end}`} c={conf('degree')} /><Row k="CGPA" v={e.cgpa} c={conf('gpa')} /></div>)}</div></Card>
      <Card className="lg:col-span-2"><CardHeader title="Skills (normalized)" subtitle={`${cand.skills.length} skills mapped to the taxonomy`} /><div className="flex flex-wrap gap-1.5 px-5 pb-5">{cand.skills.map((s) => <Badge key={s}>{s}</Badge>)}</div>
        <div className="border-t border-ink-100 px-5 py-3"><p className="label">Certifications</p>{cand.certifications.length ? cand.certifications.map((c) => <p key={c.name} className="text-sm">{c.name} · {c.issuer} ({c.year})</p>) : <p className="text-sm text-ink-500">None found</p>}</div>
      </Card>
    </div>
  );
}

function InterviewKit({ cand, job }) {
  const { toast } = useApp();
  const kit = interviewKit(cand, job);
  const [state, run] = useAIJob();
  const [picked, setPicked] = useState([]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-600">Questions generated from <b>{job.title}</b> requirements and <b>{cand.name.split(' ')[0]}</b>’s resume and gaps. Select questions to add to the interview scorecard.</p>
        <div className="flex gap-2"><Button size="sm" icon={RefreshCw} onClick={() => run(['Reading job requirements', 'Reading candidate evidence & gaps', 'Writing questions and rubrics'])}>Regenerate</Button><Button size="sm" variant="primary" disabled={!picked.length} onClick={() => toast(`${picked.length} questions added to the scorecard`, 'ai')}>Add {picked.length || ''} to scorecard</Button></div>
      </div>
      <AIProgress state={state} />
      {!state.running && ['technical', 'behavioral'].map((k) => (
        <AIPanel key={k} title={k === 'technical' ? 'Technical questions' : 'Behavioral questions'} footer={false}>
          <div className="space-y-3">{kit[k].map((q) => {
            const on = picked.includes(q.q);
            return (
              <label key={q.q} className={cx('flex cursor-pointer gap-3 rounded-lg bg-white p-3 ring-1', on ? 'ring-ai-300' : 'ring-ink-100')}>
                <input type="checkbox" checked={on} onChange={() => setPicked(on ? picked.filter((x) => x !== q.q) : [...picked, q.q])} className="mt-1 accent-ai-600" />
                <div className="flex-1"><p className="text-sm font-medium text-ink-900">{q.q}</p><div className="mt-1.5 flex flex-wrap gap-2"><Badge tone="ai">{q.why}</Badge></div><p className="mt-1.5 text-xs text-ink-500">{q.rubric}</p></div>
                <button onClick={(e) => { e.preventDefault(); navigator.clipboard?.writeText(q.q); toast('Copied'); }} className="self-start text-ink-400 hover:text-ink-700"><Copy className="h-4 w-4" /></button>
              </label>
            );
          })}</div>
        </AIPanel>
      ))}
    </div>
  );
}

function Notes({ app }) {
  return isLive('pipeline') ? <LiveNotes app={app} /> : <DemoNotes app={app} />;
}

// Team notes and the activity timeline, saved on the server. "@Name" notifies that teammate.
function LiveNotes({ app }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const notesQ = useQuery({ queryKey: ['notes', app.id], queryFn: () => api.applications.notes(app.id) });
  const actQ = useQuery({ queryKey: ['activity', app.id, app.stage, app.subStage], queryFn: () => api.applications.activity(app.id) });
  const add = useMutation({
    mutationFn: (t) => api.applications.addNote(app.id, t),
    onSuccess: (r) => {
      setText('');
      qc.invalidateQueries({ queryKey: ['notes', app.id] }); qc.invalidateQueries({ queryKey: ['activity', app.id] });
      toast(r.note.mentions.length ? `Note added · ${r.note.mentions.length} teammate${r.note.mentions.length > 1 ? 's' : ''} notified` : 'Note added');
    },
    onError: (e) => toast(e.message || 'Couldn’t save the note', 'error'),
  });
  const submit = () => { if (text.trim() && !add.isPending) add.mutate(text.trim()); };
  const list = notesQ.data?.notes || [];
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title="Internal notes" subtitle="Visible to your hiring team only. Type @ and a teammate’s name to notify them." />
        <div className="space-y-3 px-5">
          {list.map((n) => <div key={n.id} className="flex gap-3"><Avatar name={n.by} size="sm" /><div className="flex-1 rounded-lg bg-ink-50 p-3"><p className="text-xs"><span className="font-medium">{n.by}</span> <span className="text-ink-400">· {daysAgo(n.at)}</span></p><p className="mt-1 whitespace-pre-wrap text-sm text-ink-700">{n.text}</p></div></div>)}
          {notesQ.isLoading && <p className="text-sm text-ink-400">Loading notes…</p>}
          {!notesQ.isLoading && !list.length && <p className="text-sm text-ink-500">No notes yet.</p>}
        </div>
        <div className="flex gap-2 p-5"><input aria-label="New note" className="input" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note… e.g. @Faisal can you review?" onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} /><Button variant="primary" icon={Send} aria-label="Add note" disabled={!text.trim() || add.isPending} onClick={submit} /></div>
      </Card>
      <Card><CardHeader title="Activity" /><ol className="space-y-3 px-5 pb-5">{[...(actQ.data?.activity || [])].reverse().map((a, i) => (
        <li key={i} className="flex gap-3 text-sm"><span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', a.kind === 'note' ? 'bg-ai-400' : 'bg-brand-400')} /><div><p className="text-ink-700">{a.kind === 'note' ? `Note: ${a.text.slice(0, 80)}${a.text.length > 80 ? '…' : ''}` : a.text}</p><p className="text-xs text-ink-400">{fmtDate(a.at)}{a.by ? ` · ${a.by}` : ''}</p></div></li>
      ))}</ol></Card>
    </div>
  );
}

function DemoNotes({ app }) {
  const { notes, addNote, toast } = useApp();
  const [text, setText] = useState('');
  const list = notes[app.id] || [];
  const activity = [
    { at: app.appliedAt, text: `Applied via ${app.source}` },
    ...(app.updatedAt !== app.appliedAt ? [{ at: app.updatedAt, text: `Moved to ${app.stage}` }] : []),
  ];
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title="Internal notes" subtitle="Prototype: notes are kept in this browser tab only." />
        <div className="space-y-3 px-5">
          {list.map((n, i) => <div key={i} className="flex gap-3"><Avatar name={n.by} size="sm" /><div className="flex-1 rounded-lg bg-ink-50 p-3"><p className="text-xs"><span className="font-medium">{n.by}</span> <span className="text-ink-400">· {daysAgo(n.at)}</span></p><p className="mt-1 text-sm text-ink-700">{n.text}</p></div></div>)}
          {!list.length && <p className="text-sm text-ink-500">No notes yet.</p>}
        </div>
        <div className="flex gap-2 p-5"><input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note…" onKeyDown={(e) => { if (e.key === 'Enter' && text) { addNote(app.id, RECRUITER.name, text); setText(''); } }} /><Button variant="primary" icon={Send} onClick={() => { if (text) { addNote(app.id, RECRUITER.name, text); setText(''); toast('Note added'); } }} /></div>
      </Card>
      <Card><CardHeader title="Activity" /><ol className="space-y-3 px-5 pb-5">{activity.reverse().map((a, i) => <li key={i} className="flex gap-3 text-sm"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-400" /><div><p className="text-ink-700">{a.text}</p><p className="text-xs text-ink-400">{fmtDate(a.at)}</p></div></li>)}</ol></Card>
    </div>
  );
}

export function ScheduleModal({ open, onClose, app, cand, job }) {
  const { scheduleInterview, moveApplication, toast } = useApp();
  const [f, setF] = useState({ date: '2026-12-07', time: '11:00', duration: 60, type: 'Technical', mode: 'Google Meet', interviewers: ['Faisal Rehman'] });
  if (!open) return null;
  return (
    <Modal open onClose={onClose} title={`Schedule interview · ${cand.name}`} subtitle={job.title}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => { scheduleInterview({ applicationId: app.id, ...f, link: f.mode === 'Google Meet' ? 'meet.example.com/nxr-new' : undefined }); if (!['Interview', 'Offer', 'Hired'].includes(app.stage)) moveApplication(app.id, 'Interview').catch(() => {}); toast('Interview scheduled · invitation sent to candidate'); onClose(); }}>Schedule & send invite</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date"><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Time"><input type="time" className="input" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
        <Field label="Type"><Select value={f.type} onChange={(v) => setF({ ...f, type: v })} options={['Phone screen', 'Technical', 'System design', 'Culture & values', 'Final']} /></Field>
        <Field label="Duration (min)"><Select value={String(f.duration)} onChange={(v) => setF({ ...f, duration: +v })} options={['30', '45', '60', '90']} /></Field>
        <Field label="Location"><Select value={f.mode} onChange={(v) => setF({ ...f, mode: v })} options={['Google Meet', 'Zoom', 'On-site · Nexora HQ, Gulberg']} /></Field>
        <Field label="Interviewers"><Select value={f.interviewers[0]} onChange={(v) => setF({ ...f, interviewers: [v] })} options={['Faisal Rehman', 'Talha Butt', 'Imran Shah', 'Bilal Ahmed']} /></Field>
        <div className="sm:col-span-2 rounded-lg bg-ai-50 p-3 text-xs text-ai-900"><AITag className="mr-1" />An AI interview kit for this candidate will be attached to the interviewer’s scorecard.</div>
        {isLive('pipeline') && <p className="sm:col-span-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800"><b>Demo.</b> The interview itself isn’t saved until Phase 8; moving the candidate to Interview is saved.</p>}
      </div>
    </Modal>
  );
}

// The resume this applicant applied with: original file (signed link) and parse details when live.
function ResumeTab({ app, cand, job }) {
  const { toast } = useApp();
  const q = useQuery({ queryKey: ['application-resume', app.id], queryFn: () => api.applications.resume(app.id), enabled: isLive('resumes'), retry: false });
  const r = q.data?.resume;
  const download = () => (q.data?.url ? window.open(q.data.url, '_blank', 'noopener') : toast(isLive('resumes') ? 'The original file isn’t available for this demo application.' : 'Download started (prototype)'));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-ink-600">
          <p className="flex items-center gap-2"><AITag>Highlighted</AITag>Job keywords are highlighted in the candidate’s profile</p>
          {r && <p className="mt-1 text-xs text-ink-500">Applied with <span className="font-medium text-ink-700">{r.name}</span> (v{r.version}){r.parse && ` · parsed ${r.parse.method === 'llm' ? 'with AI' : 'by rules'} · ${Math.round(r.parse.confidence * 100)}% confidence`}{r.confirmedAt && ' · confirmed by the candidate'}</p>}
        </div>
        <Button size="sm" icon={Download} disabled={isLive('resumes') && !q.data?.url} onClick={download}>Download original</Button>
      </div>
      <div className="rounded-xl bg-ink-100 p-3 sm:p-8"><ResumeDocument cand={cand} highlight={[...job.requirements.mustHave, ...job.requirements.niceToHave]} /></div>
    </div>
  );
}
