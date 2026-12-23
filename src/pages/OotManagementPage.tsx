import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatApiError } from '../lib/api';
import type { InstrumentRecord, OotEventRecord, OotSeverity, OotStatus, RecentWorkOrder, UserRole } from '../types/database';
import { DataTable } from '../components/ui/DataTable';
import { Button } from '../components/ui/Button';
import { NAVIGATION_ITEMS } from '../config/navigation';
import { ModuleFoundationPage } from './ModuleFoundationPage';

export function OotManagementPage() {
  const { isConfigured, accessToken, effectiveRole } = useAuth();
  const navItem = NAVIGATION_ITEMS.find((i) => i.id === 'oot-management')!;
  const canDelete = effectiveRole === 'Admin' || effectiveRole === 'Manager';

  const [events, setEvents] = useState<OotEventRecord[]>([]);
  const [instruments, setInstruments] = useState<InstrumentRecord[]>([]);
  const [workOrders, setWorkOrders] = useState<RecentWorkOrder[]>([]);
  const [staff, setStaff] = useState<Array<{ id: string; full_name: string; role: UserRole }>>([]);
  const [loading, setLoading] = useState(isConfigured);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<OotEventRecord | null>(null);
  const [instrumentId, setInstrumentId] = useState('');
  const [workOrderId, setWorkOrderId] = useState('');
  const [severity, setSeverity] = useState<OotSeverity>('major');
  const [status, setStatus] = useState<OotStatus>('open');
  const [description, setDescription] = useState('');
  const [asFoundSummary, setAsFoundSummary] = useState('');
  const [impactNotes, setImpactNotes] = useState('');
  const [rootCause, setRootCause] = useState('');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [preventiveAction, setPreventiveAction] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!isConfigured || !accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [evRes, instRes, woRes, staffRes] = await Promise.all([
        apiRequest<{ ootEvents: OotEventRecord[] }>('/api/oot-events', { accessToken }),
        apiRequest<{ instruments: InstrumentRecord[] }>('/api/instruments', { accessToken }),
        apiRequest<{ workOrders: RecentWorkOrder[] }>('/api/work-orders', { accessToken }),
        ['Admin', 'Manager', 'QA'].includes(effectiveRole || '')
          ? apiRequest<{ staff: Array<{ id: string; full_name: string; role: UserRole }> }>('/api/staff/assignable', { accessToken })
          : Promise.resolve({ staff: [] }),
      ]);
      setEvents(evRes.ootEvents);
      setInstruments(instRes.instruments);
      setWorkOrders(woRes.workOrders);
      setStaff(staffRes.staff);
    } catch (err) {
      setError(formatApiError(err, 'Failed to load OOT events.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, effectiveRole, isConfigured]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isConfigured) return <ModuleFoundationPage item={navItem} />;

  const openCreate = () => {
    setEditing(null);
    setInstrumentId('');
    setWorkOrderId('');
    setSeverity('major');
    setStatus('open');
    setDescription('');
    setAsFoundSummary('');
    setImpactNotes('');
    setRootCause('');
    setCorrectiveAction('');
    setPreventiveAction('');
    setAssignedTo('');
    setDueDate('');
    setShowForm(true);
  };

  const openEdit = (ev: OotEventRecord) => {
    setEditing(ev);
    setInstrumentId(ev.instrument_id);
    setWorkOrderId(ev.work_order_id || '');
    setSeverity(ev.severity || 'major');
    setStatus(ev.status);
    setDescription(ev.description);
    setAsFoundSummary(ev.as_found_summary || '');
    setImpactNotes(ev.impact_notes || '');
    setRootCause(ev.root_cause || '');
    setCorrectiveAction(ev.corrective_action || '');
    setPreventiveAction(ev.preventive_action || '');
    setAssignedTo(ev.assigned_to || '');
    setDueDate(ev.due_date || '');
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await apiRequest(`/api/oot-events/${encodeURIComponent(editing.id)}`, {
          method: 'PATCH',
          accessToken,
          body: {
            status,
            severity,
            description,
            as_found_summary: asFoundSummary || null,
            impact_notes: impactNotes || null,
            root_cause: rootCause || null,
            corrective_action: correctiveAction || null,
            preventive_action: preventiveAction || null,
            assigned_to: assignedTo || null,
            due_date: dueDate || null,
          },
        });
      } else {
        await apiRequest('/api/oot-events', {
          method: 'POST',
          accessToken,
          body: {
            instrument_id: instrumentId,
            work_order_id: workOrderId || null,
            severity,
            description,
            as_found_summary: asFoundSummary || null,
            impact_notes: impactNotes || null,
            root_cause: rootCause || null,
            corrective_action: correctiveAction || null,
            preventive_action: preventiveAction || null,
            assigned_to: assignedTo || null,
            due_date: dueDate || null,
          },
        });
      }
      setShowForm(false);
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Failed to save OOT / CAPA record.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!accessToken) return;
    try {
      await apiRequest(`/api/oot-events/${encodeURIComponent(id)}`, { method: 'DELETE', accessToken });
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Failed to delete OOT record.'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-display font-bold tracking-[0.16em] text-[#938B7D]">QUALITY &amp; CAPA</div>
          <h1 className="font-display text-2xl font-extrabold text-[#0B2B48] tracking-tight">OOT Management &amp; Corrective Actions</h1>
          <p className="text-xs text-[#756E62] mt-0.5">
            Track out-of-tolerance findings, impact assessments, root-cause investigations, and CAPA closure.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={openCreate}>
          <Plus className="w-3.5 h-3.5" /> Report OOT Event
        </Button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="font-display text-sm font-bold text-[#0B2B48] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-[#D92014]" /> {editing ? 'Update OOT / CAPA Investigation' : 'New Out-of-Tolerance Event'}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-[#0B2B48]"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {!editing && (
              <>
                <select required value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)} className="px-2.5 py-1.5 rounded border border-slate-300 bg-white">
                  <option value="">Select instrument *</option>
                  {instruments.map((i) => <option key={i.id} value={i.id}>{i.asset_tag ? `[${i.asset_tag}] ` : ''}{i.name}</option>)}
                </select>
                <select value={workOrderId} onChange={(e) => setWorkOrderId(e.target.value)} className="px-2.5 py-1.5 rounded border border-slate-300 bg-white">
                  <option value="">Linked work order (optional)</option>
                  {workOrders.map((w) => <option key={w.id} value={w.id}>{w.reference_code || w.id.slice(0, 8)} — {w.instrument?.name}</option>)}
                </select>
              </>
            )}
            <select value={severity} onChange={(e) => setSeverity(e.target.value as OotSeverity)} className="px-2.5 py-1.5 rounded border border-slate-300 bg-white">
              <option value="minor">Severity: Minor</option>
              <option value="major">Severity: Major</option>
              <option value="critical">Severity: Critical</option>
            </select>
            {editing && (
              <select value={status} onChange={(e) => setStatus(e.target.value as OotStatus)} className="px-2.5 py-1.5 rounded border border-slate-300 bg-white">
                <option value="open">Status: Open</option>
                <option value="under_review">Status: Under Review</option>
                <option value="closed">Status: Closed</option>
              </select>
            )}
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} title="CAPA Due Date" className="px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
            {staff.length > 0 && (
              <select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className="px-2.5 py-1.5 rounded border border-slate-300 bg-white">
                <option value="">Assign owner...</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.role})</option>)}
              </select>
            )}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <textarea required rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="OOT finding description *" className="px-2.5 py-1.5 rounded border border-slate-300" />
            <textarea rows={2} value={impactNotes} onChange={(e) => setImpactNotes(e.target.value)} placeholder="Impact assessment (affected products/measurements since last calibration)" className="px-2.5 py-1.5 rounded border border-slate-300" />
            <textarea rows={2} value={rootCause} onChange={(e) => setRootCause(e.target.value)} placeholder="Root cause analysis" className="px-2.5 py-1.5 rounded border border-slate-300" />
            <textarea rows={2} value={correctiveAction} onChange={(e) => setCorrectiveAction(e.target.value)} placeholder="Corrective action (immediate containment & repair)" className="px-2.5 py-1.5 rounded border border-slate-300" />
            <textarea rows={2} value={preventiveAction} onChange={(e) => setPreventiveAction(e.target.value)} placeholder="Preventive action (interval adjustment, training, SOP update)" className="px-2.5 py-1.5 rounded border border-slate-300 lg:col-span-2" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button type="submit" variant="navy" size="sm" disabled={saving}>{saving ? 'Saving...' : 'Save OOT Record'}</Button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <DataTable
          data={events}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={error}
          onRetry={() => void load()}
          emptyTitle="No OOT events recorded"
          emptyDescription="Out-of-tolerance findings and corrective actions will appear here."
          columns={[
            {
              key: 'instrument',
              header: 'Instrument',
              render: (r) => (
                <div>
                  <div className="text-xs font-semibold text-[#0B2B48]">{r.instrument?.name || '—'}</div>
                  <div className="text-[10px] font-mono text-[#756E62]">{r.instrument?.asset_tag || '—'} · WO: {r.work_order?.reference_code || '—'}</div>
                </div>
              ),
            },
            {
              key: 'severity',
              header: 'Severity',
              render: (r) => (
                <span className={`font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 rounded border ${
                  r.severity === 'critical' ? 'bg-red-50 text-[#B8180E] border-red-200' : r.severity === 'major' ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-slate-100 text-[#756E62] border-slate-200'
                }`}>
                  {r.severity || 'major'}
                </span>
              ),
            },
            { key: 'desc', header: 'Finding & CAPA', render: (r) => <div className="text-xs max-w-sm truncate">{r.description}</div> },
            { key: 'owner', header: 'Owner / Due', render: (r) => <span className="text-xs font-mono text-[#756E62]">{r.assignee?.full_name || '—'} {r.due_date ? `· ${r.due_date}` : ''}</span> },
            { key: 'status', header: 'Status', render: (r) => <span className="font-mono text-[10px] uppercase font-bold text-[#0B2B48]">{r.status.replace('_', ' ')}</span> },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-2">
                  <button type="button" onClick={() => openEdit(r)} className="text-xs font-semibold text-[#0B2B48] hover:text-[#D92014] cursor-pointer">Review / CAPA</button>
                  {canDelete && (
                    <button type="button" onClick={() => void handleDelete(r.id)} className="text-[#D92014] hover:opacity-80 cursor-pointer" aria-label="Delete OOT event">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
