import { useMemo, useState } from 'react';
import { Plus, X, ClipboardPaste } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { useStudentMatches } from '../../lib/hooks';
import { Card, CardHeader, Button, Badge, AIPanel, SkillChip, ScoreRing, Bar, PageHeader, useAIJob, AIProgress, CompanyLogo, Tabs } from '../../components/ui';
import { MatchBreakdown, SkillEvidence, MatchScore } from '../../components/ai/Match';
import { readiness } from './JobDetail';
import { matchCandidateToJob } from '../../lib/matching';
import { jobs as allJobs } from '../../data/jobs';
import { candidates } from '../../data/candidates';
import { api } from '../../api';
import { studentAILive } from './studentAI';

// Known skill vocabulary (taxonomy subset) used to extract requirements from pasted text.
const VOCAB = [...new Set([...allJobs.flatMap((j) => [...j.requirements.mustHave, ...j.requirements.niceToHave]), ...candidates.flatMap((c) => c.skills)])];
const SAMPLE = `Backend Engineer – Payments (Lahore, hybrid)
We are looking for an engineer with 2+ years of experience building APIs in Node.js and TypeScript.
Requirements: strong Node.js, Express.js, PostgreSQL, REST APIs, Docker, Git. Experience with Kafka or Redis is a plus.
Nice to have: AWS, Jest, Microservices. BS in Computer Science or related field.`;

export default function MatchLab() {
  const list = useStudentMatches();
  const [tab, setTab] = useState('compare');
  const [ids, setIds] = useState(['job-101', 'job-201', 'job-208']);
  const picked = ids.map((id) => list.find((x) => x.job.id === id)).filter(Boolean);
  const { resumes } = useApp();
  const res = resumes.find((r) => r.isDefault);

  return (
    <div className="space-y-6">
      <PageHeader title="Job Match Lab" subtitle="Compare your resume against several jobs side by side, or test it against any job description you paste." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'compare', label: 'Compare jobs', ai: true }, { key: 'paste', label: 'Paste a job description', ai: true }]} />
      {tab === 'compare' && (
        <>
          <Card className="p-4">
            <p className="label">Jobs to compare (up to 3)</p>
            <div className="flex flex-wrap gap-2">
              {picked.map(({ job }) => <span key={job.id} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-50 px-2.5 py-1 text-sm text-brand-800 ring-1 ring-brand-200">{job.title}<button onClick={() => setIds(ids.filter((x) => x !== job.id))}><X className="h-3.5 w-3.5" /></button></span>)}
              {ids.length < 3 && (
                <select className="input w-auto" value="" onChange={(e) => e.target.value && setIds([...ids, e.target.value])}>
                  <option value="">+ Add job…</option>
                  {list.filter((x) => !ids.includes(x.job.id)).map((x) => <option key={x.job.id} value={x.job.id}>{x.job.title} · {x.company.name}</option>)}
                </select>
              )}
            </div>
          </Card>
          <div className={`grid gap-4 ${picked.length === 3 ? 'lg:grid-cols-3' : picked.length === 2 ? 'lg:grid-cols-2' : ''}`}>
            {picked.map(({ job, company, match }) => {
              const r = readiness(match, res);
              return (
                <Card key={job.id} className="flex flex-col">
                  <div className="flex items-start gap-3 border-b border-ink-100 p-4"><CompanyLogo company={company} size="sm" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{job.title}</p><p className="text-xs text-ink-500">{company.name}</p></div></div>
                  <div className="flex items-center justify-between p-4"><ScoreRing value={match.total} size={72} label="match" /><div className="text-right"><Badge tone={r.verdict === 'Ready' ? 'good' : r.verdict === 'Almost ready' ? 'warn' : 'bad'}>{r.verdict}</Badge><p className="mt-1 text-xs text-ink-500">{match.tier} fit</p></div></div>
                  <div className="space-y-2 px-4 pb-4">
                    {match.components.map((c) => <div key={c.key} className="flex items-center gap-2 text-xs"><span className="w-28 text-ink-500">{c.label}</span><Bar value={c.score} className="flex-1" /><span className="w-6 text-right font-medium">{c.score}</span></div>)}
                  </div>
                  <div className="mt-auto border-t border-ink-100 p-4">
                    <p className="text-xs font-medium text-ink-500">Missing</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">{match.missing.length ? match.missing.map((s) => <SkillChip key={s} skill={s} status="missing" />) : <span className="text-xs text-emerald-600">Nothing missing</span>}</div>
                  </div>
                </Card>
              );
            })}
          </div>
          {picked.length > 1 && (
            <AIPanel title="Comparison insight">
              <p className="text-sm text-ink-700">
                Your best fit here is <b>{[...picked].sort((a, b) => b.match.total - a.match.total)[0].job.title}</b> ({[...picked].sort((a, b) => b.match.total - a.match.total)[0].match.total}%).
                {' '}The skill that appears as a gap most often across these jobs is <b>{mostCommonGap(picked) || '—'}</b>; learning it would raise your score on {picked.filter((p) => p.match.missing.includes(mostCommonGap(picked))).length} of {picked.length} jobs.
              </p>
            </AIPanel>
          )}
        </>
      )}
      {tab === 'paste' && <PasteJD />}
    </div>
  );
}

