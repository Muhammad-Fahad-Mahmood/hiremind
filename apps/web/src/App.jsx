import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider } from './store/AppStore';
import Landing from './modules/Landing';
import Login from './modules/Login';
import StudentApp from './modules/student/StudentApp';
import RecruiterApp from './modules/recruiter/RecruiterApp';
import AdminApp from './modules/admin/AdminApp';

// HashRouter keeps the prototype working as a single static file; switch to BrowserRouter in the real app.
export default function App() {
  return (
    <AppProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/student/*" element={<StudentApp />} />
          <Route path="/recruiter/*" element={<RecruiterApp />} />
          <Route path="/admin/*" element={<AdminApp />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </HashRouter>
    </AppProvider>
  );
}
