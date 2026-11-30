import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Search, X, ShieldAlert, Send, Users } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { useApplicants, useMyJobs } from './helpers';
import { Card, CardHeader, Button, Badge, Avatar, Tabs, AITag, Table, Th, Td, StatusBadge, Pagination, usePaged, Select, Modal, EmptyState, PageHeader, useAIJob, AIProgress } from '../../components/ui';
import { MatchPill } from '../../components/ai/Match';
import { matchCandidateToJob, yearsOfExperience, findEvidence } from '../../lib/matching';
import { jobs as seedJobs } from '../../data/jobs';
import { cx } from '../../lib/format';

const VOCAB = [...new Set([...seedJobs.flatMap((j) => [...j.requirements.mustHave, ...j.requirements.niceToHave]), 'Python', 'Django', 'Java', 'Spring Boot', 'GraphQL', 'NestJS', 'PHP', 'Laravel', 'Selenium', 'Next.js', 'Pandas', 'Tableau'])];
const CITIES = ['Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Multan', 'Faisalabad'];
const PROTECTED = /\b(male|female|women|men|girls?|boys?|age|aged|under \d+|young|old|married|unmarried|single|religion|muslim|christian|hindu|sikh|caste)\b/i;
const EXAMPLES = ['Backend developers in Lahore with Node.js and MongoDB, 2+ years', 'Docker and AWS engineers open to relocate', 'React TypeScript frontend with 3 years', 'Python Django developers'];

// Turns a natural-language query into structured filters (simulates the LLM query parser, C8).
function parseQuery(q) {
  if (PROTECTED.test(q)) return { blocked: q.match(PROTECTED)[0] };
  const skills = VOCAB.filter((s) => new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\\.js', '(\\.?js)?')}\\b`, 'i').test(q));
  if (/\bnode\b/i.test(q) && !skills.includes('Node.js')) skills.push('Node.js');
  const city = CITIES.find((c) => new RegExp(c, 'i').test(q));
  const years = +(q.match(/(\d+)\+?\s*(years|yrs|yr)/i)?.[1] || 0);
  const relocate = /relocat/i.test(q);
  const role = /backend/i.test(q) ? 'backend' : /frontend|front-end/i.test(q) ? 'frontend' : /devops|cloud/i.test(q) ? 'devops' : /data/i.test(q) ? 'data' : null;
  return { skills, city, years, relocate, role };
}

export default function Candidates() {
  const [tab, setTab] = useState('search');
  return (
    <div>
      <PageHeader title="Candidates" subtitle="Search everyone who applied to Nexora and the opted-in HireMind talent pool." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'search', label: 'AI talent search', ai: true }, { key: 'db', label: 'Candidate database' }]} />
      <div className="mt-5">{tab === 'search' ? <TalentSearch /> : <Database />}</div>
    </div>
  );
}

