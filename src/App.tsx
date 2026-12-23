import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute, RoleRoute } from './components/auth/ProtectedRoute';
import { AppLayout } from './components/layout/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ModuleFoundationPage } from './pages/ModuleFoundationPage';
import { SettingsPage } from './pages/SettingsPage';
import { VerifyCertificatePage } from './pages/VerifyCertificatePage';
import {
  CertificatesLivePage,
  CustomersLivePage,
  InstrumentsLivePage,
  QualityAuditLivePage,
  UsersLivePage,
  WorkOrdersLivePage,
} from './pages/LiveOperationsPages';
import { NAVIGATION_ITEMS } from './config/navigation';

const LIVE_IDS = new Set([
  'dashboard',
  'customers',
  'instruments',
  'schedule',
  'work-orders',
  'certificates',
  'quality-management',
  'users',
  'settings',
]);

const remainingModuleRoutes = NAVIGATION_ITEMS.filter((item) => !LIVE_IDS.has(item.id));
const navById = (id: string) => NAVIGATION_ITEMS.find((item) => item.id === id)!;

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/verify/:token" element={<VerifyCertificatePage />} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />

            <Route
              path="customers"
              element={
                <RoleRoute allowedRoles={navById('customers').allowedRoles}>
                  <CustomersLivePage />
                </RoleRoute>
              }
            />
            <Route
              path="instruments"
              element={
                <RoleRoute allowedRoles={navById('instruments').allowedRoles}>
                  <InstrumentsLivePage navId="instruments" />
                </RoleRoute>
              }
            />
            <Route
              path="schedule"
              element={
                <RoleRoute allowedRoles={navById('schedule').allowedRoles}>
                  <InstrumentsLivePage navId="schedule" />
                </RoleRoute>
              }
            />
            <Route
              path="work-orders"
              element={
                <RoleRoute allowedRoles={navById('work-orders').allowedRoles}>
                  <WorkOrdersLivePage />
                </RoleRoute>
              }
            />
            <Route
              path="certificates"
              element={
                <RoleRoute allowedRoles={navById('certificates').allowedRoles}>
                  <CertificatesLivePage />
                </RoleRoute>
              }
            />
            <Route
              path="quality-management"
              element={
                <RoleRoute allowedRoles={navById('quality-management').allowedRoles}>
                  <QualityAuditLivePage />
                </RoleRoute>
              }
            />
            <Route
              path="users"
              element={
                <RoleRoute allowedRoles={navById('users').allowedRoles}>
                  <UsersLivePage />
                </RoleRoute>
              }
            />

            {remainingModuleRoutes.map((item) => (
              <Route
                key={item.id}
                path={item.path.slice(1)}
                element={
                  <RoleRoute allowedRoles={item.allowedRoles}>
                    <ModuleFoundationPage item={item} />
                  </RoleRoute>
                }
              />
            ))}

            <Route
              path="settings"
              element={
                <RoleRoute allowedRoles={navById('settings').allowedRoles}>
                  <SettingsPage />
                </RoleRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
