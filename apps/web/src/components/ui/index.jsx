// Shared UI kit used by all three panels.
import { Component, useEffect, useRef, useState } from 'react';
import { X, Search, ChevronLeft, ChevronRight, Sparkles, Inbox, ChevronDown } from 'lucide-react';
import { cx, initials } from '../../lib/format';
import { useApp } from '../../store/AppStore';

export function Button({ variant = 'secondary', size = 'md', icon: Icon, children, className, ...p }) {
  const v = {
    primary: 'bg-brand-700 text-white hover:bg-brand-800 border-brand-700',
    secondary: 'bg-white text-ink-800 hover:bg-ink-50 border-ink-200',
    ghost: 'bg-transparent text-ink-600 hover:bg-ink-100 border-transparent',
    danger: 'bg-white text-rose-700 hover:bg-rose-50 border-rose-200',
    ai: 'bg-ai-600 text-white hover:bg-ai-700 border-ai-600',
    aiSoft: 'bg-ai-50 text-ai-700 hover:bg-ai-100 border-ai-200',
  }[variant];
  const s = { sm: 'h-8 px-2.5 text-xs gap-1.5', md: 'h-9 px-3.5 text-sm gap-2', lg: 'h-10 px-4 text-sm gap-2' }[size];
  return (
    // An icon-only button is named by its title (or aria-label), so screen readers don't announce just "button".
    <button className={cx('inline-flex items-center justify-center rounded-lg border font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap', v, s, className)}
      aria-label={p['aria-label'] ?? (children == null && p.title ? p.title : undefined)} {...p}>
      {Icon && <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />}
      {children}
    </button>
  );
}

const TONES = {
  default: 'bg-ink-100 text-ink-700 ring-ink-200', brand: 'bg-brand-50 text-brand-700 ring-brand-200', good: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  warn: 'bg-amber-50 text-amber-800 ring-amber-200', bad: 'bg-rose-50 text-rose-700 ring-rose-200', info: 'bg-sky-50 text-sky-700 ring-sky-200', ai: 'bg-ai-50 text-ai-700 ring-ai-200',
};
export function Badge({ tone = 'default', children, className }) {
  // Short labels stay on one line; anything longer may wrap instead of pushing past a phone screen.
  const short = typeof children === 'number' || (typeof children === 'string' && children.length <= 28);
  return <span className={cx('inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset', short ? 'whitespace-nowrap' : 'whitespace-normal', TONES[tone], className)}>{children}</span>;
}

export const statusTone = (s) => ({
  Open: 'good', Active: 'good', Hired: 'good', Offer: 'good', Approved: 'good', Resolved: 'good', 'Action taken': 'good', Verified: 'good', Scheduled: 'brand', Completed: 'default',
  Draft: 'default', Paused: 'warn', Closed: 'default', Pending: 'warn', Flagged: 'bad', Suspended: 'bad', Rejected: 'bad', 'Not selected': 'bad', Withdrawn: 'default',
  Applied: 'default', Screening: 'info', 'Under review': 'info', Shortlisted: 'brand', Interview: 'ai', 'In progress': 'info', Investigating: 'warn', 'Past due': 'bad', Trial: 'info',
  Urgent: 'bad', High: 'warn', Medium: 'info', Low: 'default', Degraded: 'warn', Healthy: 'good',
  Confirmed: 'good', 'Reschedule requested': 'warn', Cancelled: 'default',
}[s] || 'default');
export const StatusBadge = ({ status }) => <Badge tone={statusTone(status)}>{status}</Badge>;

export function Card({ className, children, ...p }) { return <div className={cx('card', className)} {...p}>{children}</div>; }
export function CardHeader({ title, subtitle, action, icon: Icon, className }) {
  return (
    <div className={cx('flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3', className)}>
      <div className="min-w-0">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-900">{Icon && <Icon className="h-4 w-4 text-ink-500" aria-hidden="true" />}{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-ink-500">{subtitle}</p>}
      </div>
      {action && <div className="max-w-full shrink-0">{action}</div>}
    </div>
  );
}

// Violet "AI" marker — used on every AI-produced element so users can always tell it apart.
export const AITag = ({ children = 'AI', className }) => (
  <span className={cx('inline-flex items-center gap-1 rounded-md bg-ai-50 px-1.5 py-0.5 text-[11px] font-semibold text-ai-700 ring-1 ring-inset ring-ai-200', className)}>
    <Sparkles className="h-3 w-3" />{children}
  </span>
);

