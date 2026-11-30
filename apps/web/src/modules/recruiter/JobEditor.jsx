import { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Wand2, Plus, X, AlertTriangle, CheckCircle2, Sparkles, ArrowLeftRight, Trash2 } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, AIPanel, AITag, Field, Select, Modal, ScoreRing, useAIJob, AIProgress } from '../../components/ui';
import { matchCandidateToJob } from '../../lib/matching';
import { cx } from '../../lib/format';

const BIAS = [
  { word: 'rockstar', fix: 'skilled', why: 'Informal hype terms discourage many qualified applicants.' },
  { word: 'ninja', fix: 'experienced', why: 'Informal hype terms discourage many qualified applicants.' },
  { word: 'young', fix: 'motivated', why: 'Age-related wording may be discriminatory.' },
  { word: 'recent graduate', fix: 'early-career engineer', why: 'Can exclude older career-changers; describe the level instead.' },
  { word: 'male', fix: '', why: 'Gender requirements are discriminatory and not allowed on HireMind.' },
  { word: 'aggressive', fix: 'ambitious', why: 'Gender-coded word; neutral alternatives attract a broader pool.' },
  { word: 'native speaker', fix: 'fluent', why: 'Excludes fluent non-native speakers.' },
  { word: 'work hard play hard', fix: 'collaborative, focused team', why: 'Signals long hours; often discourages caregivers.' },
];
const TEMPLATES = {
  backend: { must: ['Node.js', 'Express.js', 'MongoDB', 'REST APIs', 'Git'], nice: ['Docker', 'Redis', 'AWS', 'Jest'], resp: ['Design and build REST APIs and background services', 'Model data and optimize database queries', 'Write automated tests and review code', 'Monitor services in production and fix issues'] },
  frontend: { must: ['React', 'JavaScript', 'TypeScript', 'Git'], nice: ['Next.js', 'Tailwind CSS', 'Jest'], resp: ['Build accessible, responsive React interfaces', 'Work with designers to turn Figma into components', 'Improve front-end performance'] },
  data: { must: ['SQL', 'Python', 'Power BI'], nice: ['Pandas', 'Excel'], resp: ['Build dashboards and recurring reports', 'Write SQL to answer operational questions', 'Present findings to managers'] },
  devops: { must: ['Docker', 'Kubernetes', 'AWS', 'CI/CD', 'Linux'], nice: ['Terraform', 'Prometheus'], resp: ['Operate Kubernetes clusters', 'Own CI/CD pipelines', 'Set up monitoring and alerting'] },
};
const pickTemplate = (t) => (/front|react|ui/i.test(t) ? 'frontend' : /data|analyst|bi/i.test(t) ? 'data' : /devops|cloud|sre|platform/i.test(t) ? 'devops' : 'backend');

const blank = { title: '', department: 'Engineering', location: 'Lahore', workMode: 'Hybrid', type: 'Full-time', seniority: 'Mid-level', salary: { min: 200000, max: 300000 }, openings: 1, deadline: '2026-12-31', summary: '', responsibilities: [], requirements: { mustHave: [], niceToHave: [], minYears: 1, educationLevel: 'Bachelor', educationFields: ['Computer Science', 'Software Engineering'] }, weights: { skills: 40, semantic: 25, experience: 20, education: 10, constraints: 5 }, screening: [], focus: ['backend', 'apis'], hiringManager: 'Faisal Rehman', recruiter: 'Bilal Ahmed' };

