// Sign-in screen. Phase 1: layout only — real authentication arrives in Phase 2.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { Button, Field, Segmented } from '../components/ui';
import BackendStatus from '../components/BackendStatus';

const DEMO = { Student: { email: 'ayesha.khan@mail.example.com', to: '/student' }, Recruiter: { email: 'bilal.ahmed@nexora.example.com', to: '/recruiter' }, Admin: { email: 'sana.mirza@hiremind.example.com', to: '/admin' } };

export default function Login() {
  const [role, setRole] = useState('Student');
  const nav = useNavigate();
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 px-4">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white"><Sparkles className="h-4 w-4" /></div><span className="text-lg font-semibold">HireMind<span className="text-brand-600"> AI</span></span></Link>
        <div className="card p-6">
          <h1 className="text-lg font-semibold">Sign in</h1>
          <p className="mt-1 text-xs text-ink-500">Demo accounts until Phase 2 adds real authentication.</p>
          <div className="mt-4"><Segmented options={Object.keys(DEMO)} value={role} onChange={setRole} /></div>
          <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); nav(DEMO[role].to); }}>
            <Field label="Email"><input className="input" type="email" value={DEMO[role].email} readOnly /></Field>
            <Field label="Password"><input className="input" type="password" defaultValue="demo-password" /></Field>
            <Button variant="primary" className="w-full" type="submit">Sign in as {role}</Button>
          </form>
          <p className="mt-4 text-center text-xs text-ink-500">No account? Registration opens in Phase 2.</p>
        </div>
        <div className="mt-4 flex justify-center"><BackendStatus /></div>
      </div>
    </div>
  );
}
