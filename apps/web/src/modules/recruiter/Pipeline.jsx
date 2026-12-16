import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Sparkles, GripVertical } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api';
import { useApp } from '../../store/AppStore';
import { useApplicants, useMyJobs } from './helpers';
import { Select, Avatar, PageHeader, Badge } from '../../components/ui';
import { MatchPill } from '../../components/ai/Match';
import { RejectModal, blindName, useBlind, BlindButton } from './shared';
import { STAGES } from '../../lib/constants';
import { tierStyle } from '../../lib/matching';
import { cx, daysAgo, TODAY } from '../../lib/format';

// The standard pipeline; companies can define their own stages in Settings (each counts as one of these).
export const STANDARD = { id: 'standard', name: 'Standard', stages: STAGES.map((s) => ({ key: s.toLowerCase(), label: s, base: s })) };
// Which column an application sits in: its custom stage when it has one, otherwise the first column for its stage.
export const columnOf = (template, app) => (app.stage === 'Rejected' ? 'rejected'
  : (template.stages.find((s) => s.key === app.subStage && s.base === app.stage) || template.stages.find((s) => s.base === app.stage))?.key);

export default function Pipeline() {
  const [params, setParams] = useSearchParams();
  const jobs = useMyJobs().filter((j) => j.status !== 'Draft');
  const jobId = params.get('job') || jobs.find((j) => j.status === 'Open')?.id || jobs[0]?.id || '';
  const all = useApplicants(jobId);
  const { moveApplication, toast } = useApp();
  const [dragId, setDragId] = useState(null);
  const [over, setOver] = useState(null);
  const [reject, setReject] = useState(null);
  const [blind] = useBlind();
  const pipeQ = useQuery({ queryKey: ['job-pipeline', jobId], queryFn: () => api.recruiting.jobPipeline(jobId), enabled: !!jobId, retry: false });
  const template = pipeQ.data?.template || STANDARD;
  const cols = [...template.stages, { key: 'rejected', label: 'Rejected', base: 'Rejected' }];

  const move = (x, col) => {
    if (!x || !col || columnOf(template, x.app) === col.key) return;
    if (col.key === 'rejected') return setReject([x]);
    if (col.base === 'Applied') return toast('Applications can’t be moved back to Applied.');
    const custom = template.id !== 'standard';
    moveApplication(x.app.id, custom ? null : col.base, undefined, custom ? col.key : undefined).then(() => toast(`${blindName(x.cand, blind)} → ${col.label}`)).catch(() => {});
  };
  // Keyboard alternative to dragging: Shift+← / Shift+→ on a focused card moves it one stage.
  const onCardKey = (e, x) => {
    if (!e.shiftKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    e.preventDefault();
    const i = cols.findIndex((c) => c.key === columnOf(template, x.app));
    const next = cols[i + (e.key === 'ArrowRight' ? 1 : -1)];
    if (next) move(x, next);
  };
  const drop = (col) => {
    const x = all.find((y) => y.app.id === dragId);
    setOver(null); setDragId(null);
    move(x, col);
  };

  const hint = (stage, items) => {
    const strongWaiting = items.filter((x) => x.ev.match.tier === 'Strong' && Date.parse(TODAY) - Date.parse(x.app.updatedAt) > 4 * 864e5);
    if (stage === 'Applied' && items.some((x) => x.ev.match.tier !== 'Weak')) return `${items.filter((x) => x.ev.match.tier !== 'Weak').length} worth reviewing`;
    if (strongWaiting.length) return `${strongWaiting.length} Strong idle 4+ days`;
    return null;
  };

  return (
    <div>
      <PageHeader title="Recruitment pipeline" subtitle={`Drag candidates between stages, or focus a card and press Shift+← / Shift+→. Cards are ordered by AI match within each stage.${template.id !== 'standard' ? ` Pipeline: ${template.name}.` : ''}`}
        actions={<><BlindButton label="Blind" /><Select label="Job" value={jobId} onChange={(v) => setParams({ job: v })} options={jobs.map((j) => ({ value: j.id, label: j.title }))} className="w-72" /></>} />
      <div className="-mx-4 overflow-x-auto px-4 pb-4 scroll-thin lg:mx-0 lg:px-0">
        <div className="flex min-w-max gap-3">
          {cols.map((col) => {
            const items = all.filter((x) => x.app.stage !== 'Withdrawn' && columnOf(template, x.app) === col.key);
            const h = hint(col.base, items);
            return (
              <section key={col.key} aria-label={`${col.label}: ${items.length}`} data-testid={`col-${col.key}`} onDragOver={(e) => { e.preventDefault(); setOver(col.key); }} onDragLeave={() => setOver(null)} onDrop={() => drop(col)}
                className={cx('flex w-64 flex-col rounded-xl border bg-ink-50/70 transition-colors', over === col.key ? 'border-brand-400 bg-brand-50' : 'border-ink-200', col.key === 'rejected' && 'bg-rose-50/30')}>
                <div className="px-3 pb-2 pt-3">
                  <div className="flex items-center justify-between"><span className="text-sm font-semibold">{col.label}{col.label !== col.base && <span className="ml-1 text-[10px] font-normal text-ink-400">({col.base})</span>}</span><span className="rounded-full bg-white px-2 text-xs font-medium text-ink-600 ring-1 ring-ink-200">{items.length}</span></div>
                  {h && <p className="mt-1 flex items-center gap-1 text-[11px] text-ai-700"><Sparkles className="h-3 w-3" />{h}</p>}
                </div>
                <div className="flex min-h-[120px] flex-1 flex-col gap-2 px-2 pb-3">
                  {items.map((x) => (
                    <div key={x.app.id} draggable onDragStart={() => setDragId(x.app.id)} onDragEnd={() => setDragId(null)}
                      tabIndex={0} onKeyDown={(e) => onCardKey(e, x)} aria-keyshortcuts="Shift+ArrowRight Shift+ArrowLeft"
                      aria-label={`${blindName(x.cand, blind)}, ${x.ev.match.total}% match, ${col.label}`} data-testid={`card-${x.app.id}`}
                      className={cx('group cursor-grab rounded-lg border border-ink-200 bg-white p-3 shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 active:cursor-grabbing', dragId === x.app.id && 'opacity-40')}>
                      <div className="flex items-start gap-2">
                        <GripVertical className="mt-0.5 h-4 w-4 shrink-0 text-ink-300" aria-hidden="true" />
                        {!blind && <Avatar name={x.cand.name} size="xs" />}
                        <Link to={`/recruiter/candidates/${x.app.id}`} className="min-w-0 flex-1"><p className="truncate text-sm font-medium hover:text-brand-700">{blindName(x.cand, blind)}</p><p className="truncate text-[11px] text-ink-500">{x.cand.headline.split('·')[0]}</p></Link>
                        <MatchPill value={x.ev.match.total} />
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <span className={cx('rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset', tierStyle[x.ev.match.tier])}>{x.ev.match.tier}</span>
                        <span className="text-[11px] text-ink-400">{daysAgo(x.app.updatedAt)}</span>
                      </div>
                      {x.app.rejectionReason && <p className="mt-1.5 text-[11px] text-rose-700">{x.app.rejectionReason}</p>}
                      <div className="mt-2 lg:opacity-0 lg:transition-opacity lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
                        <select aria-label={`Stage for ${blindName(x.cand, blind)}`} value={columnOf(template, x.app) || ''} onChange={(e) => move(x, cols.find((c) => c.key === e.target.value))} className="w-full rounded-md border border-ink-200 bg-white px-2 py-1 text-xs">
                          {cols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                        </select>
                      </div>
                    </div>
                  ))}
                  {!items.length && <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-ink-200 text-xs text-ink-400">Drop here</div>}
                </div>
              </section>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-xs text-ink-500">Stages can be customized per company in <Link to="/recruiter/settings" className="text-brand-700 underline">Settings</Link>. Moving a candidate to a new step notifies them; moves between your own stages within one step (e.g. Technical test → Final interview) don’t. <Badge tone="info" className="ml-1">No mouse? Use the stage menu on each card, or Shift+← / Shift+→</Badge></p>
      <RejectModal target={reject} onClose={() => setReject(null)} />
    </div>
  );
}
