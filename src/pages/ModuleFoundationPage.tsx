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
    <div className="space-y-6 animate-enter-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-display font-bold tracking-[0.16em] text-[#938B7D] mb-1">
            {item.section.toUpperCase()}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B2B48] tracking-tight">
            {item.label}
          </h1>
          <p className="text-sm text-[#756E62] mt-1">{item.description}</p>
        </div>

        <div className="text-xs text-[#756E62] flex items-center gap-2 shrink-0">
          <Lock className="w-3.5 h-3.5 text-[#938B7D]" />
          <span>Permitted: {item.allowedRoles.join(', ')}</span>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <Icon className="w-4 h-4 text-[#0B2B48]" />
          <span className="font-display text-sm font-bold text-[#0B2B48]">
            Module Foundation Ready
          </span>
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
              ? `Route protection, role guards, and PostgreSQL schema migration (${item.databaseTable} with Row Level Security) are prepared. Full workflows will be added incrementally.`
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
