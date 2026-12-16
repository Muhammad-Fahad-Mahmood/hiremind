import { Link } from 'react-router-dom';
import { Bookmark, MapPin, Clock, Banknote, ThumbsUp, ThumbsDown } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { CompanyLogo, Badge } from '../../components/ui';
import { MatchPill, WhyLine } from '../../components/ai/Match';
import { cx, daysAgo, salaryRange } from '../../lib/format';

// reco (optional): the recommendation for this job (reasons, liked); onFeedback(jobId, 'up'|'down'|null) shows thumbs.
export default function JobCard({ job, company, match, compact, reco, onFeedback }) {
  const { savedJobIds, toggleSave, toast } = useApp();
  const saved = savedJobIds.includes(job.id);
  return (
    <div className="card group relative min-w-0 p-4 transition-shadow hover:shadow-pop">
      <div className="flex gap-3">
        <CompanyLogo company={company} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <Link to={`/student/jobs/${job.id}`} className="block truncate font-medium text-ink-900 after:absolute after:inset-0 hover:text-brand-700">{job.title}</Link>
              <p className="truncate text-xs text-ink-500">{company.name}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <MatchPill value={match.total} />
              <button onClick={() => { toggleSave(job.id); toast(saved ? 'Removed from saved jobs' : 'Job saved'); }} className="relative z-10 rounded-md p-1 text-ink-400 hover:bg-ink-100 hover:text-brand-700" title={saved ? 'Unsave' : 'Save'}>
                <Bookmark className={cx('h-4 w-4', saved && 'fill-brand-600 text-brand-600')} />
              </button>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-500">
            <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{job.location} · {job.workMode}</span>
            <span className="flex items-center gap-1"><Banknote className="h-3.5 w-3.5" />{salaryRange(job.salary)}</span>
            {!compact && <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{daysAgo(job.posted)}</span>}
            {!compact && <Badge>{job.type}</Badge>}
          </div>
          {!compact && (reco?.reasons?.length ? <p className="mt-2.5 text-xs text-ai-800" data-testid="reco-reasons">{reco.reasons.join(' · ')}</p> : <div className="mt-2.5"><WhyLine match={match} job={job} /></div>)}
          {onFeedback && (
            <div className="relative z-10 mt-2 flex items-center gap-1 text-[11px] text-ink-400">
              <span>Good pick?</span>
              <button type="button" aria-label={`More like ${job.title}`} aria-pressed={!!reco?.liked} onClick={() => onFeedback(job.id, reco?.liked ? null : 'up')} className={cx('rounded p-1 hover:bg-ink-100', reco?.liked && 'text-emerald-600')}><ThumbsUp className="h-3.5 w-3.5" /></button>
              <button type="button" aria-label={`Fewer like ${job.title}`} onClick={() => onFeedback(job.id, 'down')} className="rounded p-1 hover:bg-ink-100"><ThumbsDown className="h-3.5 w-3.5" /></button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
