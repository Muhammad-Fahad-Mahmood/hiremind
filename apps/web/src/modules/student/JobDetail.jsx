import { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bookmark, MapPin, Banknote, Briefcase, CalendarDays, Users, CheckCircle2, AlertTriangle, XCircle, GraduationCap, Building2 } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, CompanyLogo, AIPanel, Modal, Field, Select, SkillChip, StatusBadge, Tabs, AITag } from '../../components/ui';
import { MatchScore, MatchBreakdown, SkillEvidence } from '../../components/ai/Match';
import { matchCandidateToJob } from '../../lib/matching';
import { companyOf } from '../../lib/lookup';
import { studentStatus } from '../../data/activity';
import { cx, fmtDate, salaryRange, daysUntil } from '../../lib/format';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api';
import { hiringLive } from '../../lib/hiring';
import { ReportButton } from '../../components/Support';

export function readiness(match, resume) {
  const items = [
    { ok: match.missingMust.length === 0, warn: match.missingMust.length === 1, text: match.missingMust.length ? `Missing must-have: ${match.missingMust.join(', ')}` : 'All must-have skills covered' },
    { ok: match.years >= 0 && match.components.find((c) => c.key === 'experience').score === 100, text: 'Meets the experience requirement' },
    { ok: match.locationOk, text: match.locationOk ? 'Location and work mode fit' : 'Location / work mode mismatch' },
    resume?.overall == null
      ? { ok: !!resume, warn: true, text: resume ? 'Resume uploaded (quality score comes with resume analysis)' : 'No resume uploaded yet' }
      : { ok: resume.overall >= 75, warn: resume.overall >= 65, text: `Resume quality score ${resume.overall}` },
  ];
  const verdict = match.total >= 78 && match.missingMust.length === 0 ? 'Ready' : match.total >= 60 ? 'Almost ready' : 'Not yet';
  return { items, verdict };
}

