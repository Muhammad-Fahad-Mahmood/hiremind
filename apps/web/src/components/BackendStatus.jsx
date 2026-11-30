// Shows whether the API and AI service are reachable. Uses the always-live /api/health endpoint.
import { useEffect, useState } from 'react';
import { api } from '../api';
import { cx } from '../lib/format';

export default function BackendStatus({ className }) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    api.system.health().then((h) => setState({ ok: true, h })).catch(() => setState({ ok: false }));
  }, []);
  const live = api.liveModules();
  if (state.loading) return <span className={cx('text-xs text-ink-400', className)}>Checking backend…</span>;
  const dot = (ok) => <span className={cx('h-2 w-2 rounded-full', ok ? 'bg-emerald-500' : 'bg-rose-500')} />;
  return (
    <div className={cx('inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-xs text-ink-600', className)}>
      <span className="flex items-center gap-1.5">{dot(state.ok)}API {state.ok ? 'online' : 'offline'}</span>
      {state.ok && <span className="flex items-center gap-1.5">{dot(state.h.db === 'up')}Database {state.h.db}</span>}
      {state.ok && <span className="flex items-center gap-1.5">{dot(state.h.ai === 'up')}AI service {state.h.ai}</span>}
      <span className="text-ink-400">· Live modules: {live.length ? live.join(', ') : 'none yet (mock data)'}</span>
    </div>
  );
}
