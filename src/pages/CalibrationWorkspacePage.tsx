import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FilePlus2,
  FlaskConical,
  Paperclip,
  Plus,
  Save,
  Scale,
  Send,
  ShieldCheck,
  Sigma,
  Thermometer,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatApiError } from '../lib/api';
import {
  calculatePointMetrics,
  calculateUncertaintyBudget,
  formatMetrologyNumber,
  summarizeAcceptance,
  type AcceptanceResult,
  type ToleranceMode,
  type UncertaintyDistribution,
} from '../lib/metrology';
import type {
  CalibrationAttachmentRecord,
  CalibrationFunctionRecord,
  CalibrationMeasurement,
  CertificateRecord,
  LabSettingsRecord,
  PointDirection,
  QaReviewRecord,
  RecentWorkOrder,
  ReferenceStandardRecord,
  UncertaintyContributorRecord,
  WorkOrderReferenceStandardLink,
} from '../types/database';
import { Button } from '../components/ui/Button';
import { CalibrationLabelModal, type LabelTarget } from '../components/ui/CalibrationLabelModal';
import { CertificateDesignerModal, type CertificateDesignerMode } from '../components/ui/CertificateDesignerModal';
import { EmptyState, ErrorState, LoadingSpinner } from '../components/ui/StateViews';
import { NAVIGATION_ITEMS } from '../config/navigation';
import { ModuleFoundationPage } from './ModuleFoundationPage';

type WorkspaceTab = 'receipt' | 'standards' | 'measurements' | 'uncertainty' | 'notes' | 'review';

interface EditablePoint {
  localKey: string;
  id?: string;
  function_id: string | null;
  point_index: number;
  direction: PointDirection;
  parameter_name: string;
  unit: string;
  nominal_value: string;
  reference_value: string;
  as_found_indicated: string;
  as_left_indicated: string;
  lower_limit: string;
  upper_limit: string;
  expanded_uncertainty: string;
  reference_standard_id: string;
  notes: string;
}

function AcceptanceTag({ status }: { status: AcceptanceResult | undefined }) {
  const s = status || 'unrated';
  const cls =
    s === 'pass'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : s === 'fail'
        ? 'bg-red-50 text-[#B8180E] border-red-200'
        : s === 'marginal'
          ? 'bg-amber-50 text-amber-800 border-amber-200'
          : 'bg-slate-100 text-[#756E62] border-slate-200';
  return (
    <span className={`inline-block px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded border ${cls}`}>
      {s}
    </span>
  );
}

