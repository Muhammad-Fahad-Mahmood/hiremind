import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, AlertTriangle, XCircle, ArrowRight, RefreshCw, Quote, MinusCircle } from 'lucide-react';
import { RadarChart, PolarGrid, PolarAngleAxis, Radar, ResponsiveContainer } from 'recharts';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, ScoreRing, Tabs, AIPanel, AITag, Select, Bar, useAIJob, AIProgress, PageHeader } from '../../components/ui';
import { resumeReport as DEMO } from '../../data/studentAI';
import { useAnalysis, studentAILive } from './studentAI';
import { findEvidence } from '../../lib/matching';
import { cx } from '../../lib/format';

const SEV = { high: { tone: 'bad', icon: XCircle, c: 'text-rose-600' }, medium: { tone: 'warn', icon: AlertTriangle, c: 'text-amber-600' }, low: { tone: 'default', icon: AlertTriangle, c: 'text-ink-400' } };
const ROLES = { 'Backend Engineer': ['backend'], 'Full Stack Developer': ['web'], 'Frontend Engineer': ['frontend'], 'DevOps / Cloud': ['devops', 'cloud'] };
const CATS = { Languages: ['JavaScript', 'TypeScript', 'Python', 'Java', 'PHP', 'Dart'], Backend: ['Node.js', 'Express.js', 'NestJS', 'Django', 'REST APIs', 'GraphQL', 'Microservices'], Databases: ['MongoDB', 'MySQL', 'PostgreSQL', 'Redis', 'Firebase', 'SQL'], Frontend: ['React', 'Next.js', 'Tailwind CSS', 'Redux', 'Vue.js', 'HTML', 'CSS'], 'Tools & cloud': ['Git', 'Docker', 'AWS', 'Postman', 'Jest', 'Kubernetes', 'CI/CD'] };

