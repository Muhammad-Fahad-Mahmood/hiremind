import { Bookmark } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../../store/AppStore';
import { useStudentMatches } from '../../lib/hooks';
import { Card, EmptyState, Button, PageHeader } from '../../components/ui';
import JobCard from './JobCard';
import { daysUntil } from '../../lib/format';

export default function Saved() {
  const { savedJobIds } = useApp();
  const list = useStudentMatches().filter((m) => savedJobIds.includes(m.job.id));
  return (
    <div>
      <PageHeader title="Saved jobs" subtitle="Jobs you bookmarked, sorted by match. Deadlines within 7 days are highlighted." />
      {list.length === 0 ? <Card><EmptyState icon={Bookmark} title="No saved jobs" body="Tap the bookmark on any job to keep it here." action={<Link to="/student/jobs"><Button variant="primary">Find jobs</Button></Link>} /></Card> : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((m) => (
            <div key={m.job.id}>
              <JobCard {...m} />
              {daysUntil(m.job.deadline) <= 7 && <p className="mt-1 px-1 text-xs font-medium text-amber-700">Closes in {daysUntil(m.job.deadline)} days</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
