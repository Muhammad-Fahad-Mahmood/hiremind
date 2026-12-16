import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, CircleDashed, XCircle, X } from 'lucide-react';
import { useApplicants, useMyJobs } from './helpers';
import { Card, Select, Avatar, AIPanel, PageHeader, Bar, Badge } from '../../components/ui';
import { MatchPill } from '../../components/ai/Match';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api';
import { RecBadge, fromServerEvaluation, useBlind } from './shared';
import { pkr } from '../../lib/format';

export default function Compare() {
  const [params] = useSearchParams();
  const jobs = useMyJobs().filter((j) => j.status !== 'Draft');
  const [jobId, setJobId] = useState(params.get('job') || jobs.find((j) => j.status === 'Open')?.id || jobs[0]?.id || '');
  const all = useApplicants(jobId).filter((x) => x.app.stage !== 'Rejected');
  const [ids, setIds] = useState(() => params.get('ids')?.split(',') || all.slice(0, 3).map((x) => x.app.id));
  const picked = ids.map((id) => all.find((x) => x.app.id === id)).filter(Boolean);
  const job = jobs.find((j) => j.id === jobId);
  const [blind] = useBlind();
  // Live: the server's cited evaluations for the picked applicants (cached per profile and job version).
  const cmpQ = useQuery({ queryKey: ['compare', jobId, picked.map((x) => x.app.id).join()], queryFn: () => api.jobs.compare(jobId, picked.map((x) => x.app.id)), enabled: picked.length >= 2, retry: false });
  const evOf = (x) => { const e = cmpQ.data?.evaluations?.[x.app.id]; return e ? { ...fromServerEvaluation(e), match: x.ev.match } : x.ev; };
  if (!job) return <p>Job not found.</p>;
  const icon = { match: <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-700" />, related: <CircleDashed className="mx-auto h-4 w-4 text-amber-500" />, missing: <XCircle className="mx-auto h-4 w-4 text-rose-400" /> };
  const best = [...picked].sort((a, b) => b.ev.match.total - a.ev.match.total);
  const Row = ({ label, children, sub }) => <tr className="border-t border-ink-100"><td className="w-44 px-4 py-2.5 text-xs font-medium text-ink-500">{label}{sub && <span className="block font-normal text-ink-400">{sub}</span>}</td>{children}</tr>;

  return (
    <div className="space-y-5">
      <PageHeader title="Candidate comparison" subtitle="Compare 2–4 candidates side by side on the same job." actions={<Select label="Job" value={jobId} onChange={(v) => { setJobId(v); setIds([]); }} options={jobs.map((j) => ({ value: j.id, label: j.title }))} className="w-72" />} />
      {picked.length >= 2 && (
        <AIPanel title="Comparison summary">
          <p className="text-sm text-ink-700"><b>{best[0].cand.name}</b> leads at {best[0].ev.match.total}%{best[0].ev.match.missingMust.length ? `, though missing ${best[0].ev.match.missingMust.join(', ')}` : ' with every must-have covered'}. {best[1] && <><b>{best[1].cand.name}</b> ({best[1].ev.match.total}%) {best[1].ev.match.years > best[0].ev.match.years ? `has more experience (${best[1].ev.match.years} vs ${best[0].ev.match.years} yrs)` : `is the closest alternative`}{best[1].ev.match.missingMust.length ? ` but lacks ${best[1].ev.match.missingMust.join(', ')}` : ''}. </>}
            The biggest difference between them is {(() => { const diffs = best[0].ev.match.components.map((c, i) => ({ l: c.label, d: Math.abs(c.score - best[1].ev.match.components[i].score) })).sort((a, b) => b.d - a.d); return `${diffs[0].l.toLowerCase()} (${diffs[0].d} points)`; })()}. Use the interview to test that area.</p>
        </AIPanel>
      )}
      <Card className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[720px]">
          <thead><tr><th className="w-44" />{picked.map((x) => (
            <th key={x.app.id} className="px-4 py-4 text-left align-top">
              <div className="flex items-start gap-2">{blind || x.cand.blind ? <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-200 text-xs text-ink-500">?</div> : <Avatar name={x.cand.name} size="sm" />}<div className="min-w-0 flex-1"><Link to={`/recruiter/candidates/${x.app.id}`} className="block truncate text-sm font-semibold hover:text-brand-700">{x.cand.name}</Link><p className="truncate text-xs font-normal text-ink-500">{x.cand.headline.split('·')[0]}</p></div><button onClick={() => setIds(ids.filter((i) => i !== x.app.id))} aria-label={`Remove ${x.cand.name} from the comparison`} className="text-ink-400 hover:text-ink-700"><X className="h-4 w-4" aria-hidden="true" /></button></div>
            </th>
          ))}{picked.length < 4 && <th className="px-4 py-4 text-left align-top"><select aria-label="Add a candidate to compare" className="input w-44 text-xs" value="" onChange={(e) => e.target.value && setIds([...ids, e.target.value])}><option value="">+ Add candidate</option>{all.filter((x) => !ids.includes(x.app.id)).map((x) => <option key={x.app.id} value={x.app.id}>{x.cand.name} ({x.ev.match.total}%)</option>)}</select></th>}</tr></thead>
          <tbody>
            <Row label="AI match">{picked.map((x) => <td key={x.app.id} className="px-4 py-2.5"><MatchPill value={x.ev.match.total} /> <span className="ml-1 text-xs text-ink-500">{x.ev.match.tier}</span></td>)}</Row>
            {picked[0]?.ev.match.components.map((c, i) => <Row key={c.key} label={c.label} sub={`${c.weight}% weight`}>{picked.map((x) => <td key={x.app.id} className="px-4 py-2.5"><div className="flex items-center gap-2"><Bar value={x.ev.match.components[i].score} className="w-24" /><span className="text-xs font-medium">{x.ev.match.components[i].score}</span></div></td>)}</Row>)}
            <Row label="Experience">{picked.map((x) => <td key={x.app.id} className="px-4 py-2.5 text-sm">{x.ev.match.years} yrs · {x.cand.experience[0]?.company || 'No experience listed'}</td>)}</Row>
            <Row label="Education">{picked.map((x) => <td key={x.app.id} className="px-4 py-2.5 text-sm">{x.cand.education[0]?.degree} {x.cand.education[0]?.field || 'Not provided'}<span className="block text-xs text-ink-500">{x.cand.education[0]?.school}</span></td>)}</Row>
            <Row label="Location">{picked.map((x) => <td key={x.app.id} className="px-4 py-2.5 text-sm">{x.cand.location}{x.cand.relocate && <span className="text-xs text-ink-500"> · relocate ok</span>}</td>)}</Row>
            <Row label="Expected salary">{picked.map((x) => <td key={x.app.id} className="px-4 py-2.5 text-sm">{pkr(x.cand.expectedSalary)}/mo {x.cand.expectedSalary > job.salary.max && <Badge tone="warn">Above band</Badge>}</td>)}</Row>
            <tr className="border-t-2 border-ink-200"><td colSpan={5} className="px-4 pt-4 text-xs font-semibold uppercase tracking-wide text-ink-500">Requirements</td></tr>
            {[...job.requirements.mustHave, ...job.requirements.niceToHave].map((s) => (
              <Row key={s} label={s} sub={job.requirements.mustHave.includes(s) ? 'Must-have' : 'Nice-to-have'}>{picked.map((x) => <td key={x.app.id} className="px-4 py-2 text-center">{icon[x.ev.match.skills.find((k) => k.skill === s).status]}</td>)}</Row>
            ))}
            <tr className="border-t-2 border-ink-200"><td colSpan={5} className="px-4 pt-4 text-xs font-semibold uppercase tracking-wide text-ink-500">AI evaluation</td></tr>
            <Row label="Top strength">{picked.map((x) => <td key={x.app.id} className="px-4 py-2.5 text-xs text-ink-700">{evOf(x).strengths[0]?.text}</td>)}</Row>
            <Row label="Main gap">{picked.map((x) => <td key={x.app.id} className="px-4 py-2.5 text-xs text-ink-700">{evOf(x).weaknesses[0]?.text || '—'}</td>)}</Row>
            <Row label="Recommendation">{picked.map((x) => <td key={x.app.id} className="px-4 py-2.5"><RecBadge rec={evOf(x).recommendation} /></td>)}</Row>
          </tbody>
        </table>
      </Card>
    </div>
  );
}
