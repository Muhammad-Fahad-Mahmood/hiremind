import { useState } from 'react';
import { MoreHorizontal, Ban, RotateCcw, Eye, UserCog, ShieldCheck, FileText, Check, X, HelpCircle, AlertTriangle } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, StatusBadge, Avatar, Tabs, Table, Th, Td, Menu, Modal, Field, Select, SearchInput, Segmented, Pagination, usePaged, PageHeader, AITag, CompanyLogo, Bar } from '../../components/ui';
import { companies } from '../../data/companies';
import { companyById } from '../../data/companies';
import { fmtDate } from '../../lib/format';

export function UsersPage() {
  const { students, recruiters, setStudentStatus, setRecruiterStatus, toast } = useApp();
  const [tab, setTab] = useState('students');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('All');
  const [suspend, setSuspend] = useState(null);
  const [view, setView] = useState(null);
  const list = (tab === 'students' ? students : recruiters).filter((u) => (status === 'All' || u.status === status) && `${u.name} ${u.email} ${u.company || ''}`.toLowerCase().includes(q.toLowerCase()));
  const paged = usePaged(list, 8);
  const setS = (u, s) => (tab === 'students' ? setStudentStatus(u.id, s) : setRecruiterStatus(u.id, s));

  return (
    <div className="space-y-5">
      <PageHeader title="Students & recruiters" subtitle="Search, review and manage accounts. Every action is written to the audit log." />
      <Tabs value={tab} onChange={(t) => { setTab(t); paged.setPage(1); }} tabs={[{ key: 'students', label: 'Students', count: students.length }, { key: 'recruiters', label: 'Recruiters', count: recruiters.length }]} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><Segmented options={['All', 'Active', 'Pending', 'Flagged', 'Suspended']} value={status} onChange={setStatus} /><SearchInput value={q} onChange={setQ} placeholder="Name, email or company" className="sm:w-72" /></div>
      <Card>
        <Table head={tab === 'students' ? <><Th>Student</Th><Th>City</Th><Th>Joined</Th><Th>Applications</Th><Th>Resume score</Th><Th>Status</Th><Th /></> : <><Th>Recruiter</Th><Th>Company</Th><Th>Role</Th><Th>Jobs</Th><Th>2FA</Th><Th>Status</Th><Th /></>}>
          {paged.rows.map((u) => (
            <tr key={u.id} className="hover:bg-ink-50/50">
              <Td><div className="flex items-center gap-3"><Avatar name={u.name} size="sm" /><div><p className="font-medium">{u.name}</p><p className="text-xs text-ink-500">{u.email}</p></div></div></Td>
              {tab === 'students' ? <><Td>{u.city}</Td><Td className="text-ink-600">{fmtDate(u.joined)}</Td><Td>{u.applications}{u.applications > 100 && <AlertTriangle className="ml-1 inline h-3.5 w-3.5 text-rose-500" />}</Td><Td>{u.resumeScore}</Td></>
                : <><Td>{u.company}</Td><Td>{u.role}</Td><Td>{u.jobs}</Td><Td>{u.twoFA ? <Badge tone="good">On</Badge> : <Badge tone="warn">Off</Badge>}</Td></>}
              <Td><StatusBadge status={u.status} /></Td>
              <Td><Menu trigger={<Button size="sm" variant="ghost" icon={MoreHorizontal} />} items={[
                { label: 'View details', icon: Eye, onClick: () => setView(u) },
                { label: 'Impersonate (audited)', icon: UserCog, onClick: () => toast(`Impersonation session started for ${u.name} · logged`) },
                ...(u.status === 'Pending' ? [{ label: 'Approve account', icon: ShieldCheck, onClick: () => { setS(u, 'Active'); toast(`${u.name} approved`); } }] : []),
                '-',
                u.status === 'Suspended' ? { label: 'Reactivate', icon: RotateCcw, onClick: () => { setS(u, 'Active'); toast(`${u.name} reactivated`); } } : { label: 'Suspend', icon: Ban, danger: true, onClick: () => setSuspend(u) },
              ]} /></Td>
            </tr>
          ))}
        </Table>
        <Pagination {...paged} onChange={paged.setPage} label="accounts" />
      </Card>
      <Modal open={!!suspend} onClose={() => setSuspend(null)} size="sm" title={`Suspend ${suspend?.name}?`}
        footer={<><Button onClick={() => setSuspend(null)}>Cancel</Button><Button variant="danger" onClick={() => { setS(suspend, 'Suspended'); toast(`${suspend.name} suspended · user notified by email`); setSuspend(null); }}>Suspend account</Button></>}>
        <div className="space-y-4">
          <Field label="Reason"><Select value="Terms violation" onChange={() => {}} options={['Terms violation', 'Fraud / scam', 'Harassment', 'Spam / mass applying', 'Requested by user']} /></Field>
          <Field label="Duration"><Select value="30 days" onChange={() => {}} options={['7 days', '30 days', '90 days', 'Permanent']} /></Field>
          <Field label="Internal note"><textarea rows={3} className="input" /></Field>
        </div>
      </Modal>
      <Modal open={!!view} onClose={() => setView(null)} title={view?.name} subtitle={view?.email}>
        {view && <div className="grid grid-cols-2 gap-3 text-sm">{Object.entries(view).filter(([k]) => !['id', 'name', 'email'].includes(k)).map(([k, v]) => <div key={k} className="rounded-lg bg-ink-50 p-3"><p className="text-xs capitalize text-ink-500">{k.replace(/([A-Z])/g, ' $1')}</p><p className="font-medium">{String(v)}</p></div>)}</div>}
      </Modal>
    </div>
  );
}