export default function JobDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { me, jobs, applications, savedJobIds, toggleSave, resumes, apply, toast, loadJob } = useApp();
  const job = jobs.find((j) => j.id === id);
  const [lookup, setLookup] = useState('idle');
  useEffect(() => { if (!job && lookup === 'idle') { setLookup('loading'); loadJob(id).then((j) => setLookup(j ? 'done' : 'missing')); } }, [job, id, lookup, loadJob]);
  const [answers, setAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [tab, setTab] = useState('fit');
  const [applyOpen, setApplyOpen] = useState(false);
  const def = resumes.find((r) => r.isDefault) || resumes[0];
  const [resumeName, setResumeName] = useState(def?.name);
  const invQ = useQuery({ queryKey: ['my-invitations'], queryFn: () => api.hiring.myInvitations(), enabled: hiringLive(), staleTime: 60_000 });
  if (!job) return lookup === 'missing' ? <p>Job not found.</p> : <p className="text-sm text-ink-500">Loading job…</p>;
  const company = companyOf(job);
  const match = matchCandidateToJob(me, job);
  const existing = applications.find((a) => a.jobId === job.id && a.candidateId === me.id && a.stage !== 'Withdrawn');
  const saved = savedJobIds.includes(job.id);
  const ready = readiness(match, resumes.find((r) => r.name === resumeName));
  const relevantRoles = me.experience.filter((e) => !/intern/i.test(e.title));

  return (
    <div className="space-y-6">
      <button onClick={() => nav(-1)} className="flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" />Back</button>
      {(() => { const inv = invQ.data?.invitations.find((i) => i.job?.id === job.id && i.status === 'sent'); return inv && !existing ? (
        <div className="rounded-xl border border-ai-200 bg-ai-50 p-4" data-testid="invitation"><p className="text-sm font-semibold text-ai-900">{inv.from} from {company.name} invited you to apply</p><p className="mt-1 whitespace-pre-line text-sm text-ink-700">{inv.message}</p></div>
      ) : null; })()}
      <Card className="p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-start">
          <CompanyLogo company={company} size="lg" />
          <div className="flex-1">
            <h1 className="text-xl font-semibold">{job.title}</h1>
            <Link to={`/student/companies/${company.id}`} className="text-sm text-brand-700 hover:underline">{company.name}</Link>{company.verified && <Badge tone="good" className="ml-2">Verified</Badge>}
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-600">
              <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-ink-400" />{job.location} · {job.workMode}</span>
              <span className="flex items-center gap-1.5"><Banknote className="h-4 w-4 text-ink-400" />{salaryRange(job.salary)}</span>
              <span className="flex items-center gap-1.5"><Briefcase className="h-4 w-4 text-ink-400" />{job.type} · {job.seniority}</span>
              <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-ink-400" />Apply by {fmtDate(job.deadline)} ({daysUntil(job.deadline)} days)</span>
              <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-ink-400" />{job.openings} opening{job.openings > 1 ? 's' : ''}</span>
            </div>
          </div>
          <div className="flex gap-2">
            <Button icon={Bookmark} onClick={() => { toggleSave(job.id); toast(saved ? 'Removed from saved' : 'Job saved'); }} className={saved ? 'text-brand-700' : ''}>{saved ? 'Saved' : 'Save'}</Button>
            {existing ? <Link to="/student/applications"><Button variant="secondary">Applied · <StatusBadge status={studentStatus[existing.stage]} /></Button></Link> : <Button variant="primary" onClick={() => setApplyOpen(true)}>Apply now</Button>}
          </div>
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-3">
          <Card className="p-5">
            <h3 className="text-sm font-semibold">About the role</h3>
            <p className="mt-2 text-sm text-ink-700">{job.summary}</p>
            <h3 className="mt-5 text-sm font-semibold">What you’ll do</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-700">{job.responsibilities.map((r) => <li key={r}>{r}</li>)}</ul>
            <h3 className="mt-5 text-sm font-semibold">Requirements</h3>
            <p className="mt-2 text-xs font-medium text-ink-500">Must-have</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">{match.skills.filter((s) => s.must).map((s) => <SkillChip key={s.skill} skill={s.skill} status={s.status} />)}</div>
            <p className="mt-3 text-xs font-medium text-ink-500">Nice-to-have</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">{match.skills.filter((s) => !s.must).map((s) => <SkillChip key={s.skill} skill={s.skill} status={s.status} />)}</div>
            <p className="mt-3 text-sm text-ink-700">{job.requirements.minYears}+ years of experience · {job.requirements.educationLevel}’s in {job.requirements.educationFields.slice(0, 2).join(' or ')} or related</p>
            <p className="mt-2 text-[11px] text-ink-400">Colours show your match: green = you have it, amber = related skill, red = missing.</p>
            {company.benefits.length > 0 && <><h3 className="mt-5 text-sm font-semibold">Benefits</h3><ul className="mt-2 grid gap-1 text-sm text-ink-700 sm:grid-cols-2">{company.benefits.map((b) => <li key={b} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 text-brand-600" />{b}</li>)}</ul></>}
          </Card>
          <Card className="flex items-center gap-4 p-5">
            <CompanyLogo company={company} /><div className="flex-1"><p className="text-sm font-semibold">{company.name}</p><p className="text-xs text-ink-500">{company.industry} · {company.size} · {company.location}</p></div>
            <Link to={`/student/companies/${company.id}`}><Button size="sm" icon={Building2}>Company profile</Button></Link>
          </Card>
          <p className="flex flex-wrap items-center gap-2 px-1 text-xs text-ink-500">HireMind employers never ask candidates to pay. Something wrong with this job? <ReportButton targetType="job" targetId={job.id} name={job.title} label="Report this job" /></p>
        </div>

        <div className="space-y-6 xl:col-span-2">
          <AIPanel title="AI Job Match" subtitle="How your profile compares with this job">
            <MatchScore match={match} />
            <div className="mt-4 rounded-lg bg-white p-3 text-sm text-ink-700 ring-1 ring-ink-100">
              <p className="font-medium text-ink-900">Why this {match.tier === 'Weak' ? 'is a weak' : 'is a good'} match</p>
              <p className="mt-1">You cover {match.skills.filter((s) => s.must && s.status === 'match').length} of {job.requirements.mustHave.length} must-have skills{match.matched.length ? `, with hands-on evidence for ${match.matched.slice(0, 3).join(', ')}` : ''}. {match.missingMust.length ? `${match.missingMust.join(' and ')} ${match.missingMust.length > 1 ? 'are' : 'is'} the main gap${match.cap ? ', which caps your score' : ''}.` : 'No must-have gaps.'} {match.locationOk ? '' : 'Location is also a constraint.'}</p>
            </div>
            <Tabs className="mt-4" value={tab} onChange={setTab} tabs={[{ key: 'fit', label: 'Breakdown' }, { key: 'skills', label: 'Skills' }, { key: 'exp', label: 'Experience & education' }]} />
            <div className="pt-4">
              {tab === 'fit' && <MatchBreakdown match={match} />}
              {tab === 'skills' && <SkillEvidence match={match} />}
              {tab === 'exp' && (
                <div className="space-y-4 text-sm">
                  <div>
                    <div className="flex items-center justify-between"><span className="font-medium">Experience</span><Badge tone={match.years >= job.requirements.minYears ? 'good' : 'warn'}>{match.years} yrs vs {job.requirements.minYears}+ required</Badge></div>
                    <ul className="mt-2 space-y-1.5">{relevantRoles.map((r) => <li key={r.title} className="rounded-md bg-white p-2 text-xs ring-1 ring-ink-100"><span className="font-medium">{r.title}, {r.company}</span><span className="text-ink-500"> — relevant: {job.focus.filter((f) => me.focus.includes(f)).join(', ') || 'partly'}</span></li>)}</ul>
                  </div>
                  <div>
                    <div className="flex items-center justify-between"><span className="flex items-center gap-1.5 font-medium"><GraduationCap className="h-4 w-4" />Qualification</span><Badge tone={job.requirements.educationFields.includes(me.education[0]?.field) ? 'good' : 'warn'}>{job.requirements.educationFields.includes(me.education[0]?.field) ? 'Meets requirement' : me.education[0] ? 'Related field' : 'Not provided'}</Badge></div>
                    <p className="mt-1 text-xs text-ink-600">Required: {job.requirements.educationLevel}’s in {job.requirements.educationFields.join(', ')}. You: {me.education[0] ? `${me.education[0].degree} ${me.education[0].field}, ${me.education[0].school} (${me.education[0].end})` : 'no education added to your profile yet'}.</p>
                  </div>
                </div>
              )}
            </div>
          </AIPanel>
          <Card className="p-5">
            <div className="flex items-center justify-between"><p className="flex items-center gap-2 text-sm font-semibold"><AITag />Application readiness</p><Badge tone={ready.verdict === 'Ready' ? 'good' : ready.verdict === 'Almost ready' ? 'warn' : 'bad'}>{ready.verdict}</Badge></div>
            <ul className="mt-3 space-y-2">{ready.items.map((i) => <li key={i.text} className="flex items-center gap-2 text-sm">{i.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : i.warn ? <AlertTriangle className="h-4 w-4 text-amber-500" /> : <XCircle className="h-4 w-4 text-rose-500" />}{i.text}</li>)}</ul>
            {match.missingMust.length > 0 && <Link to="/student/career"><Button size="sm" variant="aiSoft" className="mt-3">See learning plan for {match.missingMust[0]}</Button></Link>}
          </Card>
        </div>
      </div>

      <Modal open={applyOpen} onClose={() => setApplyOpen(false)} title={`Apply: ${job.title}`} subtitle={company.name}
        footer={<><Button onClick={() => setApplyOpen(false)}>Cancel</Button><Button variant="primary" disabled={submitting} onClick={async () => {
          setSubmitting(true);
          const list = job.screening.map((s) => ({ q: s.q, a: String(answers[s.q] ?? (s.type === 'yesno' ? 'Yes' : s.type === 'number' ? me.expectedSalary ?? '' : '')) }));
          try { await apply(job.id, resumeName, list); setApplyOpen(false); toast('Application submitted · the recruiter sees your AI match report', 'ai'); } catch { /* message shown by the store */ } finally { setSubmitting(false); }
        }}>Submit application</Button></>}>
        <div className="space-y-4">
          <Field label="Resume"><Select value={resumeName} onChange={setResumeName} options={resumes.filter((r) => r.state !== 'failed').map((r) => ({ value: r.name, label: r.overall != null ? `${r.name} · score ${r.overall}` : `${r.name} (v${r.version})` }))} /></Field>
          {job.screening.map((s) => <Field key={s.q} label={s.q}>{s.type === 'yesno' ? <Select value={answers[s.q] || 'Yes'} onChange={(v) => setAnswers((a) => ({ ...a, [s.q]: v }))} options={['Yes', 'No']} /> : <input className="input" type={s.type === 'number' ? 'number' : 'text'} value={answers[s.q] ?? (s.type === 'number' ? me.expectedSalary ?? '' : '')} onChange={(e) => setAnswers((a) => ({ ...a, [s.q]: e.target.value }))} />}</Field>)}
          <div className={cx('rounded-lg p-3 ring-1', ready.verdict === 'Ready' ? 'bg-emerald-50 ring-emerald-200' : 'bg-amber-50 ring-amber-200')}>
            <p className="flex items-center gap-2 text-sm font-medium"><AITag />Readiness: {ready.verdict} · match {match.total}%</p>
            <p className="mt-1 text-xs text-ink-700">{match.missingMust.length ? `Consider mentioning any ${match.missingMust.join(', ')} experience in your note — it’s the main gap the recruiter will see.` : 'Your profile covers the core requirements.'}</p>
          </div>
          <Field label="Note to recruiter (optional)"><textarea rows={3} className="input" placeholder="A short note about why you’re interested" /></Field>
          <p className="text-[11px] text-ink-500">The recruiter sees your profile, resume and the same match breakdown you see here. Final decisions are made by people.</p>
        </div>
      </Modal>
    </div>
  );
}
