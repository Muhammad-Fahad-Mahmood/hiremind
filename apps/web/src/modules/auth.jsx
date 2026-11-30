// Sign-in, registration, email verification, password reset and invitation pages.
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Sparkles, CheckCircle2, XCircle, MailCheck, Eye, EyeOff } from 'lucide-react';
import { useAuth, homeFor } from '../auth/AuthProvider';
import { FullPageSpinner } from '../auth/RequireRole';
import { api } from '../api';
import { Button, Field, Segmented } from '../components/ui';
import BackendStatus from '../components/BackendStatus';

const SHOW_DEMO = (import.meta.env.VITE_SHOW_DEMO_ACCOUNTS ?? 'true') !== 'false';
const DEMO_PASSWORD = 'Demo@12345';
const DEMO = [
  { role: 'Student', email: 'ayesha.khan@mail.example.com', who: 'Ayesha Khan' },
  { role: 'Recruiter', email: 'bilal.ahmed@nexora.example.com', who: 'Bilal Ahmed · Nexora (owner)' },
  { role: 'Admin', email: 'sana.mirza@hiremind.example.com', who: 'Sana Mirza' },
];

function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 px-4 py-10">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white"><Sparkles className="h-4 w-4" /></div><span className="text-lg font-semibold">HireMind<span className="text-brand-600"> AI</span></span></Link>
        <div className="card p-6">
          <h1 className="text-lg font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
        {footer && <div className="mt-4 text-center text-sm text-ink-600">{footer}</div>}
        <div className="mt-4 flex justify-center"><BackendStatus /></div>
      </div>
    </div>
  );
}

const ErrorNote = ({ error }) => (error ? <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{error}</p> : null);

function PasswordInput({ value, onChange, autoComplete = 'current-password', id = 'password' }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} className="input pr-10" type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required />
      <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} className="absolute right-2 top-2 text-ink-400 hover:text-ink-700">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
    </div>
  );
}

const passwordProblem = (p) => (p.length < 10 ? 'Use at least 10 characters.' : !/[A-Za-z]/.test(p) || !/\d/.test(p) ? 'Include at least one letter and one number.' : null);

const safeNext = (n) => (n && n.startsWith('/') && !n.startsWith('//') ? n : null);

