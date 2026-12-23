import { Link } from 'react-router-dom';
import { Database, Lock } from 'lucide-react';
import type { NavItemConfig } from '../config/navigation';
import { useAuth } from '../context/AuthContext';
import { EmptyState } from '../components/ui/StateViews';
import { Button } from '../components/ui/Button';

export function ModuleFoundationPage({ item }: { item: NavItemConfig }) {
  const { isConfigured } = useAuth();
  const Icon = item.icon;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 mb-1">{item.section}</div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">{item.label}</h1>
          <p className="text-sm text-slate-600 mt-1">{item.description}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Icon className="w-4 h-4 text-slate-500" />
            <span className="text-sm font-semibold text-slate-900">Module Foundation Ready</span>
          </div>
          <div className="text-xs text-slate-500 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5" />
            <span>Permitted roles: {item.allowedRoles.join(', ')}</span>
          </div>
        </div>

        <EmptyState
          icon={<Database className="w-5 h-5" />}
          title={
            isConfigured
              ? `${item.label} module is queued for next implementation phase`
              : `${item.label} awaiting Supabase connection`
          }
          description={
            item.databaseTable
              ? `Route protection, role guards, and PostgreSQL schema migration (${item.databaseTable} with Row Level Security) are prepared. Operational forms and workflows will be implemented incrementally without hardcoded data.`
              : `Route protection and role-based access guards are active for this module. Detailed schemas, formulas, and workflows will be added incrementally in a future phase.`
          }
          action={
            <div className="flex items-center gap-2">
              <Link to="/">
                <Button variant="secondary" size="sm">
                  Back to Dashboard
                </Button>
              </Link>
              {!isConfigured && (
                <Link to="/settings">
                  <Button variant="primary" size="sm">
                    Supabase Setup Guide
                  </Button>
                </Link>
              )}
            </div>
          }
        />
      </div>
    </div>
  );
}
