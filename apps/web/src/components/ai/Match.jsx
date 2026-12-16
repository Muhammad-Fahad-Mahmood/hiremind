// Explainable match components (C4), shared by the student and recruiter panels.
import { useState } from 'react';
import { CheckCircle2, CircleDashed, XCircle, Info, Quote } from 'lucide-react';
import { Bar, ScoreRing, AITag, Badge } from '../ui';
import { cx } from '../../lib/format';
import { tierStyle } from '../../lib/matching';

const explain = {
  skills: 'Share of must-have (70%) and nice-to-have (30%) skills found. Exact match = full credit, related skill = half credit.',
  semantic: 'How closely the meaning of the experience and projects matches the job responsibilities (sentence-embedding similarity).',
  experience: 'Years of relevant work computed from employment dates (internships count half) against the minimum required.',
  education: 'Degree level and field compared with the job’s education requirement.',
  constraints: 'Location, work mode and relocation preference.',
};

export function MatchScore({ match, size = 88, showTier = true }) {
  return (
    <div className="flex items-center gap-4" data-testid="match-score" data-total={match.total}>
      <ScoreRing value={match.total} size={size} stroke={size > 70 ? 8 : 6} label="match" />
      {showTier && (
        <div>
          <span className={cx('inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset', tierStyle[match.tier])}>{match.tier} fit</span>
          <p className="mt-1 text-xs text-ink-500">{match.matched.length} matched · {match.related.length} related · {match.missing.length} missing</p>
          {match.cap && <p className="mt-1 text-[11px] font-medium text-rose-600">{match.cap}</p>}
        </div>
      )}
    </div>
  );
}

export function MatchBreakdown({ match, compact }) {
  const [open, setOpen] = useState(null);
  return (
    <div className="space-y-2.5">
      {match.components.map((c) => (
        <div key={c.key}>
          <button onClick={() => setOpen(open === c.key ? null : c.key)} className="group flex w-full items-center gap-3 text-left">
            <span className="w-40 shrink-0 text-xs text-ink-600 sm:w-44">{c.label} <span className="text-ink-400">· {c.weight}%</span></span>
            <Bar value={c.score} className="flex-1" />
            <span className="w-8 text-right text-xs font-semibold tabular-nums">{c.score}</span>
            {!compact && <Info className="h-3.5 w-3.5 text-ink-300 group-hover:text-ink-500" />}
          </button>
          {open === c.key && <p className="ml-0 mt-1.5 rounded-md bg-ink-50 px-3 py-2 text-xs text-ink-600 sm:ml-44">{explain[c.key]}{c.key === 'experience' && ` Computed: ${match.years} years.${match.overqualified ? ' Reduced because the role is aimed at less experienced candidates.' : ''}`}{c.key === 'education' && ` Found: ${match.education.degree} ${match.education.field}.`}</p>}
        </div>
      ))}
      <p className="pt-1 text-[11px] text-ink-400">Total = weighted sum of components{match.cap ? '; capped for missing must-haves' : ''}. Click a row for the explanation.</p>
    </div>
  );
}

export function SkillEvidence({ match, showEvidence = true }) {
  const icon = { match: <CheckCircle2 className="h-4 w-4 text-emerald-600" />, related: <CircleDashed className="h-4 w-4 text-amber-600" />, missing: <XCircle className="h-4 w-4 text-rose-500" /> };
  return (
    <div className="divide-y divide-ink-100">
      {match.skills.map((s) => (
        <div key={s.skill} className="flex gap-3 py-2.5">
          <div className="pt-0.5">{icon[s.status]}</div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{s.skill}</span>
              <Badge tone={s.must ? 'brand' : 'default'}>{s.must ? 'Must-have' : 'Nice-to-have'}</Badge>
              {s.status === 'related' && <span className="text-xs text-amber-700">via related skill {s.via} (½ credit)</span>}
              {s.status === 'missing' && <span className="text-xs text-rose-600">Not found in resume</span>}
            </div>
            {showEvidence && s.evidence && (
              <p className="mt-1 flex gap-1.5 text-xs text-ink-500"><Quote className="mt-0.5 h-3 w-3 shrink-0 text-ink-300" /><span><span className="font-medium text-ink-600">{s.evidence.where}:</span> {s.evidence.text}</span></p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function MatchPill({ value }) {
  const c = value >= 80 ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : value >= 65 ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-ink-100 text-ink-600 ring-ink-200';
  return <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-inset', c)}>{value}%</span>;
}

export function WhyLine({ match, job }) {
  const must = job.requirements.mustHave.length;
  const got = match.skills.filter((s) => s.must && s.status === 'match').length;
  return (
    <p className="flex items-start gap-1.5 text-xs text-ink-600"><AITag className="shrink-0" />
      <span>Matches {got} of {must} required skills{match.missingMust.length ? `; missing ${match.missingMust.join(', ')}` : ''}. {match.overqualified ? 'You may be overqualified for this level.' : match.years >= job.requirements.minYears ? `Experience meets the ${job.requirements.minYears}+ yr bar.` : `Below the ${job.requirements.minYears}+ yr bar.`}</span>
    </p>
  );
}
