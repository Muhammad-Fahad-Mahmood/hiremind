import { useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { api } from '../../api';
import { MoreHorizontal, Ban, RotateCcw, Eye, UserCog, ShieldCheck, AlertTriangle } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, Button, Badge, StatusBadge, Avatar, Tabs, Table, Th, Td, Menu, Modal, Field, Select, SearchInput, Segmented, Pagination, PageHeader, Skeleton, EmptyState } from '../../components/ui';
import { fmtDate } from '../../lib/format';

// ---- Live: GET /api/admin/users with server-side filtering, search and pagination ----
const STATUS_LABEL = { active: 'Active', pending: 'Pending', flagged: 'Flagged', suspended: 'Suspended', deleted: 'Deleted' };

export function UsersPage() {
  return <LiveUsersPage />;
}

function LiveUsersPage() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [tab, setTab] = useState('student');
  const [status, setStatus] = useState('All');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [suspend, setSuspend] = useState(null);
  const [reason, setReason] = useState('Terms violation');
  const [note, setNote] = useState('');
  const [view, setView] = useState(null);
  const [imp, setImp] = useState(null);
  const params = { role: tab, status: status === 'All' ? undefined : status.toLowerCase(), q: q.trim() || undefined, page, pageSize: 10 };
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'users', params], queryFn: () => api.admin.users(params), placeholderData: keepPreviousData });
  const counts = { student: useQuery({ queryKey: ['admin', 'users', 'count', 'student'], queryFn: () => api.admin.users({ role: 'student', pageSize: 1 }) }).data?.total, recruiter: useQuery({ queryKey: ['admin', 'users', 'count', 'recruiter'], queryFn: () => api.admin.users({ role: 'recruiter', pageSize: 1 }) }).data?.total };
  const act = async (u, next, why) => {
    try { await api.admin.setStatus(u.id, next, why); await qc.invalidateQueries({ queryKey: ['admin', 'users'] }); toast(`${u.name} is now ${STATUS_LABEL[next].toLowerCase()} · user notified by email`); return true; } catch (e) { toast(e.message, 'bad'); return false; }
  };
  const items = data?.items || [];
  return (
    <div className="space-y-5">
      <PageHeader title="Students & recruiters" subtitle="Search, review and manage accounts. Every action is written to the audit log." />
      <Tabs value={tab} onChange={(t) => { setTab(t); setPage(1); }} tabs={[{ key: 'student', label: 'Students', count: counts.student }, { key: 'recruiter', label: 'Recruiters', count: counts.recruiter }]} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><Segmented options={['All', 'Active', 'Pending', 'Flagged', 'Suspended']} value={status} onChange={(v) => { setStatus(v); setPage(1); }} /><SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Name or email" className="sm:w-72" /></div>
      <Card>
        {error ? <EmptyState title="Couldn’t load users" body={error.message} /> : isLoading ? <div className="space-y-2 p-5">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div> : items.length === 0 ? <EmptyState title="No accounts match" body="Try another status or search." /> : (
          <Table head={tab === 'student' ? <><Th>Student</Th><Th>City</Th><Th>Joined</Th><Th>Applications</Th><Th>Email</Th><Th>Status</Th><Th /></> : <><Th>Recruiter</Th><Th>Company</Th><Th>Role</Th><Th>Jobs</Th><Th>Last sign-in</Th><Th>Status</Th><Th /></>}>
            {items.map((u) => (
              <tr key={u.id} className="hover:bg-ink-50/50">
                <Td><div className="flex items-center gap-3"><Avatar name={u.name} size="sm" /><div><p className="font-medium">{u.name}</p><p className="text-xs text-ink-500">{u.email}</p></div></div></Td>
                {tab === 'student' ? <><Td>{u.city || '—'}</Td><Td className="text-ink-600">{fmtDate(u.joined.slice(0, 10))}</Td><Td>{u.applications}</Td><Td>{u.emailVerified ? <Badge tone="good">Verified</Badge> : <Badge tone="warn">Unverified</Badge>}</Td></>
                  : <><Td>{u.company || '—'}</Td><Td>{u.companyRole || '—'}</Td><Td>{u.jobs}</Td><Td className="text-xs text-ink-600">{u.lastLoginAt ? fmtDate(u.lastLoginAt.slice(0, 10)) : 'Never'}</Td></>}
                <Td><StatusBadge status={STATUS_LABEL[u.status]} />{u.locked && <Badge tone="warn" className="ml-1">Locked</Badge>}{u.statusReason && <p className="mt-0.5 max-w-[160px] truncate text-[11px] text-ink-500" title={u.statusReason}>{u.statusReason}</p>}</Td>
                <Td><Menu trigger={<Button size="sm" variant="ghost" icon={MoreHorizontal} aria-label={`Actions for ${u.name}`} />} items={[
                  { label: 'View details', icon: Eye, onClick: () => setView(u) },
                  { label: 'Impersonate (audited)', icon: UserCog, onClick: () => setImp(u) },
                  ...(u.status === 'pending' || u.status === 'flagged' ? [{ label: 'Approve / clear flag', icon: ShieldCheck, onClick: () => act(u, 'active') }] : []),
                  ...(u.status === 'active' ? [{ label: 'Flag for review', icon: AlertTriangle, onClick: () => act(u, 'flagged', 'Flagged by admin for review') }] : []),
                  ...(u.locked ? [{ label: 'Unlock sign-in', icon: RotateCcw, onClick: async () => { try { await api.admin.unlock(u.id); await qc.invalidateQueries({ queryKey: ['admin', 'users'] }); toast(`${u.name} can sign in again`); } catch (e) { toast(e.message, 'bad'); } } }] : []),
                  '-',
                  u.status === 'suspended' ? { label: 'Reactivate', icon: RotateCcw, onClick: () => act(u, 'active') } : { label: 'Suspend', icon: Ban, danger: true, onClick: () => setSuspend(u) },
                ]} /></Td>
              </tr>
            ))}
          </Table>
        )}
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} label="accounts" />}
      </Card>
      <Modal open={!!suspend} onClose={() => setSuspend(null)} size="sm" title={`Suspend ${suspend?.name}?`}
        footer={<><Button onClick={() => setSuspend(null)}>Cancel</Button><Button variant="danger" onClick={async () => { if (await act(suspend, 'suspended', note.trim() ? `${reason}: ${note.trim()}` : reason)) { setSuspend(null); setNote(''); } }}>Suspend account</Button></>}>
        <div className="space-y-4">
          <p className="text-sm text-ink-600">They’ll be signed out immediately and can’t sign in until reactivated. They’ll see the reason.</p>
          <Field label="Reason"><Select value={reason} onChange={setReason} options={['Terms violation', 'Fraud / scam', 'Harassment', 'Spam / mass applying', 'Requested by user']} /></Field>
          <Field label="Details (optional, shown to the user)"><textarea rows={3} className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
      </Modal>
      <ImpersonateModal user={imp} onClose={() => setImp(null)} />
      <Modal open={!!view} onClose={() => setView(null)} title={view?.name} subtitle={view?.email}>
        {view && <div className="grid grid-cols-2 gap-3 text-sm">{[['Role', view.role], ['Status', STATUS_LABEL[view.status]], ['Email verified', view.emailVerified ? 'Yes' : 'No'], ['Joined', fmtDate(view.joined.slice(0, 10))], ['Last sign-in', view.lastLoginAt ? fmtDate(view.lastLoginAt.slice(0, 10)) : 'Never'], ...(view.role === 'student' ? [['City', view.city || '—'], ['Applications', view.applications]] : [['Company', view.company], ['Company role', view.companyRole], ['Jobs', view.jobs], ['Sign-in locked', view.locked ? 'Yes' : 'No']])].map(([k, v]) => <div key={k} className="rounded-lg bg-ink-50 p-3"><p className="text-xs text-ink-500">{k}</p><p className="font-medium">{String(v)}</p></div>)}</div>}
      </Modal>
    </div>
  );
}

function ImpersonateModal({ user, onClose }) {
  const { toast } = useApp();
  const [reason, setReason] = useState('');
  if (!user) return null;
  return (
    <Modal open onClose={onClose} size="sm" title={`Impersonate ${user.name}?`} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={reason.trim().length < 5} onClick={async () => {
      try { await api.admin.impersonate(user.id, reason.trim()); toast('Support session logged in the audit trail (15 minutes). Viewing as the user opens with the support tools in Phase 10.'); onClose(); setReason(''); } catch (e) { toast(e.message, 'bad'); }
    }}>Start support session</Button></>}>
      <div className="space-y-3"><p className="text-sm text-ink-600">You’ll get a 15-minute session as this user. Use it only to resolve a support case — it’s recorded in the audit log with your reason.</p><Field label="Reason (e.g. ticket number)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="TCK-4821: resume parsed incorrectly" /></Field></div>
    </Modal>
  );
}
