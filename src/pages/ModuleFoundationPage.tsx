import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Database, Lock, Search } from 'lucide-react';
import type { NavItemConfig } from '../config/navigation';
import { useAuth } from '../context/AuthContext';
import { EmptyState } from '../components/ui/StateViews';
import { Button } from '../components/ui/Button';
import { DataTable } from '../components/ui/DataTable';
import {
  DEMO_CERTIFICATES,
  DEMO_CUSTOMERS,
  DEMO_INSTRUMENTS,
  DEMO_RECENT_WORK_ORDERS,
  DEMO_REFERENCE_STANDARDS,
  DEMO_USERS,
} from '../data/demoData';

export function ModuleFoundationPage({ item }: { item: NavItemConfig }) {
  const { isConfigured, isLayoutPreview } = useAuth();
  const isDemoMode = !isConfigured && isLayoutPreview;
  const [search, setSearch] = useState('');
  const Icon = item.icon;

  const q = search.trim().toLowerCase();

  const demoContent = useMemo(() => {
    if (!isDemoMode) return null;

    switch (item.id) {
      case 'customers': {
        const rows = DEMO_CUSTOMERS.filter(
          (r) =>
            !q ||
            r.name.toLowerCase().includes(q) ||
            r.contact.toLowerCase().includes(q) ||
            r.city.toLowerCase().includes(q)
        );
        return (
          <DataTable
            data={rows}
            rowKey={(r) => r.id}
            columns={[
              {
                key: 'name',
                header: 'Organization',
                render: (r) => <span className="text-xs font-semibold text-[#0B2B48]">{r.name}</span>,
              },
              { key: 'contact', header: 'Primary Contact', render: (r) => <span className="text-xs">{r.contact}</span> },
              {
                key: 'email',
                header: 'Email',
                render: (r) => <span className="text-xs font-mono text-[#756E62]">{r.email}</span>,
              },
              { key: 'city', header: 'City', render: (r) => <span className="text-xs">{r.city}</span> },
              {
                key: 'count',
                header: 'Instruments',
                align: 'right',
                render: (r) => <span className="text-xs font-mono font-semibold tabular-nums">{r.instrumentsCount}</span>,
              },
              {
                key: 'status',
                header: 'Status',
                align: 'right',
                render: (r) => <span className="text-xs font-semibold text-emerald-700">{r.status}</span>,
              },
            ]}
          />
        );
      }

      case 'instruments':
      case 'schedule': {
        const rows = DEMO_INSTRUMENTS.filter(
          (r) =>
            !q ||
            r.name.toLowerCase().includes(q) ||
            r.assetTag.toLowerCase().includes(q) ||
            r.customer.toLowerCase().includes(q)
        );
        return (
          <DataTable
            data={rows}
            rowKey={(r) => r.id}
            columns={[
              {
                key: 'tag',
                header: 'Asset Tag',
                render: (r) => <span className="text-xs font-mono font-semibold text-[#0B2B48]">{r.assetTag}</span>,
              },
              {
                key: 'name',
                header: 'Instrument',
                render: (r) => <span className="text-xs font-semibold text-[#0B2B48]">{r.name}</span>,
              },
              { key: 'customer', header: 'Customer', render: (r) => <span className="text-xs">{r.customer}</span> },
              { key: 'category', header: 'Category', render: (r) => <span className="text-xs text-[#756E62]">{r.category}</span> },
              {
                key: 'due',
                header: 'Next Due Date',
                align: 'right',
                render: (r) => <span className="text-xs font-mono tabular-nums">{r.nextDueDate}</span>,
              },
              {
                key: 'status',
                header: 'Status',
                align: 'right',
                render: (r) => (
                  <span
                    className={`text-xs font-semibold ${
                      r.status === 'Overdue'
                        ? 'text-[#D92014]'
                        : r.status === 'In Calibration'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {r.status}
                  </span>
                ),
              },
            ]}
          />
        );
      }

      case 'work-orders': {
        const rows = DEMO_RECENT_WORK_ORDERS.filter(
          (r) =>
            !q ||
            (r.reference_code || '').toLowerCase().includes(q) ||
            (r.instrument?.name || '').toLowerCase().includes(q) ||
            (r.customer?.name || '').toLowerCase().includes(q)
        );
        return (
          <DataTable
            data={rows}
            rowKey={(r) => r.id}
            columns={[
              {
                key: 'ref',
                header: 'Reference',
                render: (r) => <span className="text-xs font-mono font-semibold text-[#0B2B48]">{r.reference_code}</span>,
              },
              {
                key: 'instrument',
                header: 'Instrument',
                render: (r) => <span className="text-xs font-semibold text-[#0B2B48]">{r.instrument?.name}</span>,
              },
              { key: 'customer', header: 'Customer', render: (r) => <span className="text-xs">{r.customer?.name}</span> },
              {
                key: 'tech',
                header: 'Assigned To',
                render: (r) => <span className="text-xs text-[#756E62]">{r.assigned_technician?.full_name || 'Unassigned'}</span>,
              },
              {
                key: 'due',
                header: 'Due Date',
                align: 'right',
                render: (r) => <span className="text-xs font-mono tabular-nums">{r.due_date}</span>,
              },
              {
                key: 'status',
                header: 'Status',
                align: 'right',
                render: (r) => <span className="text-xs font-semibold capitalize">{r.status.replace('_', ' ')}</span>,
              },
            ]}
          />
        );
      }

      case 'reference-standards': {
        const rows = DEMO_REFERENCE_STANDARDS.filter(
          (r) => !q || r.name.toLowerCase().includes(q) || r.assetTag.toLowerCase().includes(q)
        );
        return (
          <DataTable
            data={rows}
            rowKey={(r) => r.id}
            columns={[
              {
                key: 'tag',
                header: 'Asset Tag',
                render: (r) => <span className="text-xs font-mono font-semibold text-[#0B2B48]">{r.assetTag}</span>,
              },
              {
                key: 'name',
                header: 'Reference Standard',
                render: (r) => <span className="text-xs font-semibold text-[#0B2B48]">{r.name}</span>,
              },
              { key: 'category', header: 'Discipline', render: (r) => <span className="text-xs text-[#756E62]">{r.category}</span> },
              { key: 'serial', header: 'Serial Ref', render: (r) => <span className="text-xs font-mono">{r.serialRef}</span> },
              {
                key: 'due',
                header: 'Next Due Date',
                align: 'right',
                render: (r) => <span className="text-xs font-mono tabular-nums">{r.nextDueDate}</span>,
              },
              {
                key: 'status',
                header: 'Status',
                align: 'right',
                render: (r) => (
                  <span className={`text-xs font-semibold ${r.status === 'Due Soon' ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {r.status}
                  </span>
                ),
              },
            ]}
          />
        );
      }

      case 'certificates': {
        const rows = DEMO_CERTIFICATES.filter(
          (r) =>
            !q ||
            r.documentRef.toLowerCase().includes(q) ||
            r.instrument.toLowerCase().includes(q) ||
            r.customer.toLowerCase().includes(q)
        );
        return (
          <DataTable
            data={rows}
            rowKey={(r) => r.id}
            columns={[
              {
                key: 'doc',
                header: 'Document Ref',
                render: (r) => <span className="text-xs font-mono font-semibold text-[#0B2B48]">{r.documentRef}</span>,
              },
              { key: 'wo', header: 'Work Order', render: (r) => <span className="text-xs font-mono text-[#756E62]">{r.workOrderRef}</span> },
              { key: 'instrument', header: 'Instrument', render: (r) => <span className="text-xs font-semibold text-[#0B2B48]">{r.instrument}</span> },
              { key: 'customer', header: 'Customer', render: (r) => <span className="text-xs">{r.customer}</span> },
              {
                key: 'updated',
                header: 'Updated',
                align: 'right',
                render: (r) => <span className="text-xs font-mono tabular-nums">{r.updatedAt}</span>,
              },
              {
                key: 'status',
                header: 'Status',
                align: 'right',
                render: (r) => (
                  <span className={`text-xs font-semibold ${r.status === 'Pending QA' ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {r.status}
                  </span>
                ),
              },
            ]}
          />
        );
      }

      case 'users': {
        const rows = DEMO_USERS.filter(
          (r) =>
            !q ||
            r.fullName.toLowerCase().includes(q) ||
            r.email.toLowerCase().includes(q) ||
            r.role.toLowerCase().includes(q)
        );
        return (
          <DataTable
            data={rows}
            rowKey={(r) => r.id}
            columns={[
              {
                key: 'name',
                header: 'User',
                render: (r) => <span className="text-xs font-semibold text-[#0B2B48]">{r.fullName}</span>,
              },
              { key: 'email', header: 'Email', render: (r) => <span className="text-xs font-mono text-[#756E62]">{r.email}</span> },
              {
                key: 'role',
                header: 'Role',
                render: (r) => (
                  <span className={`text-xs font-display font-bold ${r.role === 'Admin' ? 'text-[#D92014]' : 'text-[#0B2B48]'}`}>
                    {r.role}
                  </span>
                ),
              },
              { key: 'dept', header: 'Department / Organization', render: (r) => <span className="text-xs text-[#756E62]">{r.department}</span> },
              {
                key: 'status',
                header: 'Status',
                align: 'right',
                render: (r) => <span className="text-xs font-semibold text-emerald-700">{r.status}</span>,
              },
            ]}
          />
        );
      }

      default:
        return null;
    }
  }, [isDemoMode, item.id, q]);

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

      {isDemoMode && demoContent && (
        <div className="rounded-xl border border-[#DFD9CF] bg-[#F3F1ED] px-4 py-3 text-xs text-[#0B2B48]">
          <span className="font-display font-bold tracking-wide text-[#D92014] mr-1.5">
            DEMO PREVIEW
          </span>
          Illustrative sample rows for client review. Connect Supabase to manage live records.
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Icon className="w-4 h-4 text-[#0B2B48]" />
            <span className="font-display text-sm font-bold text-[#0B2B48]">
              {demoContent ? `${item.label} Overview` : 'Module Foundation Ready'}
            </span>
          </div>

          {demoContent && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#938B7D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Filter ${item.label.toLowerCase()}...`}
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-[#F4F6F8] text-[#0B2B48] placeholder:text-slate-400 focus:bg-white focus:border-[#0B2B48] focus:outline-none w-56 transition-colors"
              />
            </div>
          )}
        </div>

        {demoContent ? (
          demoContent
        ) : (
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
        )}
      </div>
    </div>
  );
}
