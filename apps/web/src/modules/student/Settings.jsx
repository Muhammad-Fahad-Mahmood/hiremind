import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../store/AppStore';
import { useAuth } from '../../auth/AuthProvider';
import { api } from '../../api';
import { Card, Button, Tabs, Field, Toggle, PageHeader, Modal } from '../../components/ui';

// Account, notification, privacy and security settings. Every change is saved to the API.
export default function Settings() {
  const { me, toast } = useApp();
  const auth = useAuth();
  const nav = useNavigate();
  const u = auth.user || {};
  const [tab, setTab] = useState('account');
  const [acct, setAcct] = useState({ name: u.name || me.name, phone: u.phone || me.phone || '' });
  const [n, setN] = useState(u.notificationPrefs || { status: true, interviews: true, recommendations: true, digest: true, marketing: false });
  const [pr, setPr] = useState({ talentPool: u.consent?.talentPool ?? true, aiProcessing: u.consent?.aiProcessing ?? true, demographics: u.consent?.demographics ?? false });
  const [pw, setPw] = useState({ current: '', next: '' });
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async (patch, message) => {
    setBusy(true);
    try { const r = await api.profiles.settings(patch); auth.patchUser(r.user); toast(message); } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  const setNotif = (k, v) => { const next = { ...n, [k]: v }; setN(next); save({ notificationPrefs: next }, 'Notification preferences saved'); };
  const qcl = useQueryClient();
  const setConsent = async (k, v) => { const next = { ...pr, [k]: v }; setPr(next); await save({ consent: { [k]: v } }, 'Privacy setting saved'); if (k === 'demographics') qcl.invalidateQueries({ queryKey: ['demographics'] }); };

  const exportData = async () => {
    try {
      const blob = await api.profiles.exportData();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'hiremind-my-data.json'; a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) { toast(e.message, 'bad'); }
  };
  const changePassword = async () => {
    try { await api.auth.changePassword(pw.current, pw.next); setPw({ current: '', next: '' }); toast('Password updated'); } catch (e) { toast(e.message, 'bad'); }
  };
  const deleteAccount = async () => {
    try { await api.profiles.deleteAccount(); setDel(false); await auth.logout(); nav('/login'); } catch (e) { toast(e.message, 'bad'); }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" />
      <Tabs value={tab} onChange={setTab} tabs={['account', 'notifications', 'privacy', 'security'].map((k) => ({ key: k, label: k[0].toUpperCase() + k.slice(1) }))} />
      <Card className="mt-4 p-5">
        {tab === 'account' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name"><input className="input" value={acct.name} onChange={(e) => setAcct({ ...acct, name: e.target.value })} /></Field>
            <Field label="Email" hint={u.emailVerified === false ? 'Not verified yet' : 'Verified'}><input className="input bg-ink-50" value={u.email || me.email} readOnly /></Field>
            <Field label="Phone"><input className="input" value={acct.phone} onChange={(e) => setAcct({ ...acct, phone: e.target.value })} /></Field>
            <Field label="Time zone"><select className="input"><option>Asia/Karachi (UTC+5)</option></select></Field>
            <div className="sm:col-span-2"><Button variant="primary" disabled={busy || acct.name.trim().length < 2} onClick={() => save({ name: acct.name.trim(), phone: acct.phone.trim() }, 'Account settings saved')}>Save</Button></div>
          </div>
        )}
        {tab === 'notifications' && (
          <div className="divide-y divide-ink-100">
            <Toggle label="Application status updates" checked={n.status} onChange={(v) => setNotif('status', v)} />
            <Toggle label="Interview invitations & reminders" checked={n.interviews} onChange={(v) => setNotif('interviews', v)} />
            <Toggle label="New AI job recommendations" desc="When a new job matches you at 70% or more" checked={n.recommendations} onChange={(v) => setNotif('recommendations', v)} />
            <Toggle label="Weekly career digest (email)" checked={n.digest} onChange={(v) => setNotif('digest', v)} />
            <Toggle label="Product news" checked={n.marketing} onChange={(v) => setNotif('marketing', v)} />
          </div>
        )}
        {tab === 'privacy' && (
          <div>
            <div className="divide-y divide-ink-100">
              <Toggle label="Join the talent pool" desc="Verified recruiters can find you for jobs you didn’t apply to." checked={pr.talentPool} onChange={(v) => setConsent('talentPool', v)} />
              <Toggle label="AI processing of my resume" desc="Required for parsing, scoring and recommendations. Your data is not used to train external AI models." checked={pr.aiProcessing} onChange={(v) => setConsent('aiProcessing', v)} />
              <Toggle label="Share optional diversity data for fairness monitoring" desc="Stored separately, never used in matching, only reported in aggregate." checked={pr.demographics} onChange={(v) => setConsent('demographics', v)} />
            </div>
            {pr.demographics && <DiversityData />}
            <div className="mt-6 flex flex-wrap gap-2 border-t border-ink-100 pt-4">
              <Button onClick={exportData}>Export my data</Button>
              <Button variant="danger" onClick={() => setDel(true)}>Delete account</Button>
            </div>
          </div>
        )}
        {tab === 'security' && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Current password"><input type="password" className="input" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></Field>
              <Field label="New password" hint="At least 10 characters, with a letter and a number."><input type="password" className="input" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></Field>
            </div>
            <Button disabled={!pw.current || pw.next.length < 10} onClick={changePassword}>Update password</Button>
            <div className="border-t border-ink-100 pt-4">
              <p className="text-sm font-medium">Sessions</p>
              <p className="mt-1 text-xs text-ink-500">Signed in on this device. Use this if you signed in on a shared computer.</p>
              <Button className="mt-3" onClick={async () => { await auth.logoutAll(); nav('/login'); }}>Sign out of all devices</Button>
            </div>
          </div>
        )}
      </Card>
      <Modal open={del} onClose={() => setDel(false)} size="sm" title="Delete your account?" footer={<><Button onClick={() => setDel(false)}>Cancel</Button><Button variant="danger" onClick={deleteAccount}>Delete permanently</Button></>}>
        <p className="text-sm text-ink-600">You’ll be signed out now. Your profile, resumes and applications are deleted within 30 days. This can’t be undone.</p>
      </Modal>
    </div>
  );
}

