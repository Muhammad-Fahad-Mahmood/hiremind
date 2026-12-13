import { useState } from 'react';
import { Check, X, Copy, RefreshCw, ArrowRight, Target } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useApp } from '../../store/AppStore';
import { api } from '../../api';
import { Card, Button, Badge, Tabs, AIPanel, AITag, Select, PageHeader, useAIJob, AIProgress, SkillChip } from '../../components/ui';
import { MatchScore } from '../../components/ai/Match';
import { summaryRewrites, bulletRewrites } from '../../data/studentAI';
import { useStudentMatches } from '../../lib/hooks';
import { findEvidence } from '../../lib/matching';
import { cx } from '../../lib/format';
import { studentAILive, useAnalysis, useRefreshStudentAI } from './studentAI';

const PH = /(\[[^\]]+\])/;
const hasPlaceholder = (t) => PH.test(t);
const Highlight = ({ text }) => text.split(PH).map((p, j) => (p.startsWith('[') && p.endsWith(']') ? <mark key={j} className="rounded bg-amber-100 px-1 text-amber-900">{p}</mark> : p));

export default function ResumeImprove() {
  const [tab, setTab] = useState('summary');
  const live = studentAILive();
  return (
    <div className="space-y-6">
      <PageHeader title="AI Resume Improvement" subtitle="Rewrites grounded in your own resume. The AI never invents numbers: it leaves [placeholders] for you to fill in." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'summary', label: 'Professional summary', ai: true }, { key: 'bullets', label: 'Experience & achievements', ai: true }, { key: 'job', label: 'Tailor to a job', ai: true }]} />
      {live ? <LiveImprove tab={tab} /> : <DemoImprove tab={tab} />}
    </div>
  );
}

// ---------- live ----------

function useRewrites() {
  const { me } = useApp();
  return useQuery({ queryKey: ['rewrites', me?.profileVersion], queryFn: () => api.studentAI.rewrites(), retry: false, staleTime: 60_000 });
}

function useApply() {
  const { setMyProfile, toast } = useApp();
  const refresh = useRefreshStudentAI();
  return async (body, okText) => {
    try {
      const r = await api.studentAI.applyRewrite(body);
      if (r.profile) setMyProfile(r.profile);
      refresh();
      if (okText) toast(okText, 'ai');
      return true;
    } catch (e) { toast(e.message, 'bad'); return false; }
  };
}

function LiveImprove({ tab }) {
  const q = useRewrites();
  if (tab === 'job') return <TailorToJob live />;
  if (q.isLoading) return <Card className="p-8 text-center text-sm text-ink-500">Writing suggestions from your resume…</Card>;
  if (q.isError) return <Card className="p-8 text-center text-sm text-rose-700">{q.error.message}</Card>;
  const meta = q.data.meta;
  return (
    <>
      <p className="text-xs text-ink-500">{meta.method === 'llm' ? `Written by ${meta.provider}` : 'Written from templates (no AI key configured)'}{meta.numbersRemoved ? ` · ${meta.numbersRemoved} invented number${meta.numbersRemoved > 1 ? 's' : ''} replaced with [number]` : ''}. Only your own facts are used.</p>
      {tab === 'summary' && <LiveSummary data={q.data} refetch={q.refetch} fetching={q.isFetching} />}
      {tab === 'bullets' && <LiveBullets data={q.data} />}
    </>
  );
}

function SummaryChecks() {
  const a = useAnalysis();
  const checks = (a.data?.report.checks || []).filter((c) => c.section === 'summary' && c.ok != null);
  if (!checks.length) return null;
  return (
    <div className="mt-4 space-y-1.5 text-xs">
      {checks.map((c) => <p key={c.id} className={cx('flex items-center gap-2', c.ok ? 'text-emerald-600' : 'text-rose-600')}>{c.ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}{c.text}</p>)}
    </div>
  );
}

