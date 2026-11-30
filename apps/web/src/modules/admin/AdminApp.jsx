import { Routes, Route } from 'react-router-dom';
import { LayoutDashboard, BarChart3, Cpu, Users, Building2, Flag, CreditCard, ShieldAlert, LifeBuoy, MessageCircle, SlidersHorizontal, KeyRound, Megaphone, ScrollText, Activity, Lock } from 'lucide-react';
import AppShell from '../../components/layout/AppShell';
import { useApp } from '../../store/AppStore';
import Overview from './Overview';
import { AnalyticsPage, AIOpsPage } from './Insights';
import { UsersPage, CompaniesPage } from './People';
import { ModerationPage, RiskPage, TicketsPage, ComplaintsPage } from './Trust';
import { SubscriptionsPage, ConfigPage, RolesPage, NotificationsAdminPage, AuditPage, ActivityPage, SecurityPage } from './System';

export default function AdminApp() {
  const { tickets, moderation, verifications, riskFlags, complaints } = useApp();
  const nav = [
    { items: [{ to: '/admin', end: true, label: 'Overview', icon: LayoutDashboard }] },
    { title: 'Insights', items: [
      { to: '/admin/analytics', label: 'Analytics & reports', icon: BarChart3, ai: true },
      { to: '/admin/ai-ops', label: 'AI operations', icon: Cpu },
    ] },
    { title: 'Management', items: [
      { to: '/admin/users', label: 'Students & recruiters', icon: Users },
      { to: '/admin/companies', label: 'Companies & verification', icon: Building2, badge: verifications.filter((v) => !v.decision).length },
      { to: '/admin/moderation', label: 'Job moderation', icon: Flag, ai: true, badge: moderation.filter((m) => !m.decision).length },
      { to: '/admin/subscriptions', label: 'Subscriptions', icon: CreditCard },
    ] },
    { title: 'Trust & safety', items: [
      { to: '/admin/risk', label: 'Risk center', icon: ShieldAlert, ai: true, badge: riskFlags.filter((r) => r.status === 'Open').length },
      { to: '/admin/support', label: 'Support tickets', icon: LifeBuoy, ai: true, badge: tickets.filter((t) => t.status !== 'Resolved').length },
      { to: '/admin/complaints', label: 'Complaints', icon: MessageCircle, badge: complaints.filter((c) => ['Open', 'Investigating'].includes(c.status)).length },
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
    <AppShell nav={nav} role="admin" panelLabel="Platform administration" user={{ name: 'Sana Mirza', sub: 'Super Admin' }}>
      <Routes>
        <Route index element={<Overview />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="ai-ops" element={<AIOpsPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="companies" element={<CompaniesPage />} />
        <Route path="moderation" element={<ModerationPage />} />
        <Route path="subscriptions" element={<SubscriptionsPage />} />
        <Route path="risk" element={<RiskPage />} />
        <Route path="support" element={<TicketsPage />} />
        <Route path="complaints" element={<ComplaintsPage />} />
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
