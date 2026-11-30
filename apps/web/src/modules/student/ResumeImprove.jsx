import { useState } from 'react';
import { Check, X, Copy, RefreshCw, ArrowRight, Target } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, Tabs, AIPanel, AITag, Select, PageHeader, useAIJob, AIProgress, SkillChip } from '../../components/ui';
import { MatchScore } from '../../components/ai/Match';
import { summaryRewrites, bulletRewrites } from '../../data/studentAI';
import { useStudentMatches } from '../../lib/hooks';
import { findEvidence } from '../../lib/matching';
import { cx } from '../../lib/format';

export default function ResumeImprove() {
  const { me, updateCandidate, toast } = useApp();
  const [tab, setTab] = useState('summary');
  const [chosen, setChosen] = useState(null);
  const [decisions, setDecisions] = useState({});
  const [gen, run] = useAIJob();
  const [variant, setVariant] = useState(0);

  return (
    <div className="space-y-6">
      <PageHeader title="AI Resume Improvement" subtitle="Rewrites grounded in your own resume. The AI never invents numbers — it leaves [placeholders] for you to fill in." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'summary', label: 'Professional summary', ai: true }, { key: 'bullets', label: 'Experience & achievements', ai: true }, { key: 'job', label: 'Tailor to a job', ai: true }]} />

      {tab === 'summary' && (
        <div className="grid gap-6 lg:grid-cols-5">
          <Card className="p-5 lg:col-span-2">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Current summary</p>
            <p className="mt-2 text-sm text-ink-700">{me.summary}</p>
            <div className="mt-4 space-y-1.5 text-xs">
              <p className="flex items-center gap-2 text-rose-600"><X className="h-3.5 w-3.5" />No target role named</p>
              <p className="flex items-center gap-2 text-rose-600"><X className="h-3.5 w-3.5" />No measurable result</p>
              <p className="flex items-center gap-2 text-emerald-600"><Check className="h-3.5 w-3.5" />Right length (34 words)</p>
            </div>
          </Card>
          <div className="space-y-3 lg:col-span-3">
            <div className="flex items-center justify-between"><p className="flex items-center gap-2 text-sm font-semibold"><AITag />Suggested rewrites</p><Button size="sm" icon={RefreshCw} onClick={() => run(['Reading your experience', 'Selecting strongest evidence', 'Writing 3 variants'], () => setVariant((v) => v + 1), 450)}>Regenerate</Button></div>
            <AIProgress state={gen} />
            {!gen.running && summaryRewrites.map((s, i) => {
              const idx = (i + variant) % summaryRewrites.length; const r = summaryRewrites[idx];
              return (
                <Card key={r.tone} className={cx('p-4', chosen === idx && 'ring-2 ring-ai-300')}>
                  <div className="flex items-center justify-between"><Badge tone="ai">{r.tone}</Badge><span className="text-xs text-ink-400">{r.text.split(' ').length} words</span></div>
                  <p className="mt-2 text-sm text-ink-800">{r.text}</p>
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant={chosen === idx ? 'ai' : 'aiSoft'} icon={Check} onClick={() => { setChosen(idx); updateCandidate(me.id, { summary: r.text }); toast('Summary updated on your profile', 'ai'); }}>{chosen === idx ? 'Applied' : 'Use this'}</Button>
                    <Button size="sm" variant="ghost" icon={Copy} onClick={() => { navigator.clipboard?.writeText(r.text); toast('Copied'); }}>Copy</Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'bullets' && (
        <div className="space-y-4">
          {bulletRewrites.map((b, i) => (
            <Card key={i} className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-ink-100 px-5 py-2.5 text-xs"><span className="font-medium text-ink-600">{b.section}</span>{decisions[i] && <Badge tone={decisions[i] === 'accepted' ? 'good' : 'default'}>{decisions[i]}</Badge>}</div>
              <div className="grid md:grid-cols-2">
                <div className="border-b border-ink-100 p-5 md:border-b-0 md:border-r"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Before</p><p className="mt-1.5 text-sm text-ink-600">{b.before}</p></div>
                <div className="bg-ai-50/40 p-5"><p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ai-700"><AITag />After</p>
                  <p className="mt-1.5 text-sm text-ink-900">{b.after.split(/(\[[^\]]+\])/).map((p, j) => (p.startsWith('[') ? <mark key={j} className="rounded bg-amber-100 px-1 text-amber-900">{p}</mark> : p))}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 px-5 py-3">
                <p className="text-xs text-ink-500"><span className="font-medium text-ink-700">Why: </span>{b.why}</p>
                <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setDecisions({ ...decisions, [i]: 'dismissed' })}>Dismiss</Button><Button size="sm" variant="aiSoft" icon={Check} onClick={() => { setDecisions({ ...decisions, [i]: 'accepted' }); toast('Rewrite accepted — fill in the highlighted placeholders', 'ai'); }}>Accept</Button></div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === 'job' && <TailorToJob />}
    </div>
  );
}

function TailorToJob() {
  const { me } = useApp();
  const list = useStudentMatches();
  const [jobId, setJobId] = useState('job-101');
  const item = list.find((x) => x.job.id === jobId) || list[0];
  const { job, match, company } = item;
  const emphasize = match.skills.filter((s) => s.status === 'match' && s.must).map((s) => ({ skill: s.skill, ev: findEvidence(me, s.skill) })).filter((x) => x.ev.where !== 'Skills section');
  return (
    <div className="space-y-4">
      <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <Target className="h-5 w-5 text-ink-400" />
        <div className="flex-1"><p className="text-sm font-medium">Tailor your resume for</p><Select value={jobId} onChange={setJobId} options={list.map((x) => ({ value: x.job.id, label: `${x.job.title} · ${x.company.name}` }))} className="mt-1 max-w-lg" /></div>
        <MatchScore match={match} size={64} />
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <AIPanel title="Keywords to add (only if true)" footer={false}>
          <div className="flex flex-wrap gap-1.5">{match.missing.map((s) => <SkillChip key={s} skill={s} status="missing" />)}</div>
          <p className="mt-3 text-xs text-ink-600">{company.name} lists these and your resume doesn’t mention them. If you have used any, add a bullet that shows where.</p>
        </AIPanel>
        <AIPanel title="Move these to the top" footer={false}>
          <ul className="space-y-2 text-sm">{emphasize.slice(0, 3).map((e) => <li key={e.skill}><span className="font-medium">{e.skill}:</span> <span className="text-ink-600">“{e.ev.text.slice(0, 80)}…”</span></li>)}</ul>
        </AIPanel>
        <AIPanel title="Suggested summary for this job" footer={false}>
          <p className="text-sm text-ink-800">Backend engineer with 1.5 years building {match.matched.slice(0, 3).join(', ')} services for a logistics platform. Looking to bring MongoDB performance work to {company.name}’s {job.title.split('–')[0].trim()} team{match.missingMust.length ? `, and actively learning ${match.missingMust.join(', ')}` : ''}.</p>
        </AIPanel>
      </div>
      <p className="flex items-center gap-1 text-xs text-ink-500">Estimated match after changes: <span className="font-semibold text-ink-800">{Math.min(match.total + 4, 84)}%</span> (wording only). <ArrowRight className="h-3 w-3" /> Adding real {match.missingMust[0] || 'nice-to-have'} experience has the biggest effect.</p>
    </div>
  );
}
