import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Briefcase, Check } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, Button, StatusBadge, CompanyLogo, Segmented, EmptyState, PageHeader, AITag, Modal } from '../../components/ui';
import { MatchPill } from '../../components/ai/Match';
import { matchCandidateToJob } from '../../lib/matching';
import { companyOf } from '../../lib/lookup';
import { STAGES, studentStatus } from '../../data/activity';
import { cx, fmtDate, daysAgo } from '../../lib/format';

export default function Applications() {
  const { me, applications, jobs, withdraw, toast } = useApp();
  const [filter, setFilter] = useState('Active');
  const [open, setOpen] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const mine = applications.filter((a) => a.candidateId === me.id)
    .filter((a) => filter === 'All' || (filter === 'Active' ? !['Rejected', 'Withdrawn', 'Hired'].includes(a.stage) : ['Rejected', 'Withdrawn', 'Hired'].includes(a.stage)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div>
      <PageHeader title="Applications" subtitle="Track every application from submission to decision." />
      <div className="mb-4"><Segmented options={['Active', 'Closed', 'All']} value={filter} onChange={setFilter} /></div>
      <Card>
        {mine.length === 0 ? <EmptyState icon={Briefcase} title="Nothing here yet" body="Applications you submit will appear here with live status updates." /> : mine.map((a) => {
          const job = jobs.find((j) => j.id === a.jobId); const co = companyOf(job); const m = matchCandidateToJob(me, job);
          const idx = STAGES.indexOf(a.stage);
          return (
            <div key={a.id} className="border-b border-ink-100 last:border-0">
              <button onClick={() => setOpen(open === a.id ? null : a.id)} className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-ink-50/50">
                <CompanyLogo company={co} size="sm" />
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{job.title}</p><p className="text-xs text-ink-500">{co.name} · applied {fmtDate(a.appliedAt)} · updated {daysAgo(a.updatedAt)}</p></div>
                <span className="hidden sm:block"><MatchPill value={m.total} /></span>
                <StatusBadge status={studentStatus[a.stage] || a.stage} />
                <ChevronDown className={cx('h-4 w-4 text-ink-400 transition-transform', open === a.id && 'rotate-180')} />
              </button>
              {open === a.id && (
                <div className="space-y-4 bg-ink-50/40 px-5 pb-5 pt-2">
                  {a.stage !== 'Rejected' && a.stage !== 'Withdrawn' ? (
                    <ol className="flex flex-wrap items-center gap-y-3">
                      {STAGES.map((s, i) => (
                        <li key={s} className="flex items-center">
                          <span className={cx('flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold', i < idx ? 'bg-brand-600 text-white' : i === idx ? 'bg-brand-100 text-brand-800 ring-2 ring-brand-500' : 'bg-ink-100 text-ink-400')}>{i < idx ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>
                          <span className={cx('ml-1.5 text-xs', i <= idx ? 'font-medium text-ink-800' : 'text-ink-400')}>{studentStatus[s]}</span>
                          {i < STAGES.length - 1 && <span className={cx('mx-2 h-px w-6 sm:w-10', i < idx ? 'bg-brand-500' : 'bg-ink-200')} />}
                        </li>
                      ))}
                    </ol>
                  ) : a.stage === 'Rejected' ? (
                    <div className="rounded-lg bg-white p-4 ring-1 ring-ink-100">
                      <p className="flex items-center gap-2 text-sm font-medium"><AITag />What you can learn from this</p>
                      <p className="mt-1.5 text-sm text-ink-700">The employer’s reason: <b>{a.rejectionReason}</b>. Your match was {m.total}% — the role needs {m.missingMust.join(', ') || 'deeper experience'}, which your resume doesn’t show. Roles in your strongest area (Node.js backend) have been a better fit: your average match there is 70%+.</p>
                      <Link to="/student/career"><Button size="sm" variant="aiSoft" className="mt-3">Open Career Assistant</Button></Link>
                    </div>
                  ) : <p className="text-sm text-ink-500">You withdrew this application.</p>}
                  <div className="flex flex-wrap gap-2 text-xs text-ink-600"><span className="rounded bg-white px-2 py-1 ring-1 ring-ink-100">Resume: {a.resume}</span><span className="rounded bg-white px-2 py-1 ring-1 ring-ink-100">Source: {a.source}</span></div>
                  <div className="flex gap-2">
                    <Link to={`/student/jobs/${job.id}`}><Button size="sm">View job & match</Button></Link>
                    {!['Rejected', 'Withdrawn', 'Hired', 'Offer'].includes(a.stage) && <Button size="sm" variant="danger" onClick={() => setConfirm(a.id)}>Withdraw</Button>}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </Card>
      <Modal open={!!confirm} onClose={() => setConfirm(null)} size="sm" title="Withdraw application?" footer={<><Button onClick={() => setConfirm(null)}>Keep it</Button><Button variant="danger" onClick={() => { const id = confirm; setConfirm(null); withdraw(id).then(() => toast('Application withdrawn')).catch(() => {}); }}>Withdraw</Button></>}>
        <p className="text-sm text-ink-600">The recruiter will be notified. You can apply again later if the job is still open.</p>
      </Modal>
    </div>
  );
}
