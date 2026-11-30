import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Bell } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Card, PageHeader, Button, Segmented, EmptyState } from './ui';
import { cx, daysAgo } from '../lib/format';

export default function NotificationsPage({ role }) {
  const { notifications, markRead } = useApp();
  const [filter, setFilter] = useState('All');
  const nav = useNavigate();
  const list = notifications[role].filter((n) => filter === 'All' || (filter === 'Unread' ? !n.read : n.type === 'ai'));
  return (
    <div className="max-w-3xl">
      <PageHeader title="Notifications" subtitle="Status changes, interviews, and AI updates." actions={<Button onClick={() => markRead(role, 'all')}>Mark all read</Button>} />
      <div className="mb-3"><Segmented options={['All', 'Unread', 'AI']} value={filter} onChange={setFilter} /></div>
      <Card>
        {list.length === 0 ? <EmptyState icon={Bell} title="You’re all caught up" body="New notifications will appear here." /> : list.map((n) => (
          <button key={n.id} onClick={() => { markRead(role, n.id); n.to && nav(n.to); }} className={cx('flex w-full gap-3 border-b border-ink-100 px-5 py-4 text-left last:border-0 hover:bg-ink-50', !n.read && 'bg-brand-50/30')}>
            <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-ink-200' : n.type === 'ai' ? 'bg-ai-500' : 'bg-brand-500')} />
            <span className="flex-1">
              <span className="flex items-center gap-1.5 text-sm font-medium">{n.type === 'ai' && <Sparkles className="h-3.5 w-3.5 text-ai-600" />}{n.title}</span>
              <span className="mt-0.5 block text-sm text-ink-500">{n.body}</span>
            </span>
            <span className="text-xs text-ink-400">{daysAgo(n.at)}</span>
          </button>
        ))}
      </Card>
    </div>
  );
}
