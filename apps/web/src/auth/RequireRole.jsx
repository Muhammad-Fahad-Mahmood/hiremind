import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, homeFor } from './AuthProvider';

export function FullPageSpinner({ label = 'Loading…' }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50">
      <div className="text-center"><div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-brand-200 border-t-brand-700" /><p className="mt-3 text-sm text-ink-600">{label}</p></div>
    </div>
  );
}

// Guards a panel. Signed-out users go to sign-in (and come back after); users of another role go to their own panel.
export default function RequireRole({ role, children }) {
  const { status, user } = useAuth();
  const loc = useLocation();
  if (status === 'demo') return children;
  if (status === 'loading') return <FullPageSpinner label="Restoring your session…" />;
  if (status === 'anon') return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (user.role !== role) return <Navigate to={homeFor(user)} replace />;
  return children;
}
