// Today's local date (YYYY-MM-DD). The prototype pinned this to 2026-11-30; live data needs the real date.
const now = new Date();
export const TODAY = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

export const pkr = (n) => `PKR ${Math.round(n / 1000)}k`;
export const salaryRange = (s) => (s.min === s.max ? `${pkr(s.min)}/mo` : `${pkr(s.min)}–${Math.round(s.max / 1000)}k/mo`);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDate = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return d ? `${MONTHS[m - 1]} ${d}, ${y}` : `${MONTHS[m - 1]} ${y}`;
};
export const fmtMonth = (ym) => (ym ? fmtDate(ym.slice(0, 7)) : 'Present');

export const daysAgo = (iso) => {
  if (!iso) return '';
  const diff = Math.round((Date.parse(TODAY) - Date.parse(iso)) / 864e5);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 30) return `${diff} days ago`;
  return `${Math.round(diff / 30)} mo ago`;
};
export const daysUntil = (iso) => Math.round((Date.parse(iso) - Date.parse(TODAY)) / 864e5);

export const initials = (name) => name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

export const cx = (...a) => a.filter(Boolean).join(' ');