export function AIPanel({ title, subtitle, action, children, className, footer = true }) {
  return (
    <div className={cx('rounded-xl border border-ai-200 bg-gradient-to-b from-ai-50/70 to-white shadow-card', className)}>
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
        <div>
          <div className="flex items-center gap-2"><AITag /><h3 className="text-sm font-semibold text-ink-900">{title}</h3></div>
          {subtitle && <p className="mt-1 text-xs text-ink-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="px-5 pb-4">{children}</div>
      {footer && <div className="border-t border-ai-100 px-5 py-2 text-[11px] text-ink-500">AI-generated from your data. Review before acting — AI supports decisions, it doesn’t make them.</div>}
    </div>
  );
}

export function ScoreRing({ value, size = 64, stroke = 6, label, tone }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, off = c * (1 - value / 100);
  const col = tone || (value >= 80 ? '#10b981' : value >= 65 ? '#f59e0b' : '#9a9aa8');
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#eeeef1" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth={stroke} fill="none" strokeDasharray={c} strokeDashoffset={off} strokeLinecap="round" style={{ transition: 'stroke-dashoffset .6s ease' }} />
      </svg>
      <div className="absolute text-center leading-none">
        <div className={cx('font-semibold text-ink-900', size >= 80 ? 'text-2xl' : size >= 56 ? 'text-base' : 'text-xs')}>{value}</div>
        {label && <div className="mt-0.5 text-[10px] text-ink-500">{label}</div>}
      </div>
    </div>
  );
}

export function Bar({ value, className, color }) {
  const c = color || (value >= 80 ? 'bg-emerald-500' : value >= 65 ? 'bg-amber-500' : 'bg-ink-400');
  return <div className={cx('h-1.5 w-full rounded-full bg-ink-100', className)}><div className={cx('h-1.5 rounded-full transition-all', c)} style={{ width: `${value}%` }} /></div>;
}