export default function JobEditor() {
  const { id } = useParams();
  const nav = useNavigate();
  const { jobs, candidates, saveJob, newJobId, toast, myCompanyId } = useApp();
  const existing = jobs.find((j) => j.id === id);
  const [job, setJob] = useState(() => existing ? structuredClone(existing) : { ...structuredClone(blank), id: newJobId(), companyId: myCompanyId, status: 'Draft' });
  const [genOpen, setGenOpen] = useState(false);
  const [gen, setGen] = useState({ title: 'Software Engineer – Payments API', seniority: 'Mid-level', notes: 'Build settlement APIs\nWork with finance team\nNode.js, PostgreSQL' });
  const [ai, runAI] = useAIJob();
  const [analysis, setAnalysis] = useState(existing ? 'done' : null);
  const [newSkill, setNewSkill] = useState('');
  const set = (patch) => setJob((j) => ({ ...j, ...patch }));
  const setReq = (patch) => setJob((j) => ({ ...j, requirements: { ...j.requirements, ...patch } }));
  const fullText = `${job.title} ${job.summary} ${job.responsibilities.join(' ')}`.toLowerCase();

  const checks = useMemo(() => {
    const bias = BIAS.filter((b) => fullText.includes(b.word));
    const list = [
      { ok: job.summary.split(' ').length >= 15, text: 'Clear role summary (15+ words)' },
      { ok: job.responsibilities.length >= 3, text: 'At least 3 concrete responsibilities' },
      { ok: job.requirements.mustHave.length >= 3 && job.requirements.mustHave.length <= 7, text: `${job.requirements.mustHave.length} must-have skills (3–7 recommended; long lists shrink the pool)` },
      { ok: job.salary.min > 0, text: 'Salary range shown (jobs with salary get ~30% more applicants)' },
      { ok: bias.length === 0, text: bias.length ? `${bias.length} wording issue${bias.length > 1 ? 's' : ''} found` : 'No biased or exclusionary wording' },
    ];
    return { list, bias, score: Math.round((list.filter((c) => c.ok).length / list.length) * 100) };
  }, [job, fullText]);

  const pool = useMemo(() => {
    if (!job.requirements.mustHave.length) return null;
    const scored = candidates.map((c) => matchCandidateToJob(c, job).total);
    return { strong: scored.filter((s) => s >= 80).length, possible: scored.filter((s) => s >= 65 && s < 80).length, total: candidates.length };
  }, [job, candidates]);

  const related = useMemo(() => {
    const t = TEMPLATES[pickTemplate(job.title)];
    const co = {}; jobs.filter((j) => j.requirements.mustHave.some((s) => job.requirements.mustHave.includes(s))).forEach((j) => [...j.requirements.mustHave, ...j.requirements.niceToHave].forEach((s) => { co[s] = (co[s] || 0) + 1; }));
    return [...new Set([...Object.entries(co).sort((a, b) => b[1] - a[1]).map(([s]) => s), ...t.nice])].filter((s) => !job.requirements.mustHave.includes(s) && !job.requirements.niceToHave.includes(s)).slice(0, 6);
  }, [job, jobs]);

  const generate = () => {
    setGenOpen(false);
    runAI(['Reading your notes', 'Matching to similar roles on the platform', 'Drafting summary and responsibilities', 'Extracting requirements', 'Checking for biased wording'], () => {
      const t = TEMPLATES[pickTemplate(gen.title)];
      const notes = gen.notes.split('\n').filter(Boolean);
      set({ title: gen.title, seniority: gen.seniority, summary: `Join Nexora’s engineering team to ${notes[0]?.toLowerCase() || 'build reliable services'} for a platform that handles 80,000+ deliveries a day. You’ll ${notes[1] ? notes[1].toLowerCase() : 'work closely with product and operations'} and own your work from design to production.`, responsibilities: [...notes.slice(0, 2), ...t.resp].slice(0, 5), requirements: { ...job.requirements, mustHave: [...new Set([...t.must, ...(/postgres/i.test(gen.notes) ? ['PostgreSQL'] : [])])].slice(0, 6), niceToHave: t.nice, minYears: gen.seniority === 'Senior' ? 4 : gen.seniority === 'Junior' ? 0 : 2 } });
      setAnalysis('done');
    }, 550);
  };

  const moveSkill = (s, from) => {
    if (from === 'must') setReq({ mustHave: job.requirements.mustHave.filter((x) => x !== s), niceToHave: [...job.requirements.niceToHave, s] });
    else setReq({ niceToHave: job.requirements.niceToHave.filter((x) => x !== s), mustHave: [...job.requirements.mustHave, s] });
  };
  const wsum = Object.values(job.weights).reduce((a, b) => a + b, 0);
  const [saving, setSaving] = useState(false);
  // Saves through the store (the API when live); stays on the page if the server refuses, e.g. an unverified company.
  const save = async (status) => {
    setSaving(true);
    try {
      await saveJob({ ...job, status: existing && status === 'Draft' ? job.status : status, posted: status === 'Open' ? job.posted || new Date().toISOString().slice(0, 10) : job.posted });
      toast(status === 'Open' ? (existing?.status === 'Open' ? 'Changes saved' : 'Job published · AI is ranking applicants as they arrive') : existing ? 'Changes saved' : 'Draft saved');
      nav('/recruiter/jobs');
    } catch { /* the store already showed the server's message */ } finally { setSaving(false); }
  };

  return (
    <div className="space-y-5">
      <button onClick={() => nav(-1)} className="flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" />Back</button>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="h-page">{existing ? 'Edit job' : 'Create job'}</h1>
        <div className="flex gap-2"><Button variant="ai" icon={Wand2} onClick={() => setGenOpen(true)}>Generate with AI</Button><Button disabled={saving} onClick={() => save('Draft')}>{existing && existing.status !== 'Draft' ? 'Save changes' : 'Save draft'}</Button>{existing?.status !== 'Open' && <Button variant="primary" disabled={saving || !job.title || !job.requirements.mustHave.length} onClick={() => save('Open')}>Publish</Button>}</div>
      </div>
      <AIProgress state={ai} />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card className="p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><Field label="Job title"><input className="input" value={job.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Software Engineer – Backend (Node.js)" /></Field></div>
              <Field label="Department"><input className="input" value={job.department} onChange={(e) => set({ department: e.target.value })} /></Field>
              <Field label="Seniority"><Select value={job.seniority} onChange={(v) => set({ seniority: v })} options={['Intern', 'Junior', 'Mid-level', 'Senior', 'Lead']} /></Field>
              <Field label="Location"><Select value={job.location} onChange={(v) => set({ location: v })} options={['Lahore', 'Karachi', 'Islamabad', 'Remote']} /></Field>
              <Field label="Work mode"><Select value={job.workMode} onChange={(v) => set({ workMode: v })} options={['On-site', 'Hybrid', 'Remote']} /></Field>
              <Field label="Salary min (PKR/month)"><input type="number" className="input" value={job.salary.min} onChange={(e) => set({ salary: { ...job.salary, min: +e.target.value } })} /></Field>
              <Field label="Salary max (PKR/month)"><input type="number" className="input" value={job.salary.max} onChange={(e) => set({ salary: { ...job.salary, max: +e.target.value } })} /></Field>
              <Field label="Openings"><input type="number" className="input" value={job.openings} onChange={(e) => set({ openings: +e.target.value })} /></Field>
              <Field label="Application deadline"><input type="date" className="input" value={job.deadline || ''} onChange={(e) => set({ deadline: e.target.value })} /></Field>
              <div className="sm:col-span-2"><Field label="Role summary"><textarea rows={3} className="input" value={job.summary} onChange={(e) => set({ summary: e.target.value })} /></Field></div>
              <div className="sm:col-span-2">
                <p className="label">Responsibilities</p>
                <div className="space-y-2">{job.responsibilities.map((r, i) => (
                  <div key={i} className="flex gap-2"><input className="input" value={r} onChange={(e) => set({ responsibilities: job.responsibilities.map((x, j) => (j === i ? e.target.value : x)) })} /><Button variant="ghost" icon={Trash2} onClick={() => set({ responsibilities: job.responsibilities.filter((_, j) => j !== i) })} /></div>
                ))}</div>
                <Button size="sm" icon={Plus} className="mt-2" onClick={() => set({ responsibilities: [...job.responsibilities, ''] })}>Add responsibility</Button>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Requirements" subtitle="Click ⇄ to move a skill between must-have and nice-to-have. These drive AI matching." action={<AITag>Structured</AITag>} />
            <div className="space-y-4 px-5 pb-5">
              {[['must', 'Must-have', job.requirements.mustHave], ['nice', 'Nice-to-have', job.requirements.niceToHave]].map(([k, label, arr]) => (
                <div key={k}>
                  <p className="label">{label}</p>
                  <div className="flex min-h-[40px] flex-wrap gap-1.5 rounded-lg border border-dashed border-ink-200 p-2">
                    {arr.map((s) => (
                      <span key={s} className={cx('inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm ring-1', k === 'must' ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'bg-ink-50 text-ink-700 ring-ink-200')}>
                        {s}<button title="Move" onClick={() => moveSkill(s, k)}><ArrowLeftRight className="h-3 w-3" /></button><button onClick={() => setReq(k === 'must' ? { mustHave: arr.filter((x) => x !== s) } : { niceToHave: arr.filter((x) => x !== s) })}><X className="h-3 w-3" /></button>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex gap-2"><input className="input" placeholder="Add skill" value={newSkill} onChange={(e) => setNewSkill(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && newSkill) { setReq({ niceToHave: [...job.requirements.niceToHave, newSkill] }); setNewSkill(''); } }} /><Button onClick={() => { if (newSkill) { setReq({ niceToHave: [...job.requirements.niceToHave, newSkill] }); setNewSkill(''); } }}>Add</Button></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Minimum years of experience"><input type="number" className="input" value={job.requirements.minYears} onChange={(e) => setReq({ minYears: +e.target.value })} /></Field>
                <Field label="Education"><Select value={job.requirements.educationLevel} onChange={(v) => setReq({ educationLevel: v })} options={['None', 'Bachelor', 'Master']} /></Field>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Match weights" subtitle="How the AI weighs each factor for this job. Defaults suit most roles." />
            <div className="space-y-3 px-5 pb-5">
              {Object.entries(job.weights).map(([k, v]) => (
                <div key={k} className="flex items-center gap-3"><span className="w-28 text-sm capitalize text-ink-600">{k === 'constraints' ? 'Location' : k}</span><input type="range" min={0} max={60} value={v} onChange={(e) => set({ weights: { ...job.weights, [k]: +e.target.value } })} className="flex-1 accent-brand-600" /><span className="w-12 text-right text-sm font-medium">{Math.round((v / wsum) * 100)}%</span></div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <AIPanel title="JD quality check" subtitle="Updates as you type">
            <div className="flex items-center gap-4"><ScoreRing value={checks.score} size={72} label="clarity" /><p className="text-sm text-ink-600">{checks.score >= 80 ? 'This description is clear and inclusive.' : 'A few changes will attract more qualified applicants.'}</p></div>
            <ul className="mt-4 space-y-2">{checks.list.map((c) => <li key={c.text} className="flex gap-2 text-sm">{c.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />}{c.text}</li>)}</ul>
            {checks.bias.map((b) => (
              <div key={b.word} className="mt-3 rounded-lg bg-white p-3 ring-1 ring-amber-200">
                <p className="text-sm"><span className="rounded bg-amber-100 px-1 font-medium">“{b.word}”</span> {b.why}</p>
                <Button size="sm" variant="aiSoft" className="mt-2" onClick={() => { const rx = new RegExp(b.word, 'gi'); set({ title: job.title.replace(rx, b.fix), summary: job.summary.replace(rx, b.fix), responsibilities: job.responsibilities.map((r) => r.replace(rx, b.fix)) }); toast('Wording fixed', 'ai'); }}>{b.fix ? `Replace with “${b.fix}”` : 'Remove'}</Button>
              </div>
            ))}
            <p className="mt-3 text-[11px] text-ink-500">Try typing “rockstar” or “young” in the summary to see the bias checker.</p>
          </AIPanel>
          <AIPanel title="Skill suggestions" subtitle="Often asked for in similar roles on HireMind" footer={false}>
            <div className="flex flex-wrap gap-1.5">{related.map((s) => <button key={s} onClick={() => setReq({ niceToHave: [...job.requirements.niceToHave, s] })} className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-sm ring-1 ring-ai-200 hover:bg-ai-50"><Plus className="h-3 w-3 text-ai-600" />{s}</button>)}</div>
          </AIPanel>
          {pool && (
            <Card className="p-5">
              <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-ai-600" />Talent pool preview</p>
              <p className="mt-1 text-xs text-ink-500">Candidates already on HireMind who would match these requirements</p>
              <div className="mt-3 grid grid-cols-2 gap-3 text-center"><div className="rounded-lg bg-emerald-50 p-3"><p className="text-xl font-semibold text-emerald-700">{pool.strong}</p><p className="text-xs text-emerald-800">Strong (80%+)</p></div><div className="rounded-lg bg-amber-50 p-3"><p className="text-xl font-semibold text-amber-700">{pool.possible}</p><p className="text-xs text-amber-800">Possible (65–79%)</p></div></div>
              <p className="mt-2 text-xs text-ink-500">Move a skill to nice-to-have and watch these numbers change.</p>
            </Card>
          )}
        </div>
      </div>

      <Modal open={genOpen} onClose={() => setGenOpen(false)} title="Generate a job description" subtitle="Give the AI a few facts; it writes a draft you can edit."
        footer={<><Button onClick={() => setGenOpen(false)}>Cancel</Button><Button variant="ai" icon={Wand2} onClick={generate}>Generate draft</Button></>}>
        <div className="space-y-4">
          <Field label="Job title"><input className="input" value={gen.title} onChange={(e) => setGen({ ...gen, title: e.target.value })} /></Field>
          <Field label="Seniority"><Select value={gen.seniority} onChange={(v) => setGen({ ...gen, seniority: v })} options={['Junior', 'Mid-level', 'Senior']} /></Field>
          <Field label="Key facts (one per line)" hint="What the person will do, the team, must-have tech"><textarea rows={5} className="input" value={gen.notes} onChange={(e) => setGen({ ...gen, notes: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}
