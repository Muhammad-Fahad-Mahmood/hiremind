import { useMemo, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Pencil, ChevronDown, Check, X, GitCompare, Users, Sparkles, Filter } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { useApplicants } from './helpers';
import { Card, CardHeader, Button, Badge, StatusBadge, Avatar, Tabs, AIPanel, AITag, Segmented, SearchInput, Toggle, EmptyState, SkillChip } from '../../components/ui';
import { MatchPill, MatchBreakdown } from '../../components/ai/Match';
import { RejectModal, StageSelect, EvidenceList, RecBadge, blindName, MiniBars, useBlind, BlindButton, useEvaluation } from './shared';
import { useQuery } from '@tanstack/react-query';
import { api, isLive } from '../../api';
import { tierStyle } from '../../lib/matching';
import { cx, fmtDate, salaryRange, daysAgo } from '../../lib/format';

export default function JobApplicants() {
  const { id } = useParams();
  const nav = useNavigate();
  const { jobs, moveApplication, toast, myCompanyId } = useApp();
  const job = jobs.find((j) => j.id === id);
  const all = useApplicants(id);
  const [tab, setTab] = useState('ranked');
  const [tier, setTier] = useState('All');
  const [stage, setStage] = useState('Active');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState([]);
  const [open, setOpen] = useState(null);
  const [blind] = useBlind();
  const [reject, setReject] = useState(null);
  // Live: the server's screening summary (over everyone who applied, scored with the AI engine).
  const rankingQ = useQuery({ queryKey: ['ranking', id, all.length, all.map((x) => x.app.stage).join()], queryFn: () => api.jobs.ranking(id, { pageSize: 1 }), enabled: isLive('pipeline'), retry: false });

  const list = useMemo(() => all.filter((x) => (tier === 'All' || x.ev.match.tier === tier)
    && (stage === 'All' || (stage === 'Active' ? x.app.stage !== 'Rejected' : x.app.stage === stage))
    && (!q || `${x.cand.name} ${x.cand.skills.join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [all, tier, stage, q]);
  if (!job || job.companyId !== myCompanyId) return <p>Job not found.</p>;
  const counts = ['Strong', 'Possible', 'Weak'].map((t) => all.filter((x) => x.ev.match.tier === t).length);
  const gapCounts = {}; all.forEach((x) => x.ev.match.missingMust.forEach((s) => { gapCounts[s] = (gapCounts[s] || 0) + 1; }));
  const topGaps = Object.entries(gapCounts).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const selected = all.filter((x) => sel.includes(x.app.id));
  const serverSummary = rankingQ.data?.summary;
  const toggle = (aid) => setSel((s) => (s.includes(aid) ? s.filter((x) => x !== aid) : [...s, aid]));

  return (
    <div className="space-y-5">
      <button onClick={() => nav('/recruiter/jobs')} className="flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" />Jobs</button>
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2"><h1 className="h-page">{job.title}</h1><StatusBadge status={job.status} />{job.moderation?.label && <Badge tone={job.moderation.status === 'pending' ? 'info' : 'bad'}>{job.moderation.label}</Badge>}</div>
          {job.moderation?.label && <p role="status" className="mt-2 rounded-lg bg-ink-50 px-3 py-2 text-xs text-ink-700 ring-1 ring-ink-200">{job.moderation.status === 'pending' ? 'Our automated checks asked a HireMind admin to look at this job before students can see it. You don’t need to do anything; we’ll notify you.' : job.moderation.status === 'hidden' ? `A HireMind admin hid this job until it’s edited: ${job.moderation.note} Edit the job and it will be checked again.` : job.moderation.status === 'removed' ? `HireMind removed this job. ${job.moderation.note}` : 'Your company is suspended, so its jobs aren’t visible to students.'}</p>}
          <p className="mt-1 text-sm text-ink-500">{job.department} · {job.location} · {job.workMode} · {salaryRange(job.salary)} · posted {fmtDate(job.posted)} · hiring manager {job.hiringManager}</p>
        </div>
        <div className="flex gap-2"><Link to={`/recruiter/pipeline?job=${job.id}`}><Button>Pipeline view</Button></Link><Link to={`/recruiter/jobs/${job.id}/edit`}><Button icon={Pencil}>Edit job</Button></Link></div>
      </div>

      <AIPanel title="AI screening summary" subtitle={`${all.length} applicants scored against ${job.requirements.mustHave.length} must-have and ${job.requirements.niceToHave.length} nice-to-have requirements`} footer={false}>
        {serverSummary && <p data-testid="screening-summary" className="mb-3 text-sm text-ink-700">{serverSummary.text}</p>}
        <div className="grid gap-4 md:grid-cols-4">
          {['Strong', 'Possible', 'Weak'].map((t, i) => (
            <button key={t} onClick={() => setTier(tier === t ? 'All' : t)} className={cx('rounded-lg bg-white p-3 text-left ring-1', tier === t ? 'ring-2 ring-ai-400' : 'ring-ink-100')}>
              <span className={cx('rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset', tierStyle[t])}>{t}</span>
              <p className="mt-2 text-2xl font-semibold">{counts[i]}</p><p className="text-xs text-ink-500">{t === 'Strong' ? '80%+ match' : t === 'Possible' ? '65–79% match' : 'below 65%'}</p>
            </button>
          ))}
          <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100">
            <p className="text-xs font-medium text-ink-500">Most common must-have gaps</p>
            <ul className="mt-2 space-y-1 text-sm">{topGaps.map(([s, n]) => <li key={s} className="flex justify-between"><span>{s}</span><span className="text-ink-500">{n} of {all.length}</span></li>)}</ul>
          </div>
        </div>
      </AIPanel>

      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'ranked', label: 'Ranked applicants', ai: true, count: all.length }, { key: 'details', label: 'Job details' }]} />

      {tab === 'ranked' && (
        <>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <Segmented options={['Active', 'All', 'Applied', 'Screening', 'Shortlisted', 'Interview', 'Rejected']} value={stage} onChange={setStage} />
            </div>
            <div className="flex items-center gap-3">
              <SearchInput value={q} onChange={setQ} placeholder="Name or skill" className="w-56" />
              <BlindButton />
            </div>
          </div>

          {sel.length > 0 && (
            <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 shadow-card">
              <span className="text-sm font-medium text-brand-900">{sel.length} selected</span>
              <Button size="sm" icon={Check} onClick={async () => { const ids = sel; setSel([]); const n = (await Promise.allSettled(ids.map((a) => moveApplication(a, 'Shortlisted')))).filter((r) => r.status === 'fulfilled').length; if (n) toast(`${n} shortlisted`); }}>Shortlist</Button>
              <Button size="sm" variant="danger" icon={X} onClick={() => setReject(selected)}>Reject</Button>
              <Button size="sm" icon={GitCompare} disabled={sel.length < 2 || sel.length > 4} onClick={() => nav(`/recruiter/compare?job=${id}&ids=${sel.join(',')}`)}>Compare</Button>
              <button className="ml-auto text-xs text-brand-800" onClick={() => setSel([])}>Clear</button>
            </div>
          )}

          <Card>
            {list.length === 0 ? <EmptyState icon={Users} title="No applicants match these filters" /> : list.map((x, i) => {
              const m = x.ev.match;
              return (
                <div key={x.app.id} className="border-b border-ink-100 last:border-0">
                  <div className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-ink-50/60" onClick={() => setOpen(open === x.app.id ? null : x.app.id)}>
                    <input type="checkbox" checked={sel.includes(x.app.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(x.app.id)} className="h-4 w-4 accent-brand-600" />
                    <span className="w-5 text-center text-xs font-semibold text-ink-400">{i + 1}</span>
                    {blind ? <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-200 text-xs text-ink-500">?</div> : <Avatar name={x.cand.name} size="sm" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><span className="truncate text-sm font-medium">{blindName(x.cand, blind)}</span><span className={cx('rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset', tierStyle[m.tier])}>{m.tier}</span>{x.cand.id === 'cand-001' && !blind && <Badge tone="info">Applied via HireMind</Badge>}</div>
                      <p className="truncate text-xs text-ink-500">{x.cand.headline} · {m.years} yrs{!blind && ` · ${x.cand.location}`} · applied {daysAgo(x.app.appliedAt)}</p>
                      <p className="mt-1 hidden truncate text-xs text-ink-600 md:block"><Sparkles className="mr-1 inline h-3 w-3 text-ai-500" />{m.missingMust.length ? `Has ${m.matched.filter((s) => job.requirements.mustHave.includes(s)).length}/${job.requirements.mustHave.length} must-haves; missing ${m.missingMust.join(', ')}` : `All ${job.requirements.mustHave.length} must-haves covered${m.matched.filter((s) => job.requirements.niceToHave.includes(s)).length ? ` + ${m.matched.filter((s) => job.requirements.niceToHave.includes(s)).join(', ')}` : ''}`}</p>
                    </div>
                    <div className="hidden lg:block"><MiniBars match={m} /></div>
                    <MatchPill value={m.total} />
                    <div className="hidden sm:block" onClick={(e) => e.stopPropagation()}><StageSelect app={x.app} label={`Stage for ${blindName(x.cand, blind)}`} onReject={() => setReject([x])} /></div>
                    <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                      <button title="Shortlist" onClick={() => moveApplication(x.app.id, 'Shortlisted').then(() => toast(`${x.cand.name} shortlisted`)).catch(() => {})} className="rounded-md p-1.5 text-ink-400 hover:bg-emerald-50 hover:text-emerald-600"><Check className="h-4 w-4" /></button>
                      <button title="Reject" onClick={() => setReject([x])} className="rounded-md p-1.5 text-ink-400 hover:bg-rose-50 hover:text-rose-600"><X className="h-4 w-4" /></button>
                    </div>
                    <ChevronDown className={cx('h-4 w-4 text-ink-400 transition-transform', open === x.app.id && 'rotate-180')} />
                  </div>
                  {open === x.app.id && <ExpandedEvaluation x={x} />}
                </div>
              );
            })}
          </Card>
          <p className="text-xs text-ink-500">Ranking uses skills, experience, education and location only — names, photos, gender and age are never used. Blind review hides identity while you screen.</p>
        </>
      )}

      {tab === 'details' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2">
            <p className="text-sm text-ink-700">{job.summary}</p>
            <h3 className="mt-4 text-sm font-semibold">Responsibilities</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-700">{job.responsibilities.map((r) => <li key={r}>{r}</li>)}</ul>
            <h3 className="mt-4 text-sm font-semibold">Screening questions</h3>
            <ul className="mt-2 space-y-1 text-sm text-ink-700">{job.screening.map((s) => <li key={s.q}>· {s.q} {s.knockout && <Badge tone="warn">Knockout (flags, never auto-rejects)</Badge>}</li>)}</ul>
          </Card>
          <Card>
            <CardHeader title="Structured requirements" subtitle="Extracted by AI, confirmed by you" action={<AITag />} />
            <div className="space-y-3 px-5 pb-5">
              <div><p className="label">Must-have</p><div className="flex flex-wrap gap-1.5">{job.requirements.mustHave.map((s) => <SkillChip key={s} skill={s} />)}</div></div>
              <div><p className="label">Nice-to-have</p><div className="flex flex-wrap gap-1.5">{job.requirements.niceToHave.map((s) => <SkillChip key={s} skill={s} />)}</div></div>
              <p className="text-sm">{job.requirements.minYears}+ years · {job.requirements.educationLevel}’s degree</p>
              <div><p className="label">Match weights</p>{Object.entries(job.weights).map(([k, v]) => <div key={k} className="flex justify-between text-sm"><span className="capitalize text-ink-600">{k}</span><span className="font-medium">{v}%</span></div>)}</div>
            </div>
          </Card>
        </div>
      )}

      <RejectModal target={reject} onClose={() => { setReject(null); setSel([]); }} />
    </div>
  );
}

function ExpandedEvaluation({ x }) {
  const { ev, loading } = useEvaluation(x.app, x.cand, x.job);
  return (
    <div className="grid gap-5 bg-ai-50/30 px-4 py-4 md:px-12 lg:grid-cols-3">
      <div>
        <p className="mb-2 flex items-center gap-2 text-xs font-semibold"><AITag />Evaluation summary{loading && <span className="font-normal text-ink-400">· loading cited evaluation…</span>}</p>
        <p className="text-sm text-ink-700">{ev.summary}</p>
        <div className="mt-3"><RecBadge rec={ev.recommendation} /><p className="mt-1 text-xs text-ink-500">{ev.recommendation.reason}</p></div>
      </div>
      <div><p className="mb-2 text-xs font-semibold">Strengths</p><EvidenceList items={ev.strengths.slice(0, 3)} kind="good" /></div>
      <div>
        <p className="mb-2 text-xs font-semibold">Gaps</p>
        {ev.weaknesses.length ? <EvidenceList items={ev.weaknesses.slice(0, 3)} kind="gap" /> : <p className="text-sm text-ink-500">No significant gaps.</p>}
        <Link to={`/recruiter/candidates/${x.app.id}`}><Button size="sm" variant="primary" className="mt-4">Open full profile</Button></Link>
      </div>
    </div>
  );
}