export function Tabs({ tabs, value, onChange, className }) {
  return (
    <div className={cx('flex gap-1 overflow-x-auto border-b border-ink-200 scroll-thin', className)}>
      {tabs.map((t) => {
        const key = t.key || t; const label = t.label || t;
        return (
          <button key={key} onClick={() => onChange(key)} className={cx('-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors', value === key ? 'border-brand-600 text-brand-800' : 'border-transparent text-ink-500 hover:text-ink-800')}>
            {t.ai && <Sparkles className="h-3.5 w-3.5 text-ai-600" />}{label}{t.count != null && <span className="rounded bg-ink-100 px-1.5 text-[11px] text-ink-600">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <div className="inline-flex max-w-full flex-wrap rounded-lg border border-ink-200 bg-ink-50 p-0.5">
      {options.map((o) => <button key={o} onClick={() => onChange(o)} className={cx('rounded-md px-2.5 py-1 text-xs font-medium', value === o ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800')}>{o}</button>)}
    </div>
  );
}

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/40 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} className={cx('flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-pop sm:rounded-2xl', w)} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-ink-100 px-5 py-4">
          <div><h2 className="text-base font-semibold">{title}</h2>{subtitle && <p className="mt-0.5 text-xs text-ink-500">{subtitle}</p>}</div>
          <button onClick={onClose} className="rounded-md p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 scroll-thin">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-ink-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Avatar({ name, size = 'md', className }) {
  const palette = ['bg-brand-100 text-brand-800', 'bg-sky-100 text-sky-800', 'bg-amber-100 text-amber-800', 'bg-rose-100 text-rose-800', 'bg-emerald-100 text-emerald-800', 'bg-indigo-100 text-indigo-800'];
  const col = palette[name.charCodeAt(0) % palette.length];
  const s = { xs: 'h-6 w-6 text-[10px]', sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-14 w-14 text-lg', xl: 'h-20 w-20 text-2xl' }[size];
  return <div className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-semibold', col, s, className)}>{initials(name)}</div>;
}

// White initials need a dark enough tile (4.5:1): light shades stored on a company are drawn one step darker.
// The darker classes are safelisted in tailwind.config.js because they're built here, not written in the source.
const logoColor = (c) => (c || 'bg-ink-500').replace(/^bg-(amber|emerald|orange|sky|rose|teal|lime|yellow|cyan)-(400|500|600)$/, 'bg-$1-700');
export function CompanyLogo({ company, size = 'md' }) {
  const s = { sm: 'h-8 w-8 text-[11px]', md: 'h-10 w-10 text-xs', lg: 'h-14 w-14 text-base' }[size];
  return <div aria-hidden="true" className={cx('inline-flex shrink-0 items-center justify-center rounded-lg font-bold text-white', logoColor(company.color), s)}>{company.initials}</div>;
}

export function SkillChip({ skill, status, title }) {
  const st = { match: 'bg-emerald-50 text-emerald-800 ring-emerald-200', related: 'bg-amber-50 text-amber-800 ring-amber-200', missing: 'bg-rose-50 text-rose-700 ring-rose-200 line-through decoration-rose-300', neutral: 'bg-ink-50 text-ink-700 ring-ink-200' }[status || 'neutral'];
  return <span title={title} className={cx('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset', st)}>{skill}</span>;
}

export function Stat({ label, value, delta, hint, icon: Icon, ai }) {
  const up = typeof delta === 'string' ? !delta.startsWith('-') : delta >= 0;
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between text-xs font-medium text-ink-500"><span className="flex items-center gap-1.5">{Icon && <Icon className="h-3.5 w-3.5" />}{label}</span>{ai && <AITag />}</div>
      <div className="mt-2 text-2xl font-semibold tracking-tight">{value}</div>
      <div className="mt-1 flex items-center gap-2 text-xs">
        {delta != null && <span className={up ? 'text-emerald-700' : 'text-rose-700'}>{delta}</span>}
        {hint && <span className="text-ink-500">{hint}</span>}
      </div>
    </Card>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className }) {
  return (
    <div className={cx('relative', className)}>
      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-400" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="input pl-8" />
    </div>
  );
}

// `label` names the control for screen readers when there's no visible <label> around it.
export function Select({ value, onChange, options, className, label, ...rest }) {
  return (
    <div className={cx('relative', className)}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="input appearance-none pr-8" aria-label={rest['aria-label'] ?? label} {...rest}>
        {options.map((o) => (typeof o === 'string' ? <option key={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-ink-400" aria-hidden="true" />
    </div>
  );
}

export function Field({ label, children, hint }) {
  return <label className="block"><span className="label">{label}</span>{children}{hint && <span className="mt-1 block text-[11px] text-ink-400">{hint}</span>}</label>;
}

export function Toggle({ checked, onChange, label, desc, disabled }) {
  return (
    <label className={cx('flex items-start justify-between gap-4 py-2', disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
      <span><span className="block text-sm font-medium text-ink-800">{label}</span>{desc && <span className="block text-xs text-ink-500">{desc}</span>}</span>
      <button type="button" role="switch" aria-checked={!!checked} aria-label={typeof label === 'string' ? label : undefined} disabled={disabled} onClick={() => !disabled && onChange(!checked)} className={cx('relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'bg-brand-600' : 'bg-ink-200')}>
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
    </label>
  );
}

export function Pagination({ page, pages, onChange, total, label = 'results' }) {
  if (pages <= 1) return <div className="px-4 py-3 text-xs text-ink-500">{total} {label}</div>;
  return (
    <div className="flex items-center justify-between px-4 py-3 text-xs text-ink-500">
      <span>{total} {label} · page {page} of {pages}</span>
      <div className="flex gap-1">
        <Button size="sm" icon={ChevronLeft} title="Previous page" disabled={page === 1} onClick={() => onChange(page - 1)} />
        <Button size="sm" icon={ChevronRight} title="Next page" disabled={page === pages} onClick={() => onChange(page + 1)} />
      </div>
    </div>
  );
}
export const usePaged = (items, per = 8) => {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / per));
  const p = Math.min(page, pages);
  return { rows: items.slice((p - 1) * per, p * per), page: p, pages, setPage, total: items.length };
};

export function EmptyState({ icon: Icon = Inbox, title, body, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="rounded-full bg-ink-100 p-3"><Icon className="h-5 w-5 text-ink-500" /></div>
      <h4 className="mt-3 text-sm font-semibold">{title}</h4>
      {body && <p className="mt-1 max-w-sm text-xs text-ink-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export const Skeleton = ({ className }) => <div className={cx('skeleton rounded-md', className)} />;

// Shown while a panel's code loads.
export function PageLoader() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[50vh] items-center justify-center gap-3 text-sm text-ink-500">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-ink-200 border-t-brand-600" aria-hidden="true" />
      Loading…
    </div>
  );
}

// A crash in one page shows this instead of a blank screen. A chunk that fails to load (usually a new deploy while the
// tab was open) gets a reload button, because reloading fetches the new files.
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[HireMind] page error', error, info?.componentStack);
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null }); // navigating away clears it
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const stale = /dynamically imported module|Failed to fetch|Loading chunk|Importing a module script failed/i.test(String(error?.message || error));
    return (
      <div role="alert" className="mx-auto my-16 max-w-md rounded-xl border border-ink-200 bg-white p-6 text-center shadow-sm">
        <h2 className="text-base font-semibold">{stale ? 'A newer version of HireMind is available' : 'Something went wrong on this page'}</h2>
        <p className="mt-2 text-sm text-ink-500">
          {stale ? 'Reload to get it. Nothing you saved is lost.' : 'Your data is safe. Try again, or go back and open the page again. If it keeps happening, tell support what you were doing.'}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          {!stale && <Button onClick={() => this.setState({ error: null })}>Try again</Button>}
          <Button variant="primary" onClick={() => window.location.reload()}>Reload</Button>
        </div>
      </div>
    );
  }
}

export function Menu({ trigger, items, align = 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => {
    const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <div onClick={() => setOpen((o) => !o)}>{trigger}</div>
      {open && (
        <div className={cx('absolute z-30 mt-1 min-w-[180px] rounded-lg border border-ink-200 bg-white py-1 shadow-pop', align === 'right' ? 'right-0' : 'left-0')}>
          {items.map((it, i) => it === '-' ? <div key={i} className="my-1 border-t border-ink-100" /> : (
            <button key={i} onClick={() => { setOpen(false); it.onClick(); }} className={cx('flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-ink-50', it.danger ? 'text-rose-700' : 'text-ink-700')}>
              {it.icon && <it.icon className="h-4 w-4" />}{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, back }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back}
        <h1 className="h-page">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export const Th = ({ children, className }) => <th className={cx('whitespace-nowrap px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-500', className)}>{children}</th>;
export const Td = ({ children, className, ...p }) => <td className={cx('px-4 py-3 align-middle text-sm', className)} {...p}>{children}</td>;
export function Table({ head, children }) {
  return (
    <div className="overflow-x-auto scroll-thin">
      <table className="w-full min-w-[640px]">
        <thead className="border-b border-ink-100 bg-ink-50/60"><tr>{head}</tr></thead>
        <tbody className="divide-y divide-ink-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[60] flex flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className={cx('pointer-events-auto rounded-lg px-4 py-2.5 text-sm text-white shadow-pop', t.tone === 'ai' ? 'bg-ai-700' : t.tone === 'bad' ? 'bg-rose-700' : 'bg-ink-900')}>{t.text}</div>
      ))}
    </div>
  );
}

// Simulates an async AI job with visible progress steps (real app: BullMQ progress over Socket.IO).
export function useAIJob() {
  const [state, setState] = useState({ running: false, step: 0, done: false });
  const run = (steps, onDone, ms = 650) => {
    setState({ running: true, step: 0, done: false, steps });
    steps.forEach((_, i) => setTimeout(() => setState((s) => ({ ...s, step: i + 1 })), ms * (i + 1)));
    setTimeout(() => { setState((s) => ({ ...s, running: false, done: true })); onDone && onDone(); }, ms * (steps.length + 1));
  };
  return [state, run, () => setState({ running: false, step: 0, done: false })];
}

export function AIProgress({ state }) {
  if (!state.running) return null;
  return (
    <div className="rounded-xl border border-ai-200 bg-ai-50/60 p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-medium text-ai-800"><Sparkles className="h-4 w-4 animate-pulse" />AI is working…</div>
      <ol className="space-y-1.5">
        {state.steps.map((s, i) => (
          <li key={s} className={cx('flex items-center gap-2 text-xs', i < state.step ? 'text-ink-700' : i === state.step ? 'text-ai-700 font-medium' : 'text-ink-400')}>
            <span className={cx('h-1.5 w-1.5 rounded-full', i < state.step ? 'bg-emerald-500' : i === state.step ? 'bg-ai-500 animate-pulse' : 'bg-ink-300')} />{s}
          </li>
        ))}
      </ol>
    </div>
  );
}