// Optional diversity data (A5). Saved apart from the profile; recruiters never see it, only aggregate fairness reports
// with groups of 5 or more. Turning the consent toggle off deletes it.
const DIVERSITY = [
  { key: 'gender', label: 'Gender', options: ['Woman', 'Man', 'Non-binary', 'Prefer not to say'] },
  { key: 'disability', label: 'Do you have a disability?', options: ['Yes', 'No', 'Prefer not to say'] },
  { key: 'firstGeneration', label: 'First in your family to attend university?', options: ['Yes', 'No', 'Prefer not to say'] },
];
function DiversityData() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['demographics'], queryFn: () => api.profiles.demographics() });
  const d = q.data?.demographics;
  const set = async (k, v) => {
    try { const r = await api.profiles.saveDemographics({ [k]: v }); qc.setQueryData(['demographics'], r); toast('Saved'); } catch (e) { toast(e.message, 'bad'); }
  };
  if (q.isLoading) return <p className="mt-4 text-sm text-ink-500">Loading…</p>;
  if (!d) return null;
  return (
    <div className="mt-4 rounded-lg border border-ink-200 p-4" data-testid="diversity-data">
      <p className="text-sm font-medium">Your diversity data</p>
      <p className="mt-0.5 text-xs text-ink-500">Every answer is optional. “Prefer not to say” counts as not disclosed.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {DIVERSITY.map((f) => (
          <Field key={f.key} label={f.label}>
            <select aria-label={f.label} className="input" value={d[f.key]} onChange={(e) => set(f.key, e.target.value)}>{f.options.map((o) => <option key={o}>{o}</option>)}</select>
          </Field>
        ))}
      </div>
    </div>
  );
}
