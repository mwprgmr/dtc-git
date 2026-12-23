import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute, RoleRoute } from './components/auth/ProtectedRoute';
import { AppLayout } from './components/layout/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ModuleFoundationPage } from './pages/ModuleFoundationPage';
import { SettingsPage } from './pages/SettingsPage';
import { NAVIGATION_ITEMS } from './config/navigation';

const moduleRoutes = NAVIGATION_ITEMS.filter(
  (item) => item.id !== 'dashboard' && item.id !== 'settings'
);
const settingsNav = NAVIGATION_ITEMS.find((item) => item.id === 'settings')!;

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />

            {moduleRoutes.map((item) => (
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
                <RoleRoute allowedRoles={settingsNav.allowedRoles}>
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