const mostCommonGap = (picked) => {
  const c = {}; picked.forEach((p) => p.match.missing.forEach((s) => { c[s] = (c[s] || 0) + 1; }));
  return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0];
};

function PasteJD() {
  const { me, toast } = useApp();
  const live = studentAILive();
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [state, run] = useAIJob();
  const analyze = () => {
    if (live) {
      // Live: the AI service reads the job description (same extractor as the recruiter's job editor) and scores you.
      const req = api.studentAI.external(text);
      req.catch(() => {});
      return run(['Reading job description', 'Extracting requirements', 'Separating must-have from nice-to-have', 'Scoring your profile'], async () => {
        try {
          const r = await req;
          setResult({ job: r.job, match: r.match, unknown: r.job.unmapped || [] });
        } catch (e) { toast(e.message, 'bad'); }
      }, 300);
    }
    const found = VOCAB.filter((s) => new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\\.js', '(\\.js)?')}\\b`, 'i').test(text));
    const niceIdx = text.toLowerCase().search(/nice to have|a plus|bonus/);
    const nice = found.filter((s) => niceIdx > -1 && text.toLowerCase().indexOf(s.toLowerCase().replace('.js', '')) > niceIdx);
    const must = found.filter((s) => !nice.includes(s));
    const yrs = +(text.match(/(\d+)\+?\s*years?/i)?.[1] || 1);
    const job = { id: 'ext', title: text.split('\n')[0].slice(0, 70) || 'Pasted job', location: 'Lahore', workMode: /remote/i.test(text) ? 'Remote' : 'Hybrid', focus: ['backend', 'apis'], weights: { skills: 40, semantic: 25, experience: 20, education: 10, constraints: 5 }, requirements: { mustHave: must, niceToHave: nice, minYears: yrs, educationLevel: 'Bachelor', educationFields: ['Computer Science', 'Software Engineering'] } };
    run(['Reading job description', 'Extracting requirements', 'Separating must-have from nice-to-have', 'Scoring your profile'], () => setResult({ job, match: matchCandidateToJob(me, job), unknown: (text.match(/Kafka|Kotlin|Rust/gi) || []) }), 500);
  };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="p-4">
        <div className="mb-2 flex items-center justify-between"><p className="text-sm font-semibold">Job description</p><Button size="sm" variant="ghost" icon={ClipboardPaste} onClick={() => setText(SAMPLE)}>Use sample</Button></div>
        <textarea rows={14} className="input font-mono text-xs" placeholder="Paste a job description from any site…" value={text} onChange={(e) => setText(e.target.value)} />
        <Button variant="ai" className="mt-3" disabled={!text.trim() || state.running} onClick={analyze}>Analyze my fit</Button>
      </Card>
      <div className="space-y-4">
        <AIProgress state={state} />
        {!state.running && result && (
          <AIPanel title="Fit for the pasted job" subtitle={result.job.title}>
            <MatchScore match={result.match} />
            <div className="mt-3 rounded-lg bg-white p-3 ring-1 ring-ink-100">
              <p className="text-xs font-medium text-ink-500">Requirements the AI extracted</p>
              <div className="mt-1.5 flex flex-wrap gap-1">{result.job.requirements.mustHave.map((s) => <Badge key={s} tone="brand">{s}</Badge>)}{result.job.requirements.niceToHave.map((s) => <Badge key={s}>{s} · nice</Badge>)}<Badge tone="info">{result.job.requirements.minYears}+ yrs</Badge></div>
              {result.unknown.length > 0 && <p className="mt-2 text-[11px] text-amber-700">Not in the skill taxonomy yet: {[...new Set(result.unknown)].join(', ')}.</p>}
            </div>
            <div className="mt-4"><MatchBreakdown match={result.match} /></div>
            <div className="mt-4"><SkillEvidence match={result.match} showEvidence={false} /></div>
          </AIPanel>
        )}
        {!state.running && !result && <Card className="p-8 text-center text-sm text-ink-500">Paste a job description and click “Analyze my fit”. The AI extracts its requirements and scores your profile with the same formula used for HireMind jobs.</Card>}
      </div>
    </div>
  );
}
