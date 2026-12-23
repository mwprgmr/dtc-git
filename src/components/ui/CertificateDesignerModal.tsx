import { useEffect, useState, type FormEvent } from 'react';
import { FileBadge2, Hash, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest, formatApiError } from '../../lib/api';
import { calculateNextDueDate } from '../../lib/metrology';
import type { CertificateLayoutConfig, LabSettingsRecord, RecentWorkOrder } from '../../types/database';
import { Button } from './Button';

export interface CertificateDesignerMode {
  kind: 'issue' | 'revise';
  workOrder?: RecentWorkOrder;
  previousCertificateId?: string;
  previousReference?: string;
  instrumentName?: string;
  customerName?: string;
  calibrationIntervalMonths?: number | null;
}

export function CertificateDesignerModal({
  mode,
  onClose,
  onIssued,
}: {
  mode: CertificateDesignerMode | null;
  onClose: () => void;
  onIssued: (verificationUrl: string, certRef: string) => void;
}) {
  const { accessToken, profile } = useAuth();
  const [settings, setSettings] = useState<LabSettingsRecord | null>(null);
  const [docRef, setDocRef] = useState('');
  const [calDate, setCalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [signatoryName, setSignatoryName] = useState('');
  const [signatoryTitle, setSignatoryTitle] = useState('Quality Assurance Reviewer');
  const [revisionReason, setRevisionReason] = useState('');
  const [layout, setLayout] = useState<CertificateLayoutConfig>({
    showLogo: true,
    showEnvironmental: true,
    showReferenceStandards: true,
    showAsFound: true,
    showAsLeft: true,
    showUncertainty: true,
    showUncertaintyBudget: true,
    showSignatures: true,
    showQrVerification: true,
    headerTitle: 'Dorar Tammam Contracting EST',
    headerSubtitle: 'Calibration Laboratory',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mode || !accessToken) return;
    setError(null);
    setRevisionReason('');
    const initCal = mode.workOrder?.calibration_date || new Date().toISOString().slice(0, 10);
    setCalDate(initCal);
    const interval = mode.calibrationIntervalMonths ?? mode.workOrder?.instrument?.calibration_interval_months ?? null;
    setDueDate(calculateNextDueDate(initCal, interval) || mode.workOrder?.due_date || '');
    setDocRef(mode.kind === 'revise' && mode.previousReference ? `${mode.previousReference}-R2` : '');

    apiRequest<{ settings: LabSettingsRecord | null }>('/api/lab-settings', { accessToken })
      .then((res) => {
        if (res.settings) {
          setSettings(res.settings);
          setSignatoryName(res.settings.default_signatory_name || profile?.full_name || profile?.email || '');
          setSignatoryTitle(res.settings.default_signatory_title || 'Quality Assurance Reviewer');
          setLayout((prev) => ({
            ...prev,
            headerTitle: res.settings!.company_name,
            headerSubtitle: res.settings!.lab_division,
            uncertaintyStatement: res.settings!.uncertainty_statement_template,
            disclaimer: res.settings!.certificate_disclaimer,
          }));
        } else {
          setSignatoryName(profile?.full_name || profile?.email || '');
        }
      })
      .catch(() => {
        setSignatoryName(profile?.full_name || profile?.email || '');
      });
  }, [accessToken, mode, profile]);

  if (!mode) return null;

  const allocateNumber = async () => {
    if (!accessToken) return;
    setError(null);
    try {
      const res = await apiRequest<{ number: string }>('/api/numbers/next', {
        method: 'POST',
        accessToken,
        body: { kind: 'certificate' },
      });
      setDocRef(res.number);
    } catch (err) {
      setError(formatApiError(err, 'Failed to allocate next certificate number.'));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !docRef.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      if (mode.kind === 'issue' && mode.workOrder) {
        const res = await apiRequest<{ verificationUrl: string; certificate: { document_reference: string } }>(
          '/api/certificates/generate',
          {
            method: 'POST',
            accessToken,
            body: {
              work_order_id: mode.workOrder.id,
              document_reference: docRef.trim(),
              calibration_date: calDate || null,
              due_date: dueDate || null,
              authorized_signatory_name: signatoryName || null,
              authorized_signatory_title: signatoryTitle || null,
              layout_config: layout,
            },
          }
        );
        onIssued(res.verificationUrl, res.certificate.document_reference || docRef.trim());
      } else if (mode.kind === 'revise' && mode.previousCertificateId) {
        const res = await apiRequest<{ verificationUrl: string; certificate: { document_reference: string } }>(
          `/api/certificates/${encodeURIComponent(mode.previousCertificateId)}/revise`,
          {
            method: 'POST',
            accessToken,
            body: {
              document_reference: docRef.trim(),
              reason: revisionReason || null,
              calibration_date: calDate || null,
              due_date: dueDate || null,
              authorized_signatory_name: signatoryName || null,
              authorized_signatory_title: signatoryTitle || null,
              layout_config: layout,
            },
          }
        );
        onIssued(res.verificationUrl, res.certificate.document_reference || docRef.trim());
      }
      onClose();
    } catch (err) {
      setError(formatApiError(err, 'Failed to generate certificate PDF.'));
    } finally {
      setSubmitting(false);
    }
  };

  const toggle = (key: keyof CertificateLayoutConfig) => {
    setLayout((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const displayInstrument = mode.instrumentName || mode.workOrder?.instrument?.name || 'Instrument';
  const displayCustomer = mode.customerName || mode.workOrder?.customer?.name || 'Customer';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Certificate Designer">
      <div className="fixed inset-0 bg-[#061829]/55" onClick={onClose} aria-hidden="true" />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-5xl max-h-[92vh] bg-white rounded-xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-[#F4F6F8]">
          <div className="flex items-center gap-2">
            <FileBadge2 className="w-4 h-4 text-[#D92014]" />
            <h2 className="font-display text-sm font-extrabold text-[#0B2B48]">
              {mode.kind === 'revise' ? `Issue Revised Certificate (supersedes ${mode.previousReference || ''})` : 'DTC Certificate Designer & PDF Issuer'}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-[#0B2B48]" aria-label="Close designer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-0">
          {/* Left: Configuration controls */}
          <div className="lg:col-span-5 p-5 space-y-4 border-b lg:border-b-0 lg:border-r border-slate-200 text-xs">
            {error && <div className="p-2.5 rounded bg-red-50 border border-red-200 text-[#B8180E]">{error}</div>}

            <div className="space-y-1">
              <label className="font-semibold text-[#0B2B48]">Certificate Number *</label>
              <div className="flex gap-2">
                <input required value={docRef} onChange={(e) => setDocRef(e.target.value)} placeholder="e.g. DTC-CAL-2026-00001" className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                <Button type="button" variant="secondary" size="sm" onClick={() => void allocateNumber()}>
                  <Hash className="w-3.5 h-3.5" /> Next #
                </Button>
              </div>
            </div>

            {mode.kind === 'revise' && (
              <label className="block space-y-1">
                <span className="font-semibold text-[#0B2B48]">Revision Reason *</span>
                <input required value={revisionReason} onChange={(e) => setRevisionReason(e.target.value)} placeholder="Explain reason for superseding prior certificate" className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
              </label>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="font-semibold text-[#756E62]">Calibration Date</span>
                <input type="date" value={calDate} onChange={(e) => setCalDate(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#756E62]">Next Due Date</span>
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#756E62]">Signatory Name</span>
                <input value={signatoryName} onChange={(e) => setSignatoryName(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#756E62]">Signatory Title</span>
                <input value={signatoryTitle} onChange={(e) => setSignatoryTitle(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300" />
              </label>
            </div>

            <div className="space-y-1">
              <span className="font-semibold text-[#756E62]">Header Title</span>
              <input value={layout.headerTitle || ''} onChange={(e) => setLayout((p) => ({ ...p, headerTitle: e.target.value }))} className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-[#0B2B48]">Included Sections</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['showLogo', 'Company Logo'],
                    ['showEnvironmental', 'Environmental Data'],
                    ['showReferenceStandards', 'Reference Standards'],
                    ['showAsFound', 'As-Found Columns'],
                    ['showAsLeft', 'As-Left Columns'],
                    ['showUncertainty', 'Uncertainty Summary'],
                    ['showUncertaintyBudget', 'GUM Budget Page'],
                    ['showSignatures', 'Signatures Block'],
                    ['showQrVerification', 'QR Verification'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={Boolean(layout[key])} onChange={() => toggle(key)} />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-[#756E62]">Uncertainty Statement</span>
              <textarea rows={2} value={layout.uncertaintyStatement || ''} onChange={(e) => setLayout((p) => ({ ...p, uncertaintyStatement: e.target.value }))} className="w-full px-2 py-1.5 rounded border border-slate-300 text-[11px]" />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-[#756E62]">Footer Disclaimer / Scope Note</span>
              <textarea rows={2} value={layout.disclaimer || ''} onChange={(e) => setLayout((p) => ({ ...p, disclaimer: e.target.value }))} className="w-full px-2 py-1.5 rounded border border-slate-300 text-[11px]" />
            </label>
          </div>

          {/* Right: Live A4 Layout Preview */}
          <div className="lg:col-span-7 bg-[#E9EDF1] p-5 flex items-start justify-center overflow-y-auto">
            <div className="w-full max-w-[440px] bg-white shadow-lg border border-slate-300 rounded overflow-hidden text-[9px] text-[#0B2B48]">
              <div className="bg-[#0B2B48] text-white px-4 py-3 border-b-[3px] border-[#D92014] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {layout.showLogo && (
                    <div className="bg-white px-1.5 py-1 rounded-xs shrink-0">
                      <img src="/assets/aistudio/WhatsApp_Image_2026-12-23_at_11.03.12_AM_6b5482de.jpeg" alt="DTC" className="h-5 w-auto object-contain" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-display font-extrabold text-[10px] uppercase truncate">{layout.headerTitle || 'Dorar Tammam Contracting EST'}</div>
                    <div className="text-[8px] text-slate-300 truncate">{layout.headerSubtitle || 'Calibration Laboratory'}</div>
                  </div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="font-bold">{docRef || 'DRAFT-CERT'}</div>
                  <div className="text-[7px] text-red-200">{mode.kind === 'revise' ? 'REVISED ISSUE' : 'REV 1'}</div>
                </div>
              </div>

              <div className="p-4 space-y-3">
                <div className="grid grid-cols-3 gap-2 bg-[#F4F6F8] border border-slate-200 p-2 rounded-xs font-mono">
                  <div><div className="text-[7px] text-[#756E62]">CAL DATE</div><div className="font-bold">{calDate || '—'}</div></div>
                  <div><div className="text-[7px] text-[#756E62]">NEXT DUE</div><div className="font-bold">{dueDate || '—'}</div></div>
                  <div><div className="text-[7px] text-[#756E62]">WORK ORDER</div><div className="font-bold">{mode.workOrder?.reference_code || '—'}</div></div>
                </div>

                <div>
                  <div className="font-display font-bold text-[8px] uppercase border-l-2 border-[#D92014] pl-1.5 mb-1">Customer &amp; Unit Under Test</div>
                  <div className="grid grid-cols-2 gap-1 text-[8px]">
                    <div><span className="text-[#756E62]">Customer:</span> {displayCustomer}</div>
                    <div><span className="text-[#756E62]">Instrument:</span> {displayInstrument}</div>
                  </div>
                </div>

                {layout.showEnvironmental && (
                  <div className="border-t border-slate-100 pt-2">
                    <div className="font-display font-bold text-[8px] uppercase border-l-2 border-[#D92014] pl-1.5 mb-1">Environmental Conditions</div>
                    <div className="text-[8px] text-[#756E62]">Populated automatically from saved work order readings (Temp °C, %RH, hPa).</div>
                  </div>
                )}

                {layout.showReferenceStandards && (
                  <div className="border-t border-slate-100 pt-2">
                    <div className="font-display font-bold text-[8px] uppercase border-l-2 border-[#D92014] pl-1.5 mb-1">Reference Standards Used</div>
                    <div className="bg-[#0B2B48] text-white px-2 py-0.5 text-[7px] font-bold">Standard | Cert # | Traceability | Due</div>
                    <div className="border border-slate-200 px-2 py-1 text-[7px] text-[#756E62]">Snapshot of linked reference standards</div>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-2">
                  <div className="font-display font-bold text-[8px] uppercase border-l-2 border-[#D92014] pl-1.5 mb-1">Page 2+: Multi-Function Measurement Tables</div>
                  <div className="bg-[#0B2B48] text-white px-2 py-0.5 text-[7px] font-bold">
                    Point | Nom | Ref {layout.showAsFound ? '| AF | Err | Sts ' : ''}{layout.showAsLeft ? '| AL | Err | Sts ' : ''}| Limits
                  </div>
                  <div className="border border-slate-200 px-2 py-1 text-[7px] text-[#756E62]">Auto-paginated across multiple A4 pages for unlimited test points</div>
                </div>

                {layout.showUncertainty && (
                  <div className="border-t border-slate-100 pt-2 text-[7px] text-[#756E62] leading-relaxed">
                    <strong className="text-[#0B2B48]">Uncertainty Statement:</strong> {layout.uncertaintyStatement || settings?.uncertainty_statement_template}
                  </div>
                )}

                {(layout.showSignatures || layout.showQrVerification) && (
                  <div className="border-t border-slate-200 pt-3 flex items-end justify-between gap-2">
                    {layout.showSignatures && (
                      <div className="flex-1">
                        <div className="border-b border-[#0B2B48] mb-1 h-4" />
                        <div className="font-bold text-[8px]">{signatoryName || 'Authorized Signatory'}</div>
                        <div className="text-[7px] text-[#756E62]">{signatoryTitle}</div>
                      </div>
                    )}
                    {layout.showQrVerification && (
                      <div className="w-12 h-12 border border-slate-300 bg-[#F4F6F8] flex items-center justify-center text-[6px] font-mono font-bold text-[#0B2B48] text-center shrink-0">
                        SHA-256<br />QR CODE
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="bg-[#F4F6F8] border-t border-slate-200 px-4 py-1.5 flex justify-between text-[7px] text-[#756E62] font-mono">
                <span>{docRef || 'CERTIFICATE'}</span>
                <span>Page 1 of N</span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-[#F4F6F8] flex items-center justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" size="sm" disabled={submitting || !docRef.trim()}>
            {submitting ? 'Generating Multi-Page PDF...' : mode.kind === 'revise' ? 'Issue Revised PDF' : 'Generate & Issue PDF'}
          </Button>
        </div>
      </form>
    </div>
  );
}
