import { lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppProvider } from './store/AppStore';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import RequireRole from './auth/RequireRole';
import Landing from './modules/Landing';
import { Login, Register, VerifyEmail, ForgotPassword, ResetPassword, AcceptInvite } from './modules/auth';
import { ErrorBoundary, PageLoader } from './components/ui';

// Each panel is its own chunk: a student never downloads the recruiter or admin code (Phase 11).
const StudentApp = lazy(() => import('./modules/student/StudentApp'));
const RecruiterApp = lazy(() => import('./modules/recruiter/RecruiterApp'));
const AdminApp = lazy(() => import('./modules/admin/AdminApp'));

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } } });

// Each panel gets its own store, rebuilt when the signed-in user changes.
function Panel({ role, children }) {
  const { user } = useAuth();
  return (
    <RequireRole role={role}>
      <AppProvider key={user?.id || 'demo'} user={user}>
        <Boundary><Suspense fallback={<PageLoader />}>{children}</Suspense></Boundary>
      </AppProvider>
    </RequireRole>
  );
}

function Boundary({ children }) {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
}

// HashRouter keeps the app deployable as static files; switch to BrowserRouter if the host supports SPA fallbacks.
export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <HashRouter>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/invite" element={<AcceptInvite />} />
            <Route path="/student/*" element={<Panel role="student"><StudentApp /></Panel>} />
            <Route path="/recruiter/*" element={<Panel role="recruiter"><RecruiterApp /></Panel>} />
            <Route path="/admin/*" element={<Panel role="admin"><AdminApp /></Panel>} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </HashRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
