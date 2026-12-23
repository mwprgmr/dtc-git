import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, RefreshCw } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatApiError } from '../lib/api';
import { Button } from '../components/ui/Button';
import { ErrorState, LoadingSpinner } from '../components/ui/StateViews';
import { NAVIGATION_ITEMS } from '../config/navigation';
import { ModuleFoundationPage } from './ModuleFoundationPage';

interface AnalyticsData {
  generatedAt: string;
  recall: { overdue: number; due30: number; due90: number; inCompliance: number; unscheduled: number };
  workOrderStatuses: Array<{ status: string; count: number }>;
  certificateStatuses: Array<{ status: string; count: number }>;
  ootStatuses: Array<{ status: string; count: number }>;
  ootSeverities: Array<{ severity: string; count: number }>;
  totals: {
    instruments: number;
    workOrders: number;
    certificates: number;
    ootEvents: number;
    referenceStandards: number;
    standardsDueSoon: number;
    asFoundFailures: number;
    asLeftPasses: number;
  };
}

const EXPORTS = [
  { key: 'instruments', label: 'Instrument Register' },
  { key: 'work-orders', label: 'Work Order History' },
  { key: 'certificates', label: 'Certificate Registry' },
  { key: 'reference-standards', label: 'Reference Standards' },
  { key: 'oot-events', label: 'OOT & CAPA Log' },
  { key: 'audit-logs', label: 'Audit Trail (latest 500)' },
];

export function ReportsHistoryPage() {
  const { isConfigured, accessToken } = useAuth();
  const navItem = NAVIGATION_ITEMS.find((i) => i.id === 'reports')!;

  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(isConfigured);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isConfigured || !accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AnalyticsData>('/api/reports/analytics', { accessToken });
      setData(res);
    } catch (err) {
      setError(formatApiError(err, 'Failed to load laboratory analytics.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isConfigured]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isConfigured) return <ModuleFoundationPage item={navItem} />;

  const handleExport = async (dataset: string) => {
    if (!accessToken) return;
    setExporting(dataset);
    setError(null);
    try {
      const res = await fetch(`/api/reports/export/${encodeURIComponent(dataset)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        throw new Error(`Export failed (${res.status}).`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dtc-${dataset}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(formatApiError(err, 'CSV export failed.'));
    } finally {
      setExporting(null);
    }
  };

  const recallChart = data
    ? [
        { bucket: 'Overdue', count: data.recall.overdue, color: '#D92014' },
        { bucket: 'Due 0-30d', count: data.recall.due30, color: '#D97706' },
        { bucket: 'Due 31-90d', count: data.recall.due90, color: '#194B78' },
        { bucket: 'Current (>90d)', count: data.recall.inCompliance, color: '#047857' },
        { bucket: 'Unscheduled', count: data.recall.unscheduled, color: '#938B7D' },
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-display font-bold tracking-[0.16em] text-[#938B7D]">QUALITY &amp; ANALYTICS</div>
          <h1 className="font-display text-2xl font-extrabold text-[#0B2B48] tracking-tight">Reports &amp; Laboratory History</h1>
          <p className="text-xs text-[#756E62] mt-0.5">Real-time PostgreSQL calibration recall forecasting, compliance summaries, and auditable CSV exports.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {error && <ErrorState message={error} onRetry={() => void load()} />}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-lg py-16"><LoadingSpinner label="Aggregating live laboratory records..." /></div>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'Registered Instruments', value: data.totals.instruments },
              { label: 'Total Work Orders', value: data.totals.workOrders },
              { label: 'Certificates Issued/Logged', value: data.totals.certificates },
              { label: 'Standards Due ≤30d', value: data.totals.standardsDueSoon },
              { label: 'As-Found Failures', value: data.totals.asFoundFailures },
              { label: 'As-Left Passes', value: data.totals.asLeftPasses },
              { label: 'OOT / CAPA Events', value: data.totals.ootEvents },
              { label: 'Reference Standards', value: data.totals.referenceStandards },
            ].map((item) => (
              <div key={item.label} className="bg-white border border-slate-200 rounded-lg p-3.5">
                <div className="text-[10px] font-display font-bold uppercase tracking-wider text-[#756E62]">{item.label}</div>
                <div className="font-mono text-2xl font-bold text-[#0B2B48] mt-1 tabular-nums">{item.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <BarChart3 className="w-4 h-4 text-[#D92014]" />
                <h2 className="font-display text-sm font-bold text-[#0B2B48]">Instrument Calibration Recall Forecast</h2>
              </div>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={recallChart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                    <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: '#756E62' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#756E62' }} />
                    <Tooltip />
                    <Bar dataKey="count" radius={[3, 3, 0, 0]} maxBarSize={42}>
                      {recallChart.map((entry) => (
                        <Cell key={entry.bucket} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <BarChart3 className="w-4 h-4 text-[#0B2B48]" />
                <h2 className="font-display text-sm font-bold text-[#0B2B48]">Work Order Lifecycle Distribution</h2>
              </div>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.workOrderStatuses} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                    <XAxis dataKey="status" tick={{ fontSize: 10, fill: '#756E62' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#756E62' }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0B2B48" radius={[3, 3, 0, 0]} maxBarSize={42} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <h2 className="font-display text-sm font-bold text-[#0B2B48] mb-3">Audited CSV Exports</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {EXPORTS.map((exp) => (
                <button
                  key={exp.key}
                  type="button"
                  onClick={() => void handleExport(exp.key)}
                  disabled={exporting === exp.key}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded border border-slate-200 hover:border-[#0B2B48] hover:bg-[#F4F6F8] text-left transition-colors cursor-pointer disabled:opacity-60"
                >
                  <span className="text-xs font-semibold text-[#0B2B48]">{exp.label}</span>
                  <Download className="w-3.5 h-3.5 text-[#D92014] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
