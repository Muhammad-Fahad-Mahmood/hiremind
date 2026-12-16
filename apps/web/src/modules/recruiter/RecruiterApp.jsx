import { Routes, Route } from 'react-router-dom';
import { LayoutDashboard, Briefcase, SquareKanban, Users, GitCompare, CalendarDays, MessageSquare, BarChart3, Building2, UserPlus, FileText, Settings, Bell, LifeBuoy } from 'lucide-react';
import { SupportPage, supportLive } from '../../components/Support';
import AppShell from '../../components/layout/AppShell';
import NotificationsPage from '../../components/NotificationsPage';
import { useApp } from '../../store/AppStore';
import { RECRUITER } from './helpers';
import { hiringLive, useUnreadMessages } from '../../lib/hiring';
import Overview from './Overview';
import Jobs from './Jobs';
import JobApplicants from './JobApplicants';
import JobEditor from './JobEditor';
import CandidateProfile from './CandidateProfile';
import Pipeline from './Pipeline';
import Candidates from './Candidates';
import Compare from './Compare';
import Interviews from './Interviews';
import Messages from './Messages';
import Analytics from './Analytics';
import { CompanyPage, TeamPage, ReportsPage, SettingsPage } from './Workspace';

export default function RecruiterApp() {
  const { notifications, threads, user, company } = useApp();
  const unreadMsgs = useUnreadMessages();
  const nav = [
    { items: [{ to: '/recruiter', end: true, label: 'Overview', icon: LayoutDashboard }] },
    { title: 'Hiring', items: [
      { to: '/recruiter/jobs', label: 'Jobs', icon: Briefcase },
      { to: '/recruiter/pipeline', label: 'Pipeline', icon: SquareKanban },
      { to: '/recruiter/candidates', label: 'Candidates', icon: Users, ai: true },
      { to: '/recruiter/compare', label: 'Compare', icon: GitCompare, ai: true },
      { to: '/recruiter/interviews', label: 'Interviews', icon: CalendarDays },
      { to: '/recruiter/messages', label: 'Messages', icon: MessageSquare, badge: hiringLive() ? unreadMsgs : threads.filter((t) => t.unread).length },
      { to: '/recruiter/analytics', label: 'Analytics', icon: BarChart3, ai: true },
    ] },
    { title: 'Workspace', items: [
      { to: '/recruiter/company', label: 'Company', icon: Building2 },
      { to: '/recruiter/team', label: 'Team', icon: UserPlus },
      { to: '/recruiter/reports', label: 'Reports', icon: FileText },
      { to: '/recruiter/notifications', label: 'Notifications', icon: Bell, badge: notifications.recruiter.filter((n) => !n.read).length },
      ...(supportLive() ? [{ to: '/recruiter/support', label: 'Help & support', icon: LifeBuoy }] : []),
      { to: '/recruiter/settings', label: 'Settings', icon: Settings },
    ] },
  ];
  return (
    <AppShell nav={nav} role="recruiter" panelLabel={company?.name || 'Nexora Technologies'} user={{ name: user?.name || RECRUITER.name, sub: user?.title || RECRUITER.title }}>
      <Routes>
        <Route index element={<Overview />} />
        <Route path="jobs" element={<Jobs />} />
        <Route path="jobs/new" element={<JobEditor />} />
        <Route path="jobs/:id" element={<JobApplicants />} />
        <Route path="jobs/:id/edit" element={<JobEditor />} />
        <Route path="candidates" element={<Candidates />} />
        <Route path="candidates/:appId" element={<CandidateProfile />} />
        <Route path="pipeline" element={<Pipeline />} />
        <Route path="compare" element={<Compare />} />
        <Route path="interviews" element={<Interviews />} />
        <Route path="messages" element={<Messages />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="company" element={<CompanyPage />} />
        <Route path="team" element={<TeamPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="notifications" element={<NotificationsPage role="recruiter" />} />
        <Route path="support" element={<SupportPage role="recruiter" />} />
        <Route path="settings" element={<SettingsPage />} />
      </Routes>
    </AppShell>
  );
}