function TalentSearch() {
  const { candidates, applications } = useApp();
  const myJobs = useMyJobs();
  const [q, setQ] = useState(EXAMPLES[0]);
  const [f, setF] = useState(() => parseQuery(EXAMPLES[0]));
  const [state, run] = useAIJob();
  const [invite, setInvite] = useState(null);
  const search = (text = q) => { setQ(text); run(['Understanding your query', 'Converting to filters', 'Ranking by skills and semantic similarity'], () => setF(parseQuery(text)), 300); };

  const pool = candidates.filter((c) => c.talentPool || applications.some((a) => a.candidateId === c.id && myJobs.some((j) => j.id === a.jobId)));
  const results = useMemo(() => {
    if (!f || f.blocked) return [];
    return pool.map((c) => {
      const yrs = yearsOfExperience(c);
      const have = f.skills.filter((s) => c.skills.includes(s));
      const skillScore = f.skills.length ? have.length / f.skills.length : 0.5;
      const roleFit = f.role ? (c.focus.includes(f.role) ? 1 : 0.3) : 0.7;
      const ok = (!f.city || c.location === f.city || (f.relocate && c.relocate) || c.relocate) && yrs >= f.years && (!f.relocate || c.relocate || c.location === f.city);
      const score = Math.round(100 * (0.6 * skillScore + 0.25 * roleFit + 0.15 * Math.min(1, yrs / Math.max(1, f.years || 1))));
      return { c, yrs, have, score, ok, cityMatch: !f.city || c.location === f.city };
    }).filter((r) => r.ok && (f.skills.length === 0 || r.have.length > 0)).sort((a, b) => b.score - a.score);
  }, [f, pool]);

  const removeChip = (k, v) => setF((x) => ({ ...x, [k]: Array.isArray(x[k]) ? x[k].filter((s) => s !== v) : k === 'years' ? 0 : null }));
  const latestApp = (cid) => applications.find((a) => a.candidateId === cid && myJobs.some((j) => j.id === a.jobId));

  return (
    <div className="space-y-5">
      <Card className="p-4">
        <div className="relative">
          <Sparkles className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ai-500" />
          <input className="input h-11 pl-9 pr-28 text-[15px]" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} placeholder="Describe who you’re looking for…" />
          <Button variant="ai" size="sm" className="absolute right-1.5 top-1.5" icon={Search} onClick={() => search()}>Search</Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">{EXAMPLES.map((e) => <button key={e} onClick={() => search(e)} className="rounded-full bg-ink-50 px-3 py-1 text-xs text-ink-600 ring-1 ring-ink-200 hover:bg-ink-100">{e}</button>)}</div>
      </Card>
      <AIProgress state={state} />
      {!state.running && f?.blocked && (
        <Card className="flex gap-3 border-rose-200 bg-rose-50 p-4"><ShieldAlert className="h-5 w-5 shrink-0 text-rose-600" /><div><p className="text-sm font-medium text-rose-800">Search blocked: “{f.blocked}” refers to a protected characteristic</p><p className="mt-1 text-xs text-rose-700">HireMind doesn’t filter candidates by gender, age, marital status or religion. Describe skills, experience or location instead.</p></div></Card>
      )}
      {!state.running && f && !f.blocked && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <AITag>Understood as</AITag>
            {f.skills.map((s) => <Chip key={s} onX={() => removeChip('skills', s)}>Skill: {s}</Chip>)}
            {f.role && <Chip onX={() => removeChip('role')}>Role: {f.role}</Chip>}
            {f.city && <Chip onX={() => removeChip('city')}>City: {f.city}</Chip>}
            {f.years > 0 && <Chip onX={() => removeChip('years')}>{f.years}+ years</Chip>}
            {f.relocate && <Chip onX={() => removeChip('relocate')}>Open to relocate</Chip>}
            <span className="text-xs text-ink-500">· {results.length} candidates</span>
          </div>
          <Card>
            {results.length === 0 ? <EmptyState icon={Users} title="No candidates match" body="Remove a filter chip or broaden the query." /> : results.map((r) => {
              const a = latestApp(r.c.id);
              return (
                <div key={r.c.id} className="flex flex-col gap-3 border-b border-ink-100 px-5 py-4 last:border-0 sm:flex-row sm:items-center">
                  <Avatar name={r.c.name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium">{r.c.name}</p>{a ? <Badge>Applicant</Badge> : <Badge tone="ai">Talent pool</Badge>}</div>
                    <p className="text-xs text-ink-500">{r.c.headline} · {r.yrs} yrs · {r.c.location}{r.c.relocate && ' (open to relocate)'}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">{f.skills.map((s) => <span key={s} className={cx('rounded px-1.5 py-0.5 text-[11px] font-medium', r.have.includes(s) ? 'bg-emerald-50 text-emerald-700' : 'bg-ink-100 text-ink-400 line-through')}>{s}</span>)}</div>
                    {r.have[0] && <p className="mt-1 truncate text-xs text-ink-500">“{findEvidence(r.c, r.have[0]).text}”</p>}
                  </div>
                  <div className="flex items-center gap-3"><div className="text-right"><p className="text-xs text-ink-500">Relevance</p><p className="text-lg font-semibold">{r.score}</p></div>
                    {a ? <Link to={`/recruiter/candidates/${a.id}`}><Button size="sm">Open profile</Button></Link> : <Button size="sm" variant="primary" icon={Send} onClick={() => setInvite(r.c)}>Invite to apply</Button>}
                  </div>
                </div>
              );
            })}
          </Card>
        </>
      )}
      <InviteModal cand={invite} onClose={() => setInvite(null)} />
    </div>
  );
}