export function CalibrationWorkspacePage() {
  const { workOrderId } = useParams<{ workOrderId?: string }>();
  const navigate = useNavigate();
  const { isConfigured, accessToken, effectiveRole } = useAuth();
  const navItem = NAVIGATION_ITEMS.find((i) => i.id === 'testing')!;

  const canEdit = effectiveRole === 'Admin' || effectiveRole === 'Manager' || effectiveRole === 'Technician';
  const canQa = effectiveRole === 'Admin' || effectiveRole === 'Manager' || effectiveRole === 'QA';

  const [workOrdersList, setWorkOrdersList] = useState<RecentWorkOrder[]>([]);
  const [listLoading, setListLoading] = useState(false);

  const [tab, setTab] = useState<WorkspaceTab>('measurements');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [wo, setWo] = useState<RecentWorkOrder | null>(null);
  const [functions, setFunctions] = useState<CalibrationFunctionRecord[]>([]);
  const [activeFnId, setActiveFnId] = useState<string | 'all'>('all');
  const [points, setPoints] = useState<EditablePoint[]>([]);
  const [linkedStandards, setLinkedStandards] = useState<WorkOrderReferenceStandardLink[]>([]);
  const [allStandards, setAllStandards] = useState<ReferenceStandardRecord[]>([]);
  const [uncRows, setUncRows] = useState<UncertaintyContributorRecord[]>([]);
  const [attachments, setAttachments] = useState<CalibrationAttachmentRecord[]>([]);
  const [qaReviews, setQaReviews] = useState<QaReviewRecord[]>([]);
  const [certs, setCerts] = useState<CertificateRecord[]>([]);
  const [labSettings, setLabSettings] = useState<LabSettingsRecord | null>(null);

  // Environment / Receipt / Notes form state
  const [receivedAt, setReceivedAt] = useState('');
  const [receivedCondition, setReceivedCondition] = useState('');
  const [procedureRef, setProcedureRef] = useState('');
  const [calDate, setCalDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [tempC, setTempC] = useState('');
  const [rhPct, setRhPct] = useState('');
  const [pressureHpa, setPressureHpa] = useState('');
  const [envNotes, setEnvNotes] = useState('');
  const [adjusted, setAdjusted] = useState(false);
  const [adjNotes, setAdjNotes] = useState('');
  const [techNotes, setTechNotes] = useState('');
  const [coverageK, setCoverageK] = useState('2');
  const [saving, setSaving] = useState(false);

  // Add Function modal state
  const [showAddFn, setShowAddFn] = useState(false);
  const [fnName, setFnName] = useState('');
  const [fnUnit, setFnUnit] = useState('');
  const [fnTolMode, setFnTolMode] = useState<ToleranceMode>('none');
  const [fnTolVal, setFnTolVal] = useState('');
  const [fnTolPct, setFnTolPct] = useState('');
  const [fnFullScale, setFnFullScale] = useState('');
  const [fnGuardband, setFnGuardband] = useState('0');

  // Link standard state
  const [linkStdId, setLinkStdId] = useState('');

  // Uncertainty add state
  const [uncName, setUncName] = useState('');
  const [uncType, setUncType] = useState<'A' | 'B'>('B');
  const [uncDist, setUncDist] = useState<UncertaintyDistribution>('rectangular');
  const [uncValue, setUncValue] = useState('');
  const [uncDivisor, setUncDivisor] = useState('');
  const [uncCoeff, setUncCoeff] = useState('1');
  const [uncDof, setUncDof] = useState('');
  const [uncUnit, setUncUnit] = useState('');

  // QA review & direct certificate/label output state
  const [qaComments, setQaComments] = useState('');
  const [designerMode, setDesignerMode] = useState<CertificateDesignerMode | null>(null);
  const [issuedInfo, setIssuedInfo] = useState<{ url: string; certRef: string; calDate: string; dueDate: string } | null>(null);
  const [labelTarget, setLabelTarget] = useState<LabelTarget | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadWorkOrdersList = useCallback(async () => {
    if (!isConfigured || !accessToken) return;
    setListLoading(true);
    try {
      const [woRes, stdRes] = await Promise.all([
        apiRequest<{ workOrders: RecentWorkOrder[] }>('/api/work-orders', { accessToken }),
        apiRequest<{ referenceStandards: ReferenceStandardRecord[] }>('/api/reference-standards', { accessToken }),
      ]);
      setWorkOrdersList(woRes.workOrders);
      setAllStandards(stdRes.referenceStandards);
    } catch (err) {
      setError(formatApiError(err, 'Failed to load work orders.'));
    } finally {
      setListLoading(false);
    }
  }, [accessToken, isConfigured]);

  const hydratePoints = (rows: CalibrationMeasurement[]): EditablePoint[] =>
    rows.map((m, idx) => ({
      localKey: m.id,
      id: m.id,
      function_id: m.function_id ?? null,
      point_index: m.point_index ?? idx,
      direction: (m.direction || 'single') as PointDirection,
      parameter_name: m.parameter_name || '',
      unit: m.unit || '',
      nominal_value: m.nominal_value ?? '',
      reference_value: m.reference_value ?? '',
      as_found_indicated: m.as_found_indicated ?? m.indicated_value ?? '',
      as_left_indicated: m.as_left_indicated ?? '',
      lower_limit: m.lower_limit !== null && m.lower_limit !== undefined ? String(m.lower_limit) : '',
      upper_limit: m.upper_limit !== null && m.upper_limit !== undefined ? String(m.upper_limit) : '',
      expanded_uncertainty:
        m.expanded_uncertainty !== null && m.expanded_uncertainty !== undefined
          ? String(m.expanded_uncertainty)
          : '',
      reference_standard_id: m.reference_standard_id ?? '',
      notes: m.notes ?? '',
    }));

  const loadWorkspace = useCallback(
    async (id: string) => {
      if (!isConfigured || !accessToken) return;
      setLoading(true);
      setError(null);
      try {
        const res = await apiRequest<{
          workOrder: RecentWorkOrder;
          functions: CalibrationFunctionRecord[];
          measurements: CalibrationMeasurement[];
          linkedStandards: WorkOrderReferenceStandardLink[];
          uncertaintyContributors: UncertaintyContributorRecord[];
          attachments: CalibrationAttachmentRecord[];
          qaReviews: QaReviewRecord[];
          certificates: CertificateRecord[];
          labSettings: LabSettingsRecord | null;
        }>(`/api/work-orders/${encodeURIComponent(id)}/workspace`, { accessToken });

        setWo(res.workOrder);
        setFunctions(res.functions);
        setPoints(hydratePoints(res.measurements));
        setLinkedStandards(res.linkedStandards);
        setUncRows(res.uncertaintyContributors);
        setAttachments(res.attachments);
        setQaReviews(res.qaReviews);
        setCerts(res.certificates);
        setLabSettings(res.labSettings);

        setReceivedAt(res.workOrder.received_at ? res.workOrder.received_at.slice(0, 16) : '');
        setReceivedCondition(res.workOrder.received_condition || '');
        setProcedureRef(res.workOrder.procedure_reference || '');
        setCalDate(res.workOrder.calibration_date || '');
        setDueDate(res.workOrder.due_date || '');
        setTempC(res.workOrder.environmental_temp_c !== null && res.workOrder.environmental_temp_c !== undefined ? String(res.workOrder.environmental_temp_c) : '');
        setRhPct(res.workOrder.environmental_rh_pct !== null && res.workOrder.environmental_rh_pct !== undefined ? String(res.workOrder.environmental_rh_pct) : '');
        setPressureHpa(res.workOrder.environmental_pressure_hpa !== null && res.workOrder.environmental_pressure_hpa !== undefined ? String(res.workOrder.environmental_pressure_hpa) : '');
        setEnvNotes(res.workOrder.environmental_notes || '');
        setAdjusted(Boolean(res.workOrder.adjustment_performed));
        setAdjNotes(res.workOrder.adjustment_notes || '');
        setTechNotes(res.workOrder.technician_notes || '');
        setCoverageK(String(res.workOrder.coverage_factor_k ?? res.labSettings?.default_coverage_factor ?? 2));
        if (res.functions.length > 0 && activeFnId === 'all') {
          setActiveFnId(res.functions[0].id);
        }
      } catch (err) {
        setError(formatApiError(err, 'Failed to load calibration workspace.'));
      } finally {
        setLoading(false);
      }
    },
    [accessToken, isConfigured]
  );

  useEffect(() => {
    void loadWorkOrdersList();
  }, [loadWorkOrdersList]);

  useEffect(() => {
    if (workOrderId) {
      void loadWorkspace(workOrderId);
    }
  }, [workOrderId, loadWorkspace]);

  const fnMap = useMemo(() => {
    const m = new Map<string, CalibrationFunctionRecord>();
    for (const f of functions) m.set(f.id, f);
    return m;
  }, [functions]);

  const computedRows = useMemo(() => {
    return points.map((pt) => {
      const fn = pt.function_id ? fnMap.get(pt.function_id) : undefined;
      const mode: ToleranceMode =
        fn?.tolerance_mode || (pt.lower_limit && pt.upper_limit ? 'explicit_range' : 'none');
      const calc = calculatePointMetrics({
        nominal: pt.nominal_value,
        reference: pt.reference_value,
        asFound: pt.as_found_indicated,
        asLeft: pt.as_left_indicated,
        tolerance: {
          mode,
          toleranceValue: fn?.tolerance_value ?? null,
          tolerancePercent: fn?.tolerance_percent ?? null,
          fullScaleValue: fn?.full_scale_value ?? null,
          explicitLower: pt.lower_limit ? Number(pt.lower_limit) : null,
          explicitUpper: pt.upper_limit ? Number(pt.upper_limit) : null,
          guardbandPercent: fn?.guardband_percent ?? 0,
        },
      });
      return { pt, calc };
    });
  }, [points, fnMap]);

  const visibleRows = useMemo(
    () =>
      activeFnId === 'all'
        ? computedRows
        : computedRows.filter((row) => row.pt.function_id === activeFnId),
    [computedRows, activeFnId]
  );

  const asFoundOverall = summarizeAcceptance(computedRows.map((r) => r.calc.passFailAsFound));
  const asLeftOverall = summarizeAcceptance(computedRows.map((r) => r.calc.passFailAsLeft));

  const uncertaintySummary = useMemo(
    () =>
      calculateUncertaintyBudget(
        uncRows.map((u) => ({
          id: u.id,
          source_name: u.source_name,
          uncertainty_type: u.uncertainty_type,
          distribution: u.distribution,
          half_width_value: Number(u.half_width_value),
          divisor: Number(u.divisor),
          sensitivity_coeff: Number(u.sensitivity_coeff),
          degrees_of_freedom: u.degrees_of_freedom !== null ? Number(u.degrees_of_freedom) : null,
        })),
        Number(coverageK) || 2
      ),
    [uncRows, coverageK]
  );

  if (!isConfigured) return <ModuleFoundationPage item={navItem} />;

  const saveWorkspaceHeaderRequest = async () => {
    if (!wo || !accessToken) return;
    await apiRequest(`/api/work-orders/${encodeURIComponent(wo.id)}/workspace`, {
      method: 'PATCH',
      accessToken,
      body: {
        received_at: receivedAt ? new Date(receivedAt).toISOString() : null,
        received_condition: receivedCondition || null,
        procedure_reference: procedureRef || null,
        calibration_date: calDate || null,
        due_date: dueDate || null,
        environmental_temp_c: tempC === '' ? null : Number(tempC),
        environmental_rh_pct: rhPct === '' ? null : Number(rhPct),
        environmental_pressure_hpa: pressureHpa === '' ? null : Number(pressureHpa),
        environmental_notes: envNotes || null,
        adjustment_performed: adjusted,
        adjustment_notes: adjNotes || null,
        technician_notes: techNotes || null,
        coverage_factor_k: Number(coverageK) || 2,
        status: wo.status === 'draft' || wo.status === 'scheduled' ? 'in_progress' : undefined,
      },
    });
  };

  const saveMeasurementsRequest = async () => {
    if (!wo || !accessToken) return 0;
    const payloadPoints = points.map((pt, idx) => ({
      ...(pt.id ? { id: pt.id } : {}),
      function_id: pt.function_id,
      point_index: idx,
      direction: pt.direction,
      parameter_name: pt.parameter_name.trim() || `Point ${idx + 1}`,
      unit: pt.unit.trim(),
      nominal_value: pt.nominal_value || null,
      reference_value: pt.reference_value || null,
      as_found_indicated: pt.as_found_indicated || null,
      as_left_indicated: pt.as_left_indicated || null,
      lower_limit: pt.lower_limit === '' ? null : Number(pt.lower_limit),
      upper_limit: pt.upper_limit === '' ? null : Number(pt.upper_limit),
      expanded_uncertainty: pt.expanded_uncertainty === '' ? null : Number(pt.expanded_uncertainty),
      reference_standard_id: pt.reference_standard_id || null,
      notes: pt.notes || null,
    }));
    await apiRequest(`/api/work-orders/${encodeURIComponent(wo.id)}/measurements/batch`, {
      method: 'PUT',
      accessToken,
      body: { points: payloadPoints },
    });
    return payloadPoints.length;
  };

  const handleSaveWorkspaceHeader = async () => {
    if (!wo || !accessToken) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await saveWorkspaceHeaderRequest();
      setNotice('Workspace metadata saved to Supabase.');
      await loadWorkspace(wo.id);
    } catch (err) {
      setError(formatApiError(err, 'Failed to save workspace metadata.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMeasurements = async () => {
    if (!wo || !accessToken) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const count = await saveMeasurementsRequest();
      setNotice(`Saved ${count} measurement point(s) with server-verified calculations.`);
      await loadWorkspace(wo.id);
    } catch (err) {
      setError(formatApiError(err, 'Failed to save measurement points.'));
    } finally {
      setSaving(false);
    }
  };

  const handleAddFunction = async (e: FormEvent) => {
    e.preventDefault();
    if (!wo || !accessToken) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ fn: CalibrationFunctionRecord }>(
        `/api/work-orders/${encodeURIComponent(wo.id)}/functions`,
        {
          method: 'POST',
          accessToken,
          body: {
            name: fnName,
            unit: fnUnit,
            tolerance_mode: fnTolMode,
            tolerance_value: fnTolVal === '' ? null : Number(fnTolVal),
            tolerance_percent: fnTolPct === '' ? null : Number(fnTolPct),
            full_scale_value: fnFullScale === '' ? null : Number(fnFullScale),
            guardband_percent: Number(fnGuardband) || 0,
            sort_order: functions.length,
          },
        }
      );
      setShowAddFn(false);
      setFnName('');
      setFnUnit('');
      setFnTolVal('');
      setFnTolPct('');
      setFnFullScale('');
      setActiveFnId(res.fn.id);
      await loadWorkspace(wo.id);
    } catch (err) {
      setError(formatApiError(err, 'Failed to create calibration function.'));
    } finally {
      setSaving(false);
    }
  };

  const handleAddPointRow = () => {
    const fn = activeFnId !== 'all' ? fnMap.get(activeFnId) : undefined;
    setPoints((prev) => [
      ...prev,
      {
        localKey: `tmp-${Date.now()}-${prev.length}`,
        function_id: activeFnId === 'all' ? null : activeFnId,
        point_index: prev.length,
        direction: 'single',
        parameter_name: fn ? `${fn.name} #${prev.filter((p) => p.function_id === fn.id).length + 1}` : `Point ${prev.length + 1}`,
        unit: fn?.unit || '',
        nominal_value: '',
        reference_value: '',
        as_found_indicated: '',
        as_left_indicated: '',
        lower_limit: '',
        upper_limit: '',
        expanded_uncertainty: '',
        reference_standard_id: '',
        notes: '',
      },
    ]);
  };

  const handleUpdatePoint = (localKey: string, field: keyof EditablePoint, value: string) => {
    setPoints((prev) => prev.map((p) => (p.localKey === localKey ? { ...p, [field]: value } : p)));
  };

  const handleRemovePoint = async (pt: EditablePoint) => {
    if (pt.id && accessToken) {
      try {
        await apiRequest(`/api/measurements/${encodeURIComponent(pt.id)}`, {
          method: 'DELETE',
          accessToken,
        });
      } catch (err) {
        setError(formatApiError(err, 'Failed to delete saved measurement point.'));
        return;
      }
    }
    setPoints((prev) => prev.filter((p) => p.localKey !== pt.localKey));
  };

  const handleLinkStandard = async () => {
    if (!wo || !linkStdId || !accessToken) return;
    setError(null);
    try {
      await apiRequest(`/api/work-orders/${encodeURIComponent(wo.id)}/reference-standards`, {
        method: 'POST',
        accessToken,
        body: { reference_standard_id: linkStdId },
      });
      setLinkStdId('');
      await loadWorkspace(wo.id);
    } catch (err) {
      setError(formatApiError(err, 'Failed to link reference standard.'));
    }
  };

  const handleUnlinkStandard = async (stdId: string) => {
    if (!wo || !accessToken) return;
    try {
      await apiRequest(
        `/api/work-orders/${encodeURIComponent(wo.id)}/reference-standards/${encodeURIComponent(stdId)}`,
        { method: 'DELETE', accessToken }
      );
      await loadWorkspace(wo.id);
    } catch (err) {
      setError(formatApiError(err, 'Failed to unlink standard.'));
    }
  };

  const handleAddUncertainty = async (e: FormEvent) => {
    e.preventDefault();
    if (!wo || !accessToken) return;
    setError(null);
    try {
      await apiRequest(`/api/work-orders/${encodeURIComponent(wo.id)}/uncertainty`, {
        method: 'POST',
        accessToken,
        body: {
          function_id: activeFnId === 'all' ? null : activeFnId,
          source_name: uncName,
          uncertainty_type: uncType,
          distribution: uncDist,
          half_width_value: Number(uncValue),
          divisor: uncDivisor === '' ? null : Number(uncDivisor),
          sensitivity_coeff: Number(uncCoeff) || 1,
          degrees_of_freedom: uncDof === '' ? null : Number(uncDof),
          unit: uncUnit,
        },
      });
      setUncName('');
      setUncValue('');
      setUncDivisor('');
      setUncDof('');
      await loadWorkspace(wo.id);
    } catch (err) {
      setError(formatApiError(err, 'Failed to add uncertainty contributor.'));
    }
  };

  const handleDeleteUncertainty = async (id: string) => {
    if (!wo || !accessToken) return;
    try {
      await apiRequest(`/api/uncertainty/${encodeURIComponent(id)}`, { method: 'DELETE', accessToken });
      await loadWorkspace(wo.id);
    } catch (err) {
      setError(formatApiError(err, 'Failed to delete uncertainty contributor.'));
    }
  };

  const handleUploadAttachment = async (file: File) => {
    if (!wo || !accessToken) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Attachment must be 5 MB or smaller.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });
      await apiRequest(`/api/work-orders/${encodeURIComponent(wo.id)}/attachments`, {
        method: 'POST',
        accessToken,
        body: {
          file_name: file.name,
          mime_type: file.type || 'application/octet-stream',
          category: 'evidence',
          content_base64: base64,
        },
      });
      await loadWorkspace(wo.id);
    } catch (err) {
      setError(formatApiError(err, 'Failed to upload attachment.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadAttachment = async (att: CalibrationAttachmentRecord) => {
    if (!accessToken) return;
    const res = await fetch(`/api/attachments/${encodeURIComponent(att.id)}/download`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = att.file_name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmitQa = async () => {
    if (!wo || !accessToken) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await saveWorkspaceHeaderRequest();
      await saveMeasurementsRequest();
      await apiRequest(`/api/work-orders/${encodeURIComponent(wo.id)}/submit-qa`, {
        method: 'POST',
        accessToken,
      });
      setNotice('Work order submitted for independent QA review.');
      await loadWorkspace(wo.id);
    } catch (err) {
      setError(formatApiError(err, 'Failed to save readings and submit work order for QA.'));
    } finally {
      setSaving(false);
    }
  };

  const handleQaDecision = async (decision: 'approved' | 'rejected') => {
    if (!wo || !accessToken) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ selfReviewWarning?: boolean }>(
        `/api/work-orders/${encodeURIComponent(wo.id)}/qa-review`,
        {
          method: 'POST',
          accessToken,
          body: { decision, comments: qaComments || null },
        }
      );
      setQaComments('');
      setNotice(
        res.selfReviewWarning
          ? `QA decision recorded (${decision}). Flagged as non-independent self-review.`
          : `QA decision recorded: ${decision}.`
      );
      await loadWorkspace(wo.id);
    } catch (err) {
      setError(formatApiError(err, 'QA decision failed.'));
    } finally {
      setSaving(false);
    }
  };

  // ==================== WORK ORDER PICKER (when no :workOrderId) ====================
  if (!workOrderId) {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-display font-bold tracking-[0.16em] text-[#938B7D]">
              TECHNICAL WORKSPACE
            </div>
            <h1 className="font-display text-2xl font-extrabold text-[#0B2B48] tracking-tight">
              Calibration Testing Workbench
            </h1>
            <p className="text-xs text-[#756E62] mt-0.5">
              Select an active work order to enter reference standards, environmental conditions, as-found/as-left readings, and GUM uncertainty budgets.
            </p>
          </div>
          <Link to="/work-orders">
            <Button variant="secondary" size="sm">Manage Work Orders</Button>
          </Link>
        </div>

        {error && <ErrorState message={error} onRetry={() => void loadWorkOrdersList()} />}

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {listLoading ? (
            <LoadingSpinner label="Loading work orders..." />
          ) : workOrdersList.length === 0 ? (
            <EmptyState
              icon={<FlaskConical className="w-5 h-5" />}
              title="No work orders available"
              description="Create a work order first to launch a calibration testing session."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F4F6F8] border-b border-slate-200 text-[#756E62] font-display uppercase tracking-wider text-[10px]">
                    <th className="px-4 py-2.5">Work Order</th>
                    <th className="px-4 py-2.5">Instrument</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Due Date</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workOrdersList.map((row) => (
                    <tr key={row.id} className="hover:bg-[#F4F6F8]/70">
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#0B2B48]">
                        {row.reference_code || row.id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-[#0B2B48]">{row.instrument?.name || '—'}</div>
                        <div className="text-[11px] font-mono text-[#756E62]">{row.instrument?.asset_tag || '—'}</div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{row.customer?.name || '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-[#756E62]">{row.due_date || '—'}</td>
                      <td className="px-4 py-2.5 uppercase font-mono text-[10px] font-semibold text-[#0B2B48]">
                        {row.status.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button variant="navy" size="sm" onClick={() => navigate(`/testing/${row.id}`)}>
                          Open Workbench
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== DEDICATED TECHNICAL WORKSPACE ====================
  return (
    <div className="space-y-4">
      {/* Compact Industrial Header Strip */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/testing')}
            className="mt-0.5 p-1.5 rounded border border-slate-200 text-[#756E62] hover:text-[#0B2B48] hover:bg-slate-50 cursor-pointer"
            aria-label="Back to work order selector"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-[#D92014]">
                {wo?.reference_code || workOrderId.slice(0, 8)}
              </span>
              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#0B2B48] text-white">
                {wo?.status.replace('_', ' ') || 'loading'}
              </span>
              <span className="text-[10px] font-semibold text-[#756E62]">AF:</span>
              <AcceptanceTag status={asFoundOverall} />
              <span className="text-[10px] font-semibold text-[#756E62]">AL:</span>
              <AcceptanceTag status={asLeftOverall} />
            </div>
            <h1 className="font-display text-lg font-extrabold text-[#0B2B48] truncate mt-0.5">
              {wo?.instrument?.name || 'Loading instrument...'}
              {wo?.instrument?.asset_tag ? ` · ${wo.instrument.asset_tag}` : ''}
            </h1>
            <div className="text-[11px] text-[#756E62] font-mono truncate">
              {wo?.customer?.name || '—'} · S/N: {wo?.instrument?.serial_number || '—'} · Range: {wo?.instrument?.measurement_range || '—'} · Accuracy: {wo?.instrument?.accuracy_class || '—'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEdit && (
            <>
              <Button variant="secondary" size="sm" onClick={() => void handleSaveWorkspaceHeader()} disabled={saving}>
                <Save className="w-3.5 h-3.5" />
                Save Metadata
              </Button>
              <Button variant="navy" size="sm" onClick={() => void handleSaveMeasurements()} disabled={saving}>
                <Save className="w-3.5 h-3.5" />
                Save Readings
              </Button>
              {wo && ['draft', 'scheduled', 'in_progress'].includes(wo.status) && (
                <Button variant="primary" size="sm" onClick={() => void handleSubmitQa()} disabled={saving}>
                  <Send className="w-3.5 h-3.5" />
                  Submit for QA
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-[#B8180E] text-xs px-4 py-2.5 rounded-lg flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-4 py-2.5 rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Structured Workbench Tabs */}
      <div className="bg-white border border-slate-200 rounded-lg p-1 flex flex-wrap gap-1">
        {(
          [
            { id: 'receipt', label: 'Receipt & Environment', icon: Thermometer },
            { id: 'standards', label: `Reference Standards (${linkedStandards.length})`, icon: Scale },
            { id: 'measurements', label: `Functions & Readings (${points.length})`, icon: FlaskConical },
            { id: 'uncertainty', label: `Uncertainty Budget (${uncRows.length})`, icon: Sigma },
            { id: 'notes', label: `Notes & Attachments (${attachments.length})`, icon: Paperclip },
            { id: 'review', label: 'QA Review & Output', icon: ShieldCheck },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-display font-bold rounded transition-colors cursor-pointer ${
              tab === id
                ? 'bg-[#0B2B48] text-white'
                : 'text-[#756E62] hover:text-[#0B2B48] hover:bg-slate-100'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-lg py-16">
          <LoadingSpinner label="Loading workspace records from Supabase..." />
        </div>
      ) : (
        <>
          {/* TAB 1: RECEIPT & ENVIRONMENT */}
          {tab === 'receipt' && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-3">
                <h2 className="font-display text-sm font-bold text-[#0B2B48] border-b border-slate-100 pb-2">
                  Instrument Receipt & Procedure
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Received Date/Time</span>
                    <input type="datetime-local" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Procedure Reference</span>
                    <input value={procedureRef} onChange={(e) => setProcedureRef(e.target.value)} placeholder="e.g. DTC-SOP-PRESS-01" className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Calibration Date</span>
                    <input type="date" value={calDate} onChange={(e) => setCalDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Next Due Date</span>
                    <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  </label>
                </div>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-[#756E62]">Condition Upon Receipt</span>
                  <textarea rows={2} value={receivedCondition} onChange={(e) => setReceivedCondition(e.target.value)} placeholder="Seal intact, physical condition, accessories received..." className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
                </label>
              </div>

              <div className="space-y-3">
                <h2 className="font-display text-sm font-bold text-[#0B2B48] border-b border-slate-100 pb-2">
                  Environmental Conditions
                </h2>
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Temp (°C)</span>
                    <input type="number" step="0.1" value={tempC} onChange={(e) => setTempC(e.target.value)} placeholder="20.0" className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Humidity (%RH)</span>
                    <input type="number" step="0.1" value={rhPct} onChange={(e) => setRhPct(e.target.value)} placeholder="45.0" className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Pressure (hPa)</span>
                    <input type="number" step="0.1" value={pressureHpa} onChange={(e) => setPressureHpa(e.target.value)} placeholder="1013.2" className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  </label>
                </div>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-[#756E62]">Environmental Notes / Stabilization</span>
                  <textarea rows={2} value={envNotes} onChange={(e) => setEnvNotes(e.target.value)} placeholder="Soak duration, ambient stability, logger reference..." className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
                </label>
                <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
                  <label className="inline-flex items-center gap-2 font-semibold text-[#0B2B48]">
                    <input type="checkbox" checked={adjusted} onChange={(e) => setAdjusted(e.target.checked)} className="rounded" />
                    Adjustment / repair performed between As-Found and As-Left readings
                  </label>
                  <textarea rows={2} value={adjNotes} onChange={(e) => setAdjNotes(e.target.value)} placeholder="Describe zero/span adjustment, firmware trim, or component replacement..." className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: REFERENCE STANDARDS */}
          {tab === 'standards' && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-display text-sm font-bold text-[#0B2B48]">
                  Traceable Reference Standards Used
                </h2>
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <select value={linkStdId} onChange={(e) => setLinkStdId(e.target.value)} className="px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white">
                      <option value="">Select reference standard...</option>
                      {allStandards.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.asset_tag ? `[${s.asset_tag}] ` : ''}{s.name} (Due: {s.next_due_date || '—'})
                        </option>
                      ))}
                    </select>
                    <Button variant="navy" size="sm" onClick={() => void handleLinkStandard()} disabled={!linkStdId}>
                      <Plus className="w-3.5 h-3.5" />
                      Link Standard
                    </Button>
                  </div>
                )}
              </div>

              {linkedStandards.length === 0 ? (
                <EmptyState icon={<Scale className="w-5 h-5" />} title="No standards linked" description="Link one or more traceable reference standards to capture their certificate number and due date snapshot on the certificate." />
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#F4F6F8] text-[#756E62] text-[10px] uppercase font-display">
                      <tr>
                        <th className="px-3 py-2">Standard</th>
                        <th className="px-3 py-2">Asset / S/N</th>
                        <th className="px-3 py-2">Cert. No. Snapshot</th>
                        <th className="px-3 py-2">Traceability</th>
                        <th className="px-3 py-2">Due Date Snapshot</th>
                        <th className="px-3 py-2 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {linkedStandards.map((link) => {
                        const s = link.reference_standard;
                        const due = link.due_date_snapshot || s?.next_due_date;
                        const isExpired = Boolean(due && due < new Date().toISOString().slice(0, 10));
                        return (
                          <tr key={link.id}>
                            <td className="px-3 py-2 font-semibold text-[#0B2B48]">{s?.name || 'Standard'}</td>
                            <td className="px-3 py-2 font-mono text-[#756E62]">{[s?.asset_tag, s?.serial_number].filter(Boolean).join(' / ') || '—'}</td>
                            <td className="px-3 py-2 font-mono">{link.certificate_number_snapshot || s?.certificate_number || '—'}</td>
                            <td className="px-3 py-2 text-[#756E62]">{link.traceability_snapshot || s?.traceability_source || '—'}</td>
                            <td className={`px-3 py-2 font-mono font-semibold ${isExpired ? 'text-[#D92014]' : 'text-emerald-700'}`}>
                              {due || '—'} {isExpired ? '(EXPIRED)' : ''}
                            </td>
                            <td className="px-3 py-2 text-right">
                              {canEdit && (
                                <button type="button" onClick={() => void handleUnlinkStandard(link.reference_standard_id)} className="text-[#D92014] hover:underline cursor-pointer">
                                  Unlink
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: FUNCTIONS & MEASUREMENTS */}
          {tab === 'measurements' && (
            <div className="space-y-3">
              {/* Function Selector Bar */}
              <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveFnId('all')}
                    className={`px-2.5 py-1 text-xs rounded font-semibold cursor-pointer ${
                      activeFnId === 'all' ? 'bg-[#0B2B48] text-white' : 'bg-slate-100 text-[#756E62] hover:text-[#0B2B48]'
                    }`}
                  >
                    All Functions ({points.length})
                  </button>
                  {functions.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setActiveFnId(f.id)}
                      className={`px-2.5 py-1 text-xs rounded font-semibold cursor-pointer ${
                        activeFnId === f.id ? 'bg-[#0B2B48] text-white' : 'bg-slate-100 text-[#756E62] hover:text-[#0B2B48]'
                      }`}
                    >
                      {f.name} {f.unit ? `(${f.unit})` : ''}
                    </button>
                  ))}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setShowAddFn((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-dashed border-[#0B2B48]/40 text-[#0B2B48] hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add Function
                    </button>
                  )}
                </div>

                {canEdit && (
                  <Button variant="secondary" size="sm" onClick={handleAddPointRow}>
                    <Plus className="w-3.5 h-3.5" />
                    Add Test Point
                  </Button>
                )}
              </div>

              {showAddFn && (
                <form onSubmit={handleAddFunction} className="bg-white border border-[#0B2B48]/30 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <input required value={fnName} onChange={(e) => setFnName(e.target.value)} placeholder="Function name (e.g. DC Voltage)" className="px-2.5 py-1.5 rounded border border-slate-300" />
                  <input value={fnUnit} onChange={(e) => setFnUnit(e.target.value)} placeholder="Unit (e.g. V, bar, °C)" className="px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  <select value={fnTolMode} onChange={(e) => setFnTolMode(e.target.value as ToleranceMode)} className="px-2.5 py-1.5 rounded border border-slate-300 bg-white">
                    <option value="none">Tolerance: Unrated (manual)</option>
                    <option value="absolute">± Absolute Value</option>
                    <option value="percent_reading">± % of Reading/Ref</option>
                    <option value="percent_fs">± % of Full Scale</option>
                    <option value="explicit_range">Explicit Lower/Upper Per Row</option>
                  </select>
                  <input type="number" step="any" value={fnGuardband} onChange={(e) => setFnGuardband(e.target.value)} placeholder="Guardband % (default 0)" className="px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  {fnTolMode === 'absolute' && (
                    <input type="number" step="any" value={fnTolVal} onChange={(e) => setFnTolVal(e.target.value)} placeholder="± Tolerance value" className="px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  )}
                  {(fnTolMode === 'percent_reading' || fnTolMode === 'percent_fs') && (
                    <input type="number" step="any" value={fnTolPct} onChange={(e) => setFnTolPct(e.target.value)} placeholder="± Percent (%)" className="px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  )}
                  {fnTolMode === 'percent_fs' && (
                    <input type="number" step="any" value={fnFullScale} onChange={(e) => setFnFullScale(e.target.value)} placeholder="Full scale value" className="px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                  )}
                  <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setShowAddFn(false)}>Cancel</Button>
                    <Button type="submit" variant="navy" size="sm" disabled={saving}>Create Function</Button>
                  </div>
                </form>
              )}

              {/* Dense Technical Measurement Entry Grid */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-[#0B2B48] text-white font-display uppercase tracking-wider text-[10px]">
                        <th className="px-2 py-2 min-w-[130px]">Point / Parameter</th>
                        <th className="px-2 py-2">Unit</th>
                        <th className="px-2 py-2">Dir</th>
                        <th className="px-2 py-2">Nominal</th>
                        <th className="px-2 py-2">Reference</th>
                        <th className="px-2 py-2 bg-[#113A5F]">As-Found</th>
                        <th className="px-2 py-2 bg-[#113A5F]">AF Error</th>
                        <th className="px-2 py-2 bg-[#113A5F]">AF Corr.</th>
                        <th className="px-2 py-2 bg-[#113A5F]">AF Status</th>
                        <th className="px-2 py-2 bg-[#194B78]">As-Left</th>
                        <th className="px-2 py-2 bg-[#194B78]">AL Error</th>
                        <th className="px-2 py-2 bg-[#194B78]">AL Status</th>
                        <th className="px-2 py-2">Limits (Lo / Hi)</th>
                        <th className="px-2 py-2">U (±)</th>
                        <th className="px-2 py-2 text-right">Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleRows.length === 0 ? (
                        <tr>
                          <td colSpan={15} className="px-4 py-10 text-center text-xs text-[#756E62]">
                            No measurement points added yet. Click &ldquo;Add Test Point&rdquo; to begin recording readings.
                          </td>
                        </tr>
                      ) : (
                        visibleRows.map(({ pt, calc }) => (
                          <tr key={pt.localKey} className="hover:bg-[#F4F6F8]/60">
                            <td className="px-1.5 py-1.5">
                              <input value={pt.parameter_name} onChange={(e) => handleUpdatePoint(pt.localKey, 'parameter_name', e.target.value)} className="w-full px-1.5 py-1 rounded border border-slate-200 font-medium text-[#0B2B48]" />
                            </td>
                            <td className="px-1 py-1.5 w-16">
                              <input value={pt.unit} onChange={(e) => handleUpdatePoint(pt.localKey, 'unit', e.target.value)} className="w-14 px-1.5 py-1 rounded border border-slate-200 font-mono" />
                            </td>
                            <td className="px-1 py-1.5">
                              <select value={pt.direction} onChange={(e) => handleUpdatePoint(pt.localKey, 'direction', e.target.value)} className="px-1 py-1 rounded border border-slate-200 bg-white font-mono text-[10px]">
                                <option value="single">—</option>
                                <option value="up">↑</option>
                                <option value="down">↓</option>
                              </select>
                            </td>
                            <td className="px-1 py-1.5 w-20">
                              <input value={pt.nominal_value} onChange={(e) => handleUpdatePoint(pt.localKey, 'nominal_value', e.target.value)} className="w-20 px-1.5 py-1 rounded border border-slate-200 font-mono tabular-nums" />
                            </td>
                            <td className="px-1 py-1.5 w-20">
                              <input value={pt.reference_value} onChange={(e) => handleUpdatePoint(pt.localKey, 'reference_value', e.target.value)} className="w-20 px-1.5 py-1 rounded border border-slate-200 font-mono tabular-nums" />
                            </td>
                            <td className="px-1 py-1.5 w-20 bg-slate-50/60">
                              <input value={pt.as_found_indicated} onChange={(e) => handleUpdatePoint(pt.localKey, 'as_found_indicated', e.target.value)} className="w-20 px-1.5 py-1 rounded border border-slate-300 font-mono tabular-nums" />
                            </td>
                            <td className="px-2 py-1.5 font-mono tabular-nums text-[#0B2B48] bg-slate-50/60">
                              {formatMetrologyNumber(calc.errorAsFound)}
                            </td>
                            <td className="px-2 py-1.5 font-mono tabular-nums text-[#756E62] bg-slate-50/60">
                              {formatMetrologyNumber(calc.correctionAsFound)}
                            </td>
                            <td className="px-2 py-1.5 bg-slate-50/60">
                              <AcceptanceTag status={calc.passFailAsFound} />
                            </td>
                            <td className="px-1 py-1.5 w-20">
                              <input value={pt.as_left_indicated} onChange={(e) => handleUpdatePoint(pt.localKey, 'as_left_indicated', e.target.value)} className="w-20 px-1.5 py-1 rounded border border-slate-300 font-mono tabular-nums" />
                            </td>
                            <td className="px-2 py-1.5 font-mono tabular-nums text-[#0B2B48]">
                              {formatMetrologyNumber(calc.errorAsLeft)}
                            </td>
                            <td className="px-2 py-1.5">
                              <AcceptanceTag status={calc.passFailAsLeft} />
                            </td>
                            <td className="px-1.5 py-1.5 font-mono text-[10px] text-[#756E62] whitespace-nowrap">
                              {calc.lowerLimit !== null && calc.upperLimit !== null ? (
                                `${formatMetrologyNumber(calc.lowerLimit, 3)} / ${formatMetrologyNumber(calc.upperLimit, 3)}`
                              ) : (
                                <div className="flex gap-1">
                                  <input placeholder="Lo" value={pt.lower_limit} onChange={(e) => handleUpdatePoint(pt.localKey, 'lower_limit', e.target.value)} className="w-12 px-1 py-0.5 rounded border border-slate-200 font-mono" />
                                  <input placeholder="Hi" value={pt.upper_limit} onChange={(e) => handleUpdatePoint(pt.localKey, 'upper_limit', e.target.value)} className="w-12 px-1 py-0.5 rounded border border-slate-200 font-mono" />
                                </div>
                              )}
                            </td>
                            <td className="px-1 py-1.5 w-16">
                              <input value={pt.expanded_uncertainty} onChange={(e) => handleUpdatePoint(pt.localKey, 'expanded_uncertainty', e.target.value)} placeholder="±U" className="w-14 px-1.5 py-1 rounded border border-slate-200 font-mono tabular-nums" />
                            </td>
                            <td className="px-2 py-1.5 text-right">
                              {canEdit && (
                                <button type="button" onClick={() => void handleRemovePoint(pt)} className="text-slate-400 hover:text-[#D92014] cursor-pointer" aria-label="Remove test point">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="px-3 py-2 bg-[#F4F6F8] border-t border-slate-200 text-[11px] text-[#756E62] flex flex-wrap justify-between gap-2">
                  <span>Error = Indicated − Reference · Correction = −Error · Tolerance limits are evaluated strictly from configured function rules or explicit row limits.</span>
                  <span className="font-mono font-semibold text-[#0B2B48]">Rows: {visibleRows.length}</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: GUM UNCERTAINTY BUDGET */}
          {tab === 'uncertainty' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[10px] font-display font-bold uppercase text-[#756E62]">Combined uc</div>
                  <div className="font-mono text-lg font-bold text-[#0B2B48] mt-1 tabular-nums">
                    {formatMetrologyNumber(uncertaintySummary.combinedStandardUncertainty, 5)}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[10px] font-display font-bold uppercase text-[#756E62]">Coverage Factor k</div>
                  <input type="number" step="0.01" min="0.1" value={coverageK} onChange={(e) => setCoverageK(e.target.value)} className="font-mono text-lg font-bold text-[#0B2B48] mt-0.5 w-24 px-1.5 border border-slate-200 rounded tabular-nums" />
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[10px] font-display font-bold uppercase text-[#756E62]">Effective DoF (ν_eff)</div>
                  <div className="font-mono text-lg font-bold text-[#0B2B48] mt-1 tabular-nums">
                    {uncertaintySummary.effectiveDegreesOfFreedom ?? '∞'}
                  </div>
                </div>
                <div className="bg-[#0B2B48] text-white rounded-lg p-3">
                  <div className="text-[10px] font-display font-bold uppercase text-slate-300">Expanded U = k · uc</div>
                  <div className="font-mono text-lg font-bold mt-1 tabular-nums">
                    ± {formatMetrologyNumber(uncertaintySummary.expandedUncertainty, 5)}
                  </div>
                </div>
              </div>

              {canEdit && (
                <form onSubmit={handleAddUncertainty} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 lg:grid-cols-8 gap-2 text-xs items-end">
                  <label className="col-span-2 space-y-1">
                    <span className="font-semibold text-[#756E62]">Source Component</span>
                    <input required value={uncName} onChange={(e) => setUncName(e.target.value)} placeholder="e.g. Reference std cert U, Repeatability" className="w-full px-2 py-1.5 rounded border border-slate-300" />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Type</span>
                    <select value={uncType} onChange={(e) => setUncType(e.target.value as 'A' | 'B')} className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white">
                      <option value="A">Type A</option>
                      <option value="B">Type B</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Distribution</span>
                    <select value={uncDist} onChange={(e) => setUncDist(e.target.value as UncertaintyDistribution)} className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white">
                      <option value="normal">Normal (÷k)</option>
                      <option value="rectangular">Rectangular (÷√3)</option>
                      <option value="triangular">Triangular (÷√6)</option>
                      <option value="u_shaped">U-Shaped (÷√2)</option>
                      <option value="custom">Custom Divisor</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Value (a)</span>
                    <input required type="number" step="any" min="0" value={uncValue} onChange={(e) => setUncValue(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Divisor</span>
                    <input type="number" step="any" min="0.001" value={uncDivisor} onChange={(e) => setUncDivisor(e.target.value)} placeholder="Auto" className="w-full px-2 py-1.5 rounded border border-slate-300 font-mono" />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[#756E62]">Unit / ν</span>
                    <div className="flex gap-1">
                      <input value={uncUnit} onChange={(e) => setUncUnit(e.target.value)} placeholder="unit" className="w-1/2 px-1.5 py-1.5 rounded border border-slate-300 font-mono" />
                      <input type="number" step="1" min="1" value={uncDof} onChange={(e) => setUncDof(e.target.value)} placeholder="ν" className="w-1/2 px-1.5 py-1.5 rounded border border-slate-300 font-mono" />
                    </div>
                  </label>
                  <Button type="submit" variant="navy" size="sm">Add Source</Button>
                </form>
              )}

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F4F6F8] text-[#756E62] text-[10px] uppercase font-display">
                    <tr>
                      <th className="px-3 py-2">Source</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Distribution</th>
                      <th className="px-3 py-2">Half-Width (a)</th>
                      <th className="px-3 py-2">Divisor</th>
                      <th className="px-3 py-2">Sensitivity (ci)</th>
                      <th className="px-3 py-2">Std Unc u(i)</th>
                      <th className="px-3 py-2">Contrib %</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {uncertaintySummary.contributors.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-8 text-center text-[#756E62] font-sans">
                          No uncertainty contributors entered. Add Type A/B components above to compute combined uc and expanded U.
                        </td>
                      </tr>
                    ) : (
                      uncertaintySummary.contributors.map((row) => (
                        <tr key={row.id}>
                          <td className="px-3 py-2 font-sans font-semibold text-[#0B2B48]">{row.source_name}</td>
                          <td className="px-3 py-2">{row.uncertainty_type}</td>
                          <td className="px-3 py-2 font-sans">{row.distribution}</td>
                          <td className="px-3 py-2">{formatMetrologyNumber(row.half_width_value, 5)}</td>
                          <td className="px-3 py-2">{formatMetrologyNumber(row.divisor, 4)}</td>
                          <td className="px-3 py-2">{formatMetrologyNumber(row.sensitivity_coeff, 3)}</td>
                          <td className="px-3 py-2 font-semibold text-[#0B2B48]">{formatMetrologyNumber(row.standard_uncertainty, 6)}</td>
                          <td className="px-3 py-2">{row.percent_contribution}%</td>
                          <td className="px-3 py-2 text-right font-sans">
                            {canEdit && row.id && (
                              <button type="button" onClick={() => void handleDeleteUncertainty(row.id!)} className="text-[#D92014] hover:underline cursor-pointer">
                                Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: NOTES & ATTACHMENTS */}
          {tab === 'notes' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <h2 className="font-display text-sm font-bold text-[#0B2B48]">Technician Notes & Observations</h2>
                <textarea rows={8} value={techNotes} onChange={(e) => setTechNotes(e.target.value)} placeholder="Record setup notes, drift observations, firmware version, customer instructions..." className="w-full px-3 py-2 text-xs rounded border border-slate-300" />
                {canEdit && (
                  <Button variant="navy" size="sm" onClick={() => void handleSaveWorkspaceHeader()} disabled={saving}>
                    Save Notes
                  </Button>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold text-[#0B2B48]">Evidence Attachments (Private Bucket)</h2>
                  {canEdit && (
                    <>
                      <input ref={fileInputRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.csv,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleUploadAttachment(f); e.target.value = ''; }} />
                      <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()} disabled={saving}>
                        <Upload className="w-3.5 h-3.5" /> Upload File
                      </Button>
                    </>
                  )}
                </div>
                {attachments.length === 0 ? (
                  <EmptyState icon={<Paperclip className="w-5 h-5" />} title="No attachments uploaded" description="PDF, PNG, JPEG, CSV, or TXT files up to 5 MB." />
                ) : (
                  <ul className="divide-y divide-slate-100 text-xs">
                    {attachments.map((att) => (
                      <li key={att.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0B2B48] truncate">{att.file_name}</div>
                          <div className="text-[10px] font-mono text-[#756E62]">
                            {(att.file_size_bytes / 1024).toFixed(1)} KB · {att.mime_type}
                          </div>
                        </div>
                        <Button variant="secondary" size="sm" onClick={() => void handleDownloadAttachment(att)}>
                          <Download className="w-3 h-3" /> Download
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: QA REVIEW & OUTPUT */}
          {tab === 'review' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
                <h2 className="font-display text-sm font-bold text-[#0B2B48] flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-[#D92014]" /> Independent QA Review
                </h2>
                {canQa && wo?.status === 'pending_qa' && (
                  <div className="space-y-3 bg-[#F4F6F8] p-3 rounded border border-slate-200 text-xs">
                    <textarea rows={3} value={qaComments} onChange={(e) => setQaComments(e.target.value)} placeholder="QA review findings, verification against procedure, comments..." className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white" />
                    <div className="flex gap-2">
                      <Button variant="primary" size="sm" onClick={() => void handleQaDecision('rejected')} disabled={saving}>
                        Reject &amp; Return
                      </Button>
                      <Button variant="navy" size="sm" onClick={() => void handleQaDecision('approved')} disabled={saving}>
                        Approve Calibration
                      </Button>
                    </div>
                  </div>
                )}
                {qaReviews.length === 0 ? (
                  <p className="text-xs text-[#756E62]">No QA reviews logged for this work order yet.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-xs">
                    {qaReviews.map((rev) => (
                      <li key={rev.id} className="py-2.5 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#0B2B48]">{rev.reviewer?.full_name || rev.reviewer?.email || 'Reviewer'}</span>
                          <span className={`font-mono text-[10px] font-bold uppercase ${rev.decision === 'approved' ? 'text-emerald-700' : 'text-[#D92014]'}`}>
                            {rev.decision}{rev.is_independent === false ? ' · SELF-REVIEW' : ''}
                          </span>
                        </div>
                        {rev.comments && <p className="text-slate-600">{rev.comments}</p>}
                        <div className="text-[10px] font-mono text-[#938B7D]">{new Date(rev.reviewed_at).toLocaleString()}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
                <h2 className="font-display text-sm font-bold text-[#0B2B48] flex items-center gap-2">
                  <FilePlus2 className="w-4 h-4 text-[#D92014]" /> Issued Certificates
                </h2>
                <p className="text-xs text-[#756E62]">
                  {wo?.status === 'completed'
                    ? 'Work order is QA-approved. Generate the multi-page PDF certificate directly below, verify its QR token, and print its calibration label.'
                    : 'Certificates can only be issued after independent QA approval completes the work order.'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {canQa && wo?.status === 'completed' && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        setDesignerMode({
                          kind: 'issue',
                          workOrder: wo,
                          instrumentName: wo.instrument?.name,
                          customerName: wo.customer?.name,
                          calibrationIntervalMonths: wo.instrument?.calibration_interval_months ?? null,
                        })
                      }
                    >
                      <FilePlus2 className="w-3.5 h-3.5" /> Generate Certificate PDF
                    </Button>
                  )}
                  <Link to="/certificates">
                    <Button variant="navy" size="sm">View Certificates Registry</Button>
                  </Link>
                  <Link to="/oot-management">
                    <Button variant="secondary" size="sm">Log OOT / CAPA</Button>
                  </Link>
                </div>
                {issuedInfo && (
                  <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg p-3 space-y-2">
                    <div>
                      Certificate <span className="font-mono font-bold">{issuedInfo.certRef}</span> issued and uploaded.
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={issuedInfo.url.replace(/^https?:\/\/[^/]+/, '')}
                        className="font-mono text-[11px] text-[#0B2B48] underline break-all"
                      >
                        {issuedInfo.url}
                      </Link>
                    </div>
                    <Button
                      type="button"
                      variant="navy"
                      size="sm"
                      onClick={() =>
                        setLabelTarget({
                          assetTag: wo?.instrument?.asset_tag || wo?.instrument_id?.slice(0, 8) || 'ASSET',
                          name: wo?.instrument?.name || 'Instrument',
                          customerName: wo?.customer?.name || 'Customer',
                          certificateNumber: issuedInfo.certRef,
                          serialNumber: wo?.instrument?.serial_number || null,
                          lastCalibrationDate: issuedInfo.calDate || wo?.calibration_date || null,
                          nextDueDate: issuedInfo.dueDate || wo?.due_date || null,
                          verificationUrl: issuedInfo.url,
                        })
                      }
                    >
                      Print Label with Verification QR
                    </Button>
                  </div>
                )}
                {certs.length > 0 && (
                  <ul className="divide-y divide-slate-100 text-xs pt-2 border-t border-slate-100">
                    {certs.map((c) => (
                      <li key={c.id} className="py-2 flex items-center justify-between">
                        <div>
                          <div className="font-mono font-semibold text-[#0B2B48]">
                            {c.document_reference} <span className="text-[10px] text-[#756E62]">Rev {c.revision_number ?? 1}</span>
                          </div>
                          <div className="text-[10px] text-[#756E62]">Due: {c.due_date || '—'} · Status: {c.status}</div>
                        </div>
                        <span className="font-mono text-[10px] text-[#938B7D]">{c.verification_code_hint || ''}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {labSettings && (
                  <div className="text-[10px] text-[#938B7D] pt-2 border-t border-slate-100">
                    Default certificate prefix: <span className="font-mono">{labSettings.certificate_prefix}</span> · Default k = <span className="font-mono">{labSettings.default_coverage_factor}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <CertificateDesignerModal
        mode={designerMode}
        onClose={() => setDesignerMode(null)}
        onIssued={(verificationUrl, certRef) => {
          setIssuedInfo({
            url: verificationUrl,
            certRef,
            calDate: calDate || new Date().toISOString().slice(0, 10),
            dueDate: dueDate || wo?.due_date || '',
          });
          setNotice(`Certificate ${certRef} issued with QR verification link.`);
          if (wo) void loadWorkspace(wo.id);
        }}
      />
      <CalibrationLabelModal target={labelTarget} onClose={() => setLabelTarget(null)} />
    </div>
  );
}
