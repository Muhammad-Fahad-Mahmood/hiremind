import { useState } from 'react';
import { useApp } from '../../store/AppStore';
import { Card, Button, Tabs, Field, Toggle, PageHeader, Modal } from '../../components/ui';

export default function Settings() {
  const { me, toast } = useApp();
  const [tab, setTab] = useState('account');
  const [n, setN] = useState({ status: true, interviews: true, recs: true, digest: true, marketing: false });
  const [pr, setPr] = useState({ pool: true, visible: true, aiConsent: true, demo: false });
  const [del, setDel] = useState(false);
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" />
      <Tabs value={tab} onChange={setTab} tabs={['account', 'notifications', 'privacy', 'security'].map((k) => ({ key: k, label: k[0].toUpperCase() + k.slice(1) }))} />
      <Card className="mt-4 p-5">
        {tab === 'account' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email"><input className="input" defaultValue={me.email} /></Field>
            <Field label="Phone"><input className="input" defaultValue={me.phone} /></Field>
            <Field label="Language"><select className="input"><option>English</option><option>Urdu</option></select></Field>
            <Field label="Time zone"><select className="input"><option>Asia/Karachi (UTC+5)</option></select></Field>
            <div className="sm:col-span-2"><Button variant="primary" onClick={() => toast('Account settings saved')}>Save</Button></div>
          </div>
        )}
        {tab === 'notifications' && (
          <div className="divide-y divide-ink-100">
            <Toggle label="Application status updates" checked={n.status} onChange={(v) => setN({ ...n, status: v })} />
            <Toggle label="Interview invitations & reminders" checked={n.interviews} onChange={(v) => setN({ ...n, interviews: v })} />
            <Toggle label="New AI job recommendations" desc="When a new job matches you at 70% or more" checked={n.recs} onChange={(v) => setN({ ...n, recs: v })} />
            <Toggle label="Weekly career digest (email)" checked={n.digest} onChange={(v) => setN({ ...n, digest: v })} />
            <Toggle label="Product news" checked={n.marketing} onChange={(v) => setN({ ...n, marketing: v })} />
          </div>
        )}
        {tab === 'privacy' && (
          <div>
            <div className="divide-y divide-ink-100">
              <Toggle label="Join the talent pool" desc="Verified recruiters can find you for jobs you didn’t apply to." checked={pr.pool} onChange={(v) => setPr({ ...pr, pool: v })} />
              <Toggle label="Profile visible to recruiters you applied to" checked={pr.visible} onChange={(v) => setPr({ ...pr, visible: v })} />
              <Toggle label="AI processing of my resume" desc="Required for parsing, scoring and recommendations. Your data is not used to train external AI models." checked={pr.aiConsent} onChange={(v) => setPr({ ...pr, aiConsent: v })} />
              <Toggle label="Share optional diversity data for fairness monitoring" desc="Stored separately, never used in matching, only reported in aggregate." checked={pr.demo} onChange={(v) => setPr({ ...pr, demo: v })} />
            </div>
            <div className="mt-6 flex flex-wrap gap-2 border-t border-ink-100 pt-4">
              <Button onClick={() => toast('Export requested — you’ll get an email with your data (JSON + files)')}>Export my data</Button>
              <Button variant="danger" onClick={() => setDel(true)}>Delete account</Button>
            </div>
          </div>
        )}
        {tab === 'security' && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Current password"><input type="password" className="input" /></Field><Field label="New password"><input type="password" className="input" /></Field></div>
            <Button onClick={() => toast('Password updated')}>Update password</Button>
            <div className="border-t border-ink-100 pt-4"><Toggle label="Two-factor authentication" desc="Use an authenticator app at sign-in" checked={false} onChange={() => toast('2FA setup would open here')} /></div>
            <div className="rounded-lg bg-ink-50 p-3 text-xs text-ink-600">Active sessions: Chrome on Windows · Lahore (this device) · Safari on iPhone · Lahore, 2 days ago</div>
          </div>
        )}
      </Card>
      <Modal open={del} onClose={() => setDel(false)} size="sm" title="Delete your account?" footer={<><Button onClick={() => setDel(false)}>Cancel</Button><Button variant="danger" onClick={() => { setDel(false); toast('Deletion scheduled (prototype)'); }}>Delete permanently</Button></>}>
        <p className="text-sm text-ink-600">Your profile, resumes, embeddings and applications will be removed within 30 days. This can’t be undone.</p>
      </Modal>
    </div>
  );
}
