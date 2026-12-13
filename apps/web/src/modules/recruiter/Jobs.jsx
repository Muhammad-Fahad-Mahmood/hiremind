import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, MoreHorizontal, Pencil, Eye, Pause, Play, XCircle, Copy, Briefcase } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { useApplicants, useMyJobs } from './helpers';
import { Card, Button, Badge, StatusBadge, Segmented, Menu, Table, Th, Td, SearchInput, PageHeader, EmptyState, Modal } from '../../components/ui';
import { fmtDate, salaryRange, daysUntil } from '../../lib/format';

export default function Jobs() {
  const jobs = useMyJobs();
  const all = useApplicants();
  const { setJobStatus, saveJob, newJobId, toast } = useApp();
  const nav = useNavigate();
  const [filter, setFilter] = useState('All');
  const [q, setQ] = useState('');
  const [closing, setClosing] = useState(null);
  const list = jobs.filter((j) => (filter === 'All' || j.status === filter) && j.title.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHeader title="Jobs" subtitle="Create, publish and manage vacancies. Applicants are ranked by AI as they arrive." actions={<Link to="/recruiter/jobs/new"><Button variant="primary" icon={Plus}>Create job</Button></Link>} />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented options={['All', 'Open', 'Draft', 'Paused', 'Closed']} value={filter} onChange={setFilter} />
        <SearchInput value={q} onChange={setQ} placeholder="Search jobs" className="sm:w-64" />
      </div>
      <Card>
        {list.length === 0 ? <EmptyState icon={Briefcase} title="No jobs here" body="Try another filter, or create a new job." /> : (
          <Table head={<><Th>Job</Th><Th>Status</Th><Th>Applicants</Th><Th>AI tiers</Th><Th>Avg match</Th><Th>Deadline</Th><Th /></>}>
            {list.map((j) => {
              const apps = all.filter((x) => x.job.id === j.id);
              const tiers = ['Strong', 'Possible', 'Weak'].map((t) => apps.filter((x) => x.ev.match.tier === t).length);
              const avg = apps.length ? Math.round(apps.reduce((a, b) => a + b.ev.match.total, 0) / apps.length) : null;
              return (
                <tr key={j.id} className="cursor-pointer hover:bg-ink-50/60" onClick={() => nav(`/recruiter/jobs/${j.id}`)}>
                  <Td><p className="font-medium">{j.title}</p><p className="text-xs text-ink-500">{j.department} · {j.location} · {j.workMode} · {salaryRange(j.salary)}</p></Td>
                  <Td><StatusBadge status={j.status} />{j.moderation?.label && <span className="mt-1 block"><Badge tone={j.moderation.status === 'pending' ? 'info' : 'bad'}>{j.moderation.label}</Badge></span>}</Td>
                  <Td className="font-medium">{apps.length}</Td>
                  <Td>
                    <div className="flex items-center gap-1 text-xs">
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">{tiers[0]}</span>
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-700">{tiers[1]}</span>
                      <span className="rounded bg-ink-100 px-1.5 py-0.5 font-medium text-ink-600">{tiers[2]}</span>
                    </div>
                  </Td>
                  <Td>{avg != null ? `${avg}%` : '—'}</Td>
                  <Td className="text-ink-600">{j.deadline ? <>{fmtDate(j.deadline)}{j.status === 'Open' && daysUntil(j.deadline) <= 7 && <span className="ml-1 text-xs font-medium text-amber-700">({daysUntil(j.deadline)}d)</span>}</> : '—'}</Td>
                  <Td onClick={(e) => e.stopPropagation()}>
                    <Menu trigger={<Button size="sm" variant="ghost" icon={MoreHorizontal} aria-label={`Actions for ${j.title}`} />} items={[
                      { label: 'View applicants', icon: Eye, onClick: () => nav(`/recruiter/jobs/${j.id}`) },
                      ...(j.status === 'Closed' ? [] : [{ label: 'Edit job', icon: Pencil, onClick: () => nav(`/recruiter/jobs/${j.id}/edit`) }]),
                      ...(j.status === 'Closed' ? [] : [j.status === 'Open'
                        ? { label: 'Pause', icon: Pause, onClick: () => setJobStatus(j.id, 'Paused').then(() => toast('Job paused — hidden from search')).catch(() => {}) }
                        : { label: j.status === 'Draft' ? 'Publish' : 'Reopen', icon: Play, onClick: () => setJobStatus(j.id, 'Open').then((r) => toast(r?.moderation?.status === 'pending' ? 'Job published · under review before students can see it' : 'Job is live')).catch(() => {}) }]),
                      { label: 'Duplicate', icon: Copy, onClick: () => saveJob({ ...j, id: newJobId(), title: `${j.title} (copy)`, status: 'Draft', posted: null, requirementsConfirmed: false }).then(() => toast('Draft copy created')).catch(() => {}) },
                      ...(j.status === 'Closed' ? [] : ['-', { label: 'Close job', icon: XCircle, danger: true, onClick: () => setClosing(j) }]),
                    ]} />
                  </Td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
      <Modal open={!!closing} onClose={() => setClosing(null)} size="sm" title={`Close “${closing?.title}”?`}
        footer={<><Button onClick={() => setClosing(null)}>Cancel</Button><Button variant="danger" onClick={() => { setJobStatus(closing.id, 'Closed').then(() => toast('Job closed')).catch(() => {}); setClosing(null); }}>Close job</Button></>}>
        <p className="text-sm text-ink-600">The job will stop accepting applications. Active candidates stay in your pipeline, and applicants who opted in move to your talent pool.</p>
      </Modal>
    </div>
  );
}
