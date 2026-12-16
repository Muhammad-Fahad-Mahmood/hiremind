// Session state for the whole app: restores the session from the refresh cookie, signs in/out against the API and
// exposes the current user and permissions.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { onSessionExpired } from '../api/http';

const Ctx = createContext(null);

export const homeFor = (user) => (user?.role === 'admin' ? '/admin' : user?.role === 'recruiter' ? '/recruiter' : '/student');

export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null, company: null });

  const loadMe = useCallback(async () => {
    const { user, company, impersonatedBy } = await api.auth.me();
    setState({ status: 'authed', user, company, impersonatedBy });
    return user;
  }, []);

  useEffect(() => {
    onSessionExpired(() => setState({ status: 'anon', user: null, company: null }));
    api.auth.restore().then((s) => (s ? loadMe() : setState({ status: 'anon', user: null, company: null })))
      .catch(() => setState({ status: 'anon', user: null, company: null }));
  }, [loadMe]);

  const value = useMemo(() => ({
    ...state,
    can: (perm) => !!state.user?.permissions?.includes(perm),
    async login(email, password) { await api.auth.login(email, password); return loadMe(); },
    async register(body) { await api.auth.register(body); return loadMe(); },
    async logout() { await api.auth.logout(); setState({ status: 'anon', user: null, company: null }); },
    async logoutAll() { await api.auth.logoutAll(); setState({ status: 'anon', user: null, company: null }); },
    refresh: loadMe,
    patchUser: (patch) => setState((s) => ({ ...s, user: { ...s.user, ...patch } })),
  }), [state, loadMe]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