export function Login() {
  const auth = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (auth.status === 'loading') return <FullPageSpinner />;
  if (auth.status === 'authed') return <Navigate to={safeNext(params.get('next')) || homeFor(auth.user)} replace />;

  if (auth.status === 'demo') {
    return (
      <AuthLayout title="Sign in" subtitle="Prototype mode: authentication is off (VITE_LIVE_MODULES=none).">
        <div className="space-y-2">{DEMO.map((d) => <Button key={d.role} className="w-full" onClick={() => nav(`/${d.role.toLowerCase()}`)}>Continue as {d.role}</Button>)}</div>
      </AuthLayout>
    );
  }

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const user = await auth.login(email, password);
      nav(safeNext(params.get('next')) || homeFor(user), { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <AuthLayout title="Sign in" subtitle="Welcome back to HireMind." footer={<>New here? <Link to="/register" className="font-medium text-brand-700">Create an account</Link></>}>
      <form className="space-y-4" onSubmit={submit}>
        <ErrorNote error={error} />
        <Field label="Email"><input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></Field>
        <div>
          <div className="flex items-center justify-between"><label htmlFor="password" className="label">Password</label><Link to="/forgot-password" className="mb-1 text-xs text-brand-700">Forgot password?</Link></div>
          <PasswordInput value={password} onChange={setPassword} />
        </div>
        <Button variant="primary" className="w-full" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      {SHOW_DEMO && (
        <div className="mt-5 border-t border-ink-100 pt-4">
          <p className="text-xs font-medium text-ink-500">Demo accounts (password {DEMO_PASSWORD})</p>
          <div className="mt-2 space-y-1.5">{DEMO.map((d) => (
            <button key={d.role} type="button" onClick={() => { setEmail(d.email); setPassword(DEMO_PASSWORD); }} className="flex w-full items-center justify-between rounded-lg border border-ink-200 px-3 py-2 text-left text-xs hover:bg-ink-50">
              <span><span className="font-medium text-ink-800">{d.role}</span> · {d.who}</span><span className="text-brand-700">Use</span>
            </button>
          ))}</div>
        </div>
      )}
    </AuthLayout>
  );
}

export function Register() {
  const auth = useAuth();
  const nav = useNavigate();
  const [role, setRole] = useState('Student');
  const [f, setF] = useState({ name: '', email: '', password: '', companyName: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  if (auth.status === 'authed') return <Navigate to={homeFor(auth.user)} replace />;
  const submit = async (e) => {
    e.preventDefault(); setError(null);
    const p = passwordProblem(f.password); if (p) return setError(p);
    setBusy(true);
    try {
      const user = await auth.register({ name: f.name, email: f.email, password: f.password, role: role.toLowerCase(), ...(role === 'Recruiter' ? { companyName: f.companyName } : {}) });
      nav(homeFor(user), { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <AuthLayout title="Create your account" subtitle="Free for students. Recruiters start a company workspace." footer={<>Already have an account? <Link to="/login" className="font-medium text-brand-700">Sign in</Link></>}>
      <div className="mb-4"><Segmented options={['Student', 'Recruiter']} value={role} onChange={setRole} /></div>
      <form className="space-y-4" onSubmit={submit}>
        <ErrorNote error={error} />
        <Field label="Full name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" required minLength={2} /></Field>
        <Field label={role === 'Recruiter' ? 'Work email' : 'Email'}><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" required /></Field>
        {role === 'Recruiter' && <Field label="Company name" hint="Your company must be verified before jobs go live."><input className="input" value={f.companyName} onChange={(e) => setF({ ...f, companyName: e.target.value })} required minLength={2} /></Field>}
        <Field label="Password" hint="At least 10 characters, with a letter and a number."><PasswordInput id="new-password" value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" /></Field>
        <p className="text-xs text-ink-500">By creating an account you agree that HireMind processes your resume with AI to score and match it. You can export or delete your data at any time.</p>
        <Button variant="primary" className="w-full" type="submit" disabled={busy}>{busy ? 'Creating account…' : `Create ${role.toLowerCase()} account`}</Button>
      </form>
    </AuthLayout>
  );
}

export function VerifyEmail() {
  const [params] = useSearchParams();
  const auth = useAuth();
  const [state, setState] = useState({ status: 'working' });
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return; once.current = true;
    api.auth.verifyEmail(params.get('token') || '').then(() => { setState({ status: 'ok' }); if (auth.status === 'authed') auth.refresh(); })
      .catch((e) => setState({ status: 'error', message: e.message }));
  }, [params, auth]);
  return (
    <AuthLayout title="Email verification">
      {state.status === 'working' && <p className="text-sm text-ink-600">Checking your link…</p>}
      {state.status === 'ok' && <div className="text-center"><CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" /><p className="mt-3 font-medium">Your email is verified.</p><Link to={auth.user ? homeFor(auth.user) : '/login'}><Button variant="primary" className="mt-4">{auth.user ? 'Continue' : 'Sign in'}</Button></Link></div>}
      {state.status === 'error' && <div className="text-center"><XCircle className="mx-auto h-10 w-10 text-rose-500" /><p className="mt-3 text-sm text-ink-700">{state.message}</p><p className="mt-1 text-xs text-ink-500">Sign in and use “Resend email” on the banner to get a new link.</p></div>}
    </AuthLayout>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);
  return (
    <AuthLayout title="Reset your password" subtitle="We’ll email you a link to choose a new password." footer={<Link to="/login" className="font-medium text-brand-700">Back to sign in</Link>}>
      {sent ? <div className="text-center"><MailCheck className="mx-auto h-10 w-10 text-brand-600" /><p className="mt-3 text-sm text-ink-700">If an account exists for <b>{email}</b>, a reset link is on its way. It expires in 1 hour.</p></div> : (
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setError(null); try { await api.auth.forgotPassword(email); setSent(true); } catch (err) { setError(err.message); } }}>
          <ErrorNote error={error} />
          <Field label="Email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          <Button variant="primary" className="w-full" type="submit">Send reset link</Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);
  return (
    <AuthLayout title="Choose a new password" footer={<Link to="/login" className="font-medium text-brand-700">Back to sign in</Link>}>
      {done ? <div className="text-center"><CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" /><p className="mt-3 text-sm">Password changed. You’ve been signed out everywhere.</p><Link to="/login"><Button variant="primary" className="mt-4">Sign in</Button></Link></div> : (
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault(); setError(null);
          if (p1 !== p2) return setError('The passwords don’t match.');
          const prob = passwordProblem(p1); if (prob) return setError(prob);
          try { await api.auth.resetPassword(params.get('token') || '', p1); setDone(true); } catch (err) { setError(err.message); }
        }}>
          <ErrorNote error={error} />
          <Field label="New password" hint="At least 10 characters, with a letter and a number."><PasswordInput id="new-password" value={p1} onChange={setP1} autoComplete="new-password" /></Field>
          <Field label="Repeat new password"><PasswordInput id="repeat-password" value={p2} onChange={setP2} autoComplete="new-password" /></Field>
          <Button variant="primary" className="w-full" type="submit">Set new password</Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function AcceptInvite() {
  const [params] = useSearchParams();
  const auth = useAuth();
  const nav = useNavigate();
  const token = params.get('token') || '';
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState(null);
  const [f, setF] = useState({ name: '', password: '' });
  useEffect(() => { api.companies.invitation(token).then(setInvite).catch((e) => setError(e.message)); }, [token]);
  if (auth.status === 'authed') return <AuthLayout title="Accept invitation"><p className="text-sm text-ink-600">You’re signed in as {auth.user.email}. Sign out first, then open the invitation link again.</p><Button className="mt-4" onClick={() => auth.logout()}>Sign out</Button></AuthLayout>;
  return (
    <AuthLayout title={invite ? `Join ${invite.company}` : 'Accept invitation'} subtitle={invite ? `${invite.invitedBy} invited you as ${invite.companyRole}.` : undefined}>
      {!invite && !error && <p className="text-sm text-ink-600">Loading invitation…</p>}
      {!invite && error && <ErrorNote error={error} />}
      {invite && (
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault(); setError(null);
          const prob = passwordProblem(f.password); if (prob) return setError(prob);
          try { const user = await auth.register({ name: f.name, email: invite.email, password: f.password, role: 'recruiter', inviteToken: token }); nav(homeFor(user), { replace: true }); } catch (err) { setError(err.message); }
        }}>
          <ErrorNote error={error} />
          <Field label="Email"><input className="input bg-ink-50" value={invite.email} readOnly /></Field>
          <Field label="Full name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></Field>
          <Field label="Password" hint="At least 10 characters, with a letter and a number."><PasswordInput id="new-password" value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" /></Field>
          <Button variant="primary" className="w-full" type="submit">Join team</Button>
        </form>
      )}
    </AuthLayout>
  );
}
