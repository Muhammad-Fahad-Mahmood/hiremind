import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, isLive } from '../../api';
import { ArrowLeft, Globe, MapPin, Users, Star, CalendarDays, CheckCircle2 } from 'lucide-react';
import { Card, CardHeader, CompanyLogo, Badge, SkillChip } from '../../components/ui';
import { useStudentMatches } from '../../lib/hooks';
import { companyById } from '../../data/companies';
import JobCard from './JobCard';
import { ReportButton } from '../../components/Support';

export default function Company() {
  const { id } = useParams();
  const nav = useNavigate();
  // Live: the company profile comes from the API (seeded companies keep their extra prototype detail).
  const q = useQuery({ queryKey: ['company', id], queryFn: () => api.companies.get(id), enabled: isLive('companies'), retry: false });
  const company = q.data?.company ? { ...companyById(id), ...q.data.company, id } : companyById(id);
  const jobs = useStudentMatches().filter((m) => m.job.companyId === id);
  if (!company) return q.isLoading ? <p className="text-sm text-ink-500">Loading company…</p> : <p>Company not found.</p>;
  return (
    <div className="space-y-6">
      <button onClick={() => nav(-1)} className="flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" />Back</button>
      <Card className="overflow-hidden">
        <div className="h-24 bg-gradient-to-r from-brand-700 to-brand-500" />
        <div className="px-5 pb-5">
          <div className="-mt-7 flex items-end gap-4"><div className="rounded-xl bg-white p-1"><CompanyLogo company={company} size="lg" /></div></div>
          <div className="mt-3 flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold">{company.name}</h1>{company.verified && <Badge tone="good"><CheckCircle2 className="h-3 w-3" />Verified employer</Badge>}<span className="ml-auto"><ReportButton targetType="company" targetId={company.id} name={company.name} label="Report company" /></span></div>
          <p className="text-sm text-ink-500">{company.industry}</p>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-600">
            <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-ink-400" />{company.location}</span>
            <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-ink-400" />{company.size}</span>
            <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-ink-400" />Founded {company.founded}</span>
            <span className="flex items-center gap-1.5"><Globe className="h-4 w-4 text-ink-400" />{company.website}</span>
            {company.rating && <span className="flex items-center gap-1.5"><Star className="h-4 w-4 fill-amber-400 text-amber-400" />{company.rating} candidate rating</span>}
          </div>
        </div>
      </Card>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5"><h3 className="text-sm font-semibold">About</h3><p className="mt-2 text-sm text-ink-700">{company.about}</p></Card>
          <Card><CardHeader title={`Open roles (${jobs.length})`} subtitle="With your match score" />
            <div className="grid gap-3 px-5 pb-5">{jobs.length ? jobs.map((m) => <JobCard key={m.job.id} {...m} />) : <p className="text-sm text-ink-500">No open roles right now.</p>}</div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card className="p-5"><h3 className="text-sm font-semibold">Tech stack</h3><div className="mt-2 flex flex-wrap gap-1.5">{company.techStack.map((t) => <SkillChip key={t} skill={t} />)}</div></Card>
          <Card className="p-5"><h3 className="text-sm font-semibold">Benefits</h3><ul className="mt-2 space-y-1.5 text-sm text-ink-700">{company.benefits.map((b) => <li key={b} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 text-brand-600" />{b}</li>)}</ul></Card>
          <Card className="p-5"><h3 className="text-sm font-semibold">Hiring on HireMind</h3><p className="mt-2 text-sm text-ink-600">Responds to applicants in <b>4 days</b> on average. Member since {company.joined?.slice(0, 4)}.</p></Card>
        </div>
      </div>
    </div>
  );
}
