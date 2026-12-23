import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasRoleAccess } from '../../config/navigation';
import type { UserRole } from '../../types/database';
import { LoadingSpinner } from '../ui/StateViews';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { session, profile, isLoading, isConfigured, isLayoutPreview } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <LoadingSpinner label="Verifying session..." />
      </div>
    );
  }

  // Real Supabase auth is strictly enforced whenever configured.
  if (isConfigured) {
    if (!session || !profile) {
      return <Navigate to="/login" state={{ from: location.pathname }} replace />;
    }
    return <>{children}</>;
  }

  // Before Supabase keys are provided, require user to enter preview or stay on setup/login.
  if (!isLayoutPreview) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}

export function RoleRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: ReactNode;
}) {
  const { effectiveRole } = useAuth();

  if (!hasRoleAccess(effectiveRole, allowedRoles)) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-xl mx-auto mt-10 text-center animate-enter-up">
        <div className="mx-auto w-11 h-11 rounded-lg bg-[#FEF2F1] text-[#D92014] flex items-center justify-center mb-4">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <h2 className="font-display text-xl font-extrabold text-[#0B2B48]">Access Restricted</h2>
        <p className="text-sm text-[#756E62] mt-2 leading-relaxed">
          Your current role ({effectiveRole ?? 'Unassigned'}) does not have permission to view this
          module. Permitted roles: {allowedRoles.join(', ')}.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
