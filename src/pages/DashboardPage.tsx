import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Search,
  X,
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
import { ApiError, apiRequest, formatApiError } from '../lib/api';
import { supabase } from '../lib/supabase';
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
  draft: { label: 'Draft', className: 'text-[#756E62]' },
  scheduled: { label: 'Scheduled', className: 'text-[#0B2B48] font-medium' },
  in_progress: { label: 'In Progress', className: 'text-[#113A5F] font-semibold' },
  pending_qa: { label: 'Pending QA', className: 'text-amber-700 font-semibold' },
  completed: { label: 'Completed', className: 'text-emerald-700 font-semibold' },
  cancelled: { label: 'Cancelled', className: 'text-slate-400' },
};

const FILTER_OPTIONS: Array<{ value: 'all' | WorkOrderStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pending_qa', label: 'Pending QA' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'completed', label: 'Completed' },
];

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
  const { accessToken, isConfigured, profile, effectiveRole } = useAuth();

  const [monthsWindow, setMonthsWindow] = useState<6 | 12>(6);
  const [statusFilter, setStatusFilter] = useState<'all' | WorkOrderStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<RecentWorkOrder | null>(null);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [activity, setActivity] = useState<ActivityDataPoint[]>([]);
  const [recentWorkOrders, setRecentWorkOrders] = useState<RecentWorkOrder[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [loading, setLoading] = useState<boolean>(isConfigured);
  const [error, setError] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [workOrdersError, setWorkOrdersError] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const loadSummaryDirect = useCallback(async (): Promise<DashboardSummary> => {
    if (!supabase) throw new Error('Supabase client is not initialized.');
    const { data, error: rpcErr } = await supabase.rpc('get_dashboard_summary', {
      p_due_window_days: 30,
    });
    if (!rpcErr) {
      const obj = (data as Record<string, unknown> | null) || {};
      return {
        total_instruments: Number(obj.total_instruments ?? 0),
        active_work_orders: Number(obj.active_work_orders ?? 0),
        completed_calibrations: Number(obj.completed_calibrations ?? 0),
        upcoming_due: Number(obj.upcoming_due ?? 0),
        overdue_instruments: Number(obj.overdue_instruments ?? 0),
        pending_qa_approvals: Number(obj.pending_qa_approvals ?? 0),
      };
    }

    // If RPC is missing from schema cache (PGRST202), compute exact RLS-scoped counts directly
    if (rpcErr.code === 'PGRST202') {
      const today = new Date().toISOString().slice(0, 10);
      const dueEnd = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const [totalInst, activeWo, completedWo, upcomingInst, overdueInst, pendingQa] = await Promise.all([
        supabase.from('instruments').select('id', { count: 'exact' }).neq('status', 'retired').limit(0),
        supabase
          .from('work_orders')
          .select('id', { count: 'exact' })
          .in('status', ['draft', 'scheduled', 'in_progress', 'pending_qa'])
          .limit(0),
        supabase.from('work_orders').select('id', { count: 'exact' }).eq('status', 'completed').limit(0),
        supabase
          .from('instruments')
          .select('id', { count: 'exact' })
          .neq('status', 'retired')
          .gte('next_due_date', today)
          .lte('next_due_date', dueEnd)
          .limit(0),
        supabase
          .from('instruments')
          .select('id', { count: 'exact' })
          .neq('status', 'retired')
          .lt('next_due_date', today)
          .limit(0),
        supabase.from('work_orders').select('id', { count: 'exact' }).eq('status', 'pending_qa').limit(0),
      ]);
      const firstErr =
        totalInst.error ||
        activeWo.error ||
        completedWo.error ||
        upcomingInst.error ||
        overdueInst.error ||
        pendingQa.error;
      if (firstErr) throw firstErr;
      return {
        total_instruments: totalInst.count ?? 0,
        active_work_orders: activeWo.count ?? 0,
        completed_calibrations: completedWo.count ?? 0,
        upcoming_due: upcomingInst.count ?? 0,
        overdue_instruments: overdueInst.count ?? 0,
        pending_qa_approvals: pendingQa.count ?? 0,
      };
    }

    throw rpcErr;
  }, []);

  const loadActivityDirect = useCallback(async (months: number): Promise<ActivityDataPoint[]> => {
    if (!supabase) throw new Error('Supabase client is not initialized.');
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
    const { data, error: qErr } = await supabase
      .from('work_orders')
      .select('id, status, scheduled_date, completed_at, created_at')
      .gte('created_at', start.toISOString())
      .order('created_at', { ascending: true });
    if (qErr) throw qErr;

    const buckets = new Map<string, ActivityDataPoint>();
    for (let i = 0; i < months; i++) {
      const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
      buckets.set(key, { month: label, scheduled: 0, completed: 0 });
    }
    for (const row of data || []) {
      if (row.created_at) {
        const rd = new Date(row.created_at);
        const k = `${rd.getUTCFullYear()}-${String(rd.getUTCMonth() + 1).padStart(2, '0')}`;
        const b = buckets.get(k);
        if (b) b.scheduled += 1;
      }
      if (row.status === 'completed' && row.completed_at) {
        const cd = new Date(row.completed_at);
        const ck = `${cd.getUTCFullYear()}-${String(cd.getUTCMonth() + 1).padStart(2, '0')}`;
        const cb = buckets.get(ck);
        if (cb) cb.completed += 1;
      }
    }
    return Array.from(buckets.values());
  }, []);

  const loadWorkOrdersDirect = useCallback(async (): Promise<RecentWorkOrder[]> => {
    if (!supabase) throw new Error('Supabase client is not initialized.');
    const { data, error: qErr } = await supabase
      .from('work_orders')
      .select(
        `
        id,
        reference_code,
        status,
        priority,
        scheduled_date,
        due_date,
        created_at,
        customer:customers(name),
        instrument:instruments(name, asset_tag),
        assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)
      `
      )
      .order('created_at', { ascending: false })
      .limit(8);
    if (qErr) throw qErr;
    return (data as unknown as RecentWorkOrder[]) || [];
  }, []);

  const loadNotificationsDirect = useCallback(async (): Promise<AppNotification[]> => {
    if (!supabase || !profile?.id) return [];
    const { data, error: qErr } = await supabase
      .from('notifications')
      .select('id, title, message, category, is_read, created_at')
      .eq('recipient_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(15);
    if (qErr) throw qErr;
    return (data as AppNotification[]) || [];
  }, [profile?.id]);

  const loadDashboard = useCallback(async () => {
    if (!isConfigured || !accessToken) {
      setLoading(false);
      setSummary(null);
      setActivity([]);
      setRecentWorkOrders([]);
      setNotifications([]);
      setError(null);
      setSummaryError(null);
      setActivityError(null);
      setWorkOrdersError(null);
      return;
    }

    const isBackendMissing = (err: unknown) =>
      err instanceof ApiError && err.code === 'SUPABASE_NOT_CONFIGURED';

    setLoading(true);
    setError(null);
    setSummaryError(null);
    setActivityError(null);
    setWorkOrdersError(null);

    try {
      const [summaryRes, activityRes, workOrdersRes, notificationsRes] = await Promise.allSettled([
        apiRequest<{ summary: DashboardSummary }>('/api/dashboard/summary?dueWindowDays=30', {
          accessToken,
        })
          .then((r) => r.summary)
          .catch((e) => (isBackendMissing(e) && supabase ? loadSummaryDirect() : Promise.reject(e))),
        apiRequest<{ activity: ActivityDataPoint[] }>(
          `/api/dashboard/activity?months=${monthsWindow}`,
          { accessToken }
        )
          .then((r) => r.activity)
          .catch((e) =>
            isBackendMissing(e) && supabase ? loadActivityDirect(monthsWindow) : Promise.reject(e)
          ),
        apiRequest<{ workOrders: RecentWorkOrder[] }>('/api/work-orders/recent?limit=8', {
          accessToken,
        })
          .then((r) => r.workOrders)
          .catch((e) => (isBackendMissing(e) && supabase ? loadWorkOrdersDirect() : Promise.reject(e))),
        apiRequest<{ notifications: AppNotification[] }>('/api/notifications', {
          accessToken,
        })
          .then((r) => r.notifications)
          .catch((e) =>
            isBackendMissing(e) && supabase ? loadNotificationsDirect() : Promise.reject(e)
          ),
      ]);

      const errors: string[] = [];

      if (summaryRes.status === 'fulfilled') {
        setSummary(summaryRes.value);
      } else {
        setSummary(null);
        const msg = formatApiError(summaryRes.reason, 'Failed to load summary metrics.');
        setSummaryError(msg);
        errors.push(`Summary: ${msg}`);
      }

      if (activityRes.status === 'fulfilled') {
        setActivity(activityRes.value);
      } else {
        setActivity([]);
        const msg = formatApiError(activityRes.reason, 'Failed to load calibration activity.');
        setActivityError(msg);
        errors.push(`Activity: ${msg}`);
      }

      if (workOrdersRes.status === 'fulfilled') {
        setRecentWorkOrders(workOrdersRes.value);
      } else {
        setRecentWorkOrders([]);
        const msg = formatApiError(workOrdersRes.reason, 'Failed to load recent work orders.');
        setWorkOrdersError(msg);
        errors.push(`Work Orders: ${msg}`);
      }

      if (notificationsRes.status === 'fulfilled') {
        setNotifications(notificationsRes.value);
      } else {
        setNotifications([]);
        const msg = formatApiError(notificationsRes.reason, 'Failed to load notifications.');
        errors.push(`Notifications: ${msg}`);
      }

      if (errors.length > 0) {
        setError(errors.join(' | '));
      }
    } catch (err) {
      setError(formatApiError(err, 'Unable to retrieve dashboard data from Supabase.'));
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    isConfigured,
    loadActivityDirect,
    loadNotificationsDirect,
    loadSummaryDirect,
    loadWorkOrdersDirect,
    monthsWindow,
  ]);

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
      }).catch(async (e) => {
        if (e instanceof ApiError && e.code === 'SUPABASE_NOT_CONFIGURED' && supabase && profile?.id) {
          const { error: uErr } = await supabase
            .from('notifications')
            .update({ is_read: true })
            .eq('id', id)
            .eq('recipient_id', profile.id);
          if (uErr) throw uErr;
          return;
        }
        throw e;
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

  const filteredWorkOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recentWorkOrders.filter((row) => {
      const matchesStatus = statusFilter === 'all' || row.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        (row.reference_code || '').toLowerCase().includes(q) ||
        (row.instrument?.name || '').toLowerCase().includes(q) ||
        (row.instrument?.asset_tag || '').toLowerCase().includes(q) ||
        (row.customer?.name || '').toLowerCase().includes(q)
      );
    });
  }, [recentWorkOrders, searchQuery, statusFilter]);

  const columns: TableColumn<RecentWorkOrder>[] = [
    {
      key: 'reference',
      header: 'Reference',
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-[#0B2B48] tabular-nums">
          {row.reference_code || row.id.slice(0, 8)}
        </span>
      ),
    },
    {
      key: 'instrument',
      header: 'Instrument',
      render: (row) => (
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#0B2B48] truncate max-w-[200px]">
            {row.instrument?.name || '—'}
          </div>
          {row.instrument?.asset_tag && (
            <div className="text-[11px] text-[#756E62] font-mono tabular-nums">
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
        <span className="text-xs text-[#756E62]">
          {row.assigned_technician?.full_name || 'Unassigned'}
        </span>
      ),
    },
    {
      key: 'due_date',
      header: 'Due Date',
      align: 'right',
      render: (row) => (
        <span className="text-xs text-[#756E62] font-mono tabular-nums">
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
  const showData = isConfigured;
  const greetingName = profile?.full_name?.trim().split(' ')[0];

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-enter-up">
        <div>
          <div className="text-xs font-display font-bold tracking-[0.16em] text-[#938B7D] mb-1">
            DORAR TAMMAM CONTRACTING EST · RIYADH
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B2B48] tracking-tight">
            {greetingName ? `Welcome back, ${greetingName}` : 'Laboratory Operations Dashboard'}
          </h1>
          <p className="text-sm text-[#756E62] mt-1">
            Calibration workload, equipment due dates, and quality approvals
            {effectiveRole ? ` · ${effectiveRole} view` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadDashboard()}
            disabled={loading}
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

      {/* Global error state */}
      {error && (
        <div className="bg-white border border-red-200 rounded-xl">
          <ErrorState
            title="Unable to fetch live laboratory metrics"
            message={error}
            onRetry={() => void loadDashboard()}
          />
        </div>
      )}

      {/* 6 Staggered Animated KPI Cards */}
      <section
        aria-label="Key laboratory metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4"
      >
        <StatCard
          label="Total Instruments"
          value={showData && !summaryError && summary ? summary.total_instruments : null}
          caption="Active registered equipment"
          icon={Gauge}
          isLoading={loading}
          delayMs={0}
        />
        <StatCard
          label="Active Work Orders"
          value={showData && !summaryError && summary ? summary.active_work_orders : null}
          caption="Draft, scheduled, in progress, or QA"
          icon={ClipboardList}
          isLoading={loading}
          delayMs={45}
        />
        <StatCard
          label="Completed Calibrations"
          value={showData && !summaryError && summary ? summary.completed_calibrations : null}
          caption="Work orders marked completed"
          icon={CheckCircle2}
          tone="success"
          isLoading={loading}
          delayMs={90}
        />
        <StatCard
          label="Upcoming Due Dates"
          value={showData && !summaryError && summary ? summary.upcoming_due : null}
          caption="Instruments due within 30 days"
          icon={CalendarClock}
          tone="warning"
          isLoading={loading}
          delayMs={135}
        />
        <StatCard
          label="Overdue Instruments"
          value={showData && !summaryError && summary ? summary.overdue_instruments : null}
          caption="Past recorded next due date"
          icon={AlertTriangle}
          tone="danger"
          isLoading={loading}
          delayMs={180}
        />
        <StatCard
          label="Pending QA Approvals"
          value={showData && !summaryError && summary ? summary.pending_qa_approvals : null}
          caption="Awaiting quality review"
          icon={ClipboardCheck}
          tone="warning"
          isLoading={loading}
          delayMs={225}
        />
      </section>

      {/* Activity Chart + Recent Notifications */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        <div
          className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col animate-enter-up"
          style={{ animationDelay: '180ms' }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B2B48] tracking-tight">
                Calibration Activity
              </h2>
              <p className="text-xs text-[#756E62] mt-0.5">
                Monthly work orders created versus completed in Supabase
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-[#F4F6F8] border border-slate-200/80 rounded-lg self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setMonthsWindow(6)}
                className={`px-3 py-1 text-xs font-display font-bold tracking-wide rounded-md transition-all duration-150 whitespace-nowrap ${
                  monthsWindow === 6
                    ? 'bg-[#0B2B48] text-white shadow-xs'
                    : 'text-[#756E62] hover:text-[#0B2B48]'
                }`}
              >
                6 Months
              </button>
              <button
                type="button"
                onClick={() => setMonthsWindow(12)}
                className={`px-3 py-1 text-xs font-display font-bold tracking-wide rounded-md transition-all duration-150 whitespace-nowrap ${
                  monthsWindow === 12
                    ? 'bg-[#0B2B48] text-white shadow-xs'
                    : 'text-[#756E62] hover:text-[#0B2B48]'
                }`}
              >
                12 Months
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-[270px] flex flex-col justify-center">
            {loading ? (
              <div className="h-[270px] rounded-lg bg-slate-100 animate-pulse" />
            ) : !showData ? (
              <EmptyState
                icon={<BarChart3 className="w-5 h-5" />}
                title="Activity chart awaiting database connection"
                description="Once Supabase is connected and work orders are recorded, monthly activity trends will render here."
              />
            ) : activityError ? (
              <ErrorState
                title="Unable to load calibration activity"
                message={activityError}
                onRetry={() => void loadDashboard()}
              />
            ) : !hasActivityValues ? (
              <EmptyState
                icon={<BarChart3 className="w-5 h-5" />}
                title="No calibration activity in this period"
                description={`No work orders were created or completed over the last ${monthsWindow} months.`}
              />
            ) : (
              <ResponsiveContainer width="100%" height={270}>
                <BarChart data={activity} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 11, fill: '#756E62', fontWeight: 500 }}
                    axisLine={{ stroke: '#E5E7EB' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#756E62' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(11, 43, 72, 0.04)' }}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#DFD9CF',
                      borderRadius: '10px',
                      fontSize: '12px',
                      boxShadow: '0 8px 24px -8px rgba(11, 43, 72, 0.15)',
                    }}
                  />
                  <Bar
                    dataKey="scheduled"
                    name="Created / Scheduled"
                    fill="#0B2B48"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={26}
                    animationDuration={500}
                  />
                  <Bar
                    dataKey="completed"
                    name="Completed"
                    fill="#D92014"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={26}
                    animationDuration={650}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
          {showData && hasActivityValues && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-5 text-xs text-[#756E62]">
              <span className="inline-flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0B2B48]" aria-hidden="true" />
                Created / Scheduled
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#D92014]" aria-hidden="true" />
                Completed
              </span>
            </div>
          )}
        </div>

        {/* Notifications Panel */}
        <div
          className="bg-white border border-slate-200 rounded-xl flex flex-col animate-enter-up"
          style={{ animationDelay: '220ms' }}
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B2B48] tracking-tight">
                Recent Notifications
              </h2>
              <p className="text-xs text-[#756E62] mt-0.5">Account-scoped alerts</p>
            </div>
            <span className="text-xs font-mono font-semibold text-[#D92014] tabular-nums">
              {showData ? notifications.filter((n) => !n.is_read).length : '—'} unread
            </span>
          </div>

          <div className="flex-1 overflow-y-auto scrollbar-subtle max-h-[340px]">
            {loading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="space-y-1.5">
                    <div className="h-3.5 w-3/4 bg-slate-200/70 rounded animate-pulse" />
                    <div className="h-3 w-full bg-slate-100 rounded animate-pulse" />
                  </div>
                ))}
              </div>
            ) : !showData ? (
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
                    className={`px-5 py-3.5 text-xs transition-colors ${
                      item.is_read ? 'bg-white' : 'bg-[#FEF2F1]/55'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#0B2B48]">{item.title}</div>
                        <p className="text-slate-600 mt-0.5 leading-relaxed">{item.message}</p>
                        <div className="text-[11px] text-[#938B7D] mt-1 font-mono tabular-nums">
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
                          className="p-1.5 rounded-md text-[#D92014] hover:bg-[#D92014] hover:text-white shrink-0 transition-colors disabled:opacity-50"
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

      {/* Interactive Recent Work Orders Table */}
      <section
        className="bg-white border border-slate-200 rounded-xl overflow-hidden animate-enter-up"
        style={{ animationDelay: '260ms' }}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#0B2B48] tracking-tight">
              Recent Work Orders
            </h2>
            <p className="text-xs text-[#756E62] mt-0.5">
              Click any row to inspect details · Filter by lifecycle status or search by reference
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#938B7D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search orders..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-[#F4F6F8] text-[#0B2B48] placeholder:text-slate-400 focus:bg-white focus:border-[#0B2B48] focus:outline-none w-full sm:w-48 transition-colors"
              />
            </div>

            <div className="inline-flex items-center p-0.5 bg-[#F4F6F8] border border-slate-200/80 rounded-lg overflow-x-auto">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-all duration-150 ${
                    statusFilter === opt.value
                      ? 'bg-white text-[#0B2B48] shadow-xs'
                      : 'text-[#756E62] hover:text-[#0B2B48]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <DataTable<RecentWorkOrder>
          columns={columns}
          data={filteredWorkOrders}
          rowKey={(row) => row.id}
          isLoading={loading}
          error={isConfigured ? workOrdersError : null}
          onRetry={() => void loadDashboard()}
          onRowClick={(row) => setSelectedOrder(row)}
          emptyTitle={
            recentWorkOrders.length > 0
              ? 'No matching work orders'
              : showData
                ? 'No work orders recorded yet'
                : 'Database connection required'
          }
          emptyDescription={
            recentWorkOrders.length > 0
              ? 'Try clearing your search query or switching the status filter.'
              : 'Work orders recorded in Supabase will appear here automatically.'
          }
        />
      </section>

      {/* Interactive Work Order Slide-Over Detail Drawer */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Work order details"
        >
          <div
            className="fixed inset-0 bg-[#061829]/45 backdrop-blur-[1px] animate-enter-fade"
            onClick={() => setSelectedOrder(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 p-6 flex flex-col animate-slide-right">
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200">
              <div>
                <div className="text-[11px] font-mono font-semibold text-[#D92014] tabular-nums">
                  {selectedOrder.reference_code || selectedOrder.id.slice(0, 8)}
                </div>
                <h3 className="font-display text-xl font-extrabold text-[#0B2B48] mt-1">
                  {selectedOrder.instrument?.name || 'Work Order'}
                </h3>
                <p className="text-xs text-[#756E62] mt-0.5">{selectedOrder.customer?.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label="Close detail drawer"
                className="p-1.5 rounded-lg text-slate-400 hover:text-[#0B2B48] hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="py-5 space-y-4 text-sm flex-1 overflow-y-auto">
              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <dt className="text-xs font-semibold text-[#756E62]">Asset Tag</dt>
                <dd className="font-mono text-xs font-semibold text-[#0B2B48]">
                  {selectedOrder.instrument?.asset_tag || '—'}
                </dd>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <dt className="text-xs font-semibold text-[#756E62]">Lifecycle Status</dt>
                <dd className={`text-xs ${WORK_ORDER_STATUS_LABELS[selectedOrder.status].className}`}>
                  {WORK_ORDER_STATUS_LABELS[selectedOrder.status].label}
                </dd>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <dt className="text-xs font-semibold text-[#756E62]">Priority</dt>
                <dd className="text-xs font-semibold text-[#0B2B48] capitalize">
                  {selectedOrder.priority}
                </dd>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <dt className="text-xs font-semibold text-[#756E62]">Assigned Technician</dt>
                <dd className="text-xs text-[#0B2B48]">
                  {selectedOrder.assigned_technician?.full_name || 'Unassigned'}
                </dd>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <dt className="text-xs font-semibold text-[#756E62]">Scheduled Date</dt>
                <dd className="font-mono text-xs text-[#0B2B48] tabular-nums">
                  {formatDate(selectedOrder.scheduled_date)}
                </dd>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <dt className="text-xs font-semibold text-[#756E62]">Due Date</dt>
                <dd className="font-mono text-xs text-[#0B2B48] tabular-nums">
                  {formatDate(selectedOrder.due_date)}
                </dd>
              </div>
            </dl>

            <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setSelectedOrder(null)}>
                Close
              </Button>
              <Link to="/work-orders" onClick={() => setSelectedOrder(null)}>
                <Button variant="navy" size="sm">
                  Open Work Orders
                </Button>
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
