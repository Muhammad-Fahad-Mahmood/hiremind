import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, TrendingUp, BookOpen, Check, ArrowRight, Sparkles } from 'lucide-react';
import { BarChart, Bar as RBar, XAxis, YAxis, ResponsiveContainer, Tooltip, Cell } from 'recharts';
import { useStudentMatches } from '../../lib/hooks';
import { Card, CardHeader, Button, Badge, AIPanel, AITag, PageHeader } from '../../components/ui';
import JobCard from './JobCard';
import { cx } from '../../lib/format';
import { useCareer, useRecommendations } from './studentAI';


export default function CareerAssistant() {
  return <LiveCareer />;
}

function LiveCareer() {
  const list = useStudentMatches();
  const [whatIf, setWhatIf] = useState([]);
  const q = useCareer(whatIf);
  const reco = useRecommendations(3);
  if (q.isLoading) return <div className="space-y-6"><PageHeader title="AI Career Assistant" /><Card className="p-8 text-center text-sm text-ink-500">Comparing your profile with every open job…</Card></div>;
  if (q.isError) return <div className="space-y-6"><PageHeader title="AI Career Assistant" /><Card className="p-8 text-center text-sm text-rose-700">{q.error.message}</Card></div>;
  const c = q.data;
  const sim = c.whatIf;
  const picks = (reco.data?.items || []).map((r) => list.find((x) => x.job.id === r.jobId)).filter(Boolean);
  return (
    <div className="space-y-6">
      <PageHeader title="AI Career Assistant" subtitle={`Personalized direction based on your profile and the ${list.length} jobs open on HireMind right now.`} />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Career readiness by role" subtitle="Average match with your top 3 open jobs in each direction" icon={Compass} action={<AITag />} />
          {c.readiness.length ? (
            <div className="h-60 px-3 pb-4">
              <ResponsiveContainer>
                <BarChart data={c.readiness} layout="vertical" margin={{ left: 10, right: 30 }}>
                  <XAxis type="number" domain={[0, 100]} hide />
                  <YAxis dataKey="label" type="category" width={190} tick={{ fontSize: 12, fill: '#3f3f4b' }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: '#f7f7f8' }} contentStyle={{ fontSize: 12, borderRadius: 8 }} formatter={(v) => [`${v}%`, 'Readiness']} />
                  <RBar dataKey="score" radius={[0, 4, 4, 0]} barSize={18} label={{ position: 'right', fontSize: 12, fill: '#3f3f4b', formatter: (v) => `${v}%` }}>
                    {c.readiness.map((r, i) => <Cell key={r.key} fill={i === 0 ? '#1f7a72' : '#c2c2cc'} />)}
                  </RBar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="px-5 pb-5 text-sm text-ink-500">No open jobs to compare with yet.</p>}
        </Card>
        <AIPanel className="lg:col-span-2" title="Recommended direction">
          {c.direction ? <>
            <p className="text-lg font-semibold" data-testid="direction">{c.direction.label}</p>
            <p className="mt-1 text-sm text-ink-700">{c.direction.why}</p>
            <div className="mt-4 space-y-2 text-sm"><p className="text-xs font-medium text-ink-500">Suggested path</p>
              {c.direction.path.map((s, i) => <div key={s} className="flex gap-2"><span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', i === 0 ? 'bg-brand-600' : 'bg-ink-300')} /><span>{s}</span></div>)}
            </div>
          </> : <p className="text-sm text-ink-500">Add skills and experience to your profile to get a recommendation.</p>}
        </AIPanel>
      </div>

      <Card>
        <CardHeader title="Skill gaps that unlock the most jobs" subtitle="Skills you’re missing in jobs where you’re otherwise a near fit (45–84% match). Turn on “What if?” to see the exact effect." icon={TrendingUp} />
        <div className="grid gap-6 px-5 pb-5 lg:grid-cols-2">
          <div className="space-y-2">
            {c.gaps.slice(0, 6).map((g) => {
              const on = whatIf.includes(g.skill);
              return (
                <div key={g.skill} className={cx('flex items-center gap-3 rounded-lg border p-3', on ? 'border-ai-300 bg-ai-50' : 'border-ink-200')}>
                  <div className="flex-1"><p className="text-sm font-medium">{g.skill}</p><p className="text-xs text-ink-500">Missing in {g.jobs.length} job{g.jobs.length !== 1 ? 's' : ''} · must-have in {g.must} · +{g.avgGain} points on average{g.unlocks ? ` · moves ${g.unlocks} up a tier` : ''}</p></div>
                  <Button size="sm" aria-pressed={on} aria-label={`What if I add ${g.skill}?`} variant={on ? 'ai' : 'secondary'} onClick={() => setWhatIf(on ? whatIf.filter((x) => x !== g.skill) : [...whatIf, g.skill])}>{on ? <Check className="h-3.5 w-3.5" /> : 'What if?'}</Button>
                </div>
              );
            })}
            {!c.gaps.length && <p className="text-sm text-ink-500">No near-fit gaps: you either match well or the jobs are in a different field.</p>}
          </div>
          <div className="rounded-xl bg-ink-50 p-4" data-testid="what-if">
            <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-ai-600" />What-if simulation{q.isFetching && <span className="text-xs font-normal text-ink-400">· recalculating…</span>}</p>
            {!sim ? <p className="mt-2 text-sm text-ink-500">Select one or more skills on the left to see how your match scores would change.</p> : (
              <>
                <p className="mt-2 text-sm text-ink-700">If you add <b>{sim.skills.join(' + ')}</b> with real evidence, your strong matches go from <b>{sim.strongBefore}</b> to <b className="text-ai-700">{sim.strongAfter}</b>, and possible-or-better from {sim.possibleOrBetterBefore} to {sim.possibleOrBetterAfter}.</p>
                <div className="mt-3 space-y-1.5">
                  {sim.rows.map((r) => <div key={r.jobId} className="flex items-center justify-between rounded-md bg-white px-3 py-2 text-xs ring-1 ring-ink-100"><span className="truncate">{r.job?.title} · {r.job?.company?.name}</span><span className="shrink-0 font-semibold"><span className="text-ink-400">{r.before}%</span> → <span className="text-ai-700">{r.after}%</span></span></div>)}
                  {!sim.rows.length && <p className="text-xs text-ink-500">No job’s score changes with these skills.</p>}
                </div>
              </>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Your learning plan" subtitle="Ordered by jobs unlocked per week of effort" icon={BookOpen} action={<AITag />} />
          <div className="space-y-3 px-5 pb-5">
            {c.plan.map((p, i) => (
              <div key={p.skill} className="rounded-lg border border-ink-200 p-4">
                <div className="flex items-center justify-between"><p className="text-sm font-semibold">{i + 1}. {p.skill}</p><Badge tone="info">~{p.weeks} week{p.weeks > 1 ? 's' : ''}</Badge></div>
                <ul className="mt-2 space-y-1 text-sm text-ink-700">{p.steps.map((s) => <li key={s} className="flex gap-2"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink-400" />{s}</li>)}</ul>
                <p className="mt-2 text-xs text-ink-500">Resource: {p.resource}</p>
              </div>
            ))}
            {!c.plan.length && <p className="text-sm text-ink-500">No learning plan needed right now.</p>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Recommended opportunities" subtitle="Your top picks right now" action={<Link to="/student/jobs" className="flex items-center gap-1 text-xs font-medium text-brand-700">All <ArrowRight className="h-3.5 w-3.5" /></Link>} />
          <div className="space-y-3 px-5 pb-5">{picks.map((m) => <JobCard key={m.job.id} {...m} compact />)}</div>
        </Card>
      </div>
    </div>
  );
}
