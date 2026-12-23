import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Plus, Scale, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatApiError } from '../lib/api';
import type { InstrumentStatus, ReferenceStandardRecord } from '../types/database';
import { DataTable } from '../components/ui/DataTable';
import { Button } from '../components/ui/Button';
import { NAVIGATION_ITEMS } from '../config/navigation';
import { ModuleFoundationPage } from './ModuleFoundationPage';

export function ReferenceStandardsPage() {
  const { isConfigured, accessToken, effectiveRole } = useAuth();
  const navItem = NAVIGATION_ITEMS.find((i) => i.id === 'reference-standards')!;
  const canWrite = effectiveRole === 'Admin' || effectiveRole === 'Manager';

  const [rows, setRows] = useState<ReferenceStandardRecord[]>([]);
  const [loading, setLoading] = useState(isConfigured);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ReferenceStandardRecord | null>(null);

  const [name, setName] = useState('');
  const [assetTag, setAssetTag] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [category, setCategory] = useState('');
  const [certNo, setCertNo] = useState('');
  const [traceability, setTraceability] = useState('');
  const [range, setRange] = useState('');
  const [accuracy, setAccuracy] = useState('');
  const [uncertainty, setUncertainty] = useState('');
  const [calDate, setCalDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<InstrumentStatus>('active');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!isConfigured || !accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ referenceStandards: ReferenceStandardRecord[] }>('/api/reference-standards', { accessToken });
      setRows(res.referenceStandards);
    } catch (err) {
      setError(formatApiError(err, 'Failed to load reference standards.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isConfigured]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isConfigured) return <ModuleFoundationPage item={navItem} />;

  const openCreate = () => {
    setEditing(null);
    setName('');
    setAssetTag('');
    setManufacturer('');
    setModel('');
    setSerialNumber('');
    setCategory('');
    setCertNo('');
    setTraceability('');
    setRange('');
    setAccuracy('');
    setUncertainty('');
    setCalDate('');
    setDueDate('');
    setStatus('active');
    setShowForm(true);
  };

  const openEdit = (r: ReferenceStandardRecord) => {
    setEditing(r);
    setName(r.name || '');
    setAssetTag(r.asset_tag || '');
    setManufacturer(r.manufacturer || '');
    setModel(r.model || '');
    setSerialNumber(r.serial_number || '');
    setCategory(r.category || '');
    setCertNo(r.certificate_number || '');
    setTraceability(r.traceability_source || '');
    setRange(r.measurement_range || '');
    setAccuracy(r.accuracy_spec || '');
    setUncertainty(r.uncertainty_statement || '');
    setCalDate(r.calibration_date || '');
    setDueDate(r.next_due_date || '');
    setStatus(r.status);
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    setError(null);
    const body = {
      name,
      asset_tag: assetTag || null,
      manufacturer: manufacturer || null,
      model: model || null,
      serial_number: serialNumber || null,
      category: category || null,
      certificate_number: certNo || null,
      traceability_source: traceability || null,
      measurement_range: range || null,
      accuracy_spec: accuracy || null,
      uncertainty_statement: uncertainty || null,
      calibration_date: calDate || null,
      next_due_date: dueDate || null,
      status,
    };
    try {
      if (editing) {
        await apiRequest(`/api/reference-standards/${encodeURIComponent(editing.id)}`, { method: 'PATCH', accessToken, body });
      } else {
        await apiRequest('/api/reference-standards', { method: 'POST', accessToken, body });
      }
      setShowForm(false);
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Failed to save reference standard.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!accessToken) return;
    try {
      await apiRequest(`/api/reference-standards/${encodeURIComponent(id)}`, { method: 'DELETE', accessToken });
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Failed to delete reference standard.'));
    }
  };

  const today = new Date().toISOString().slice(0, 10);
  const overdueCount = rows.filter((r) => r.status !== 'retired' && r.next_due_date && r.next_due_date < today).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-display font-bold tracking-[0.16em] text-[#938B7D]">QUALITY &amp; TRACEABILITY</div>
          <h1 className="font-display text-2xl font-extrabold text-[#0B2B48] tracking-tight">Reference Standards</h1>
          <p className="text-xs text-[#756E62] mt-0.5">
            Master calibration standards, external certificate traceability, uncertainty specifications, and recall dates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {overdueCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-bold text-[#B8180E] bg-red-50 border border-red-200 rounded">
              <AlertTriangle className="w-3.5 h-3.5" /> {overdueCount} overdue
            </span>
          )}
          {canWrite && (
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus className="w-3.5 h-3.5" /> Add Standard
            </Button>
          )}
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="font-display text-sm font-bold text-[#0B2B48] flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-[#D92014]" /> {editing ? 'Edit Reference Standard' : 'Register Reference Standard'}
            </h2>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-[#0B2B48]"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Standard Name *" className="px-2.5 py-1.5 rounded border border-slate-300" />
            <input value={assetTag} onChange={(e) => setAssetTag(e.target.value)} placeholder="Asset Tag" className="px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
            <input value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} placeholder="Manufacturer" className="px-2.5 py-1.5 rounded border border-slate-300" />
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model" className="px-2.5 py-1.5 rounded border border-slate-300" />
            <input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} placeholder="Serial Number" className="px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
            <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Discipline (Pressure, Electrical...)" className="px-2.5 py-1.5 rounded border border-slate-300" />
            <input value={certNo} onChange={(e) => setCertNo(e.target.value)} placeholder="Traceability Certificate No." className="px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
            <input value={traceability} onChange={(e) => setTraceability(e.target.value)} placeholder="Issuing Lab / Traceability Source" className="px-2.5 py-1.5 rounded border border-slate-300" />
            <input value={range} onChange={(e) => setRange(e.target.value)} placeholder="Measurement Range" className="px-2.5 py-1.5 rounded border border-slate-300" />
            <input value={accuracy} onChange={(e) => setAccuracy(e.target.value)} placeholder="Accuracy Spec" className="px-2.5 py-1.5 rounded border border-slate-300" />
            <input type="date" value={calDate} onChange={(e) => setCalDate(e.target.value)} title="Calibration Date" className="px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} title="Next Due Date" className="px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
            <input value={uncertainty} onChange={(e) => setUncertainty(e.target.value)} placeholder="Uncertainty Statement (CMC / cert U)" className="sm:col-span-2 lg:col-span-3 px-2.5 py-1.5 rounded border border-slate-300" />
            <select value={status} onChange={(e) => setStatus(e.target.value as InstrumentStatus)} className="px-2.5 py-1.5 rounded border border-slate-300 bg-white">
              <option value="active">Active</option>
              <option value="in_calibration">In Calibration</option>
              <option value="out_of_service">Out of Service</option>
              <option value="retired">Retired</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button type="submit" variant="navy" size="sm" disabled={saving}>{saving ? 'Saving...' : 'Save Standard'}</Button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <DataTable
          data={rows}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={error}
          onRetry={() => void load()}
          emptyTitle="No reference standards registered"
          emptyDescription="Add traceable reference standards to link them during calibration execution and print them on certificates."
          columns={[
            {
              key: 'name',
              header: 'Standard',
              render: (r) => (
                <div>
                  <div className="text-xs font-semibold text-[#0B2B48]">{r.name}</div>
                  <div className="text-[10px] font-mono text-[#756E62]">{[r.asset_tag, r.serial_number].filter(Boolean).join(' · ') || '—'}</div>
                </div>
              ),
            },
            { key: 'cert', header: 'Certificate #', render: (r) => <span className="font-mono text-xs">{r.certificate_number || '—'}</span> },
            { key: 'trace', header: 'Traceability', render: (r) => <span className="text-xs text-[#756E62]">{r.traceability_source || '—'}</span> },
            { key: 'range', header: 'Range / Spec', render: (r) => <span className="text-xs">{[r.measurement_range, r.accuracy_spec].filter(Boolean).join(' · ') || '—'}</span> },
            {
              key: 'due',
              header: 'Next Due',
              render: (r) => {
                const overdue = Boolean(r.next_due_date && r.next_due_date < today && r.status !== 'retired');
                return <span className={`font-mono text-xs font-semibold ${overdue ? 'text-[#D92014]' : 'text-[#0B2B48]'}`}>{r.next_due_date || '—'}</span>;
              },
            },
            { key: 'status', header: 'Status', render: (r) => <span className="font-mono text-[10px] uppercase font-bold text-[#0B2B48]">{r.status.replace('_', ' ')}</span> },
            ...(canWrite
              ? [{
                  key: 'actions',
                  header: 'Actions',
                  align: 'right' as const,
                  render: (r: ReferenceStandardRecord) => (
                    <div className="inline-flex items-center gap-2">
                      <button type="button" onClick={() => openEdit(r)} className="text-xs font-semibold text-[#0B2B48] hover:text-[#D92014] cursor-pointer">Edit</button>
                      {effectiveRole === 'Admin' && (
                        <button type="button" onClick={() => void handleDelete(r.id)} className="text-[#D92014] hover:opacity-80 cursor-pointer" aria-label="Delete standard">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ),
                }]
              : []),
          ]}
        />
      </div>
    </div>
  );
}
