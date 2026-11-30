import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Sparkles, GripVertical, EyeOff } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { useApplicants, useMyJobs } from './helpers';
import { Select, Avatar, PageHeader, Badge } from '../../components/ui';
import { MatchPill } from '../../components/ai/Match';
import { RejectModal, StageSelect, blindName } from './shared';
import { STAGES } from '../../data/activity';
import { tierStyle } from '../../lib/matching';
import { cx, daysAgo, TODAY } from '../../lib/format';

const COLS = [...STAGES, 'Rejected'];

export default function Pipeline() {
  const [params, setParams] = useSearchParams();
  const jobs = useMyJobs().filter((j) => j.status !== 'Draft');
  const jobId = params.get('job') || 'job-101';
  const all = useApplicants(jobId);
  const { moveApplication, toast } = useApp();
  const [dragId, setDragId] = useState(null);
  const [over, setOver] = useState(null);
  const [reject, setReject] = useState(null);
  const [blind, setBlind] = useState(false);

  const drop = (stage) => {
    const x = all.find((y) => y.app.id === dragId);
    setOver(null); setDragId(null);
    if (!x || x.app.stage === stage) return;
    if (stage === 'Rejected') return setReject([x]);
    moveApplication(x.app.id, stage).then(() => toast(`${x.cand.name} → ${stage}`)).catch(() => {});
  };

  const hint = (stage, items) => {
    const strongWaiting = items.filter((x) => x.ev.match.tier === 'Strong' && Date.parse(TODAY) - Date.parse(x.app.updatedAt) > 4 * 864e5);
    if (stage === 'Applied' && items.some((x) => x.ev.match.tier !== 'Weak')) return `${items.filter((x) => x.ev.match.tier !== 'Weak').length} worth reviewing`;
    if (strongWaiting.length) return `${strongWaiting.length} Strong idle 4+ days`;
    return null;
  };

  return (
    <div>
      <PageHeader title="Recruitment pipeline" subtitle="Drag candidates between stages. Cards are ordered by AI match within each stage."
        actions={<><button onClick={() => setBlind(!blind)} className={cx('flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium', blind ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-ink-200 text-ink-600')}><EyeOff className="h-3.5 w-3.5" />Blind</button><Select value={jobId} onChange={(v) => setParams({ job: v })} options={jobs.map((j) => ({ value: j.id, label: j.title }))} className="w-72" /></>} />
      <div className="-mx-4 overflow-x-auto px-4 pb-4 scroll-thin lg:mx-0 lg:px-0">
        <div className="flex min-w-max gap-3">
          {COLS.map((stage) => {
            const items = all.filter((x) => x.app.stage === stage);
            const h = hint(stage, items);
            return (
              <div key={stage} onDragOver={(e) => { e.preventDefault(); setOver(stage); }} onDragLeave={() => setOver(null)} onDrop={() => drop(stage)}
                className={cx('flex w-64 flex-col rounded-xl border bg-ink-50/70 transition-colors', over === stage ? 'border-brand-400 bg-brand-50' : 'border-ink-200', stage === 'Rejected' && 'bg-rose-50/30')}>
                <div className="px-3 pb-2 pt-3">
                  <div className="flex items-center justify-between"><span className="text-sm font-semibold">{stage}</span><span className="rounded-full bg-white px-2 text-xs font-medium text-ink-600 ring-1 ring-ink-200">{items.length}</span></div>
                  {h && <p className="mt-1 flex items-center gap-1 text-[11px] text-ai-700"><Sparkles className="h-3 w-3" />{h}</p>}
                </div>
                <div className="flex min-h-[120px] flex-1 flex-col gap-2 px-2 pb-3">
                  {items.map((x) => (
                    <div key={x.app.id} draggable onDragStart={() => setDragId(x.app.id)} onDragEnd={() => setDragId(null)}
                      className={cx('group cursor-grab rounded-lg border border-ink-200 bg-white p-3 shadow-card active:cursor-grabbing', dragId === x.app.id && 'opacity-40')}>
                      <div className="flex items-start gap-2">
                        <GripVertical className="mt-0.5 h-4 w-4 shrink-0 text-ink-300" />
                        {!blind && <Avatar name={x.cand.name} size="xs" />}
                        <Link to={`/recruiter/candidates/${x.app.id}`} className="min-w-0 flex-1"><p className="truncate text-sm font-medium hover:text-brand-700">{blindName(x.cand, blind)}</p><p className="truncate text-[11px] text-ink-500">{x.cand.headline.split('·')[0]}</p></Link>
                        <MatchPill value={x.ev.match.total} />
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <span className={cx('rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset', tierStyle[x.ev.match.tier])}>{x.ev.match.tier}</span>
                        <span className="text-[11px] text-ink-400">{daysAgo(x.app.updatedAt)}</span>
                      </div>
                      {x.app.rejectionReason && <p className="mt-1.5 text-[11px] text-rose-600">{x.app.rejectionReason}</p>}
                      <div className="mt-2 lg:hidden"><StageSelect app={x.app} onReject={() => setReject([x])} /></div>
                    </div>
                  ))}
                  {!items.length && <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-ink-200 text-xs text-ink-400">Drop here</div>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-xs text-ink-500">Stages can be customized per company in <Link to="/recruiter/settings" className="text-brand-700">Settings</Link>. Moving a candidate notifies them automatically. <Badge tone="info" className="ml-1">On mobile, use the stage menu on each card</Badge></p>
      <RejectModal target={reject} onClose={() => setReject(null)} />
    </div>
  );
}