const Chip = ({ children, onX }) => <span className="inline-flex items-center gap-1 rounded-md bg-ai-50 px-2 py-1 text-xs font-medium text-ai-800 ring-1 ring-ai-200">{children}<button onClick={onX}><X className="h-3 w-3" /></button></span>;

function InviteModal({ cand, onClose }) {
  const { toast } = useApp();
  const jobs = useMyJobs().filter((j) => j.status === 'Open');
  const [jobId, setJobId] = useState(jobs[0]?.id);
  if (!cand) return null;
  const scored = jobs.map((j) => ({ j, m: matchCandidateToJob(cand, j) })).sort((a, b) => b.m.total - a.m.total);
  return (
    <Modal open onClose={onClose} title={`Invite ${cand.name} to apply`} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => { toast(`Invitation sent to ${cand.name}`); onClose(); }}>Send invitation</Button></>}>
      <p className="label">Match with your open jobs</p>
      <div className="space-y-2">{scored.map(({ j, m }) => (
        <label key={j.id} className={cx('flex cursor-pointer items-center gap-3 rounded-lg border p-3', jobId === j.id ? 'border-brand-400 bg-brand-50' : 'border-ink-200')}>
          <input type="radio" checked={jobId === j.id} onChange={() => setJobId(j.id)} className="accent-brand-600" /><span className="flex-1 text-sm">{j.title}</span><MatchPill value={m.total} />
        </label>
      ))}</div>
      <p className="label mt-4">Message</p>
      <textarea rows={4} className="input" defaultValue={`Hi ${cand.name.split(' ')[0]}, your profile on HireMind looks like a strong fit for our ${jobs.find((j) => j.id === jobId)?.title} role at Nexora. Would you be interested in applying?`} />
    </Modal>
  );
}

function Database() {
  const all = useApplicants();
  const jobs = useMyJobs();
  const [job, setJob] = useState('All');
  const [stage, setStage] = useState('All');
  const [tier, setTier] = useState('All');
  const list = all.filter((x) => (job === 'All' || x.job.id === job) && (stage === 'All' || x.app.stage === stage) && (tier === 'All' || x.ev.match.tier === tier));
  const paged = usePaged(list, 10);
  return (
    <Card>
      <div className="flex flex-wrap gap-2 p-4">
        <Select value={job} onChange={setJob} options={[{ value: 'All', label: 'All jobs' }, ...jobs.map((j) => ({ value: j.id, label: j.title }))]} className="w-64" />
        <Select value={stage} onChange={setStage} options={['All', 'Applied', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Hired', 'Rejected']} className="w-40" />
        <Select value={tier} onChange={setTier} options={['All', 'Strong', 'Possible', 'Weak']} className="w-36" />
      </div>
      <Table head={<><Th>Candidate</Th><Th>Job</Th><Th>Match</Th><Th>Experience</Th><Th>Stage</Th><Th>Source</Th></>}>
        {paged.rows.map((x) => (
          <tr key={x.app.id} className="hover:bg-ink-50/60">
            <Td><Link to={`/recruiter/candidates/${x.app.id}`} className="flex items-center gap-3"><Avatar name={x.cand.name} size="sm" /><div><p className="font-medium hover:text-brand-700">{x.cand.name}</p><p className="text-xs text-ink-500">{x.cand.location}</p></div></Link></Td>
            <Td className="text-ink-600">{x.job.title}</Td>
            <Td><MatchPill value={x.ev.match.total} /></Td>
            <Td>{x.ev.match.years} yrs</Td>
            <Td><StatusBadge status={x.app.stage} /></Td>
            <Td className="text-ink-600">{x.app.source}</Td>
          </tr>
        ))}
      </Table>
      <Pagination {...paged} onChange={paged.setPage} label="candidates" />
    </Card>
  );
}
