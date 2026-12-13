import { Routes, Route } from 'react-router-dom';
import { LayoutDashboard, User, FileText, Gauge, WandSparkles, Compass, Search, GitCompare, Bookmark, Briefcase, CalendarDays, Bell, Settings, MessagesSquare, LifeBuoy } from 'lucide-react';
import { SupportPage, supportLive } from '../../components/Support';
import Conversations from '../../components/Conversations';
import { hiringLive, useUnreadMessages } from '../../lib/hiring';
import AppShell from '../../components/layout/AppShell';
import NotificationsPage from '../../components/NotificationsPage';
import { useApp } from '../../store/AppStore';
import Overview from './Overview';
import Profile from './Profile';
import Resumes from './Resumes';
import ResumeAnalysis from './ResumeAnalysis';
import ResumeImprove from './ResumeImprove';
import CareerAssistant from './CareerAssistant';
import Jobs from './Jobs';
import JobDetail from './JobDetail';
import MatchLab from './MatchLab';
import Company from './Company';
import Saved from './Saved';
import Applications from './Applications';
import Interviews from './Interviews';
import Settings_ from './Settings';

export default function StudentApp() {
  const { me, savedJobIds, notifications, applications } = useApp();
  const unread = notifications.student.filter((n) => !n.read).length;
  const active = applications.filter((a) => a.candidateId === me.id && !['Rejected', 'Withdrawn'].includes(a.stage)).length;
  const unreadMsgs = useUnreadMessages();
  const nav = [
    { items: [{ to: '/student', end: true, label: 'Overview', icon: LayoutDashboard }] },
    { title: 'My career', items: [
      { to: '/student/profile', label: 'Profile', icon: User },
      { to: '/student/resumes', label: 'Resumes', icon: FileText },
      { to: '/student/resume-analysis', label: 'Resume Analysis', icon: Gauge, ai: true },
      { to: '/student/resume-improve', label: 'Resume Improvement', icon: WandSparkles, ai: true },
      { to: '/student/career', label: 'Career Assistant', icon: Compass, ai: true },
    ] },
    { title: 'Jobs', items: [
      { to: '/student/jobs', label: 'Find jobs', icon: Search, ai: true },
      { to: '/student/match-lab', label: 'Job Match Lab', icon: GitCompare, ai: true },
      { to: '/student/saved', label: 'Saved jobs', icon: Bookmark, badge: savedJobIds.length },
      { to: '/student/applications', label: 'Applications', icon: Briefcase, badge: active },
      { to: '/student/interviews', label: 'Interviews', icon: CalendarDays },
      ...(hiringLive() ? [{ to: '/student/messages', label: 'Messages', icon: MessagesSquare, badge: unreadMsgs }] : []),
    ] },
    { title: 'Account', items: [
      { to: '/student/notifications', label: 'Notifications', icon: Bell, badge: unread },
      ...(supportLive() ? [{ to: '/student/support', label: 'Help & support', icon: LifeBuoy }] : []),
      { to: '/student/settings', label: 'Settings', icon: Settings },
    ] },
  ];
  return (
    <AppShell nav={nav} role="student" panelLabel="Job seeker" user={{ name: me.name, sub: 'Job seeker' }}>
      <Routes>
        <Route index element={<Overview />} />
        <Route path="profile" element={<Profile />} />
        <Route path="resumes" element={<Resumes />} />
        <Route path="resume-analysis" element={<ResumeAnalysis />} />
        <Route path="resume-improve" element={<ResumeImprove />} />
        <Route path="career" element={<CareerAssistant />} />
        <Route path="jobs" element={<Jobs />} />
        <Route path="jobs/:id" element={<JobDetail />} />
        <Route path="match-lab" element={<MatchLab />} />
        <Route path="companies/:id" element={<Company />} />
        <Route path="saved" element={<Saved />} />
        <Route path="applications" element={<Applications />} />
        <Route path="interviews" element={<Interviews />} />
        <Route path="messages" element={<Conversations role="student" />} />
        <Route path="notifications" element={<NotificationsPage role="student" />} />
        <Route path="support" element={<SupportPage role="student" />} />
        <Route path="settings" element={<Settings_ />} />
      </Routes>
    </AppShell>
  );
}
