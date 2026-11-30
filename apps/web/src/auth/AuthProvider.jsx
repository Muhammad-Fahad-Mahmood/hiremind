// Session state for the whole app. With the "auth" module live it restores the session from the refresh cookie,
// signs in/out against the API and exposes the current user and permissions. Without it (VITE_LIVE_MODULES=none)
// the app runs as the original prototype with demo users.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, isLive } from '../api';
import { onSessionExpired } from '../api/http';

const Ctx = createContext(null);
const DEMO_USERS = {
  student: { id: 'demo-student', name: 'Ayesha Khan', role: 'student', emailVerified: true, legacyId: 'cand-001', permissions: ['profile.manage', 'job.apply'] },
  recruiter: { id: 'demo-recruiter', name: 'Bilal Ahmed', role: 'recruiter', companyRole: 'owner', title: 'Talent Acquisition Lead', emailVerified: true, permissions: ['company.view', 'company.manage', 'team.manage'] },
  admin: { id: 'demo-admin', name: 'Sana Mirza', role: 'admin', emailVerified: true, permissions: ['user.manage', 'audit.view'] },
};

export const homeFor = (user) => (user?.role === 'admin' ? '/admin' : user?.role === 'recruiter' ? '/recruiter' : '/student');

export function AuthProvider({ children }) {
  const live = isLive('auth');
  const [state, setState] = useState({ status: live ? 'loading' : 'demo', user: null, company: null });

  const loadMe = useCallback(async () => {
    const { user, company, impersonatedBy } = await api.auth.me();
    setState({ status: 'authed', user, company, impersonatedBy });
    return user;
  }, []);

  useEffect(() => {
    if (!live) return;
    onSessionExpired(() => setState({ status: 'anon', user: null, company: null }));
    api.auth.restore().then((s) => (s ? loadMe() : setState({ status: 'anon', user: null, company: null })))
      .catch(() => setState({ status: 'anon', user: null, company: null }));
  }, [live, loadMe]);

  const value = useMemo(() => ({
    ...state,
    live,
    can: (perm) => !!state.user?.permissions?.includes(perm),
    async login(email, password) { await api.auth.login(email, password); return loadMe(); },
    async register(body) { await api.auth.register(body); return loadMe(); },
    async logout() { if (live) await api.auth.logout(); setState({ status: live ? 'anon' : 'demo', user: null, company: null }); },
    async logoutAll() { await api.auth.logoutAll(); setState({ status: 'anon', user: null, company: null }); },
    refresh: loadMe,
    patchUser: (patch) => setState((s) => ({ ...s, user: { ...s.user, ...patch } })),
    demoUser: (role) => DEMO_USERS[role],
  }), [state, live, loadMe]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
