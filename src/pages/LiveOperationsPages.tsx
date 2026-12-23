import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  FilePlus2,
  FlaskConical,
  Hash,
  History,
  Pencil,
  Plus,
  QrCode,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatApiError } from '../lib/api';
import { calculateNextDueDate } from '../lib/metrology';
import type {
  AuditLogRecord,
  CalibrationMeasurement,
  CertificateRecord,
  CustomerRecord,
  InstrumentRecord,
  NavRoleHelper,
  QaReviewRecord,
  RecentWorkOrder,
  UserProfile,
  UserRole,
} from './_liveTypes';
import { DataTable } from '../components/ui/DataTable';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/ui/StateViews';
import { CalibrationLabelModal, type LabelTarget } from '../components/ui/CalibrationLabelModal';
import { InstrumentHistoryDrawer } from '../components/ui/InstrumentHistoryDrawer';
import { CertificateDesignerModal, type CertificateDesignerMode } from '../components/ui/CertificateDesignerModal';
import { NAVIGATION_ITEMS } from '../config/navigation';
import { ModuleFoundationPage } from './ModuleFoundationPage';

// ----------------------------------------------------------------------------
// CUSTOMERS (LIVE SUPABASE CRUD)
// ----------------------------------------------------------------------------
export function CustomersLivePage() {
  const { isConfigured, accessToken, effectiveRole } = useAuth();
  const navItem = NAVIGATION_ITEMS.find((i) => i.id === 'customers')!;
  const canWrite = effectiveRole === 'Admin' || effectiveRole === 'Manager';

  const [rows, setRows] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(isConfigured);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Riyadh');
  const [country, setCountry] = useState('Saudi Arabia');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setContact('');
    setEmail('');
    setPhone('');
    setAddress('');
    setCity('Riyadh');
    setCountry('Saudi Arabia');
    setFormError(null);
  };

  const load = useCallback(async () => {
    if (!isConfigured || !accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ customers: CustomerRecord[] }>('/api/customers', { accessToken });
      setRows(res.customers);
    } catch (e) {
      setError(formatApiError(e, 'Failed to load customers.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isConfigured]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isConfigured) return <ModuleFoundationPage item={navItem} />;

  const startEdit = (row: CustomerRecord) => {
    setEditingId(row.id);
    setName(row.name);
    setContact(row.contact_person || '');
    setEmail(row.email || '');
    setPhone(row.phone || '');
    setAddress(row.address || '');
    setCity(row.city || '');
    setCountry(row.country || 'Saudi Arabia');
    setFormError(null);
    setShowCreate(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const body = {
        name,
        contact_person: contact || null,
        email: email || null,
        phone: phone || null,
        address: address || null,
        city: city || null,
        country: country || 'Saudi Arabia',
      };
      if (editingId) {
        await apiRequest(`/api/customers/${encodeURIComponent(editingId)}`, {
          method: 'PATCH',
          accessToken,
          body,
        });
      } else {
        await apiRequest('/api/customers', {
          method: 'POST',
          accessToken,
          body,
        });
      }
      resetForm();
      setShowCreate(false);
      await load();
    } catch (err) {
      setFormError(formatApiError(err, editingId ? 'Failed to update customer.' : 'Failed to create customer.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (row: CustomerRecord) => {
    setError(null);
    try {
      await apiRequest(`/api/customers/${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        accessToken,
        body: { is_active: !row.is_active },
      });
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Failed to update customer status.'));
    }
  };

  const handleDelete = async (row: CustomerRecord) => {
    setError(null);
    try {
      await apiRequest(`/api/customers/${encodeURIComponent(row.id)}`, {
        method: 'DELETE',
        accessToken,
      });
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Failed to delete customer.'));
    }
  };

  return (
    <div className="space-y-6 animate-enter-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-display font-bold tracking-[0.16em] text-[#938B7D] mb-1">
            OPERATIONS
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B2B48] tracking-tight">
            Customers
          </h1>
          <p className="text-sm text-[#756E62] mt-1">{navItem.description}</p>
        </div>
        {canWrite && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              resetForm();
              setShowCreate(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Customer
          </Button>
        )}
      </div>

      {showCreate && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#0B2B48]">
              {editingId ? 'Edit Customer Organization' : 'New Customer Organization'}
            </h2>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowCreate(false);
              }}
              className="text-slate-400 hover:text-[#0B2B48]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {formError && <p className="text-xs text-[#D92014]">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Organization name *" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Primary contact" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Contact email" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone number" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street address / industrial area" className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Country" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                resetForm();
                setShowCreate(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="navy" size="sm" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Update Customer' : 'Save Customer'}
            </Button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <DataTable
          data={rows}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={error}
          onRetry={() => void load()}
          emptyTitle="No customers in Supabase yet"
          emptyDescription="Create your first customer organization to register instruments and work orders."
          columns={[
            { key: 'name', header: 'Organization', render: (r) => <span className="text-xs font-semibold text-[#0B2B48]">{r.name}</span> },
            { key: 'contact', header: 'Contact', render: (r) => <span className="text-xs">{r.contact_person || '—'}</span> },
            { key: 'email', header: 'Email', render: (r) => <span className="text-xs font-mono text-[#756E62]">{r.email || '—'}</span> },
            { key: 'phone', header: 'Phone', render: (r) => <span className="text-xs font-mono text-[#756E62]">{r.phone || '—'}</span> },
            { key: 'city', header: 'Location', render: (r) => <span className="text-xs">{[r.city, r.country].filter(Boolean).join(', ') || '—'}</span> },
            { key: 'status', header: 'Status', render: (r) => <span className={`text-xs font-semibold ${r.is_active ? 'text-emerald-700' : 'text-slate-400'}`}>{r.is_active ? 'Active' : 'Inactive'}</span> },
            ...(canWrite
              ? [{
                  key: 'actions',
                  header: 'Actions',
                  align: 'right' as const,
                  render: (r: CustomerRecord) => (
                    <div className="inline-flex items-center gap-3">
                      <button type="button" onClick={() => startEdit(r)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B2B48] hover:text-[#D92014] cursor-pointer">
                        <Pencil className="w-3 h-3" /> Edit
                      </button>
                      <button type="button" onClick={() => void handleToggleActive(r)} className="text-xs font-semibold text-[#0B2B48] hover:text-[#D92014] cursor-pointer">
                        {r.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      {effectiveRole === 'Admin' && (
                        <button type="button" onClick={() => void handleDelete(r)} className="text-xs font-semibold text-[#D92014] hover:underline cursor-pointer">
                          Delete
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

// ----------------------------------------------------------------------------
// INSTRUMENTS (LIVE CRUD + PRINTABLE QR CALIBRATION LABEL)
// ----------------------------------------------------------------------------
export function InstrumentsLivePage({ navId = 'instruments' }: { navId?: 'instruments' | 'schedule' }) {
  const { isConfigured, accessToken, effectiveRole } = useAuth();
  const navItem = NAVIGATION_ITEMS.find((i) => i.id === navId)!;
  const canWrite = effectiveRole === 'Admin' || effectiveRole === 'Manager';

  const [rows, setRows] = useState<InstrumentRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(isConfigured);
  const [error, setError] = useState<string | null>(null);
  const [labelTarget, setLabelTarget] = useState<LabelTarget | null>(null);
  const [historyInstrumentId, setHistoryInstrumentId] = useState<string | null>(null);
  const [recallFilter, setRecallFilter] = useState<'all' | 'overdue' | 'due30' | 'due60' | 'in_calibration' | 'out_of_service'>(
    navId === 'schedule' ? 'due60' : 'all'
  );

  const [showCreate, setShowCreate] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [name, setName] = useState('');
  const [assetTag, setAssetTag] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [category, setCategory] = useState('');
  const [measurementRange, setMeasurementRange] = useState('');
  const [accuracyClass, setAccuracyClass] = useState('');
  const [resolution, setResolution] = useState('');
  const [unitOfMeasure, setUnitOfMeasure] = useState('');
  const [procedureRef, setProcedureRef] = useState('');
  const [location, setLocation] = useState('');
  const [intervalMonths, setIntervalMonths] = useState('12');
  const [lastCalDate, setLastCalDate] = useState('');
  const [nextDueDate, setNextDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isConfigured || !accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [instRes, custRes] = await Promise.all([
        apiRequest<{ instruments: InstrumentRecord[] }>('/api/instruments', { accessToken }),
        canWrite
          ? apiRequest<{ customers: CustomerRecord[] }>('/api/customers', { accessToken })
          : Promise.resolve({ customers: [] }),
      ]);
      setRows(instRes.instruments);
      setCustomers(custRes.customers);
    } catch (e) {
      setError(formatApiError(e, 'Failed to load instruments.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, canWrite, isConfigured]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredRows = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const in60 = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    return rows.filter((r) => {
      if (recallFilter === 'all') return true;
      if (recallFilter === 'overdue') return Boolean(r.next_due_date && r.next_due_date < today && r.status !== 'retired');
      if (recallFilter === 'due30') return Boolean(r.next_due_date && r.next_due_date >= today && r.next_due_date <= in30 && r.status !== 'retired');
      if (recallFilter === 'due60') return Boolean(r.next_due_date && r.next_due_date <= in60 && r.status !== 'retired');
      if (recallFilter === 'in_calibration') return r.status === 'in_calibration';
      if (recallFilter === 'out_of_service') return r.status === 'out_of_service';
      return true;
    });
  }, [recallFilter, rows]);

  if (!isConfigured) return <ModuleFoundationPage item={navItem} />;

  const handleLastCalChange = (val: string) => {
    setLastCalDate(val);
    const computed = calculateNextDueDate(val, Number(intervalMonths) || null);
    if (computed) setNextDueDate(computed);
  };

  const handleIntervalChange = (val: string) => {
    setIntervalMonths(val);
    if (lastCalDate) {
      const computed = calculateNextDueDate(lastCalDate, Number(val) || null);
      if (computed) setNextDueDate(computed);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await apiRequest('/api/instruments', {
        method: 'POST',
        accessToken,
        body: {
          customer_id: customerId,
          name,
          asset_tag: assetTag || null,
          manufacturer: manufacturer || null,
          model: model || null,
          serial_number: serialNumber || null,
          category: category || null,
          measurement_range: measurementRange || null,
          accuracy_class: accuracyClass || null,
          resolution: resolution || null,
          unit_of_measure: unitOfMeasure || null,
          procedure_reference: procedureRef || null,
          location: location || null,
          calibration_interval_months: intervalMonths ? Number(intervalMonths) : null,
          last_calibration_date: lastCalDate || null,
          next_due_date: nextDueDate || null,
        },
      });
      setName('');
      setAssetTag('');
      setManufacturer('');
      setModel('');
      setSerialNumber('');
      setCategory('');
      setMeasurementRange('');
      setAccuracyClass('');
      setResolution('');
      setUnitOfMeasure('');
      setProcedureRef('');
      setLocation('');
      setLastCalDate('');
      setNextDueDate('');
      setShowCreate(false);
      await load();
    } catch (err) {
      setFormError(formatApiError(err, 'Failed to create instrument.'));
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: InstrumentRecord['status']) => {
    setError(null);
    try {
      await apiRequest(`/api/instruments/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        accessToken,
        body: { status },
      });
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Failed to update instrument status.'));
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/api/instruments/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        accessToken,
      });
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Failed to delete instrument.'));
    }
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-5 animate-enter-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-display font-bold tracking-[0.16em] text-[#938B7D] mb-1">OPERATIONS</div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B2B48] tracking-tight">{navItem.label}</h1>
          <p className="text-sm text-[#756E62] mt-1">{navItem.description}</p>
        </div>
        {canWrite && (
          <Button variant="primary" size="sm" onClick={() => setShowCreate(true)}>
            <Plus className="w-3.5 h-3.5" />
            Register Instrument
          </Button>
        )}
      </div>

      {/* Recall Status Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {(
          [
            ['all', 'All'],
            ['overdue', 'Overdue'],
            ['due30', 'Due ≤30d'],
            ['due60', 'Due ≤60d'],
            ['in_calibration', 'In Calibration'],
            ['out_of_service', 'Out of Service'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setRecallFilter(key)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              recallFilter === key
                ? 'bg-[#0B2B48] text-white'
                : 'bg-white border border-slate-200 text-[#756E62] hover:text-[#0B2B48]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#0B2B48]">Register New Instrument</h2>
            <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-[#0B2B48]">
              <X className="w-4 h-4" />
            </button>
          </div>
          {formError && <p className="text-xs text-[#D92014]">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <select required value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
              <option value="">Select customer *</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Instrument name *" className="px-3 py-2 rounded-lg border border-slate-300" />
            <input value={assetTag} onChange={(e) => setAssetTag(e.target.value)} placeholder="Asset tag" className="px-3 py-2 rounded-lg border border-slate-300 font-mono" />
            <input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} placeholder="Serial number" className="px-3 py-2 rounded-lg border border-slate-300 font-mono" />
            <input value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} placeholder="Manufacturer" className="px-3 py-2 rounded-lg border border-slate-300" />
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model" className="px-3 py-2 rounded-lg border border-slate-300" />
            <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Discipline / category" className="px-3 py-2 rounded-lg border border-slate-300" />
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Site / location" className="px-3 py-2 rounded-lg border border-slate-300" />
            <input value={measurementRange} onChange={(e) => setMeasurementRange(e.target.value)} placeholder="Range (e.g. 0 to 100 bar)" className="px-3 py-2 rounded-lg border border-slate-300" />
            <input value={accuracyClass} onChange={(e) => setAccuracyClass(e.target.value)} placeholder="Accuracy class / spec" className="px-3 py-2 rounded-lg border border-slate-300" />
            <input value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="Resolution" className="px-3 py-2 rounded-lg border border-slate-300" />
            <input value={unitOfMeasure} onChange={(e) => setUnitOfMeasure(e.target.value)} placeholder="Unit of measure" className="px-3 py-2 rounded-lg border border-slate-300" />
            <input value={procedureRef} onChange={(e) => setProcedureRef(e.target.value)} placeholder="Procedure / method ref" className="px-3 py-2 rounded-lg border border-slate-300" />
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#756E62]">Interval (months)</span>
              <input type="number" min={1} max={120} value={intervalMonths} onChange={(e) => handleIntervalChange(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono" />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#756E62]">Last Cal Date</span>
              <input type="date" value={lastCalDate} onChange={(e) => handleLastCalChange(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono" />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#756E62]">Next Due Date</span>
              <input type="date" value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono" />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="submit" variant="navy" size="sm" disabled={saving}>{saving ? 'Saving...' : 'Save Instrument'}</Button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <DataTable
          data={filteredRows}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={error}
          onRetry={() => void load()}
          emptyTitle="No instruments match this filter"
          emptyDescription="Register customer instruments with technical specs to schedule work orders and print QR calibration labels."
          columns={[
            { key: 'tag', header: 'Asset Tag', render: (r) => <span className="text-xs font-mono font-semibold text-[#0B2B48]">{r.asset_tag || '—'}</span> },
            {
              key: 'name',
              header: 'Instrument',
              render: (r) => (
                <div>
                  <div className="text-xs font-semibold text-[#0B2B48]">{r.name}</div>
                  {(r.manufacturer || r.model) && (
                    <div className="text-[11px] text-[#756E62]">{[r.manufacturer, r.model].filter(Boolean).join(' · ')}</div>
                  )}
                </div>
              ),
            },
            { key: 'customer', header: 'Customer', render: (r) => <span className="text-xs">{r.customer?.name || '—'}</span> },
            {
              key: 'specs',
              header: 'Range / Accuracy',
              render: (r) => (
                <div className="text-[11px] font-mono text-[#756E62]">
                  <div>{r.measurement_range || '—'}</div>
                  {r.accuracy_class && <div className="text-[10px]">{r.accuracy_class}</div>}
                </div>
              ),
            },
            { key: 'serial', header: 'Serial', render: (r) => <span className="text-xs font-mono text-[#756E62]">{r.serial_number || '—'}</span> },
            {
              key: 'due',
              header: 'Next Due',
              align: 'right',
              render: (r) => {
                const isOverdue = Boolean(r.next_due_date && r.next_due_date < today && r.status !== 'retired');
                return (
                  <span className={`text-xs font-mono tabular-nums ${isOverdue ? 'font-bold text-[#D92014]' : ''}`}>
                    {r.next_due_date || '—'}
                  </span>
                );
              },
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) =>
                canWrite ? (
                  <select
                    value={r.status}
                    onChange={(e) => void handleStatusChange(r.id, e.target.value as InstrumentRecord['status'])}
                    className="text-xs font-semibold border border-slate-200 rounded px-2 py-1 bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="in_calibration">In Calibration</option>
                    <option value="out_of_service">Out of Service</option>
                    <option value="retired">Retired</option>
                  </select>
                ) : (
                  <span className="text-xs capitalize">{r.status.replace(/_/g, ' ')}</span>
                ),
            },
            {
              key: 'label',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setHistoryInstrumentId(r.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B2B48] hover:text-[#D92014] cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    History
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLabelTarget({
                        assetTag: r.asset_tag || r.id.slice(0, 8),
                        name: r.name,
                        customerName: r.customer?.name || 'Customer',
                        serialNumber: r.serial_number,
                        lastCalibrationDate: r.last_calibration_date,
                        nextDueDate: r.next_due_date,
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B2B48] hover:text-[#D92014] cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    Label
                  </button>
                  {effectiveRole === 'Admin' && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(r.id)}
                      className="text-xs font-semibold text-[#D92014] hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>

      <CalibrationLabelModal target={labelTarget} onClose={() => setLabelTarget(null)} />
      <InstrumentHistoryDrawer instrumentId={historyInstrumentId} onClose={() => setHistoryInstrumentId(null)} />
    </div>
  );
}

// ----------------------------------------------------------------------------
// WORK ORDERS (LIVE CRUD + MEASUREMENTS + QA APPROVAL + REAL PDF GENERATION)
// ----------------------------------------------------------------------------
export function WorkOrdersLivePage() {
  const { isConfigured, accessToken, effectiveRole } = useAuth();
  const navItem = NAVIGATION_ITEMS.find((i) => i.id === 'work-orders')!;
  const canCreate = effectiveRole === 'Admin' || effectiveRole === 'Manager';
  const canMeasure = effectiveRole === 'Admin' || effectiveRole === 'Manager' || effectiveRole === 'Technician';
  const canQa = effectiveRole === 'QA' || effectiveRole === 'Admin' || effectiveRole === 'Manager';

  const [orders, setOrders] = useState<RecentWorkOrder[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [instruments, setInstruments] = useState<InstrumentRecord[]>([]);
  const [staff, setStaff] = useState<Array<{ id: string; full_name: string; role: UserRole }>>([]);
  const [loading, setLoading] = useState(isConfigured);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [instrumentId, setInstrumentId] = useState('');
  const [assignedTechId, setAssignedTechId] = useState('');
  const [refCode, setRefCode] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [receivedAt, setReceivedAt] = useState('');
  const [receivedCondition, setReceivedCondition] = useState('');
  const [procedureRef, setProcedureRef] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Slide-over active work order workspace
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailOrder, setDetailOrder] = useState<RecentWorkOrder | null>(null);
  const [measurements, setMeasurements] = useState<CalibrationMeasurement[]>([]);
  const [qaReviews, setQaReviews] = useState<QaReviewRecord[]>([]);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [qaNotice, setQaNotice] = useState<string | null>(null);

  // Measurement form
  const [paramName, setParamName] = useState('');
  const [unit, setUnit] = useState('');
  const [nominal, setNominal] = useState('');
  const [refVal, setRefVal] = useState('');
  const [indVal, setIndVal] = useState('');

  // QA + Certificate Designer + Instant QR Label
  const [qaComments, setQaComments] = useState('');
  const [designerMode, setDesignerMode] = useState<CertificateDesignerMode | null>(null);
  const [generatedCert, setGeneratedCert] = useState<{ url: string; certRef: string } | null>(null);
  const [labelTarget, setLabelTarget] = useState<LabelTarget | null>(null);

  const loadList = useCallback(async () => {
    if (!isConfigured || !accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [woRes, custRes, instRes, staffRes] = await Promise.all([
        apiRequest<{ workOrders: RecentWorkOrder[] }>('/api/work-orders', { accessToken }),
        canCreate ? apiRequest<{ customers: CustomerRecord[] }>('/api/customers', { accessToken }) : Promise.resolve({ customers: [] }),
        apiRequest<{ instruments: InstrumentRecord[] }>('/api/instruments', { accessToken }),
        canCreate ? apiRequest<{ staff: Array<{ id: string; full_name: string; role: UserRole }> }>('/api/staff/assignable', { accessToken }) : Promise.resolve({ staff: [] }),
      ]);
      setOrders(woRes.workOrders);
      setCustomers(custRes.customers);
      setInstruments(instRes.instruments);
      setStaff(staffRes.staff);
    } catch (e) {
      setError(formatApiError(e, 'Failed to load work orders.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, canCreate, isConfigured]);

  const loadDetails = useCallback(
    async (id: string) => {
      if (!accessToken) return;
      setDetailError(null);
      setQaNotice(null);
      setGeneratedCert(null);
      try {
        const res = await apiRequest<{
          workOrder: RecentWorkOrder;
          measurements: CalibrationMeasurement[];
          qaReviews: QaReviewRecord[];
        }>(`/api/work-orders/${encodeURIComponent(id)}/details`, { accessToken });
        setDetailOrder(res.workOrder);
        setMeasurements(res.measurements);
        setQaReviews(res.qaReviews);
      } catch (e) {
        setDetailError(formatApiError(e, 'Unable to load work order details.'));
      }
    },
    [accessToken]
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (selectedId) void loadDetails(selectedId);
  }, [selectedId, loadDetails]);

  if (!isConfigured) return <ModuleFoundationPage item={navItem} />;

  const matchingInstruments = instruments.filter((i) => !customerId || i.customer_id === customerId);

  const handleAllocateWoNumber = async () => {
    setFormError(null);
    try {
      const res = await apiRequest<{ number: string }>('/api/numbers/next', {
        method: 'POST',
        accessToken,
        body: { kind: 'work_order' },
      });
      setRefCode(res.number);
    } catch (err) {
      setFormError(formatApiError(err, 'Failed to allocate next work order number.'));
    }
  };

  const handleCreateOrder = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      await apiRequest('/api/work-orders', {
        method: 'POST',
        accessToken,
        body: {
          customer_id: customerId,
          instrument_id: instrumentId,
          assigned_technician_id: assignedTechId || null,
          reference_code: refCode || null,
          due_date: dueDate || null,
          received_at: receivedAt || null,
          received_condition: receivedCondition || null,
          procedure_reference: procedureRef || null,
        },
      });
      setRefCode('');
      setInstrumentId('');
      setAssignedTechId('');
      setReceivedAt('');
      setReceivedCondition('');
      setProcedureRef('');
      setShowCreate(false);
      await loadList();
    } catch (err) {
      setFormError(formatApiError(err, 'Failed to create work order.'));
    }
  };

  const handleAssignTechnician = async (techId: string) => {
    if (!selectedId) return;
    setDetailError(null);
    try {
      await apiRequest(`/api/work-orders/${encodeURIComponent(selectedId)}`, {
        method: 'PATCH',
        accessToken,
        body: { assigned_technician_id: techId || null },
      });
      await Promise.all([loadDetails(selectedId), loadList()]);
    } catch (err) {
      setDetailError(formatApiError(err, 'Failed to assign technician.'));
    }
  };

  const handleCancelOrder = async () => {
    if (!selectedId) return;
    setDetailError(null);
    try {
      await apiRequest(`/api/work-orders/${encodeURIComponent(selectedId)}`, {
        method: 'PATCH',
        accessToken,
        body: { status: 'cancelled' },
      });
      await Promise.all([loadDetails(selectedId), loadList()]);
    } catch (err) {
      setDetailError(formatApiError(err, 'Failed to cancel work order.'));
    }
  };

  const handleDeleteOrder = async () => {
    if (!selectedId) return;
    setDetailError(null);
    try {
      await apiRequest(`/api/work-orders/${encodeURIComponent(selectedId)}`, {
        method: 'DELETE',
        accessToken,
      });
      setSelectedId(null);
      await loadList();
    } catch (err) {
      setDetailError(formatApiError(err, 'Failed to delete work order.'));
    }
  };

  const handleDeleteMeasurement = async (measurementId: string) => {
    if (!selectedId) return;
    setDetailError(null);
    try {
      await apiRequest(`/api/measurements/${encodeURIComponent(measurementId)}`, {
        method: 'DELETE',
        accessToken,
      });
      await loadDetails(selectedId);
    } catch (err) {
      setDetailError(formatApiError(err, 'Failed to delete observation.'));
    }
  };

  const handleAddMeasurement = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setDetailError(null);
    try {
      await apiRequest(`/api/work-orders/${encodeURIComponent(selectedId)}/measurements`, {
        method: 'POST',
        accessToken,
        body: {
          parameter_name: paramName,
          unit,
          nominal_value: nominal || null,
          reference_value: refVal || null,
          indicated_value: indVal || null,
        },
      });
      setParamName('');
      setUnit('');
      setNominal('');
      setRefVal('');
      setIndVal('');
      await loadDetails(selectedId);
    } catch (err) {
      setDetailError(formatApiError(err, 'Failed to record measurement.'));
    }
  };

  const handleSubmitQa = async () => {
    if (!selectedId) return;
    setDetailError(null);
    try {
      await apiRequest(`/api/work-orders/${encodeURIComponent(selectedId)}/submit-qa`, {
        method: 'POST',
        accessToken,
      });
      await Promise.all([loadDetails(selectedId), loadList()]);
    } catch (err) {
      setDetailError(formatApiError(err, 'Failed to submit work order for QA.'));
    }
  };

  const handleQaDecision = async (decision: 'approved' | 'rejected') => {
    if (!selectedId) return;
    setDetailError(null);
    setQaNotice(null);
    try {
      const res = await apiRequest<{ selfReviewWarning?: boolean }>(
        `/api/work-orders/${encodeURIComponent(selectedId)}/qa-review`,
        {
          method: 'POST',
          accessToken,
          body: { decision, comments: qaComments || null },
        }
      );
      setQaComments('');
      await Promise.all([loadDetails(selectedId), loadList()]);
      if (res.selfReviewWarning) {
        setQaNotice('Recorded with self-review flag because you also entered measurements on this work order.');
      }
    } catch (err) {
      setDetailError(formatApiError(err, 'Failed to record QA decision.'));
    }
  };

  return (
    <div className="space-y-6 animate-enter-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-display font-bold tracking-[0.16em] text-[#938B7D] mb-1">OPERATIONS</div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B2B48] tracking-tight">Work Orders</h1>
          <p className="text-sm text-[#756E62] mt-1">Manage jobs, record calibration observations, perform QA approval, and issue PDF certificates.</p>
        </div>
        {canCreate && (
          <Button variant="primary" size="sm" onClick={() => setShowCreate(true)}>
            <Plus className="w-3.5 h-3.5" />
            New Work Order
          </Button>
        )}
      </div>

      {showCreate && (
        <form onSubmit={handleCreateOrder} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#0B2B48]">Create Work Order</h2>
            <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-[#0B2B48]"><X className="w-4 h-4" /></button>
          </div>
          {formError && <p className="text-xs text-[#D92014]">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <select required value={customerId} onChange={(e) => { setCustomerId(e.target.value); setInstrumentId(''); }} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
              <option value="">Select customer *</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select required value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
              <option value="">Select instrument *</option>
              {matchingInstruments.map((i) => <option key={i.id} value={i.id}>{i.name} {i.asset_tag ? `(${i.asset_tag})` : ''}</option>)}
            </select>
            <select value={assignedTechId} onChange={(e) => setAssignedTechId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
              <option value="">Assign technician (optional)</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.full_name || 'Unnamed'} ({s.role})</option>)}
            </select>
            <div className="flex gap-1.5">
              <input value={refCode} onChange={(e) => setRefCode(e.target.value)} placeholder="WO Number" className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 font-mono" />
              <Button type="button" variant="secondary" size="sm" onClick={() => void handleAllocateWoNumber()} title="Allocate next atomic WO number">
                <Hash className="w-3.5 h-3.5" />
                Next #
              </Button>
            </div>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#756E62]">Due Date</span>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono" />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#756E62]">Instrument Received At</span>
              <input type="datetime-local" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-slate-300 font-mono" />
            </label>
            <input value={receivedCondition} onChange={(e) => setReceivedCondition(e.target.value)} placeholder="Receipt condition (e.g. Intact, powered on)" className="px-3 py-2 rounded-lg border border-slate-300" />
            <input value={procedureRef} onChange={(e) => setProcedureRef(e.target.value)} placeholder="Procedure / method reference" className="px-3 py-2 rounded-lg border border-slate-300" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="submit" variant="navy" size="sm">Create Work Order</Button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <DataTable
          data={orders}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={error}
          onRetry={() => void loadList()}
          onRowClick={(r) => setSelectedId(r.id)}
          emptyTitle="No work orders found"
          emptyDescription="Create a work order linking a customer to one of their registered instruments."
          columns={[
            { key: 'ref', header: 'Reference', render: (r) => <span className="font-mono text-xs font-semibold text-[#0B2B48]">{r.reference_code || r.id.slice(0, 8)}</span> },
            { key: 'inst', header: 'Instrument', render: (r) => <span className="text-xs font-semibold">{r.instrument?.name || '—'}</span> },
            { key: 'cust', header: 'Customer', render: (r) => <span className="text-xs">{r.customer?.name || '—'}</span> },
            { key: 'due', header: 'Due Date', align: 'right', render: (r) => <span className="text-xs font-mono">{r.due_date || '—'}</span> },
            { key: 'status', header: 'Status', render: (r) => <span className="text-xs font-semibold capitalize">{r.status.replace('_', ' ')}</span> },
            {
              key: 'workbench',
              header: 'Workbench',
              align: 'right',
              render: (r) => (
                <Link
                  to={`/testing/${r.id}`}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#D92014] hover:underline"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  Test
                </Link>
              ),
            },
          ]}
        />
      </div>

      {/* Work Order Workspace Slide-Over */}
      {selectedId && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#061829]/45" onClick={() => setSelectedId(null)} />
          <div className="relative z-10 w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col animate-slide-right">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-mono text-[#D92014]">{detailOrder?.reference_code || selectedId.slice(0, 8)}</div>
                <h2 className="font-display text-lg font-extrabold text-[#0B2B48] truncate">{detailOrder?.instrument?.name || 'Work Order Workspace'}</h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  to={`/testing/${selectedId}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B2B48] text-white text-xs font-semibold hover:bg-[#133d63] transition-colors"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  Open Calibration Workbench
                </Link>
                <button type="button" onClick={() => setSelectedId(null)} className="p-1.5 rounded text-slate-400 hover:text-[#0B2B48]"><X className="w-4 h-4" /></button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {detailError && <ErrorState message={detailError} />}
              {qaNotice && (
                <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-3">
                  {qaNotice}
                </div>
              )}

              {/* Assignment & Status Management (Admin / Manager) */}
              {canCreate && detailOrder && (
                <div className="bg-[#F4F6F8] border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold text-[#756E62]">Assignee:</label>
                    <select
                      value={detailOrder.assigned_technician_id || ''}
                      onChange={(e) => void handleAssignTechnician(e.target.value)}
                      className="text-xs border border-slate-300 rounded px-2 py-1 bg-white"
                    >
                      <option value="">Unassigned</option>
                      {staff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.full_name || 'Unnamed'} ({s.role})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    {detailOrder.status !== 'cancelled' && detailOrder.status !== 'completed' && (
                      <Button variant="secondary" size="sm" onClick={() => void handleCancelOrder()}>
                        Cancel Order
                      </Button>
                    )}
                    {effectiveRole === 'Admin' && (
                      <Button variant="danger" size="sm" onClick={() => void handleDeleteOrder()}>
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {/* Measurements */}
              <div className="space-y-3">
                <h3 className="font-display text-sm font-bold text-[#0B2B48]">Recorded Calibration Observations</h3>
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F4F6F8] border-b border-slate-200 text-[#756E62]">
                      <tr>
                        <th className="px-3 py-2">Parameter</th>
                        <th className="px-3 py-2">Unit</th>
                        <th className="px-3 py-2">Nominal</th>
                        <th className="px-3 py-2">Reference</th>
                        <th className="px-3 py-2">Indicated</th>
                        {canCreate && <th className="px-3 py-2 text-right">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {measurements.length === 0 ? (
                        <tr><td colSpan={canCreate ? 6 : 5} className="px-3 py-4 text-center text-[#756E62]">No observations recorded yet.</td></tr>
                      ) : measurements.map((m) => (
                        <tr key={m.id}>
                          <td className="px-3 py-2 font-medium">{m.parameter_name}</td>
                          <td className="px-3 py-2">{m.unit || '—'}</td>
                          <td className="px-3 py-2 font-mono">{m.nominal_value || '—'}</td>
                          <td className="px-3 py-2 font-mono">{m.reference_value || '—'}</td>
                          <td className="px-3 py-2 font-mono">{m.indicated_value || '—'}</td>
                          {canCreate && (
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => void handleDeleteMeasurement(m.id)}
                                className="text-[#D92014] hover:underline font-semibold cursor-pointer"
                              >
                                Remove
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {canMeasure && detailOrder && ['draft', 'scheduled', 'in_progress'].includes(detailOrder.status) && (
                  <form onSubmit={handleAddMeasurement} className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2">
                    <input required value={paramName} onChange={(e) => setParamName(e.target.value)} placeholder="Parameter" className="col-span-2 px-2.5 py-1.5 text-xs rounded border border-slate-300" />
                    <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit" className="px-2.5 py-1.5 text-xs rounded border border-slate-300" />
                    <input value={nominal} onChange={(e) => setNominal(e.target.value)} placeholder="Nominal" className="px-2.5 py-1.5 text-xs rounded border border-slate-300" />
                    <input value={refVal} onChange={(e) => setRefVal(e.target.value)} placeholder="Reference" className="px-2.5 py-1.5 text-xs rounded border border-slate-300" />
                    <input value={indVal} onChange={(e) => setIndVal(e.target.value)} placeholder="Indicated" className="px-2.5 py-1.5 text-xs rounded border border-slate-300" />
                    <div className="col-span-2 sm:col-span-6 flex justify-between">
                      <Button type="submit" variant="secondary" size="sm">Add Observation</Button>
                      <Button type="button" variant="navy" size="sm" onClick={() => void handleSubmitQa()}>Submit for QA Review</Button>
                    </div>
                  </form>
                )}
              </div>

              {/* QA Approval */}
              <div className="space-y-3 pt-4 border-t border-slate-200">
                <h3 className="font-display text-sm font-bold text-[#0B2B48] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#D92014]" />
                  QA Approval Queue
                </h3>
                {qaReviews.map((q) => (
                  <div key={q.id} className="text-xs bg-[#F4F6F8] rounded-lg p-3 border border-slate-200">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold capitalize text-[#0B2B48]">{q.decision}</span>
                      <span>· {q.reviewer?.full_name || 'Reviewer'}</span>
                      <span>· {new Date(q.reviewed_at).toLocaleDateString()}</span>
                      {q.is_independent === false && (
                        <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                          Self-review flagged
                        </span>
                      )}
                    </div>
                    {q.comments && <p className="text-[#756E62] mt-1">{q.comments}</p>}
                  </div>
                ))}

                {canQa && detailOrder?.status === 'pending_qa' && (
                  <div className="space-y-2">
                    <textarea value={qaComments} onChange={(e) => setQaComments(e.target.value)} placeholder="QA review comments..." rows={2} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300" />
                    <div className="flex gap-2">
                      <Button variant="primary" size="sm" onClick={() => void handleQaDecision('approved')}>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve Work Order
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => void handleQaDecision('rejected')}>
                        <XCircle className="w-3.5 h-3.5" /> Return to Technician
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* PDF Certificate Generation */}
              {canQa && detailOrder?.status === 'completed' && (
                <div className="space-y-3 pt-4 border-t border-slate-200">
                  <h3 className="font-display text-sm font-bold text-[#0B2B48] flex items-center gap-2">
                    <FilePlus2 className="w-4 h-4 text-[#D92014]" />
                    Issue PDF Certificate with QR Token
                  </h3>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      setDesignerMode({
                        kind: 'issue',
                        workOrder: detailOrder,
                        instrumentName: detailOrder.instrument?.name,
                        customerName: detailOrder.customer?.name,
                        calibrationIntervalMonths: detailOrder.instrument?.calibration_interval_months ?? null,
                      })
                    }
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    Open Certificate Designer &amp; Issue PDF
                  </Button>
                  {generatedCert && (
                    <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg p-3 space-y-2">
                      <div>
                        Certificate <span className="font-mono font-bold">{generatedCert.certRef}</span> PDF generated and uploaded to Supabase Storage.
                      </div>
                      <div>
                        Verification link:{' '}
                        <Link
                          to={generatedCert.url.replace(/^https?:\/\/[^/]+/, '')}
                          className="font-mono underline text-[#0B2B48] break-all"
                        >
                          {generatedCert.url}
                        </Link>
                      </div>
                      <Button
                        type="button"
                        variant="navy"
                        size="sm"
                        onClick={() =>
                          setLabelTarget({
                            assetTag: detailOrder.instrument?.asset_tag || detailOrder.instrument_id?.slice(0, 8) || 'ASSET',
                            name: detailOrder.instrument?.name || 'Instrument',
                            customerName: detailOrder.customer?.name || 'Customer',
                            certificateNumber: generatedCert.certRef,
                            serialNumber: detailOrder.instrument?.serial_number || null,
                            lastCalibrationDate: detailOrder.calibration_date || new Date().toISOString().slice(0, 10),
                            nextDueDate: detailOrder.due_date || null,
                            verificationUrl: generatedCert.url,
                          })
                        }
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Print Label with Verification QR
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <CertificateDesignerModal
        mode={designerMode}
        onClose={() => setDesignerMode(null)}
        onIssued={(verificationUrl, certRef) => {
          setGeneratedCert({ url: verificationUrl, certRef });
          if (selectedId) void Promise.all([loadDetails(selectedId), loadList()]);
        }}
      />
      <CalibrationLabelModal target={labelTarget} onClose={() => setLabelTarget(null)} />
    </div>
  );
}

// ----------------------------------------------------------------------------
// CERTIFICATES (REAL PDF DOWNLOAD + REVOCATION)
// ----------------------------------------------------------------------------
export function CertificatesLivePage() {
  const { isConfigured, accessToken, effectiveRole } = useAuth();
  const navItem = NAVIGATION_ITEMS.find((i) => i.id === 'certificates')!;
  const canRevoke = effectiveRole === 'QA' || effectiveRole === 'Admin' || effectiveRole === 'Manager';
  const [rows, setRows] = useState<CertificateRecord[]>([]);
  const [loading, setLoading] = useState(isConfigured);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [revisedCert, setRevisedCert] = useState<{ url: string; certRef: string; row?: CertificateRecord } | null>(null);
  const [labelTarget, setLabelTarget] = useState<LabelTarget | null>(null);
  const [designerMode, setDesignerMode] = useState<CertificateDesignerMode | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  const load = useCallback(async () => {
    if (!isConfigured || !accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ certificates: CertificateRecord[] }>('/api/certificates', { accessToken });
      setRows(res.certificates);
    } catch (e) {
      setError(formatApiError(e, 'Failed to load certificates.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isConfigured]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isConfigured) return <ModuleFoundationPage item={navItem} />;

  const handleDownload = async (row: CertificateRecord) => {
    if (!accessToken) return;
    const res = await fetch(`/api/certificates/${encodeURIComponent(row.id)}/download`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      let msg = `Failed to download certificate PDF (HTTP ${res.status}).`;
      try {
        const errBody = (await res.json()) as { error?: string };
        if (errBody.error) msg = errBody.error;
      } catch {
        // non-JSON response
      }
      setError(msg);
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${row.document_reference || row.id}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmRevoke = async (e: FormEvent) => {
    e.preventDefault();
    if (!revokingId || !revokeReason.trim()) return;
    setError(null);
    try {
      await apiRequest(`/api/certificates/${encodeURIComponent(revokingId)}/revoke`, {
        method: 'POST',
        accessToken,
        body: { reason: revokeReason.trim() },
      });
      setRevokingId(null);
      setRevokeReason('');
      await load();
    } catch (err) {
      setError(formatApiError(err, 'Failed to revoke certificate.'));
    }
  };

  return (
    <div className="space-y-6 animate-enter-up">
      <div>
        <div className="text-xs font-display font-bold tracking-[0.16em] text-[#938B7D] mb-1">QUALITY &amp; COMPLIANCE</div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B2B48] tracking-tight">Certificates</h1>
        <p className="text-sm text-[#756E62] mt-1">{navItem.description}</p>
      </div>

      {notice && (
        <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-1">
            <div>{notice}</div>
            {revisedCert && (
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to={revisedCert.url.replace(/^https?:\/\/[^/]+/, '')}
                  className="font-mono text-[11px] underline text-[#0B2B48] break-all"
                >
                  Open Verification Page
                </Link>
                {revisedCert.row && (
                  <button
                    type="button"
                    onClick={() =>
                      setLabelTarget({
                        assetTag: revisedCert.row!.instrument?.asset_tag || revisedCert.row!.instrument_id.slice(0, 8),
                        name: revisedCert.row!.instrument?.name || 'Instrument',
                        customerName: revisedCert.row!.customer?.name || 'Customer',
                        certificateNumber: revisedCert.certRef,
                        serialNumber: revisedCert.row!.instrument?.serial_number || null,
                        lastCalibrationDate: revisedCert.row!.calibration_date || revisedCert.row!.instrument?.last_calibration_date || null,
                        nextDueDate: revisedCert.row!.due_date || revisedCert.row!.instrument?.next_due_date || null,
                        verificationUrl: revisedCert.url,
                      })
                    }
                    className="font-semibold text-[#0B2B48] underline cursor-pointer"
                  >
                    Print Label with Verification QR
                  </button>
                )}
              </div>
            )}
          </div>
          <button type="button" onClick={() => { setNotice(null); setRevisedCert(null); }} className="text-emerald-700 hover:text-emerald-950 self-start"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {revokingId && (
        <form onSubmit={handleConfirmRevoke} className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 text-xs">
          <span className="font-semibold text-[#B8180E] shrink-0">Revocation reason:</span>
          <input
            required
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            placeholder="State reason for revoking this issued certificate..."
            className="flex-1 px-3 py-1.5 rounded-lg border border-red-300 bg-white"
          />
          <div className="flex gap-2 shrink-0">
            <Button type="button" variant="secondary" size="sm" onClick={() => { setRevokingId(null); setRevokeReason(''); }}>Cancel</Button>
            <Button type="submit" variant="danger" size="sm">Confirm Revoke</Button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <DataTable
          data={rows}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={error}
          onRetry={() => void load()}
          emptyTitle="No issued certificates yet"
          emptyDescription="Approve a work order via QA and issue its PDF certificate from the Work Orders workspace."
          columns={[
            {
              key: 'doc',
              header: 'Document Ref',
              render: (r) => (
                <div>
                  <span className="font-mono text-xs font-semibold text-[#0B2B48]">{r.document_reference || r.id.slice(0, 8)}</span>
                  <span className="ml-1.5 font-mono text-[10px] text-[#756E62]">Rev {r.revision_number ?? 1}</span>
                </div>
              ),
            },
            { key: 'inst', header: 'Instrument', render: (r) => <span className="text-xs">{r.instrument?.name || '—'}</span> },
            { key: 'cust', header: 'Customer', render: (r) => <span className="text-xs">{r.customer?.name || '—'}</span> },
            {
              key: 'dates',
              header: 'Cal / Due',
              render: (r) => (
                <div className="font-mono text-[11px] text-[#756E62]">
                  <div>{r.calibration_date || r.instrument?.last_calibration_date || '—'}</div>
                  <div className="text-[#0B2B48] font-semibold">{r.due_date || r.instrument?.next_due_date || '—'}</div>
                </div>
              ),
            },
            { key: 'hint', header: 'QR Hint', render: (r) => <span className="font-mono text-xs text-[#756E62]">{r.verification_code_hint ? `••••${r.verification_code_hint}` : '—'}</span> },
            { key: 'status', header: 'Status', render: (r) => <span className={`text-xs font-semibold capitalize ${r.status === 'revoked' ? 'text-[#D92014]' : 'text-emerald-700'}`}>{r.status}</span> },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-2.5">
                  <button type="button" onClick={() => void handleDownload(r)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B2B48] hover:text-[#D92014] cursor-pointer">
                    <Download className="w-3.5 h-3.5" /> PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLabelTarget({
                        assetTag: r.instrument?.asset_tag || r.instrument_id.slice(0, 8),
                        name: r.instrument?.name || 'Instrument',
                        customerName: r.customer?.name || 'Customer',
                        certificateNumber: r.document_reference,
                        serialNumber: r.instrument?.serial_number || null,
                        lastCalibrationDate: r.calibration_date || r.instrument?.last_calibration_date || null,
                        nextDueDate: r.due_date || r.instrument?.next_due_date || null,
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B2B48] hover:text-[#D92014] cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" /> Label
                  </button>
                  {canRevoke && r.status === 'issued' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setDesignerMode({
                            kind: 'revise',
                            previousCertificateId: r.id,
                            previousReference: r.document_reference || r.id.slice(0, 8),
                            instrumentName: r.instrument?.name,
                            customerName: r.customer?.name,
                          })
                        }
                        className="text-xs font-semibold text-[#0B2B48] hover:text-[#D92014] cursor-pointer"
                      >
                        Revise
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRevokingId(r.id);
                          setRevokeReason('');
                        }}
                        className="text-xs font-semibold text-[#D92014] hover:underline cursor-pointer"
                      >
                        Revoke
                      </button>
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>

      <CalibrationLabelModal target={labelTarget} onClose={() => setLabelTarget(null)} />
      <CertificateDesignerModal
        mode={designerMode}
        onClose={() => setDesignerMode(null)}
        onIssued={(verificationUrl, certRef) => {
          const prevRow = designerMode?.previousCertificateId
            ? rows.find((r) => r.id === designerMode.previousCertificateId)
            : undefined;
          setRevisedCert({ url: verificationUrl, certRef, row: prevRow });
          setNotice(`Revised certificate ${certRef} issued.`);
          void load();
        }}
      />
    </div>
  );
}

// ----------------------------------------------------------------------------
// QUALITY MANAGEMENT & AUDIT LOG VIEWER
// ----------------------------------------------------------------------------
export function QualityAuditLivePage() {
  const { isConfigured, accessToken } = useAuth();
  const navItem = NAVIGATION_ITEMS.find((i) => i.id === 'quality-management')!;
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(isConfigured);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isConfigured || !accessToken) return;
    setLoading(true);
    try {
      const res = await apiRequest<{ auditLogs: AuditLogRecord[] }>('/api/audit-logs', { accessToken });
      setLogs(res.auditLogs);
    } catch (e) {
      setError(formatApiError(e, 'Failed to load audit logs.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isConfigured]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isConfigured) return <ModuleFoundationPage item={navItem} />;

  return (
    <div className="space-y-6 animate-enter-up">
      <div>
        <div className="text-xs font-display font-bold tracking-[0.16em] text-[#938B7D] mb-1">QUALITY &amp; COMPLIANCE</div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B2B48] tracking-tight">Quality Management &amp; Audit Logs</h1>
        <p className="text-sm text-[#756E62] mt-1">Append-only audit trail recorded across operational mutations.</p>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <DataTable
          data={logs}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={error}
          onRetry={() => void load()}
          emptyTitle="No audit events recorded yet"
          emptyDescription="Actions such as creating customers, instruments, work orders, QA decisions, and certificate issuances appear here."
          columns={[
            { key: 'time', header: 'Timestamp', render: (r) => <span className="font-mono text-xs tabular-nums">{new Date(r.created_at).toLocaleString()}</span> },
            { key: 'action', header: 'Action', render: (r) => <span className="font-mono text-xs font-semibold text-[#0B2B48]">{r.action}</span> },
            { key: 'entity', header: 'Entity', render: (r) => <span className="text-xs text-[#756E62]">{r.entity_type}</span> },
            { key: 'actor', header: 'Actor ID', render: (r) => <span className="font-mono text-xs text-[#756E62]">{r.actor_id ? r.actor_id.slice(0, 8) : '—'}</span> },
          ]}
        />
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// USER MANAGEMENT (ADMIN LIVE ROLE ASSIGNMENT)
// ----------------------------------------------------------------------------
const ROLES: UserRole[] = ['Admin', 'Manager', 'Technician', 'QA', 'Customer'];

export function UsersLivePage() {
  const { isConfigured, accessToken, profile } = useAuth();
  const navItem = NAVIGATION_ITEMS.find((i) => i.id === 'users')!;
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(isConfigured);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isConfigured || !accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ users: UserProfile[] }>('/api/users', { accessToken });
      setUsers(res.users);
    } catch (e) {
      setError(formatApiError(e, 'Failed to load user profiles.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isConfigured]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isConfigured) return <ModuleFoundationPage item={navItem} />;

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setError(null);
    try {
      await apiRequest(`/api/users/${encodeURIComponent(userId)}/role`, {
        method: 'PATCH',
        accessToken,
        body: { role },
      });
      await load();
    } catch (e) {
      setError(formatApiError(e, 'Failed to update user role.'));
    }
  };

  return (
    <div className="space-y-6 animate-enter-up">
      <div>
        <div className="text-xs font-display font-bold tracking-[0.16em] text-[#938B7D] mb-1">ADMINISTRATION</div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B2B48] tracking-tight">User Management</h1>
        <p className="text-sm text-[#756E62] mt-1">{navItem.description}</p>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <DataTable
          data={users}
          rowKey={(r) => r.id}
          isLoading={loading}
          error={error}
          onRetry={() => void load()}
          columns={[
            {
              key: 'name',
              header: 'Name',
              render: (r) => (
                <span className="text-xs font-semibold text-[#0B2B48]">
                  {r.full_name || '—'}
                  {profile?.id === r.id ? <span className="ml-1.5 text-[11px] font-normal text-[#938B7D]">(You)</span> : null}
                </span>
              ),
            },
            { key: 'email', header: 'Email', render: (r) => <span className="font-mono text-xs text-[#756E62]">{r.email}</span> },
            {
              key: 'role',
              header: 'Assigned Role',
              render: (r) => (
                <select
                  value={r.role}
                  disabled={profile?.id === r.id}
                  title={profile?.id === r.id ? 'You cannot change your own role' : 'Assign role'}
                  onChange={(e) => void handleRoleChange(r.id, e.target.value as UserRole)}
                  className="text-xs font-semibold border border-slate-300 rounded px-2 py-1 bg-white disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {ROLES.map((role) => (
                    <option key={role} value={role}>{role}</option>
                  ))}
                </select>
              ),
            },
            { key: 'active', header: 'Status', align: 'right', render: (r) => <span className={`text-xs font-semibold ${r.is_active ? 'text-emerald-700' : 'text-slate-400'}`}>{r.is_active ? 'Active' : 'Disabled'}</span> },
          ]}
        />
      </div>
    </div>
  );
}

// Keep TypeScript happy if unused helper type imported
export type { NavRoleHelper };
