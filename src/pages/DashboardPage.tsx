import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Database,
  Gauge,
  RefreshCw,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type {
  ActivityDataPoint,
  AppNotification,
  DashboardSummary,
  RecentWorkOrder,
  WorkOrderStatus,
} from '../types/database';
import { StatCard } from '../components/ui/StatCard';
import { DataTable, type TableColumn } from '../components/ui/DataTable';
import { EmptyState, ErrorState } from '../components/ui/StateViews';
import { Button } from '../components/ui/Button';

const WORK_ORDER_STATUS_LABELS: Record<WorkOrderStatus, { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'text-slate-600' },
  scheduled: { label: 'Scheduled', className: 'text-blue-700' },
  in_progress: { label: 'In Progress', className: 'text-blue-800 font-medium' },
  pending_qa: { label: 'Pending QA', className: 'text-amber-700 font-medium' },
  completed: { label: 'Completed', className: 'text-emerald-700 font-medium' },
  cancelled: { label: 'Cancelled', className: 'text-slate-400' },
};

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function DashboardPage() {
  const { accessToken, isConfigured, isLayoutPreview, profile, effectiveRole } = useAuth();

  const [monthsWindow, setMonthsWindow] = useState<6 | 12>(6);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [activity, setActivity] = useState<ActivityDataPoint[]>([]);
  const [recentWorkOrders, setRecentWorkOrders] = useState<RecentWorkOrder[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [loading, setLoading] = useState<boolean>(isConfigured);
  const [error, setError] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!isConfigured || !accessToken) {
      setLoading(false);
      setSummary(null);
      setActivity([]);
      setRecentWorkOrders([]);
      setNotifications([]);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [summaryRes, activityRes, workOrdersRes, notificationsRes] = await Promise.all([
        apiRequest<{ summary: DashboardSummary }>('/api/dashboard/summary?dueWindowDays=30', {
          accessToken,
        }),
        apiRequest<{ activity: ActivityDataPoint[] }>(
          `/api/dashboard/activity?months=${monthsWindow}`,
          { accessToken }
        ),
        apiRequest<{ workOrders: RecentWorkOrder[] }>('/api/work-orders/recent?limit=8', {
          accessToken,
        }),
        apiRequest<{ notifications: AppNotification[] }>('/api/notifications', {
          accessToken,
        }),
      ]);

      setSummary(summaryRes.summary);
      setActivity(activityRes.activity);
      setRecentWorkOrders(workOrdersRes.workOrders);
      setNotifications(notificationsRes.notifications);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to retrieve dashboard data from Supabase.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [accessToken, isConfigured, monthsWindow]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleMarkNotificationRead = async (id: string) => {
    if (!accessToken) return;
    setMarkingId(id);
    try {
      await apiRequest(`/api/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
        accessToken,
      });
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? { ...item, is_read: true } : item))
      );
    } catch {
      // Keep UI unchanged on failure
    } finally {
      setMarkingId(null);
    }
  };

  const columns: TableColumn<RecentWorkOrder>[] = [
    {
      key: 'reference',
      header: 'Reference',
      render: (row) => (
        <span className="font-mono text-xs font-medium text-slate-900 tabular-nums">
          {row.reference_code || row.id.slice(0, 8)}
        </span>
      ),
    },
    {
      key: 'instrument',
      header: 'Instrument',
      render: (row) => (
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-900 truncate max-w-[200px]">
            {row.instrument?.name || '—'}
          </div>
          {row.instrument?.asset_tag && (
            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
              {row.instrument.asset_tag}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (row) => (
        <span className="text-xs text-slate-700">{row.customer?.name || '—'}</span>
      ),
    },
    {
      key: 'technician',
      header: 'Assigned To',
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.assigned_technician?.full_name || 'Unassigned'}
        </span>
      ),
    },
    {
      key: 'due_date',
      header: 'Due Date',
      align: 'right',
      render: (row) => (
        <span className="text-xs text-slate-600 font-mono tabular-nums">
          {formatDate(row.due_date || row.scheduled_date)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'right',
      render: (row) => {
        const meta = WORK_ORDER_STATUS_LABELS[row.status];
        return <span className={`text-xs ${meta.className}`}>{meta.label}</span>;
      },
    },
  ];

  const hasActivityValues = activity.some((point) => point.scheduled > 0 || point.completed > 0);
  const greetingName = profile?.full_name?.trim().split(' ')[0];

  return (
    <div className="space-y-6">
      {/* Page header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            {greetingName ? `Welcome back, ${greetingName}` : 'Laboratory Dashboard'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Dorar Tammam Contracting EST · Calibration operations overview
            {effectiveRole ? ` · ${effectiveRole} view` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadDashboard()}
            disabled={!isConfigured || loading}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          {!isConfigured && (
            <Link to="/settings">
              <Button variant="primary" size="sm">
                <Database className="w-3.5 h-3.5" />
                Connect Supabase
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Honest setup notice when viewing shell before Supabase configuration */}
      {isLayoutPreview && !isConfigured && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-blue-950 leading-relaxed">
            <span className="font-semibold">Foundation Preview Mode:</span> No Supabase database is
            connected yet. All KPI counts, charts, work orders, and notifications remain empty until
            your environment variables and PostgreSQL migrations are applied.
          </div>
          <Link
            to="/settings"
            className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            View Setup Guide →
          </Link>
        </div>
      )}

      {/* Global API error banner when Supabase query fails */}
      {error && (
        <div className="bg-white border border-red-200 rounded-xl">
          <ErrorState
            title="Unable to fetch live laboratory metrics"
            message={error}
            onRetry={() => void loadDashboard()}
          />
        </div>
      )}

      {/* 6 KPI Summary Cards */}
      <section aria-label="Key laboratory metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <StatCard
          label="Total Instruments"
          value={isConfigured ? (summary?.total_instruments ?? 0) : null}
          caption="Active registered equipment"
          icon={Gauge}
          isLoading={loading}
        />
        <StatCard
          label="Active Work Orders"
          value={isConfigured ? (summary?.active_work_orders ?? 0) : null}
          caption="Draft, scheduled, in progress, or QA"
          icon={ClipboardList}
          isLoading={loading}
        />
        <StatCard
          label="Completed Calibrations"
          value={isConfigured ? (summary?.completed_calibrations ?? 0) : null}
          caption="Work orders marked completed"
          icon={CheckCircle2}
          tone="success"
          isLoading={loading}
        />
        <StatCard
          label="Upcoming Due Dates"
          value={isConfigured ? (summary?.upcoming_due ?? 0) : null}
          caption="Instruments due within 30 days"
          icon={CalendarClock}
          tone="warning"
          isLoading={loading}
        />
        <StatCard
          label="Overdue Instruments"
          value={isConfigured ? (summary?.overdue_instruments ?? 0) : null}
          caption="Past recorded next due date"
          icon={AlertTriangle}
          tone="danger"
          isLoading={loading}
        />
        <StatCard
          label="Pending QA Approvals"
          value={isConfigured ? (summary?.pending_qa_approvals ?? 0) : null}
          caption="Awaiting quality review"
          icon={ClipboardCheck}
          tone="warning"
          isLoading={loading}
        />
      </section>

      {/* Activity Chart + Recent Notifications split */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        {/* Calibration Activity Chart */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Calibration Activity</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Monthly work orders created versus completed in Supabase
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setMonthsWindow(6)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  monthsWindow === 6
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                6 Months
              </button>
              <button
                type="button"
                onClick={() => setMonthsWindow(12)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  monthsWindow === 12
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                12 Months
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-[260px] flex flex-col justify-center">
            {loading ? (
              <div className="h-[260px] rounded-lg bg-slate-100 animate-pulse" />
            ) : !isConfigured ? (
              <EmptyState
                icon={<BarChart3 className="w-5 h-5" />}
                title="Activity chart awaiting database connection"
                description="Once Supabase is connected and work orders are recorded, monthly activity trends will render here."
              />
            ) : !hasActivityValues ? (
              <EmptyState
                icon={<BarChart3 className="w-5 h-5" />}
                title="No calibration activity in this period"
                description={`No work orders were created or completed over the last ${monthsWindow} months.`}
              />
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={activity} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="scheduled"
                    name="Created / Scheduled"
                    fill="#94A3B8"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="completed"
                    name="Completed"
                    fill="#1D4ED8"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Recent Notifications */}
        <div className="bg-white border border-slate-200 rounded-xl flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Notifications</h2>
              <p className="text-xs text-slate-500 mt-0.5">Account-scoped alerts</p>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {isConfigured ? notifications.filter((n) => !n.is_read).length : '—'} unread
            </span>
          </div>

          <div className="flex-1 overflow-y-auto scrollbar-subtle max-h-[320px]">
            {loading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="space-y-1.5">
                    <div className="h-3.5 w-3/4 bg-slate-200/70 rounded animate-pulse" />
                    <div className="h-3 w-full bg-slate-100 rounded animate-pulse" />
                  </div>
                ))}
              </div>
            ) : !isConfigured ? (
              <EmptyState
                icon={<Bell className="w-5 h-5" />}
                title="Notifications unavailable"
                description="Connect Supabase Auth and PostgreSQL to receive work order and QA review alerts."
              />
            ) : notifications.length === 0 ? (
              <EmptyState
                icon={<Bell className="w-5 h-5" />}
                title="No notifications yet"
                description="You are all caught up. Updates related to your role will appear here."
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {notifications.map((item) => (
                  <li
                    key={item.id}
                    className={`px-5 py-3.5 text-xs ${item.is_read ? 'bg-white' : 'bg-blue-50/40'}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900">{item.title}</div>
                        <p className="text-slate-600 mt-0.5 leading-relaxed">{item.message}</p>
                        <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                          {formatDate(item.created_at)} · {item.category}
                        </div>
                      </div>
                      {!item.is_read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkNotificationRead(item.id)}
                          disabled={markingId === item.id}
                          title="Mark as read"
                          aria-label="Mark notification as read"
                          className="p-1 rounded text-blue-700 hover:bg-blue-100 shrink-0 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Recent Work Orders Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Recent Work Orders</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest records scoped by your account role and Row Level Security
            </p>
          </div>
          <Link
            to="/work-orders"
            className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            View all work orders →
          </Link>
        </div>

        <DataTable<RecentWorkOrder>
          columns={columns}
          data={recentWorkOrders}
          rowKey={(row) => row.id}
          isLoading={loading}
          error={isConfigured ? error : null}
          onRetry={() => void loadDashboard()}
          emptyTitle={isConfigured ? 'No work orders recorded yet' : 'Database connection required'}
          emptyDescription={
            isConfigured
              ? 'Work orders created in Supabase will appear in this table automatically.'
              : 'Configure Supabase environment variables and run the initial database migration to load work orders.'
          }
          emptyAction={
            !isConfigured ? (
              <Link to="/settings">
                <Button variant="secondary" size="sm">
                  Open Setup Instructions
                </Button>
              </Link>
            ) : undefined
          }
        />
      </section>
    </div>
  );
}
