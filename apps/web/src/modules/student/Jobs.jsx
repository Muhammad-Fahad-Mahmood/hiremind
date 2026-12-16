import { useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal, SearchX, Sparkles } from 'lucide-react';
import { useStudentMatches, useFeatures } from '../../lib/hooks';
import { Card, Button, SearchInput, Select, Segmented, Pagination, usePaged, EmptyState, Skeleton, PageHeader } from '../../components/ui';
import JobCard from './JobCard';
import { api } from '../../api';
import { cx } from '../../lib/format';
import { useRecommendations, useRecoFeedback } from './studentAI';

const MODES = ['Remote', 'Hybrid', 'On-site'];
const TYPES = ['Full-time', 'Internship'];
const CITIES = ['Lahore', 'Karachi', 'Islamabad', 'Remote'];

export default function Jobs() {
  const all = useStudentMatches();
  const [q, setQ] = useState('');
  const feature = useFeatures();
  const [view, setView] = useState('Recommended');
  const recoOn = feature('recommendations');
  useEffect(() => { if (!recoOn) setView('All jobs'); }, [recoOn]);
  const [sort, setSort] = useState('match');
  const [modes, setModes] = useState([]);
  const [types, setTypes] = useState([]);
  const [cities, setCities] = useState([]);
  const [minSalary, setMinSalary] = useState(0);
  const [minMatch, setMinMatch] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(true);
  // Live: "Recommended" uses the server's recommendations (re-ranked by fit, your preferences and thumbs up/down).
  const reco = useRecommendations(50);
  const feedback = useRecoFeedback();
  const recoRank = useMemo(() => (reco.data ? new Map(reco.data.items.map((x, i) => [x.jobId, { i, ...x }])) : null), [reco.data]);
  useEffect(() => { const t = setTimeout(() => setLoading(false), 500); return () => clearTimeout(t); }, []);

  // Live: keyword search runs on the server (title, skills, department, company name); the AI match ranking and
  // filters apply on top. Until matching moves to the server (Phase 5), match-based sorting happens here.
  const [serverHits, setServerHits] = useState(null);
  useEffect(() => {
    if (!q.trim()) { setServerHits(null); return undefined; }
    let stale = false;
    const t = setTimeout(() => api.jobs.search({ q: q.trim(), pageSize: 100 })
      .then((r) => { if (!stale) setServerHits(new Set(r.items.map((j) => j.id))); })
      .catch(() => { if (!stale) setServerHits(null); }), 250);
    return () => { stale = true; clearTimeout(t); };
  }, [q]);

  const toggle = (arr, set, v) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const list = useMemo(() => {
    let l = all.filter(({ job, company }) => {
      const text = `${job.title} ${company.name} ${job.requirements.mustHave.join(' ')} ${job.requirements.niceToHave.join(' ')}`.toLowerCase();
      const keyword = !q || (serverHits ? serverHits.has(job.id) : text.includes(q.toLowerCase()));
      return keyword && (!modes.length || modes.includes(job.workMode)) && (!types.length || types.includes(job.type))
        && (!cities.length || cities.includes(job.location)) && job.salary.max >= minSalary;
    });
    if (view === 'Recommended') l = recoRank ? l.filter((x) => recoRank.has(x.job.id)) : l.filter((x) => x.match.total >= 55);
    l = l.filter((x) => x.match.total >= minMatch);
    const byReco = view === 'Recommended' && recoRank && sort === 'match';
    return [...l].map((x) => (recoRank?.has(x.job.id) ? { ...x, reco: recoRank.get(x.job.id) } : x))
      .sort((a, b) => (byReco ? a.reco.i - b.reco.i : sort === 'match' ? b.match.total - a.match.total : sort === 'new' ? (b.job.posted || '').localeCompare(a.job.posted || '') : b.job.salary.max - a.job.salary.max));
  }, [all, q, serverHits, modes, types, cities, minSalary, minMatch, sort, view, recoRank]);
  const paged = usePaged(list, 6);
  const clear = () => { setModes([]); setTypes([]); setCities([]); setMinSalary(0); setMinMatch(0); setQ(''); };

  const Check = ({ label, on, onClick }) => <label className="flex cursor-pointer items-center gap-2 py-1 text-sm text-ink-700"><input type="checkbox" checked={on} onChange={onClick} className="h-4 w-4 rounded border-ink-300 text-brand-600 accent-brand-600" />{label}</label>;

  return (
    <div>
      <PageHeader title="Find jobs" subtitle="Every job shows your match score and why. Recommended jobs are re-ranked daily from your profile." />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <SearchInput value={q} onChange={setQ} placeholder="Job title, company or skill (e.g. Node.js)" className="flex-1" />
        <Select label="Sort jobs" value={sort} onChange={setSort} options={[{ value: 'match', label: view === 'Recommended' ? 'Sort: Recommended' : 'Sort: Best match' }, { value: 'new', label: 'Sort: Newest' }, { value: 'salary', label: 'Sort: Highest salary' }]} className="sm:w-48" />
        <Button icon={SlidersHorizontal} className="lg:hidden" onClick={() => setShowFilters((s) => !s)}>Filters</Button>
      </div>
      <div className="flex gap-6">
        <aside className={cx('w-full shrink-0 lg:block lg:w-60', showFilters ? 'block' : 'hidden')}>
          <Card className="sticky top-20 space-y-5 p-4">
            <div className="flex items-center justify-between"><span className="text-sm font-semibold">Filters</span><button onClick={clear} className="text-xs text-brand-700">Clear all</button></div>
            <div><p className="label">Work mode</p>{MODES.map((m) => <Check key={m} label={m} on={modes.includes(m)} onClick={() => toggle(modes, setModes, m)} />)}</div>
            <div><p className="label">Job type</p>{TYPES.map((m) => <Check key={m} label={m} on={types.includes(m)} onClick={() => toggle(types, setTypes, m)} />)}</div>
            <div><p className="label">City</p>{CITIES.map((m) => <Check key={m} label={m} on={cities.includes(m)} onClick={() => toggle(cities, setCities, m)} />)}</div>
            <div><p className="label">Minimum salary: PKR {minSalary / 1000}k</p><input type="range" aria-label="Minimum salary" min={0} max={400000} step={20000} value={minSalary} onChange={(e) => setMinSalary(+e.target.value)} className="w-full accent-brand-600" /></div>
            <div><p className="label flex items-center gap-1"><Sparkles className="h-3 w-3 text-ai-600" />Minimum match: {minMatch}%</p><input type="range" aria-label="Minimum match" min={0} max={90} step={5} value={minMatch} onChange={(e) => setMinMatch(+e.target.value)} className="w-full accent-ai-600" /></div>
          </Card>
        </aside>
        <div className="min-w-0 flex-1">
          <div className="mb-3 flex items-center justify-between">{feature('recommendations') && <Segmented options={['Recommended', 'All jobs']} value={view} onChange={setView} />}<span className="text-xs text-ink-500">{list.length} jobs</span></div>
          {loading ? (
            <div className="grid gap-3 md:grid-cols-2">{[1, 2, 3, 4].map((i) => <Card key={i} className="space-y-3 p-4"><div className="flex gap-3"><Skeleton className="h-10 w-10" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-1/2" /></div></div><Skeleton className="h-3 w-full" /></Card>)}</div>
          ) : list.length === 0 ? (
            <Card><EmptyState icon={SearchX} title="No jobs match these filters" body="Try removing a filter or lowering the minimum match." action={<Button onClick={clear}>Clear filters</Button>} /></Card>
          ) : (
            <>
              <div className="grid gap-3 md:grid-cols-2">{paged.rows.map((m) => <JobCard key={m.job.id} {...m} onFeedback={view === 'Recommended' ? feedback : undefined} />)}</div>
              <Pagination {...paged} onChange={paged.setPage} label="jobs" />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