export function CompaniesPage() {
  const { verifications, decideVerification, toast } = useApp();
  const [tab, setTab] = useState('queue');
  const pending = verifications.filter((v) => !v.decision);
  return (
    <div className="space-y-5">
      <PageHeader title="Companies & verification" subtitle="Only verified companies can publish jobs. AI scores each request for risk; you make the decision." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'queue', label: 'Verification queue', ai: true, count: pending.length }, { key: 'all', label: 'All companies', count: companies.length }]} />
      {tab === 'queue' && (
        <div className="space-y-4">
          {verifications.map((v) => {
            const c = companyById(v.companyId);
            return (
              <Card key={v.id} className={v.decision ? 'opacity-60' : ''}>
                <div className="flex flex-col gap-5 p-5 lg:flex-row">
                  <div className="flex-1">
                    <div className="flex items-center gap-3"><CompanyLogo company={c} /><div><p className="font-semibold">{c.name}</p><p className="text-xs text-ink-500">{c.industry} · {c.size} · {c.location} · {c.website}</p></div>{v.decision && <StatusBadge status={v.decision} />}</div>
                    <p className="mt-3 text-sm text-ink-600">{c.about}</p>
                    <div className="mt-3 flex flex-wrap gap-2">{v.docs.length ? v.docs.map((d) => <span key={d} className="inline-flex items-center gap-1 rounded-md bg-ink-50 px-2 py-1 text-xs ring-1 ring-ink-200"><FileText className="h-3 w-3" />{d}</span>) : <Badge tone="bad">No documents uploaded</Badge>}</div>
                    <p className="mt-2 text-xs text-ink-500">Submitted {fmtDate(v.submitted)} · company email domain {v.domainEmail ? 'matches website' : 'does not match website'} · website age {v.websiteAge}</p>
                  </div>
                  <div className="w-full rounded-xl bg-ai-50/50 p-4 ring-1 ring-ai-100 lg:w-80">
                    <div className="flex items-center justify-between"><AITag>Risk assessment</AITag><span className={`text-2xl font-semibold ${v.risk >= 70 ? 'text-rose-600' : v.risk >= 40 ? 'text-amber-600' : 'text-emerald-600'}`}>{v.risk}</span></div>
                    <Bar value={v.risk} className="mt-2" color={v.risk >= 70 ? 'bg-rose-500' : v.risk >= 40 ? 'bg-amber-500' : 'bg-emerald-500'} />
                    <ul className="mt-3 space-y-1.5 text-xs text-ink-700">{v.riskReasons.map((r) => <li key={r} className="flex gap-1.5"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-500" />{r}</li>)}</ul>
                    {!v.decision && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Button size="sm" variant="primary" icon={Check} onClick={() => { decideVerification(v.id, 'Approved'); toast(`${c.name} verified · can now publish jobs`); }}>Approve</Button>
                        <Button size="sm" icon={HelpCircle} onClick={() => toast(`Request for documents sent to ${c.name}`)}>Request info</Button>
                        <Button size="sm" variant="danger" icon={X} onClick={() => { decideVerification(v.id, 'Rejected'); toast(`${c.name} rejected`); }}>Reject</Button>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {tab === 'all' && (
        <Card>
          <Table head={<><Th>Company</Th><Th>Industry</Th><Th>Plan</Th><Th>Open jobs</Th><Th>Recruiters</Th><Th>Joined</Th><Th>Status</Th></>}>
            {companies.map((c) => (
              <tr key={c.id}><Td><div className="flex items-center gap-3"><CompanyLogo company={c} size="sm" /><div><p className="font-medium">{c.name}</p><p className="text-xs text-ink-500">{c.location}</p></div></div></Td><Td className="text-ink-600">{c.industry}</Td><Td>{c.plan}</Td><Td>{c.openJobs}</Td><Td>{c.recruiters}</Td><Td className="text-ink-600">{fmtDate(c.joined)}</Td><Td><StatusBadge status={c.verified ? 'Verified' : 'Pending'} /></Td></tr>
            ))}
          </Table>
        </Card>
      )}
    </div>
  );
}
