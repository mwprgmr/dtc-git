import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute, RoleRoute } from './components/auth/ProtectedRoute';
import { AppLayout } from './components/layout/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { SettingsPage } from './pages/SettingsPage';
import { VerifyCertificatePage } from './pages/VerifyCertificatePage';
import { CalibrationWorkspacePage } from './pages/CalibrationWorkspacePage';
import { ReferenceStandardsPage } from './pages/ReferenceStandardsPage';
import { OotManagementPage } from './pages/OotManagementPage';
import { ReportsHistoryPage } from './pages/ReportsHistoryPage';
import { CertificatesPage } from './pages/CertificatesPage';
import { UserGuidePage } from './pages/UserGuidePage';
import {
  CustomersLivePage,
  InstrumentsLivePage,
  QualityAuditLivePage,
  UsersLivePage,
  WorkOrdersLivePage,
} from './pages/LiveOperationsPages';
import { NAVIGATION_ITEMS } from './config/navigation';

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
              path="testing"
              element={
                <RoleRoute allowedRoles={navById('testing').allowedRoles}>
                  <CalibrationWorkspacePage />
                </RoleRoute>
              }
            />
            <Route
              path="testing/:workOrderId"
              element={
                <RoleRoute allowedRoles={navById('testing').allowedRoles}>
                  <CalibrationWorkspacePage />
                </RoleRoute>
              }
            />
            <Route
              path="reference-standards"
              element={
                <RoleRoute allowedRoles={navById('reference-standards').allowedRoles}>
                  <ReferenceStandardsPage />
                </RoleRoute>
              }
            />
            <Route
              path="certificates"
              element={
                <RoleRoute allowedRoles={navById('certificates').allowedRoles}>
                  <CertificatesPage />
                </RoleRoute>
              }
            />
            <Route
              path="oot-management"
              element={
                <RoleRoute allowedRoles={navById('oot-management').allowedRoles}>
                  <OotManagementPage />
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
              path="reports"
              element={
                <RoleRoute allowedRoles={navById('reports').allowedRoles}>
                  <ReportsHistoryPage />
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
            <Route
              path="settings"
              element={
                <RoleRoute allowedRoles={navById('settings').allowedRoles}>
                  <SettingsPage />
                </RoleRoute>
              }
            />
            <Route
              path="user-guide"
              element={
                <RoleRoute allowedRoles={navById('user-guide').allowedRoles}>
                  <UserGuidePage />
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
