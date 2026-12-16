// Live trust & safety pages (Phase 9): job moderation, companies & verification, risk center, support tickets,
// complaints. Models score and explain; every decision here is an admin's, with a note where it affects someone.
import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EyeOff, Check, Trash2, ShieldAlert, Send, Wand2, Link2, Flag, RefreshCw, Ban, RotateCcw, FileText, HelpCircle, X, Radar, Building2 } from 'lucide-react';
import { Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, ComposedChart, Bar as RBar } from 'recharts';
import { api } from '../../api';
import { useApp } from '../../store/AppStore';
import { Card, CardHeader, Button, Badge, StatusBadge, Segmented, Select, PageHeader, AITag, AIPanel, Modal, Field, Table, Th, Td, Tabs, CompanyLogo, Bar, EmptyState, Skeleton, Menu } from '../../components/ui';
import { cx, fmtDate } from '../../lib/format';

const riskTone = (r) => (r >= 70 ? 'bad' : r >= 40 ? 'warn' : 'default');
const MOD_LABEL = { pending: 'Held for review', review: 'Review suggested', approved: 'Approved', hidden: 'Hidden', removed: 'Removed' };
const MOD_TONE = { pending: 'bad', review: 'warn', approved: 'good', hidden: 'warn', removed: 'default' };
const when = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const Loading = () => <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 w-full" />)}</div>;

// One modal for every "decide with a note" action.
function NoteModal({ action, onClose }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setNote(action?.preset || ''); }, [action]);
  if (!action) return null;
  const go = async () => { setBusy(true); try { if (await action.run(note.trim())) onClose(); } finally { setBusy(false); } };
  return (
    <Modal open onClose={onClose} size="sm" title={action.title} subtitle={action.subtitle}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant={action.danger ? 'danger' : 'primary'} disabled={busy || (action.required !== false && note.trim().length < 3)} onClick={go}>{busy ? 'Saving…' : action.confirm}</Button></>}>
      <Field label={action.label || 'Note'} hint={action.hint}><textarea aria-label={action.label || 'Note'} rows={3} className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} autoFocus /></Field>
    </Modal>
  );
}

function useAct() {
  const { toast } = useApp();
  const qc = useQueryClient();
  return async (fn, ok, keys = []) => {
    try { await fn(); toast(ok); await Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: k }))); return true; } catch (e) { toast(e.message, 'bad'); return false; }
  };
}

// Sidebar badges.
export function useTrustBadges(modLive, supLive) {
  const opts = { staleTime: 30_000 };
  const mod = useQuery({ queryKey: ['trust', 'moderation', 'queue'], queryFn: () => api.trust.moderation('queue'), enabled: modLive, ...opts });
  const comp = useQuery({ queryKey: ['trust', 'companies', 'queue'], queryFn: () => api.trust.companies({ view: 'queue' }), enabled: modLive, ...opts });
  const risk = useQuery({ queryKey: ['trust', 'risk', 'All'], queryFn: () => api.trust.risk('All'), enabled: modLive, ...opts });
  const tix = useQuery({ queryKey: ['trust', 'tickets'], queryFn: () => api.trust.tickets(), enabled: supLive, ...opts });
  const cmp = useQuery({ queryKey: ['trust', 'complaints'], queryFn: () => api.trust.complaints(), enabled: supLive, ...opts });
  return {
    moderation: mod.data?.counts?.queue, verifications: comp.data?.counts?.pending, risk: risk.data?.items?.filter((f) => f.status === 'Open').length,
    tickets: tix.data?.items?.filter((t) => t.status !== 'Resolved').length, complaints: cmp.data?.items?.filter((c) => ['Open', 'Investigating'].includes(c.status)).length,
  };
}

// ---------------- job moderation ----------------

