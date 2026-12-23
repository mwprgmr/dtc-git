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
  const [decisionRule, setDecisionRule] = useState('');
  const [publicShowCustomer, setPublicShowCustomer] = useState(true);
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
          setDecisionRule(
            res.settings.decision_rule_default ||
              'Simple acceptance: a measurement point is classified PASS when the reading falls within the specified lower and upper tolerance limits without guardband unless otherwise stated.'
          );
          setPublicShowCustomer(res.settings.public_verify_show_customer !== false);
          setLayout((prev) => ({
            ...prev,
            headerTitle: res.settings!.company_name,
            headerSubtitle: res.settings!.lab_division,
            uncertaintyStatement: res.settings!.uncertainty_statement_template,
            certificationStatement: res.settings!.certification_statement_template,
            stabilityStatement: res.settings!.stability_statement_template,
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
      const payloadLayout = { ...layout, decisionRule: decisionRule || undefined };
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
              decision_rule_text: decisionRule || null,
              public_verify_show_customer: publicShowCustomer,
              layout_config: payloadLayout,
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
              reason: revisionReason.trim(),
              calibration_date: calDate || null,
              due_date: dueDate || null,
              authorized_signatory_name: signatoryName || null,
              authorized_signatory_title: signatoryTitle || null,
              decision_rule_text: decisionRule || null,
              public_verify_show_customer: publicShowCustomer,
              layout_config: payloadLayout,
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
  const formCode = settings?.form_code || 'DTC-TC-006/F02';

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
              {mode.kind === 'revise'
                ? `Issue Revised Certificate (${formCode} · supersedes ${mode.previousReference || ''})`
                : `DTC Certificate Issuer (${formCode})`}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-[#0B2B48]" aria-label="Close designer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-0">
          {/* Left: Configuration controls */}
          <div className="lg:col-span-5 p-5 space-y-3.5 border-b lg:border-b-0 lg:border-r border-slate-200 text-xs">
            {error && <div className="p-2.5 rounded bg-red-50 border border-red-200 text-[#B8180E]">{error}</div>}

            <div className="space-y-1">
              <label className="font-semibold text-[#0B2B48]">Certificate Number *</label>
              <div className="flex gap-2">
                <input required value={docRef} onChange={(e) => setDocRef(e.target.value)} placeholder="e.g. DTC/26/0001 or DTC 26 12 01" className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 font-mono" />
                <Button type="button" variant="secondary" size="sm" onClick={() => void allocateNumber()}>
                  <Hash className="w-3.5 h-3.5" /> Next #
                </Button>
              </div>
            </div>

            {mode.kind === 'revise' && (
              <label className="block space-y-1">
                <span className="font-semibold text-[#0B2B48]">Revision Reason *</span>
                <input required minLength={3} value={revisionReason} onChange={(e) => setRevisionReason(e.target.value)} placeholder="Explain reason for superseding prior certificate" className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
              </label>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="font-semibold text-[#756E62]">Calibration Date *</span>
                <input required type="date" value={calDate} onChange={(e) => setCalDate(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#756E62]">Next Due Date</span>
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#756E62]">Authorized Signatory</span>
                <input value={signatoryName} onChange={(e) => setSignatoryName(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#756E62]">Signatory Title</span>
                <input value={signatoryTitle} onChange={(e) => setSignatoryTitle(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300" />
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-[#0B2B48]">Certificate Sections</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['showLogo', 'DTC Official Logo'],
                    ['showEnvironmental', 'Environmental Data'],
                    ['showReferenceStandards', 'Reference Standards Page'],
                    ['showAsFound', 'As-Found Columns'],
                    ['showAsLeft', 'As-Left / Correction'],
                    ['showUncertainty', 'Uncertainty Column'],
                    ['showUncertaintyBudget', 'GUM Budget Table'],
                    ['showSignatures', 'Approval / Calibrated Stamp'],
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

            <label className="inline-flex items-center gap-2 text-[11px] text-[#0B2B48] font-medium cursor-pointer">
              <input type="checkbox" checked={publicShowCustomer} onChange={(e) => setPublicShowCustomer(e.target.checked)} />
              Show customer organization name on public QR verification page
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-[#756E62]">Approved Decision Rule</span>
              <textarea rows={2} value={decisionRule} onChange={(e) => setDecisionRule(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 text-[11px]" />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-[#756E62]">Uncertainty Statement</span>
              <textarea rows={2} value={layout.uncertaintyStatement || ''} onChange={(e) => setLayout((p) => ({ ...p, uncertaintyStatement: e.target.value }))} className="w-full px-2 py-1.5 rounded border border-slate-300 text-[11px]" />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-[#756E62]">NOTE / Disclaimer</span>
              <textarea rows={2} value={layout.disclaimer || ''} onChange={(e) => setLayout((p) => ({ ...p, disclaimer: e.target.value }))} className="w-full px-2 py-1.5 rounded border border-slate-300 text-[11px]" />
            </label>
          </div>

          {/* Right: Live DTC-TC-006/F02 White A4 Preview */}
          <div className="lg:col-span-7 bg-[#E9EDF1] p-5 flex items-start justify-center overflow-y-auto">
            <div className="w-full max-w-[460px] bg-white shadow-lg border border-slate-300 overflow-hidden text-[8.5px] text-slate-900 relative">
              {/* Subtle warm-gold top accent bar */}
              <div className="h-1.5 bg-gradient-to-r from-[#EFE9DA] via-[#D8C7A0] to-[#EFE9DA]" />

              <div className="p-4 space-y-2.5">
                {/* Repeating header mirroring DTC 26 10 34 */}
                <div className="grid grid-cols-3 items-start gap-2">
                  <div className="text-[7px] font-mono text-[#0B2B48] pt-6">
                    <div className="font-bold">{formCode}</div>
                    <div className="text-slate-500">Rev {settings?.form_revision || '00'}</div>
                  </div>
                  <div className="flex justify-center">
                    {layout.showLogo ? (
                      <img
                        src="/assets/aistudio/WhatsApp_Image_2026-12-23_at_11.03.12_AM_6b5482de.jpeg"
                        alt="DTC"
                        className="h-10 w-auto object-contain"
                      />
                    ) : (
                      <div className="font-serif font-bold text-[#0B2B48] text-xs pt-2">DTC</div>
                    )}
                  </div>
                  <div className="justify-self-end w-24 border border-[#C2AB78] bg-white text-center">
                    <div className="bg-slate-100 border-b border-[#C2AB78] py-0.5 text-[6.5px] font-mono font-bold truncate px-1">
                      {docRef || 'DTC/YY/XXXX'}
                    </div>
                    <div className="py-1 text-base font-light tracking-widest text-slate-600 leading-none">CAL</div>
                    <div className="border-t border-slate-200 px-1 py-0.5 text-[6px] text-slate-600">
                      <span className="font-bold">Next Cal:</span> {dueDate || 'N/A'}
                    </div>
                  </div>
                </div>

                {/* Serif gold title */}
                <div className="text-center border-b border-[#C2AB78] pb-1">
                  <div className="font-serif text-sm font-bold tracking-wider text-[#9D7C38]">
                    CERTIFICATE OF CALIBRATION
                  </div>
                </div>

                <div className="flex justify-end">
                  <div className="border border-slate-400 px-2.5 py-0.5 text-[7px] font-bold">
                    Page Number : 1 of 3
                  </div>
                </div>

                {/* 2-column metadata grid */}
                <div className="grid grid-cols-2 gap-3 text-[7px] leading-snug">
                  <div className="space-y-0.5">
                    <div><span className="font-bold">Certificate Number :</span> <span className="font-mono font-semibold text-[#0B2B48]">{docRef || 'DRAFT'}</span></div>
                    <div><span className="font-bold">Customer Name :</span> {displayCustomer}</div>
                    <div><span className="font-bold">Test Item Name :</span> {displayInstrument}</div>
                    <div><span className="font-bold">Calibration Date :</span> <span className="font-mono">{calDate || '—'}</span></div>
                    <div><span className="font-bold">Due Date :</span> <span className="font-mono">{dueDate || 'Not recorded'}</span></div>
                    <div><span className="font-bold">Work Order :</span> <span className="font-mono">{mode.workOrder?.reference_code || '—'}</span></div>
                  </div>
                  <div className="space-y-0.5">
                    <div><span className="font-bold">ID # :</span> {mode.workOrder?.instrument?.asset_tag || 'N/A'}</div>
                    <div><span className="font-bold">Specifications :</span> {mode.workOrder?.instrument?.measurement_range || 'Per Mfg Spec'}</div>
                    {layout.showEnvironmental && (
                      <div className="pt-1">
                        <div className="font-bold text-[#0B2B48] underline text-[6.8px]">ENVIRONMENTAL CONDITION</div>
                        <div>Temp / RH loaded from saved work order readings</div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Bordered 2-col narrative box */}
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div className="border border-slate-400 p-2 text-[6.4px] leading-relaxed space-y-1">
                    <p>{layout.certificationStatement || 'Traceable SI calibration certification statement.'}</p>
                    <div className="font-bold text-[#0B2B48] underline">Measurement Method(s)</div>
                    <div>- {formCode} Rev No.{settings?.form_revision || '00'}</div>
                  </div>
                  <div className="text-[6.4px] leading-relaxed space-y-1">
                    <div><span className="font-bold text-[#0B2B48]">Test Summary:</span> {displayInstrument} calibrated against traceable standards.</div>
                    <div><span className="font-bold text-[#0B2B48] underline">Correction:</span> STD reading - UUC reading</div>
                    {layout.showUncertainty && (
                      <div className="text-slate-600">Expanded uncertainty stated when recorded (k={settings?.default_coverage_factor ?? 2}).</div>
                    )}
                  </div>
                </div>

                {/* NOTE & STABILITY */}
                <div className="grid grid-cols-2 gap-2.5 text-[6.2px] text-slate-600 pt-0.5">
                  <div><span className="font-bold text-[#0B2B48]">NOTE:</span> {layout.disclaimer || 'Results concern only the item tested.'}</div>
                  <div><span className="font-bold text-[#0B2B48]">STABILITY:</span> Readings reflect conditions at time of calibration.</div>
                </div>

                {/* Gray signature / stamp bar */}
                {layout.showSignatures && (
                  <div className="border border-slate-300">
                    <div className="bg-[#DFE1E4] grid grid-cols-2 text-[6.8px] font-bold px-2 py-0.5 border-b border-slate-300">
                      <div className="flex justify-between pr-3"><span>Approval by</span><span>Stamp</span></div>
                      <div className="flex justify-between pl-2 border-l border-slate-300"><span>Calibrated By</span><span>Stamp</span></div>
                    </div>
                    <div className="grid grid-cols-2 text-[6.5px] px-2 py-2.5">
                      <div className="flex justify-between items-center pr-2">
                        <div>
                          <div className="font-bold text-[#0B2B48]">{signatoryName || 'QA Signatory'}</div>
                          <div className="text-slate-500">{signatoryTitle}</div>
                        </div>
                        <div className="w-10 h-6 border border-dashed border-slate-300 flex items-center justify-center text-[5px] text-slate-400">STAMP</div>
                      </div>
                      <div className="flex justify-between items-center pl-2 border-l border-slate-200">
                        <div>
                          <div className="font-bold text-[#0B2B48]">{mode.workOrder?.assigned_technician?.full_name || 'Technician'}</div>
                          <div className="text-slate-500">{calDate}</div>
                        </div>
                        <div className="w-10 h-6 border border-dashed border-slate-300 flex items-center justify-center text-[5px] text-slate-400">STAMP</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* QR verification bar */}
                {layout.showQrVerification && (
                  <div className="bg-slate-50 border border-slate-200 px-2 py-1.5 flex items-center gap-2">
                    <div className="w-7 h-7 border border-slate-300 bg-white flex items-center justify-center text-[5px] font-mono font-bold text-[#0B2B48] text-center shrink-0">
                      QR
                    </div>
                    <div className="text-[6px] text-slate-600">
                      <div className="font-bold text-[#0B2B48]">DIGITAL CERTIFICATE VERIFICATION</div>
                      <div>Public SHA-256 token lookup · {publicShowCustomer ? 'Shows customer org' : 'Customer org hidden'}</div>
                    </div>
                  </div>
                )}

                {/* Compact preview note for pages 2 & 3 */}
                <div className="text-center text-[6px] text-slate-500 border-t border-[#C2AB78] pt-1.5 font-mono">
                  Page 2+: TEST RESULT (Grouped multi-function table + Correction + Limits) · Final Page: REFERENCE STANDARD USED + End of Certificate
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-[#F4F6F8] flex items-center justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" size="sm" disabled={submitting || !docRef.trim() || (mode.kind === 'revise' && revisionReason.trim().length < 3)}>
            {submitting ? 'Generating DTC-TC-006/F02 PDF...' : mode.kind === 'revise' ? 'Issue Revised PDF' : 'Generate & Issue PDF'}
          </Button>
        </div>
      </form>
    </div>
  );
}