function LiveSummary({ data, refetch, fetching }) {
  const { me, toast } = useApp();
  const apply = useApply();
  const [edit, setEdit] = useState({});
  const [applied, setApplied] = useState(null);
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <Card className="p-5 lg:col-span-2">
        <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Current summary</p>
        <p className="mt-2 text-sm text-ink-700" data-testid="current-summary">{me.summary || 'No summary yet.'}</p>
        <SummaryChecks />
      </Card>
      <div className="space-y-3 lg:col-span-3">
        <div className="flex items-center justify-between"><p className="flex items-center gap-2 text-sm font-semibold"><AITag />Suggested rewrites</p><Button size="sm" icon={RefreshCw} disabled={fetching} onClick={() => refetch()}>Regenerate</Button></div>
        {data.summaries.map((r, i) => {
          const text = edit[i] ?? r.text;
          const pending = hasPlaceholder(text);
          return (
            <Card key={r.tone} className={cx('p-4', applied === i && 'ring-2 ring-ai-300')}>
              <div className="flex items-center justify-between"><Badge tone="ai">{r.tone}</Badge><span className="text-xs text-ink-400">{text.split(/\s+/).filter(Boolean).length} words</span></div>
              {edit[i] === undefined ? <p className="mt-2 text-sm text-ink-800"><Highlight text={text} /></p>
                : <textarea aria-label={`Edit ${r.tone} summary`} rows={4} className="input mt-2 text-sm" value={text} onChange={(e) => setEdit({ ...edit, [i]: e.target.value })} />}
              {pending && <p className="mt-1 text-[11px] text-amber-700">Fill in or remove the highlighted [placeholders] before using it.</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant={applied === i ? 'ai' : 'aiSoft'} icon={Check} disabled={pending} onClick={async () => {
                  if (await apply({ kind: 'summary', text, suggested: r.text, before: me.summary, method: data.meta.method }, 'Summary updated on your profile')) setApplied(i);
                }}>{applied === i ? 'Applied' : 'Use this'}</Button>
                {edit[i] === undefined && <Button size="sm" variant="ghost" onClick={() => setEdit({ ...edit, [i]: r.text })}>Edit</Button>}
                <Button size="sm" variant="ghost" icon={Copy} onClick={() => { navigator.clipboard?.writeText(text); toast('Copied'); }}>Copy</Button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function LiveBullets({ data }) {
  const apply = useApply();
  const [edit, setEdit] = useState({});
  const [done, setDone] = useState({});
  if (!data.bullets.length) return <Card className="p-8 text-center text-sm text-ink-500">Your experience lines already start with action verbs and include results. Nothing to rewrite.</Card>;
  return (
    <div className="space-y-4">
      {data.bullets.map((b, i) => {
        const text = edit[b.before] ?? b.after;
        const pending = hasPlaceholder(text);
        return (
          <Card key={b.before} className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-ink-100 px-5 py-2.5 text-xs"><span className="font-medium text-ink-600">{b.section}</span>{done[b.before] && <Badge tone={done[b.before] === 'accepted' ? 'good' : 'default'}>{done[b.before]}</Badge>}</div>
            <div className="grid md:grid-cols-2">
              <div className="border-b border-ink-100 p-5 md:border-b-0 md:border-r"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Before</p><p className="mt-1.5 text-sm text-ink-600">{b.before}</p></div>
              <div className="bg-ai-50/40 p-5"><p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ai-700"><AITag />After</p>
                <p className="mt-1.5 text-sm text-ink-900"><Highlight text={b.after} /></p>
                {!done[b.before] && <textarea aria-label={`Your version of line ${i + 1}`} rows={3} className="input mt-2 text-sm" value={text} onChange={(e) => setEdit({ ...edit, [b.before]: e.target.value })} />}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 px-5 py-3">
              <p className="text-xs text-ink-500"><span className="font-medium text-ink-700">Why: </span>{b.why}{pending && !done[b.before] && <span className="ml-1 text-amber-700">Fill in or delete the [placeholders] to accept.</span>}</p>
              {!done[b.before] && <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={async () => { if (await apply({ kind: 'bullet', decision: 'dismissed', before: b.before, suggested: b.after, method: data.meta.method })) setDone({ ...done, [b.before]: 'dismissed' }); }}>Dismiss</Button>
                <Button size="sm" variant="aiSoft" icon={Check} disabled={pending} onClick={async () => { if (await apply({ kind: 'bullet', before: b.before, suggested: b.after, text, method: data.meta.method }, 'Line updated on your profile')) setDone({ ...done, [b.before]: 'accepted' }); }}>Accept</Button>
              </div>}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

// ---------- prototype (no API) ----------

function DemoImprove({ tab }) {
  const { me, updateCandidate, toast } = useApp();
  const [chosen, setChosen] = useState(null);
  const [decisions, setDecisions] = useState({});
  const [gen, run] = useAIJob();
  const [variant, setVariant] = useState(0);
  if (tab === 'job') return <TailorToJob />;
  if (tab === 'summary') {
    return (
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-2"><p className="text-xs font-medium uppercase tracking-wide text-ink-500">Current summary</p><p className="mt-2 text-sm text-ink-700">{me.summary}</p></Card>
        <div className="space-y-3 lg:col-span-3">
          <div className="flex items-center justify-between"><p className="flex items-center gap-2 text-sm font-semibold"><AITag />Suggested rewrites</p><Button size="sm" icon={RefreshCw} onClick={() => run(['Reading your experience', 'Selecting strongest evidence', 'Writing 3 variants'], () => setVariant((v) => v + 1), 450)}>Regenerate</Button></div>
          <AIProgress state={gen} />
          {!gen.running && summaryRewrites.map((s, i) => {
            const idx = (i + variant) % summaryRewrites.length; const r = summaryRewrites[idx];
            return (
              <Card key={r.tone} className={cx('p-4', chosen === idx && 'ring-2 ring-ai-300')}>
                <Badge tone="ai">{r.tone}</Badge><p className="mt-2 text-sm text-ink-800">{r.text}</p>
                <Button size="sm" className="mt-3" variant={chosen === idx ? 'ai' : 'aiSoft'} icon={Check} onClick={() => { setChosen(idx); updateCandidate(me.id, { summary: r.text }); toast('Summary updated on your profile', 'ai'); }}>{chosen === idx ? 'Applied' : 'Use this'}</Button>
              </Card>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {bulletRewrites.map((b, i) => (
        <Card key={i} className="p-5">
          <p className="text-xs font-medium text-ink-600">{b.section}</p>
          <p className="mt-2 text-sm text-ink-600">{b.before}</p>
          <p className="mt-2 text-sm text-ink-900"><Highlight text={b.after} /></p>
          <div className="mt-3 flex gap-2"><Button size="sm" variant="ghost" onClick={() => setDecisions({ ...decisions, [i]: 'dismissed' })}>Dismiss</Button><Button size="sm" variant="aiSoft" icon={Check} onClick={() => { setDecisions({ ...decisions, [i]: 'accepted' }); toast('Rewrite accepted (prototype)', 'ai'); }}>Accept</Button>{decisions[i] && <Badge>{decisions[i]}</Badge>}</div>
        </Card>
      ))}
    </div>
  );
}

// ---------- tailor to a job ----------

function TailorToJob({ live }) {
  const { me } = useApp();
  const list = useStudentMatches();
  const [jobId, setJobId] = useState(list[0]?.job.id);
  const item = list.find((x) => x.job.id === jobId) || list[0];
  const q = useQuery({ queryKey: ['tailor', jobId, me?.profileVersion], queryFn: () => api.studentAI.tailor(jobId), enabled: !!live && !!jobId, retry: false });
  if (!item) return <Card className="p-8 text-center text-sm text-ink-500">No open jobs to tailor for.</Card>;
  const { match, company } = item;
  const local = { missing: match.missing, emphasize: match.skills.filter((s) => s.status === 'match' && s.must).map((s) => ({ skill: s.skill, ...findEvidence(me, s.skill) })).filter((x) => x.where !== 'Skills section'),
    summary: `Working with ${match.matched.slice(0, 3).join(', ')}. Looking to join ${company.name}${match.missingMust.length ? `, and actively learning ${match.missingMust.join(', ')}` : ''}.` };
  const t = live ? q.data : local;
  return (
    <div className="space-y-4">
      <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <Target className="h-5 w-5 text-ink-400" />
        <div className="flex-1"><p className="text-sm font-medium">Tailor your resume for</p><Select value={jobId} onChange={setJobId} options={list.map((x) => ({ value: x.job.id, label: `${x.job.title} · ${x.company.name}` }))} className="mt-1 max-w-lg" /></div>
        <MatchScore match={match} size={64} />
      </Card>
      {live && q.isLoading && <Card className="p-6 text-center text-sm text-ink-500">Reading the job…</Card>}
      {live && q.isError && <Card className="p-6 text-center text-sm text-rose-700">{q.error.message}</Card>}
      {t && (
        <div className="grid gap-4 lg:grid-cols-3">
          <AIPanel title="Keywords to add (only if true)" footer={false}>
            <div className="flex flex-wrap gap-1.5">{t.missing.length ? t.missing.map((s) => <SkillChip key={s} skill={s} status="missing" />) : <span className="text-sm text-emerald-700">You already mention every skill this job lists.</span>}</div>
            <p className="mt-3 text-xs text-ink-600">{company.name} lists these and your resume doesn’t mention them. If you have used any, add a line that shows where.</p>
          </AIPanel>
          <AIPanel title="Move these to the top" footer={false}>
            {t.emphasize.length ? <ul className="space-y-2 text-sm">{t.emphasize.slice(0, 3).map((e) => <li key={e.skill}><span className="font-medium">{e.skill}:</span> <span className="text-ink-600">“{e.text.slice(0, 90)}{e.text.length > 90 ? '…' : ''}”</span></li>)}</ul> : <p className="text-sm text-ink-500">No experience lines mention this job’s must-have skills yet.</p>}
          </AIPanel>
          <AIPanel title="Suggested summary for this job" footer={false}><p className="text-sm text-ink-800">{t.summary}</p></AIPanel>
        </div>
      )}
      <p className="flex items-center gap-1 text-xs text-ink-500">Wording alone doesn’t change your match score. <ArrowRight className="h-3 w-3" /> Adding real {match.missingMust[0] || 'nice-to-have'} experience does.</p>
    </div>
  );
}
