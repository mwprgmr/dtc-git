import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  FilePlus2,
  Plus,
  QrCode,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatApiError } from '../lib/api';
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
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('Riyadh');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await apiRequest('/api/customers', {
        method: 'POST',
        accessToken,
        body: { name, contact_person: contact || null, email: email || null, city: city || null },
      });
      setName('');
      setContact('');
      setEmail('');
      setShowCreate(false);
      await load();
    } catch (err) {
      setFormError(formatApiError(err, 'Failed to create customer.'));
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
          <Button variant="primary" size="sm" onClick={() => setShowCreate(true)}>
            <Plus className="w-3.5 h-3.5" />
            Add Customer
          </Button>
        )}
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#0B2B48]">New Customer Organization</h2>
            <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-[#0B2B48]">
              <X className="w-4 h-4" />
            </button>
          </div>
          {formError && <p className="text-xs text-[#D92014]">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Organization name" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Primary contact" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Contact email" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="submit" variant="navy" size="sm" disabled={saving}>{saving ? 'Saving...' : 'Save Customer'}</Button>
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
            { key: 'city', header: 'City', render: (r) => <span className="text-xs">{r.city || '—'}</span> },
            { key: 'status', header: 'Status', render: (r) => <span className={`text-xs font-semibold ${r.is_active ? 'text-emerald-700' : 'text-slate-400'}`}>{r.is_active ? 'Active' : 'Inactive'}</span> },
            ...(canWrite
              ? [{
                  key: 'actions',
                  header: 'Actions',
                  align: 'right' as const,
                  render: (r: CustomerRecord) => (
                    <div className="inline-flex items-center gap-3">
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

  const [showCreate, setShowCreate] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [name, setName] = useState('');
  const [assetTag, setAssetTag] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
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
      setError(e instanceof Error ? e.message : 'Failed to load instruments.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, canWrite, isConfigured]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isConfigured) return <ModuleFoundationPage item={navItem} />;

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
          serial_number: serialNumber || null,
          next_due_date: nextDueDate || null,
        },
      });
      setName('');
      setAssetTag('');
      setSerialNumber('');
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

  return (
    <div className="space-y-6 animate-enter-up">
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

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#0B2B48]">Register New Instrument</h2>
            <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-[#0B2B48]">
              <X className="w-4 h-4" />
            </button>
          </div>
          {formError && <p className="text-xs text-[#D92014]">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <select required value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white">
              <option value="">Select customer...</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Instrument name" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input value={assetTag} onChange={(e) => setAssetTag(e.target.value)} placeholder="Asset tag" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} placeholder="Serial number" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input type="date" value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button type="submit" variant="navy" size="sm" disabled={saving}>{saving ? 'Saving...' : 'Save Instrument'}</Button>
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
          emptyTitle="No instruments registered"
          emptyDescription="Register customer instruments to schedule work orders and print QR calibration labels."
          columns={[
            { key: 'tag', header: 'Asset Tag', render: (r) => <span className="text-xs font-mono font-semibold text-[#0B2B48]">{r.asset_tag || '—'}</span> },
            { key: 'name', header: 'Instrument', render: (r) => <span className="text-xs font-semibold text-[#0B2B48]">{r.name}</span> },
            { key: 'customer', header: 'Customer', render: (r) => <span className="text-xs">{r.customer?.name || '—'}</span> },
            { key: 'serial', header: 'Serial', render: (r) => <span className="text-xs font-mono text-[#756E62]">{r.serial_number || '—'}</span> },
            { key: 'due', header: 'Next Due', align: 'right', render: (r) => <span className="text-xs font-mono tabular-nums">{r.next_due_date || '—'}</span> },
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

  // QA + PDF forms
  const [qaComments, setQaComments] = useState('');
  const [docRef, setDocRef] = useState('');
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);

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
      setGeneratedUrl(null);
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
        },
      });
      setRefCode('');
      setInstrumentId('');
      setAssignedTechId('');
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

  const handleGeneratePdf = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId || !docRef.trim()) return;
    setDetailError(null);
    try {
      const res = await apiRequest<{ verificationUrl: string }>('/api/certificates/generate', {
        method: 'POST',
        accessToken,
        body: { work_order_id: selectedId, document_reference: docRef.trim() },
      });
      setGeneratedUrl(res.verificationUrl);
      setDocRef('');
    } catch (err) {
      setDetailError(formatApiError(err, 'Failed to generate certificate PDF.'));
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <select required value={customerId} onChange={(e) => { setCustomerId(e.target.value); setInstrumentId(''); }} className="px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white">
              <option value="">Select customer...</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select required value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)} className="px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white">
              <option value="">Select instrument...</option>
              {matchingInstruments.map((i) => <option key={i.id} value={i.id}>{i.name} {i.asset_tag ? `(${i.asset_tag})` : ''}</option>)}
            </select>
            <select value={assignedTechId} onChange={(e) => setAssignedTechId(e.target.value)} className="px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white">
              <option value="">Assign technician (optional)</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.full_name || 'Unnamed'} ({s.role})</option>)}
            </select>
            <input value={refCode} onChange={(e) => setRefCode(e.target.value)} placeholder="Reference code (optional)" className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="px-3 py-2 text-xs rounded-lg border border-slate-300" />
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
            { key: 'status', header: 'Status', align: 'right', render: (r) => <span className="text-xs font-semibold capitalize">{r.status.replace('_', ' ')}</span> },
          ]}
        />
      </div>

      {/* Work Order Workspace Slide-Over */}
      {selectedId && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#061829]/45" onClick={() => setSelectedId(null)} />
          <div className="relative z-10 w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col animate-slide-right">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <div className="text-xs font-mono text-[#D92014]">{detailOrder?.reference_code || selectedId.slice(0, 8)}</div>
                <h2 className="font-display text-lg font-extrabold text-[#0B2B48]">{detailOrder?.instrument?.name || 'Work Order Workspace'}</h2>
              </div>
              <button type="button" onClick={() => setSelectedId(null)} className="p-1.5 rounded text-slate-400 hover:text-[#0B2B48]"><X className="w-4 h-4" /></button>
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
                  <form onSubmit={handleGeneratePdf} className="flex flex-col sm:flex-row gap-2">
                    <input required value={docRef} onChange={(e) => setDocRef(e.target.value)} placeholder="Document reference (user-assigned)" className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300" />
                    <Button type="submit" variant="primary" size="sm">Generate PDF</Button>
                  </form>
                  {generatedUrl && (
                    <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg p-3">
                      PDF generated and uploaded to Supabase Storage. Verification URL:{' '}
                      <span className="font-mono break-all">{generatedUrl}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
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
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${row.document_reference || row.id}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 animate-enter-up">
      <div>
        <div className="text-xs font-display font-bold tracking-[0.16em] text-[#938B7D] mb-1">QUALITY &amp; COMPLIANCE</div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B2B48] tracking-tight">Certificates</h1>
        <p className="text-sm text-[#756E62] mt-1">{navItem.description}</p>
      </div>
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
            { key: 'doc', header: 'Document Ref', render: (r) => <span className="font-mono text-xs font-semibold text-[#0B2B48]">{r.document_reference || r.id.slice(0, 8)}</span> },
            { key: 'inst', header: 'Instrument', render: (r) => <span className="text-xs">{r.instrument?.name || '—'}</span> },
            { key: 'cust', header: 'Customer', render: (r) => <span className="text-xs">{r.customer?.name || '—'}</span> },
            { key: 'hint', header: 'QR Code Hint', render: (r) => <span className="font-mono text-xs text-[#756E62]">{r.verification_code_hint ? `••••${r.verification_code_hint}` : '—'}</span> },
            { key: 'status', header: 'Status', render: (r) => <span className={`text-xs font-semibold capitalize ${r.status === 'revoked' ? 'text-[#D92014]' : 'text-emerald-700'}`}>{r.status}</span> },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-3">
                  <button type="button" onClick={() => void handleDownload(r)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B2B48] hover:text-[#D92014]">
                    <Download className="w-3.5 h-3.5" /> PDF
                  </button>
                  {canRevoke && r.status === 'issued' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        void apiRequest(`/api/certificates/${encodeURIComponent(r.id)}/revoke`, {
                          method: 'POST',
                          accessToken,
                          body: { reason: 'Revoked by QA reviewer' },
                        })
                          .then(() => void load())
                          .catch((err) => setError(formatApiError(err, 'Failed to revoke certificate.')));
                      }}
                      className="text-xs font-semibold text-[#D92014] hover:underline cursor-pointer"
                    >
                      Revoke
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