export default function ResumeAnalysis() {
  const { me, resumes, jobs } = useApp();
  const [tab, setTab] = useState('sections');
  const [open, setOpen] = useState('summary');
  const [role, setRole] = useState('Backend Engineer');
  const [resumeId, setResumeId] = useState(resumes.find((r) => r.isDefault)?.id || resumes[0]?.id);
  const [job, run] = useAIJob();
  const live = studentAILive();
  const q = useAnalysis(resumeId);
  const R = live ? (q.data ? { ...q.data.report, parsedFields: q.data.resume?.parse?.fields, parseConfidence: q.data.resume?.parse?.confidence } : null) : DEMO;

  const keywords = useMemo(() => {
    const pool = jobs.filter((j) => j.status === 'Open' && j.focus.some((f) => ROLES[role].includes(f)));
    const freq = {};
    pool.forEach((j) => [...j.requirements.mustHave, ...j.requirements.niceToHave].forEach((s) => { freq[s] = (freq[s] || 0) + 1; }));
    return { n: pool.length, rows: Object.entries(freq).map(([k, v]) => ({ skill: k, pct: Math.round((v / pool.length) * 100), have: me.skills.includes(k) })).sort((a, b) => b.pct - a.pct).slice(0, 14) };
  }, [jobs, role, me.skills]);

  if (live && q.isLoading) return <div className="space-y-6"><PageHeader title="AI Resume Analysis" /><Card className="p-8 text-center text-sm text-ink-500">Running the 30-check rubric…</Card></div>;
  if (live && q.isError) return <div className="space-y-6"><PageHeader title="AI Resume Analysis" /><Card className="p-8 text-center text-sm text-rose-700">{q.error.message}</Card></div>;
  const recs = R.sections.flatMap((s) => s.checks.filter((c) => c.ok === false).map((c) => ({ ...c, section: s.name }))).sort((a, b) => ['high', 'medium', 'low'].indexOf(a.severity) - ['high', 'medium', 'low'].indexOf(b.severity));
  const radar = R.sections.filter((s) => s.score != null).map((s) => ({ s: s.name.split(' ')[0], v: s.score }));
  const notChecked = R.sections.flatMap((s) => s.checks).filter((c) => c.ok == null).length;

  return (
    <div className="space-y-6">
      <PageHeader title="AI Resume Analysis" subtitle="A transparent, rubric-based review of your resume with specific fixes."
        actions={<><Select value={resumeId} onChange={setResumeId} options={resumes.map((r) => ({ value: r.id, label: `${r.name} (v${r.version})` }))} className="w-64" /><Button icon={RefreshCw} onClick={() => (live ? q.refetch() : run(['Re-reading resume', 'Running 30 rubric checks', 'Comparing with open jobs', 'Writing suggestions']))}>Re-analyze</Button></>} />
      {live && q.data?.basis === 'profile' && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">This resume has no uploaded file, so the checks use your profile and the {notChecked} formatting/ATS checks can’t run. Upload a PDF or Word file on the Resumes page to get an ATS score.</p>}
      <AIProgress state={job} />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
            <div className="flex gap-6">
              <div className="text-center"><ScoreRing value={R.overall} size={104} stroke={9} label="overall" /><p className="mt-2 text-xs font-medium text-ink-600">Resume strength</p></div>
              <div className="text-center">{R.ats == null ? <div className="flex h-[104px] w-[104px] items-center justify-center rounded-full border-[9px] border-ink-100 text-sm text-ink-400">—</div> : <ScoreRing value={R.ats} size={104} stroke={9} label="ATS" tone="#1f7a72" />}<p className="mt-2 text-xs font-medium text-ink-600">ATS compatibility</p></div>
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2"><AITag /><span className="text-sm font-semibold">Summary</span></div>
              <p className="mt-1.5 text-sm text-ink-700">{R.summaryLine}</p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-ink-50 p-2"><p className="font-semibold">{R.parsedFields ?? '—'}</p><p className="text-ink-500">fields parsed</p></div>
                <div className="rounded-lg bg-ink-50 p-2"><p className="font-semibold">{R.parseConfidence != null ? `${Math.round(R.parseConfidence * 100)}%` : '—'}</p><p className="text-ink-500">parse confidence</p></div>
                <div className="rounded-lg bg-ink-50 p-2"><p className="font-semibold">{recs.length}</p><p className="text-ink-500">issues to fix</p></div>
              </div>
              <p className="mt-3 text-[11px] text-ink-400">Scores come from a fixed 30-check rubric, so the same resume always gets the same score. The “ATS” score measures how reliably parsing software can read your file; it is HireMind’s measure, not an industry standard.</p>
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title="Section balance" />
          <div className="h-56">
            <ResponsiveContainer>
              <RadarChart data={radar} outerRadius="72%"><PolarGrid stroke="#dddde3" /><PolarAngleAxis dataKey="s" tick={{ fontSize: 11, fill: '#565664' }} /><Radar dataKey="v" stroke="#7c3aed" fill="#7c3aed" fillOpacity={0.18} /></RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'sections', label: 'Section evaluation' }, { key: 'keywords', label: 'Keyword analysis' }, { key: 'skills', label: 'Skills identified' }, { key: 'recs', label: 'Recommendations', count: recs.length }]} />

      {tab === 'sections' && (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {R.sections.map((s) => (
            <Card key={s.key} className={cx('overflow-hidden', open === s.key && 'ring-2 ring-brand-200')}>
              <button onClick={() => setOpen(open === s.key ? null : s.key)} className="flex w-full items-center gap-4 px-5 py-4 text-left">
                <div className="flex-1"><p className="text-sm font-semibold">{s.name}</p><Bar value={s.score ?? 0} className="mt-2" /></div>
                <span className="text-lg font-semibold tabular-nums">{s.score ?? '—'}</span>
              </button>
              {open === s.key && (
                <div className="space-y-2 border-t border-ink-100 bg-ink-50/40 px-5 py-4">
                  {s.checks.map((c) => {
                    const S = c.ok === false ? SEV[c.severity] : null;
                    return (
                      <div key={c.id || c.text} className="flex gap-2.5 text-sm">
                        {c.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : c.ok == null ? <MinusCircle className="mt-0.5 h-4 w-4 shrink-0 text-ink-300" /> : <S.icon className={cx('mt-0.5 h-4 w-4 shrink-0', S.c)} />}
                        <div><p className={c.ok === false ? 'font-medium text-ink-800' : 'text-ink-600'}>{c.text}</p>{c.fix && <p className="mt-0.5 text-xs text-ink-600"><span className="font-medium text-ai-700">Fix: </span>{c.fix}</p>}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {tab === 'keywords' && (
        <Card>
          <CardHeader title="Keyword demand vs your resume" subtitle={`Share of ${keywords.n} open ${role} jobs on HireMind that ask for each skill`} action={<Select value={role} onChange={setRole} options={Object.keys(ROLES)} className="w-52" />} />
          <div className="space-y-2.5 px-5 pb-5">
            {keywords.rows.map((k) => (
              <div key={k.skill} className="flex items-center gap-3">
                <span className="w-32 shrink-0 truncate text-sm">{k.skill}</span>
                <div className="h-5 flex-1 rounded bg-ink-50"><div className={cx('flex h-5 items-center rounded px-2 text-[11px] font-medium', k.have ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800')} style={{ width: `${Math.max(k.pct, 12)}%` }}>{k.pct}%</div></div>
                <Badge tone={k.have ? 'good' : 'bad'}>{k.have ? 'In resume' : 'Missing'}</Badge>
              </div>
            ))}
            <p className="pt-2 text-xs text-ink-500">Only add skills you can back up with experience. Keyword stuffing is detected and does not raise match scores.</p>
          </div>
        </Card>
      )}

      {tab === 'skills' && (
        <div className="grid gap-4 md:grid-cols-2">
          {Object.entries(CATS).map(([cat, list]) => {
            const mine = me.skills.filter((s) => list.includes(s));
            if (!mine.length) return null;
            return (
              <Card key={cat}>
                <CardHeader title={cat} subtitle={`${mine.length} detected`} />
                <div className="divide-y divide-ink-100 px-5 pb-3">
                  {mine.map((s) => { const ev = findEvidence(me, s); return (
                    <div key={s} className="py-2">
                      <div className="flex items-center justify-between"><span className="text-sm font-medium">{s}</span><Badge tone={ev.where === 'Skills section' ? 'warn' : 'good'}>{ev.where === 'Skills section' ? 'Listed only' : 'Evidenced'}</Badge></div>
                      <p className="mt-1 flex gap-1.5 text-xs text-ink-500"><Quote className="mt-0.5 h-3 w-3 shrink-0" />{ev.where}{ev.where !== 'Skills section' && `: ${ev.text}`}</p>
                    </div>
                  ); })}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {tab === 'recs' && (
        <AIPanel title="Prioritized improvements" subtitle="Ordered by expected impact on your score and match rates">
          <ol className="space-y-3">
            {recs.map((r, i) => (
              <li key={r.id || r.text} className="flex gap-3 rounded-lg bg-white p-3 ring-1 ring-ink-100">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-100 text-xs font-semibold">{i + 1}</span>
                <div className="flex-1"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-medium">{r.text}</span><Badge tone={SEV[r.severity].tone}>{r.severity} impact</Badge><span className="text-xs text-ink-400">{r.section}</span></div><p className="mt-1 text-sm text-ink-600">{r.fix}</p></div>
              </li>
            ))}
          </ol>
          <Link to="/student/resume-improve"><Button variant="ai" className="mt-4">Fix with AI Resume Improvement <ArrowRight className="h-4 w-4" /></Button></Link>
        </AIPanel>
      )}
    </div>
  );
}
