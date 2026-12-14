import { Routes, Route } from 'react-router-dom';
import { LayoutDashboard, BarChart3, Cpu, Users, Building2, Flag, CreditCard, ShieldAlert, LifeBuoy, MessageCircle, SlidersHorizontal, KeyRound, Megaphone, ScrollText, Activity, Lock } from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import { useAuth } from '../../auth/AuthProvider';
import Overview from './Overview';
import { AnalyticsPage, AIOpsPage } from './Insights';
import { UsersPage } from './People';
import { LiveModerationPage, LiveCompaniesPage, LiveRiskPage, LiveTicketsPage, LiveComplaintsPage, useTrustBadges } from './TrustLive';
import { SubscriptionsPage, ConfigPage, RolesPage, NotificationsAdminPage, AuditPage, ActivityPage, SecurityPage } from './System';

export default function AdminApp() {
  const { user } = useAuth();
  const badge = useTrustBadges();
  const nav = [
    { items: [{ to: '/admin', end: true, label: 'Overview', icon: LayoutDashboard }] },
    { title: 'Insights', items: [
      { to: '/admin/analytics', label: 'Analytics & reports', icon: BarChart3, ai: true },
      { to: '/admin/ai-ops', label: 'AI operations', icon: Cpu },
    ] },
    { title: 'Management', items: [
      { to: '/admin/users', label: 'Students & recruiters', icon: Users },
      { to: '/admin/companies', label: 'Companies & verification', icon: Building2, badge: badge.verifications },
      { to: '/admin/moderation', label: 'Job moderation', icon: Flag, ai: true, badge: badge.moderation },
      { to: '/admin/subscriptions', label: 'Subscriptions', icon: CreditCard },
    ] },
    { title: 'Trust & safety', items: [
      { to: '/admin/risk', label: 'Risk center', icon: ShieldAlert, ai: true, badge: badge.risk },
      { to: '/admin/support', label: 'Support tickets', icon: LifeBuoy, ai: true, badge: badge.tickets },
      { to: '/admin/complaints', label: 'Complaints', icon: MessageCircle, badge: badge.complaints },
    ] },
    { title: 'System', items: [
      { to: '/admin/config', label: 'Configuration', icon: SlidersHorizontal },
      { to: '/admin/roles', label: 'Roles & permissions', icon: KeyRound },
      { to: '/admin/notifications', label: 'Notifications & email', icon: Megaphone },
      { to: '/admin/audit', label: 'Audit logs', icon: ScrollText },
      { to: '/admin/activity', label: 'System activity', icon: Activity },
      { to: '/admin/security', label: 'Security', icon: Lock },
    ] },
  ];
  return (
    <AppShell nav={nav} role="admin" panelLabel="Platform administration" user={{ name: user?.name || '', sub: 'Super Admin' }}>
      <Routes>
        <Route index element={<Overview />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="ai-ops" element={<AIOpsPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="companies" element={<LiveCompaniesPage />} />
        <Route path="moderation" element={<LiveModerationPage />} />
        <Route path="subscriptions" element={<SubscriptionsPage />} />
        <Route path="risk" element={<LiveRiskPage />} />
        <Route path="support" element={<LiveTicketsPage />} />
        <Route path="complaints" element={<LiveComplaintsPage />} />
        <Route path="config" element={<ConfigPage />} />
        <Route path="roles" element={<RolesPage />} />
        <Route path="notifications" element={<NotificationsAdminPage />} />
        <Route path="audit" element={<AuditPage />} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="security" element={<SecurityPage />} />
      </Routes>
    </AppShell>
  );
}
