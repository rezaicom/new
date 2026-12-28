import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AppLayout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { MapsPage } from './pages/MapsPage';
import { LabelsPage } from './pages/LabelsPage';
import { GuardShiftPage } from './pages/GuardShiftPage';
import { GuardScanPage } from './pages/GuardScanPage';
import { GuardIncidentsPage } from './pages/GuardIncidentsPage';
import { ProfilePage } from './pages/ProfilePage';
import { AboutPage } from './pages/AboutPage';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
        در حال بارگذاری سامانه پرتو گشت...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <AppLayout>{children}</AppLayout>;
}

function RoleHomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'GUARD' ? '/guard/shift' : '/dashboard'} replace />;
}

function AboutRouteWrapper() {
  const { user } = useAuth();
  if (user) {
    return (
      <AppLayout>
        <AboutPage />
      </AppLayout>
    );
  }
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-4 sm:p-8">
      <AboutPage />
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<RoleHomeRedirect />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/about" element={<AboutRouteWrapper />} />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/maps"
              element={
                <ProtectedRoute>
                  <MapsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/labels"
              element={
                <ProtectedRoute>
                  <LabelsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/guard/shift"
              element={
                <ProtectedRoute>
                  <GuardShiftPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/guard/scan"
              element={
                <ProtectedRoute>
                  <GuardScanPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/guard/incidents"
              element={
                <ProtectedRoute>
                  <GuardIncidentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
