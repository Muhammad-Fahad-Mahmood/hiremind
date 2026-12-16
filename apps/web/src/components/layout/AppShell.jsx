// Shared shell for all three panels: sidebar, top bar, notifications, mobile drawer.
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthProvider';
import { api } from '../../api';
import { NavLink, useNavigate, Link } from 'react-router-dom';
import { Bell, Menu as MenuIcon, X, Search, ChevronDown, LogOut, Sparkles, MailWarning, UserCog, WifiOff } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Avatar, Menu, Toasts } from '../ui';
import { cx, daysAgo } from '../../lib/format';

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2">
      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-700 text-white"><Sparkles className="h-4 w-4" /></div>
      <span className="text-[15px] font-semibold tracking-tight">HireMind<span className="text-brand-600"> AI</span></span>
    </Link>
  );
}

function Sidebar({ nav, panelLabel, onNavigate }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between px-4"><Logo /></div>
      <div className="px-4 pb-2"><span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">{panelLabel}</span></div>
      <nav className="flex-1 overflow-y-auto px-2 pb-4 scroll-thin">
        {nav.map((group) => (
          <div key={group.title || 'main'} className="mb-3">
            {group.title && <div className="px-2 pb-1 pt-2 text-[11px] font-medium text-ink-400">{group.title}</div>}
            {group.items.map((it) => (
              <NavLink key={it.to} to={it.to} end={it.end} onClick={onNavigate}
                className={({ isActive }) => cx('group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors', isActive ? 'bg-brand-50 font-medium text-brand-800' : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900')}>
                <it.icon className="h-4 w-4 shrink-0" />
                <span className="flex-1 truncate">{it.label}</span>
                {it.ai && <Sparkles className="h-3.5 w-3.5 text-ai-500" />}
                {it.badge ? <span className="rounded-full bg-brand-600 px-1.5 text-[10px] font-semibold text-white">{it.badge}</span> : null}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
    </div>
  );
}

function Notifications({ role }) {
  const { notifications, markRead } = useApp();
  const list = notifications[role];
  const unread = list.filter((n) => !n.read).length;
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  return (
    <div className="relative">
      <button aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} onClick={() => setOpen((o) => !o)} className="relative rounded-lg p-2 text-ink-500 hover:bg-ink-100 hover:text-ink-800">
        <Bell className="h-5 w-5" />
        {unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-700 px-1 text-[10px] font-semibold text-white">{unread}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border border-ink-200 bg-white shadow-pop">
            <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
              <span className="text-sm font-semibold">Notifications</span>
              <button onClick={() => markRead(role, 'all')} className="text-xs font-medium text-brand-700 hover:underline">Mark all read</button>
            </div>
            <div className="max-h-[380px] overflow-y-auto scroll-thin">
              {list.map((n) => (
                <button key={n.id} onClick={() => { markRead(role, n.id); setOpen(false); n.to && nav(n.to); }} className={cx('flex w-full gap-3 border-b border-ink-50 px-4 py-3 text-left hover:bg-ink-50', !n.read && 'bg-brand-50/40')}>
                  <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : n.type === 'ai' ? 'bg-ai-500' : 'bg-brand-500')} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-ink-800">{n.type === 'ai' && <Sparkles className="h-3.5 w-3.5 text-ai-600" />}{n.title}</span>
                    <span className="mt-0.5 block text-xs text-ink-500">{n.body}</span>
                    <span className="mt-1 block text-[11px] text-ink-400">{daysAgo(n.at)}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// Data that failed to load because the network or server failed (not "not allowed" or "not found", which pages handle
// themselves). Without this an unreachable API looks like an empty page: "No applications yet".
const failedToLoad = (q) => q.state.status === 'error' && q.state.data === undefined && !(q.state.error?.status >= 400 && q.state.error?.status < 500);
export function LoadErrorBanner() {
  const qc = useQueryClient();
  const [failed, setFailed] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const count = () => setFailed(qc.getQueryCache().findAll({ predicate: failedToLoad }).length);
    count();
    return qc.getQueryCache().subscribe(count);
  }, [qc]);
  if (!failed) return null;
  const retry = async () => { setBusy(true); await qc.refetchQueries({ predicate: failedToLoad }).catch(() => {}); setBusy(false); };
  return (
    <div role="alert" data-testid="load-error" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-800">
      <WifiOff className="h-4 w-4" aria-hidden="true" />Some information on this page couldn’t be loaded (connection or server problem), so lists may look emptier than they are.
      <button className="font-medium underline" disabled={busy} onClick={retry}>{busy ? 'Retrying…' : 'Retry'}</button>
    </div>
  );
}

function Banners() {
  const { user, impersonatedBy } = useAuth();
  const [sent, setSent] = useState(false);
  if (!user) return null;
  return (
    <>
      {impersonatedBy && <div className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-900"><UserCog className="h-4 w-4" />Support session: you are viewing HireMind as {user.name}. All actions are logged.</div>}
      {!user.emailVerified && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          <MailWarning className="h-4 w-4" />Please verify your email ({user.email}) to unlock all features.
          <button className="font-medium underline" disabled={sent} onClick={() => api.auth.resendVerification().then(() => setSent(true))}>{sent ? 'Email sent' : 'Resend email'}</button>
        </div>
      )}
    </>
  );
}

export default function AppShell({ nav, role, panelLabel, user: panelUser, children }) {
  const [drawer, setDrawer] = useState(false);
  const navigate = useNavigate();
  const auth = useAuth();
  const user = auth.user ? { name: auth.user.name, sub: panelUser?.sub || auth.user.title || auth.user.role } : panelUser;
  const signOut = async () => { await auth.logout(); navigate('/login'); };
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r border-ink-200 bg-white lg:block"><Sidebar nav={nav} panelLabel={panelLabel} /></aside>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-900/40" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white shadow-pop">
            <button onClick={() => setDrawer(false)} className="absolute right-3 top-4 p-1 text-ink-400"><X className="h-5 w-5" /></button>
            <Sidebar nav={nav} panelLabel={panelLabel} onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-ink-200 bg-white/90 px-4 backdrop-blur lg:px-6">
          <button className="rounded-lg p-1.5 text-ink-600 hover:bg-ink-100 lg:hidden" onClick={() => setDrawer(true)}><MenuIcon className="h-5 w-5" /></button>
          <div className="relative hidden max-w-md flex-1 md:block">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-400" />
            <input placeholder={role === 'student' ? 'Search jobs, companies, skills…' : role === 'recruiter' ? 'Search candidates, jobs…' : 'Search users, companies, tickets…'} className="input h-9 bg-ink-50 pl-8" />
          </div>
          <div className="flex-1 md:hidden" />
          <Notifications role={role} />
          <Menu trigger={<button className="flex items-center gap-2 rounded-lg p-1 hover:bg-ink-100"><Avatar name={user.name} size="sm" /><span className="hidden text-left sm:block"><span className="block text-sm font-medium leading-tight">{user.name}</span><span className="block text-[11px] leading-tight text-ink-500">{user.sub}</span></span><ChevronDown className="hidden h-4 w-4 text-ink-400 sm:block" /></button>}
            items={[{ label: 'Sign out', icon: LogOut, onClick: signOut }]} />
        </header>
        <Banners />
        <LoadErrorBanner />
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8">{children}</main>
      </div>
      <Toasts />
    </div>
  );
}