export function LiveModerationPage() {
  const act = useAct();
  const [view, setView] = useState('Queue');
  const [modal, setModal] = useState(null);
  const v = { Queue: 'queue', Reviewed: 'reviewed', All: 'all' }[view];
  const { data, isLoading, error } = useQuery({ queryKey: ['trust', 'moderation', v], queryFn: () => api.trust.moderation(v) });
  const keys = [['trust', 'moderation'], ['trust', 'companies'], ['trust', 'risk']];
  const blind = data?.model?.system?.blind;
  const items = data?.items || [];
  return (
    <div className="space-y-5">
      <PageHeader title="Job moderation" subtitle={`Every published job is scored by the fraud model and rules. Risk ${data?.thresholds?.hold ?? 50}+ is held until you review it; ${data?.thresholds?.review ?? 40}+ stays public but is listed here.`} />
      {blind && <p className="rounded-lg bg-ai-50/60 px-3 py-2 text-xs text-ai-900 ring-1 ring-ai-100"><b>Fraud model {data.model.version}</b> on {blind.n} hand-written posts it never saw: precision {Math.round(blind.precision * 100)}%, recall {Math.round(blind.recall * 100)}% at risk ≥ {blind.threshold}. It can be wrong, so it holds posts for you instead of removing them.</p>}
      <Segmented options={['Queue', 'Reviewed', 'All']} value={view} onChange={setView} />
      {error ? <EmptyState title="Couldn’t load the queue" body={error.message} /> : isLoading ? <Loading /> : (
        <div className="space-y-4">
          {items.map((m) => {
            const open = ['pending', 'review'].includes(m.status);
            return (
              <Card key={m.id} className={cx('p-5', !open && view !== 'Queue' && 'opacity-80')} data-testid="mod-item">
                <div className="flex flex-col gap-4 lg:flex-row">
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{m.title}</p><Badge tone={MOD_TONE[m.status]}>{MOD_LABEL[m.status]}</Badge>{m.reports > 0 && <Badge tone="warn">{m.reports} report{m.reports > 1 ? 's' : ''}</Badge>}</div>
                    <p className="text-xs text-ink-500">{m.company?.name} {m.company?.verified ? '· verified' : '· not verified'}{m.company?.status === 'suspended' && ' · company suspended'} · posted {fmtDate(m.posted)} · job {m.jobStatus.toLowerCase()}</p>
                    {m.excerpt && <blockquote className="mt-3 border-l-2 border-ink-200 pl-3 text-sm italic text-ink-600">{m.excerpt}</blockquote>}
                    {m.decision && <p className="mt-3 text-xs text-ink-500">{MOD_LABEL[m.decision]} by {m.decidedBy} · {when(m.decidedAt)}{m.note && <> · “{m.note}”</>}</p>}
                  </div>
                  <div className="w-full rounded-xl bg-ai-50/50 p-4 ring-1 ring-ai-100 lg:w-96">
                    <div className="flex items-center justify-between"><AITag>{m.category}</AITag>{m.risk != null && <Badge tone={riskTone(m.risk)}>Risk {m.risk}</Badge>}</div>
                    <ul className="mt-3 space-y-1.5 text-xs text-ink-700">{m.signals.length ? m.signals.map((s) => <li key={s} className="flex gap-1.5"><Flag className="mt-0.5 h-3 w-3 shrink-0 text-rose-400" />{s}</li>) : <li className="text-ink-500">No risk signals.</li>}</ul>
                    {m.modelProbability != null && <p className="mt-2 text-[11px] text-ink-500">Text model: {Math.round(m.modelProbability * 100)}% likely a scam</p>}
                    {m.status !== 'removed' && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {m.status !== 'approved' && <Button size="sm" icon={Check} onClick={() => act(() => api.trust.decideJob(m.id, 'approve'), 'Job approved · visible to students', keys)}>Approve</Button>}
                        {m.status !== 'hidden' && <Button size="sm" icon={EyeOff} onClick={() => setModal({ title: 'Hide and ask for an edit', subtitle: m.title, label: 'What should the company change?', confirm: 'Hide job', run: (n) => act(() => api.trust.decideJob(m.id, 'hide', n), 'Job hidden · company asked to edit', keys) })}>Hide & request edit</Button>}
                        <Button size="sm" variant="danger" icon={Trash2} onClick={() => setModal({ title: 'Remove this job', subtitle: m.title, label: 'Reason (sent to the company)', confirm: 'Remove job', danger: true, run: (n) => act(() => api.trust.decideJob(m.id, 'remove', n), 'Job removed · company and applicants notified', keys) })}>Remove</Button>
                        <Button size="sm" variant="ghost" icon={RefreshCw} aria-label="Re-check" onClick={() => act(() => api.trust.recheckJob(m.id), 'Re-checked with the current model', keys)} />
                      </div>
                    )}
                    {m.company && m.company.status !== 'suspended' && m.risk >= 70 && (
                      <Button size="sm" variant="ghost" icon={Ban} className="mt-2 text-rose-700" onClick={() => setModal({ title: `Suspend ${m.company.name}`, subtitle: 'Hides all its jobs, signs its team out and warns students who applied. You can reactivate it later.', label: 'Reason', confirm: 'Suspend company', danger: true, run: (n) => act(() => api.trust.setCompanyStatus(m.company.id, 'suspended', n), `${m.company.name} suspended`, keys) })}>Suspend company</Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
          {!items.length && <Card className="p-8 text-center text-sm text-ink-500">{view === 'Queue' ? 'Nothing to review. New posts are checked as they’re published.' : 'Nothing here yet.'}</Card>}
        </div>
      )}
      <NoteModal action={modal} onClose={() => setModal(null)} />
    </div>
  );
}

// ---------------- companies & verification ----------------

export function LiveCompaniesPage() {
  const act = useAct();
  const { toast } = useApp();
  const [tab, setTab] = useState('queue');
  const [modal, setModal] = useState(null);
  const queue = useQuery({ queryKey: ['trust', 'companies', 'queue'], queryFn: () => api.trust.companies({ view: 'queue' }) });
  const all = useQuery({ queryKey: ['trust', 'companies', 'all'], queryFn: () => api.trust.companies({ view: 'all' }), enabled: tab === 'all' });
  const keys = [['trust', 'companies'], ['trust', 'moderation']];
  const openDoc = async (d) => { try { const r = await api.files.url(d.id); window.open(r.url, '_blank', 'noopener'); } catch (e) { toast(e.message, 'bad'); } };
  const suspend = (c) => setModal({ title: `Suspend ${c.name}`, subtitle: 'Hides all its jobs, signs its team out and warns students who applied. You can reactivate it later.', label: 'Reason', confirm: 'Suspend company', danger: true, run: (n) => act(() => api.trust.setCompanyStatus(c.id, 'suspended', n), `${c.name} suspended · team notified`, keys) });
  return (
    <div className="space-y-5">
      <PageHeader title="Companies & verification" subtitle="Only verified companies can publish jobs. AI scores each request for risk and explains why; you make the decision." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'queue', label: 'Verification queue', ai: true, count: queue.data?.counts?.pending }, { key: 'all', label: 'All companies', count: all.data?.items?.length }]} />
      {tab === 'queue' && (queue.error ? <EmptyState title="Couldn’t load requests" body={queue.error.message} /> : queue.isLoading ? <Loading /> : (
        <div className="space-y-4">
          {queue.data.items.map((c) => {
            const v = c.verification;
            return (
              <Card key={c.id} data-testid="verification-item">
                <div className="flex flex-col gap-5 p-5 lg:flex-row">
                  <div className="flex-1">
                    <div className="flex items-center gap-3"><CompanyLogo company={c} /><div><p className="font-semibold">{c.name}</p><p className="text-xs text-ink-500">{[c.industry, c.size, c.location, c.website].filter(Boolean).join(' · ')}</p></div></div>
                    <p className="mt-3 text-xs text-ink-600">Owner: {c.owner ? `${c.owner.name} · ${c.owner.email}` : 'none'} · joined {fmtDate(c.joined)}{v.requestedAt && ` · requested ${when(v.requestedAt)}`}</p>
                    <div className="mt-3 flex flex-wrap gap-2">{c.documents.length ? c.documents.map((d) => <button key={d.id} onClick={() => openDoc(d)} className="inline-flex items-center gap-1 rounded-md bg-ink-50 px-2 py-1 text-xs ring-1 ring-ink-200 hover:bg-ink-100"><FileText className="h-3 w-3" />{d.name}</button>) : <Badge tone="bad">No documents uploaded</Badge>}</div>
                  </div>
                  <div className="w-full rounded-xl bg-ai-50/50 p-4 ring-1 ring-ai-100 lg:w-80">
                    <div className="flex items-center justify-between"><AITag>Risk assessment</AITag>{v.risk != null ? <span className={`text-2xl font-semibold ${v.risk >= 70 ? 'text-rose-600' : v.risk >= 40 ? 'text-amber-600' : 'text-emerald-600'}`}>{v.risk}</span> : <span className="text-xs text-ink-500">Not scored (AI offline)</span>}</div>
                    {v.risk != null && <Bar value={v.risk} className="mt-2" color={v.risk >= 70 ? 'bg-rose-500' : v.risk >= 40 ? 'bg-amber-500' : 'bg-emerald-500'} />}
                    <ul className="mt-3 space-y-1.5 text-xs text-ink-700">
                      {v.reasons.map((r) => <li key={r} className="flex gap-1.5"><Flag className="mt-0.5 h-3 w-3 shrink-0 text-rose-400" />{r}</li>)}
                      {v.positives.map((r) => <li key={r} className="flex gap-1.5"><Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />{r}</li>)}
                    </ul>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button size="sm" variant="primary" icon={Check} onClick={() => act(() => api.trust.decideVerification(c.id, 'approve'), `${c.name} verified · can now publish jobs`, keys)}>Approve</Button>
                      <Button size="sm" icon={HelpCircle} onClick={() => setModal({ title: 'Request more information', subtitle: c.name, label: 'What’s missing?', preset: c.documents.length ? '' : 'Please upload your SECP incorporation certificate and NTN certificate.', confirm: 'Send request', run: (n) => act(() => api.trust.decideVerification(c.id, 'request-info', n), `Request sent to ${c.name}`, keys) })}>Request info</Button>
                      <Button size="sm" variant="danger" icon={X} onClick={() => setModal({ title: 'Reject verification', subtitle: c.name, label: 'Reason (sent to the company)', confirm: 'Reject', danger: true, run: (n) => act(() => api.trust.decideVerification(c.id, 'reject', n), `${c.name} rejected`, keys) })}>Reject</Button>
                      <Button size="sm" variant="ghost" icon={RefreshCw} aria-label="Re-score" onClick={() => act(() => api.trust.companyRisk(c.id), 'Risk re-scored', keys)} />
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
          {!queue.data.items.length && <Card className="p-8 text-center text-sm text-ink-500">No verification requests waiting.</Card>}
        </div>
      ))}
      {tab === 'all' && (all.error ? <EmptyState title="Couldn’t load companies" body={all.error.message} /> : all.isLoading ? <Loading /> : (
        <Card>
          <Table head={<><Th>Company</Th><Th>Industry</Th><Th>Verification</Th><Th>Open jobs</Th><Th>Held / removed</Th><Th>Joined</Th><Th>Account</Th><Th /></>}>
            {all.data.items.map((c) => (
              <tr key={c.id}>
                <Td><div className="flex items-center gap-3"><CompanyLogo company={c} size="sm" /><div><p className="font-medium">{c.name}</p><p className="text-xs text-ink-500">{c.location}</p></div></div></Td>
                <Td className="text-ink-600">{c.industry}</Td>
                <Td><StatusBadge status={{ verified: 'Verified', pending: 'Pending', rejected: 'Rejected', unverified: 'Unverified' }[c.verification.status]} />{c.verification.risk != null && <span className="ml-1 text-xs text-ink-500">risk {c.verification.risk}</span>}</Td>
                <Td>{c.openJobs}</Td><Td>{c.heldJobs || '—'}</Td><Td className="text-ink-600">{fmtDate(c.joined)}</Td>
                <Td><StatusBadge status={c.status === 'suspended' ? 'Suspended' : 'Active'} />{c.statusReason && <p className="mt-0.5 max-w-[160px] truncate text-[11px] text-ink-500" title={c.statusReason}>{c.statusReason}</p>}</Td>
                <Td><Menu trigger={<Button size="sm" variant="ghost" icon={Building2} aria-label={`Actions for ${c.name}`} />} items={[
                  c.status === 'suspended' ? { label: 'Reactivate', icon: RotateCcw, onClick: () => act(() => api.trust.setCompanyStatus(c.id, 'active'), `${c.name} reactivated`, keys) } : { label: 'Suspend…', icon: Ban, danger: true, onClick: () => suspend(c) },
                ]} /></Td>
              </tr>
            ))}
          </Table>
        </Card>
      ))}
      <NoteModal action={modal} onClose={() => setModal(null)} />
    </div>
  );
}

// ---------------- risk center ----------------

export function LiveRiskPage() {
  const act = useAct();
  const [filter, setFilter] = useState('Open');
  const [modal, setModal] = useState(null);
  const [scanning, setScanning] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ['trust', 'risk', 'All'], queryFn: () => api.trust.risk('All') });
  const keys = [['trust', 'risk'], ['trust', 'companies'], ['admin', 'users']];
  const items = (data?.items || []).filter((f) => (filter === 'All' ? true : filter === 'Open' ? f.status === 'Open' : f.status !== 'Open'));
  const scan = async () => { setScanning(true); await act(async () => { const r = await api.trust.scan(); return r; }, 'Scan finished · new alerts (if any) are listed below', keys); setScanning(false); };
  const last = data?.lastScan;
  return (
    <div className="space-y-5">
      <PageHeader title="Risk center" subtitle="Unusual activity found by the anomaly model, fraud checks, hidden text in resumes and user reports. Alerts go to review: nothing is restricted automatically."
        actions={<Button icon={Radar} disabled={scanning} onClick={scan}>{scanning ? 'Scanning…' : 'Run scan now'}</Button>} />
      <Card>
        <CardHeader title="Signups vs alerts (14 days)" subtitle={last ? `Last anomaly scan ${when(last.at)} by ${last.by}: ${last.scored} accounts scored, ${last.raised} alert${last.raised === 1 ? '' : 's'} raised. Runs nightly at 02:00.` : 'The anomaly scan runs nightly at 02:00.'} />
        <div className="h-60 px-2 pb-3">
          {data?.series && (
            <ResponsiveContainer>
              <ComposedChart data={data.series} margin={{ left: -10, right: 0 }}>
                <CartesianGrid stroke="#eeeef1" vertical={false} /><XAxis dataKey="day" tick={{ fontSize: 11, fill: '#71717f' }} axisLine={false} tickLine={false} /><YAxis yAxisId="l" allowDecimals={false} tick={{ fontSize: 11, fill: '#71717f' }} axisLine={false} tickLine={false} /><YAxis yAxisId="r" allowDecimals={false} orientation="right" tick={{ fontSize: 11, fill: '#71717f' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} /><Legend wrapperStyle={{ fontSize: 11 }} />
                <Area yAxisId="l" dataKey="signups" name="Signups" stroke="#1f7a72" fill="#d7f2ee" />
                <RBar yAxisId="r" dataKey="flagged" name="Alerts" fill="#f43f5e" radius={[3, 3, 0, 0]} barSize={10} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>
      <Segmented options={['Open', 'Closed', 'All']} value={filter} onChange={setFilter} />
      {error ? <EmptyState title="Couldn’t load alerts" body={error.message} /> : isLoading ? <Loading /> : (
        <div className="space-y-3">
          {items.map((r) => (
            <Card key={r.id} data-testid="risk-item" className={cx('flex flex-col gap-4 p-5 md:flex-row md:items-center', r.status !== 'Open' && 'opacity-70')}>
              <div className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-lg font-semibold', r.score >= 70 ? 'bg-rose-50 text-rose-700' : r.score >= 45 ? 'bg-amber-50 text-amber-700' : 'bg-ink-100 text-ink-600')}>{r.score}</div>
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold">{r.subject}</p><Badge tone="ai">{r.type}</Badge><StatusBadge status={r.status} /></div>
                <p className="text-xs text-ink-500">Detected {r.detected} · {{ 'anomaly-scan': 'anomaly model', 'job-risk': 'job fraud check', 'company-risk': 'company risk check', 'resume-integrity': 'resume check', report: 'user report' }[r.source]}</p>
                <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-700">{r.signals.map((s) => <li key={s}>· {s}</li>)}</ul>
                {r.status !== 'Open' && <p className="mt-1 text-xs text-ink-500">{r.resolution === 'restricted' ? 'Restricted' : r.resolution === 'false-positive' ? 'False positive' : 'Resolved'}{r.decidedBy && ` by ${r.decidedBy}`}{r.note && ` · “${r.note}”`}</p>}
              </div>
              {r.status === 'Open' && (
                <div className="flex flex-wrap gap-2">
                  {r.kind === 'company' && r.subjectId && <Link to="/admin/moderation"><Button size="sm" variant="ghost">See jobs</Button></Link>}
                  {r.subjectId && <Button size="sm" variant="danger" icon={ShieldAlert} onClick={() => setModal({ title: r.kind === 'company' ? 'Suspend this company' : 'Suspend this account', subtitle: `${r.subject} · ${r.type}`, label: 'Reason (sent to them)', confirm: 'Restrict', danger: true, run: (n) => act(() => api.trust.decideFlag(r.id, 'restrict', n), 'Restricted · audit entry created', keys) })}>Restrict</Button>}
                  <Button size="sm" onClick={() => act(() => api.trust.decideFlag(r.id, 'false-positive'), 'Marked as false positive · kept as model feedback', keys)}>False positive</Button>
                  <Button size="sm" variant="ghost" onClick={() => act(() => api.trust.decideFlag(r.id, 'resolve'), 'Alert resolved', keys)}>Resolve</Button>
                </div>
              )}
            </Card>
          ))}
          {!items.length && <Card className="p-8 text-center text-sm text-ink-500">No alerts here.</Card>}
        </div>
      )}
      <NoteModal action={modal} onClose={() => setModal(null)} />
    </div>
  );
}

// ---------------- support tickets ----------------

const PRIORITY_TONE = { Urgent: 'bad', High: 'warn', Medium: 'info', Low: 'default' };

export function LiveTicketsPage() {
  const act = useAct();
  const { toast } = useApp();
  const [cat, setCat] = useState('All');
  const [sel, setSel] = useState(null);
  const [reply, setReply] = useState('');
  const [drafting, setDrafting] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ['trust', 'tickets'], queryFn: () => api.trust.tickets() });
  const keys = [['trust', 'tickets']];
  const tickets = data?.items || [];
  const order = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
  const list = tickets.filter((x) => cat === 'All' || x.category === cat).sort((a, b) => (a.status === 'Resolved') - (b.status === 'Resolved') || order[a.priority] - order[b.priority] || new Date(b.createdAt) - new Date(a.createdAt));
  const t = tickets.find((x) => x.id === sel) || list[0];
  const cats = ['All', ...new Set(tickets.map((x) => x.category))];
  const update = (patch, msg) => act(() => api.trust.updateTicket(t.id, patch), msg, keys);
  const draft = async () => {
    if (t.draft && t.category === t.aiCategory) { setReply(t.draft); return; }
    setDrafting(true);
    try { setReply((await api.trust.draftReply(t.id)).reply); } catch (e) { toast(e.message, 'bad'); } finally { setDrafting(false); }
  };
  const send = async (status) => { if (await act(() => api.trust.reply(t.id, reply.trim(), status), status === 'Resolved' ? 'Reply sent · ticket resolved' : 'Reply sent', keys)) setReply(''); };
  if (error) return <EmptyState title="Couldn’t load tickets" body={error.message} />;
  if (isLoading) return <Loading />;
  return (
    <div className="space-y-5">
      <PageHeader title="Support tickets" subtitle="AI sorts and prioritizes every ticket on arrival and drafts a reply. Agents review and edit before sending; category corrections are kept as feedback." />
      <div className="flex flex-wrap gap-2">{cats.map((c) => <button key={c} onClick={() => setCat(c)} className={cx('rounded-full px-3 py-1 text-xs font-medium ring-1', cat === c ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-ink-600 ring-ink-200')}>{c}</button>)}</div>
      {!t ? <Card className="p-8 text-center text-sm text-ink-500">No tickets.</Card> : (
        <div className="grid gap-5 lg:grid-cols-5">
          <Card className="max-h-[75vh] divide-y divide-ink-100 overflow-y-auto lg:col-span-2">
            {list.map((x) => (
              <button key={x.id} onClick={() => { setSel(x.id); setReply(''); }} className={cx('w-full px-4 py-3 text-left', t.id === x.id ? 'bg-brand-50' : 'hover:bg-ink-50')}>
                <div className="flex items-center justify-between gap-2"><span className="text-xs text-ink-500">{x.id} · {x.created?.slice(5)}</span><Badge tone={PRIORITY_TONE[x.priority]}>{x.priority}</Badge></div>
                <p className="mt-1 truncate text-sm font-medium">{x.subject}</p>
                <div className="mt-1 flex items-center gap-2 text-xs"><span className="text-ai-700">{x.category}</span><span className="text-ink-400">· {x.from} ({x.role})</span>{x.status === 'Resolved' && <Badge tone="good">Resolved</Badge>}</div>
              </button>
            ))}
          </Card>
          <div className="space-y-4 lg:col-span-3">
            <Card className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-ink-500">{t.id} · {t.created}</p><p className="text-base font-semibold">{t.subject}</p><p className="text-sm text-ink-500">{t.from} · {t.role}{t.email && ` · ${t.email}`}</p></div><StatusBadge status={t.status} /></div>
              <p className="mt-4 whitespace-pre-line rounded-lg bg-ink-50 p-4 text-sm text-ink-800">{t.body}</p>
              {t.messages.length > 0 && <div className="mt-3 space-y-2">{t.messages.map((m, i) => <div key={i} className={cx('rounded-lg p-3 text-sm', m.role === 'agent' ? 'bg-brand-50 ring-1 ring-brand-100' : 'bg-white ring-1 ring-ink-100')}><p className="text-xs font-medium text-ink-600">{m.from}{m.role === 'agent' ? ' (support)' : ''} · {when(m.at)}</p><p className="mt-1 whitespace-pre-line">{m.text}</p></div>)}</div>}
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Field label="Status"><Select value={t.status} onChange={(v) => update({ status: v }, `Ticket ${v.toLowerCase()}`)} options={['Open', 'In progress', 'Resolved']} /></Field>
                <Field label="Assignee"><Select value={t.assigneeId || ''} onChange={(v) => update({ assigneeId: v || null }, v ? 'Ticket assigned' : 'Ticket unassigned')} options={[{ value: '', label: 'Unassigned' }, ...(data.agents || []).map((a) => ({ value: a.id, label: a.name }))]} /></Field>
                <Field label="Category (correct the AI)"><Select value={t.category} onChange={(v) => update({ category: v }, 'Category corrected · kept as feedback for triage', 'ai')} options={[...new Set([t.category, ...(data.categories || [])])]} /></Field>
              </div>
            </Card>
            <AIPanel title="AI triage" subtitle={t.aiCategory ? `${t.method === 'llm' ? 'Language model' : 'Keyword model'} · confidence ${Math.round((t.confidence || 0) * 100)}%` : 'Not triaged (AI service was offline)'}>
              <div className="grid gap-3 text-sm sm:grid-cols-3">
                <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100"><p className="text-xs text-ink-500">AI category</p><p className="font-medium">{t.aiCategory || '—'}</p>{t.correction && <p className="text-[11px] text-ink-500">Corrected to {t.correction.to} by {t.correction.byName}</p>}</div>
                <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100"><p className="text-xs text-ink-500">Priority</p><p className="font-medium">{t.priority}</p><p className="text-[11px] text-ink-500">{t.priority === 'Urgent' ? 'Possible fraud affecting users' : t.priority === 'High' ? 'Money, access or blocked work' : 'Standard'}</p></div>
                <div className="rounded-lg bg-white p-3 ring-1 ring-ink-100"><p className="text-xs text-ink-500">Sentiment</p><p className="font-medium">{t.sentiment || '—'}</p></div>
              </div>
              {t.similar.length > 0 && <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-600"><Link2 className="h-3.5 w-3.5" />Similar resolved tickets: {t.similar.join(', ')}</p>}
              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between"><p className="text-xs font-semibold">Reply</p><Button size="sm" variant="aiSoft" icon={Wand2} disabled={drafting} onClick={draft}>{drafting ? 'Drafting…' : 'Draft reply'}</Button></div>
                <textarea aria-label="Reply" rows={5} className="input" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply, or let AI draft one for the ticket’s category. Check it before sending." />
                <div className="mt-2 flex justify-end gap-2"><Button disabled={reply.trim().length < 2} onClick={() => send('Resolved')}>Send & resolve</Button><Button variant="primary" icon={Send} disabled={reply.trim().length < 2} onClick={() => send('In progress')}>Send reply</Button></div>
              </div>
            </AIPanel>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- complaints ----------------

export function LiveComplaintsPage() {
  const act = useAct();
  const [open, setOpen] = useState(null);
  const [note, setNote] = useState('');
  const { data, isLoading, error } = useQuery({ queryKey: ['trust', 'complaints'], queryFn: () => api.trust.complaints() });
  const set = async (status) => { if (await act(() => api.trust.updateComplaint(open.id, status, note.trim() || undefined), `Marked as ${status.toLowerCase()}`, [['trust', 'complaints']])) { setOpen(null); setNote(''); } };
  const link = (c) => (c.targetType === 'job' ? '/admin/moderation' : c.targetType === 'company' ? '/admin/companies' : '/admin/users');
  return (
    <div className="space-y-5">
      <PageHeader title="Complaints" subtitle="Reports from students and recruiters about jobs, companies and people. Reports about money or harassment also raise a risk alert." />
      {error ? <EmptyState title="Couldn’t load complaints" body={error.message} /> : isLoading ? <Loading /> : (
        <Card>
          <Table head={<><Th>ID</Th><Th>Against</Th><Th>Reported by</Th><Th>Type</Th><Th>Date</Th><Th>Status</Th><Th /></>}>
            {data.items.map((c) => <tr key={c.id} className="hover:bg-ink-50/50"><Td className="font-mono text-xs">{c.id}</Td><Td className="font-medium">{c.against}<span className="ml-1 text-xs font-normal text-ink-500">({c.targetType})</span></Td><Td>{c.by}</Td><Td>{c.type}</Td><Td className="text-ink-600">{fmtDate(c.date)}</Td><Td><StatusBadge status={c.status} /></Td><Td><Button size="sm" onClick={() => { setOpen(c); setNote(c.note || ''); }}>Review</Button></Td></tr>)}
          </Table>
        </Card>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={`${open?.id} · ${open?.type}`} subtitle={`Against ${open?.against} · reported by ${open?.by}`}
        footer={<><Button onClick={() => set('Investigating')}>Investigating</Button><Button onClick={() => set('Dismissed')} disabled={note.trim().length < 3}>Dismiss</Button><Button variant="danger" onClick={() => set('Action taken')} disabled={note.trim().length < 3}>Action taken</Button><Button variant="primary" onClick={() => set('Resolved')} disabled={note.trim().length < 3}>Resolve</Button></>}>
        <p className="whitespace-pre-line text-sm text-ink-700">{open?.detail || 'No details given.'}</p>
        {open && <Link to={link(open)} className="mt-2 inline-block text-xs font-medium text-brand-700 hover:underline">Open {open.targetType === 'user' ? 'users' : open.targetType === 'job' ? 'job moderation' : 'companies'} →</Link>}
        {open?.decidedBy && <p className="mt-2 text-xs text-ink-500">Last updated by {open.decidedBy} · {when(open.decidedAt)}</p>}
        <div className="mt-3"><Field label="Resolution note" hint="Required to close. The reporter sees a short summary."><textarea aria-label="Resolution note" rows={3} className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field></div>
      </Modal>
    </div>
  );
}
