import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { evaluate } from '../../lib/aiText';
import { EyeOff } from 'lucide-react';
import { api, isLive } from '../../api';
import { useAuth } from '../../auth/AuthProvider';
import { CheckCircle2, AlertTriangle, Quote } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Modal, Button, Field, Select, Badge } from '../../components/ui';
import { REJECTION_REASONS, STAGES } from '../../data/activity';
import { cx } from '../../lib/format';

// Rejection always requires a reason code (blueprint: human decision + audit trail).
export function RejectModal({ target, onClose }) {
  const { moveApplication, toast } = useApp();
  const [reason, setReason] = useState(REJECTION_REASONS[0]);
  const [notify, setNotify] = useState(true);
  if (!target) return null;
  return (
    <Modal open onClose={onClose} size="sm" title={`Reject ${target.length > 1 ? `${target.length} candidates` : target[0].cand.name}?`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" onClick={async () => {
        onClose();
        const done = (await Promise.allSettled(target.map((x) => moveApplication(x.app.id, 'Rejected', reason)))).filter((r) => r.status === 'fulfilled').length;
        if (done) toast(`${done} candidate${done > 1 ? 's' : ''} rejected · reason logged`);
      }}>Reject</Button></>}>
      <div className="space-y-4">
        <Field label="Reason (required, logged for audit and fairness reporting)"><Select value={reason} onChange={setReason} options={REJECTION_REASONS} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="accent-brand-600" />Send the “Not selected” email template</label>
        {target.some((x) => x.ev.match.tier === 'Strong') && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">One or more of these candidates is rated Strong by AI. That’s fine — your decision overrides the AI — and the override is recorded so the model can learn from it.</p>}
      </div>
    </Modal>
  );
}

export function StageSelect({ app, onReject, label = 'Stage' }) {
  const { moveApplication, toast } = useApp();
  return (
    <select aria-label={label} value={app.stage} onClick={(e) => e.stopPropagation()} onChange={(e) => {
      const v = e.target.value;
      if (v === 'Rejected') return onReject();
      moveApplication(app.id, v).then(() => toast(`Moved to ${v}`)).catch(() => {});
    }} className="rounded-md border border-ink-200 bg-white px-2 py-1 text-xs font-medium text-ink-700 focus:outline-none focus:ring-2 focus:ring-brand-100">
      {[...STAGES, 'Rejected'].map((s) => <option key={s}>{s}</option>)}
    </select>
  );
}

export function EvidenceList({ items, kind }) {
  return (
    <ul className="space-y-2.5">
      {items.map((s) => (
        <li key={s.text} className="flex gap-2.5">
          {kind === 'good' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />}
          <div><p className="text-sm text-ink-800">{s.text}</p><p className="mt-0.5 flex gap-1 text-xs text-ink-500"><Quote className="mt-0.5 h-3 w-3 shrink-0 text-ink-300" />{s.cite}</p></div>
        </li>
      ))}
    </ul>
  );
}

export function RecBadge({ rec }) {
  return <Badge tone={rec.tone === 'good' ? 'good' : rec.tone === 'warn' ? 'warn' : 'default'}>{rec.label}</Badge>;
}

export const blindName = (cand, blind) => (blind || cand?.blind ? (cand.blind ? cand.name : `Candidate ${cand.id.slice(-3).toUpperCase()}`) : cand.name);

// Blind review. Live: a per-recruiter setting stored on the server (falling back to the company default); the API then
// strips identity from every candidate it sends, so switching it reloads the data. Prototype: page-local only.
export function useBlind() {
  const auth = useAuth();
  const { reload, toast } = useApp();
  const [local, setLocal] = useState(false);
  const live = isLive('pipeline') && auth?.user?.role === 'recruiter';
  const blind = live ? !!auth.user.blind : local;
  const setBlind = async (v) => {
    if (!live) return setLocal(v);
    try {
      const r = await api.recruiting.setBlind(v);
      auth.patchUser({ blind: r.blind, recruiterPrefs: { blind: r.preference } });
      await reload();
      toast(r.blind ? 'Blind review on: names and contact details are hidden' : 'Blind review off');
    } catch (e) { toast(e.message || 'Couldn’t switch blind review', 'error'); }
  };
  return [blind, setBlind];
}

export function BlindButton({ label = 'Blind review' }) {
  const [blind, setBlind] = useBlind();
  return (
    <button type="button" aria-pressed={blind} onClick={() => setBlind(!blind)} className={cx('flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium', blind ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-ink-200 text-ink-600')}><EyeOff className="h-3.5 w-3.5" />{label}{blind ? ': on' : ''}</button>
  );
}
export const MiniBars = ({ match }) => (
  <div className="flex items-end gap-0.5" title={match.components.map((c) => `${c.label}: ${c.score}`).join('\n')}>
    {match.components.map((c) => <div key={c.key} className={cx('w-1.5 rounded-sm', c.score >= 80 ? 'bg-emerald-400' : c.score >= 60 ? 'bg-amber-400' : 'bg-ink-300')} style={{ height: `${Math.max(4, c.score / 5)}px` }} />)}
  </div>
);

// Turns the server's cited evaluation into what the pages render: each point shows the evidence it cites.
export function fromServerEvaluation(e) {
  const E = new Map((e.evidence || []).map((x) => [x.id, x]));
  const cite = (c) => c.cites.map((id) => E.get(id)).filter(Boolean).map((x) => (x.kind === 'fact' ? x.text : `${x.where}: “${x.text}”`)).join(' · ');
  return {
    summary: (e.summary || []).map((c) => c.text).join(' '),
    strengths: (e.strengths || []).map((c) => ({ text: c.text, cite: cite(c), cites: c.cites })),
    weaknesses: (e.gaps || []).map((c) => ({ text: c.text, cite: cite(c), cites: c.cites })),
    recommendation: e.recommendation, evidence: e.evidence || [], removed: e.removed || 0, meta: e.meta, server: true,
  };
}

// The evaluation for one application: the server's cited one when live (cached on the server), with the match from
// the store; otherwise (prototype, or AI service down) the in-browser version of the same template.
export function useEvaluation(app, cand, job) {
  const live = isLive('pipeline');
  const local = cand && job ? evaluate(cand, job) : null;
  const q = useQuery({ queryKey: ['evaluation', app?.id, cand?.profileVersion, job?.version], queryFn: () => api.applications.evaluation(app.id), enabled: live && !!app, retry: false, staleTime: 60_000 });
  if (!local) return { ev: null, loading: false };
  if (live && q.data?.evaluation) return { ev: { ...fromServerEvaluation(q.data.evaluation), match: local.match }, loading: false };
  return { ev: local, loading: live && q.isLoading, unavailable: live && (q.data?.unavailable || q.isError) };
}
