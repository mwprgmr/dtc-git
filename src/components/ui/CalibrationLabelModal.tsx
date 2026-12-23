import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, X } from 'lucide-react';
import { Button } from './Button';

export interface LabelTarget {
  assetTag: string;
  name: string;
  customerName: string;
  certificateNumber?: string | null;
  serialNumber?: string | null;
  lastCalibrationDate?: string | null;
  nextDueDate?: string | null;
  verificationUrl?: string;
}

type LabelSize = 'compact' | 'standard' | 'large';
type LabelStatus = 'calibrated' | 'limited' | 'out_of_service' | 'overdue';

const SIZE_STYLES: Record<LabelSize, { label: string; className: string; qrPx: number }> = {
  compact: { label: '50×25 mm', className: 'w-[240px]', qrPx: 56 },
  standard: { label: '75×40 mm', className: 'w-[320px]', qrPx: 76 },
  large: { label: '100×50 mm', className: 'w-[400px]', qrPx: 92 },
};

const STATUS_META: Record<LabelStatus, { label: string; bar: string }> = {
  calibrated: { label: 'CALIBRATED', bar: 'bg-emerald-700' },
  limited: { label: 'LIMITED USE', bar: 'bg-amber-600' },
  out_of_service: { label: 'OUT OF SERVICE', bar: 'bg-[#D92014]' },
  overdue: { label: 'OVERDUE', bar: 'bg-[#B8180E]' },
};

export function CalibrationLabelModal({
  target,
  onClose,
}: {
  target: LabelTarget | null;
  onClose: () => void;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [size, setSize] = useState<LabelSize>('standard');
  const [status, setStatus] = useState<LabelStatus>('calibrated');
  const [showQr, setShowQr] = useState(true);
  const [showSerial, setShowSerial] = useState(true);
  const [showCustomer, setShowCustomer] = useState(true);
  const [certNo, setCertNo] = useState('');

  useEffect(() => {
    if (!target) return;
    setCertNo(target.certificateNumber || '');
    const today = new Date().toISOString().slice(0, 10);
    setStatus(target.nextDueDate && target.nextDueDate < today ? 'overdue' : 'calibrated');

    const payload =
      target.verificationUrl ||
      `${window.location.origin}/instruments?tag=${encodeURIComponent(target.assetTag)}`;
    QRCode.toDataURL(payload, {
      margin: 1,
      width: 180,
      color: { dark: '#0B2B48', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [target]);

  if (!target) return null;

  const sizeMeta = SIZE_STYLES[size];
  const statusMeta = STATUS_META[status];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Printable calibration label"
    >
      <div
        className="fixed inset-0 bg-[#061829]/55 backdrop-blur-[2px] print:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden print:shadow-none print:border-0 print:max-w-none">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between print:hidden">
          <h3 className="font-display text-sm font-bold text-[#0B2B48]">Configurable Calibration Label</h3>
          <button type="button" onClick={onClose} aria-label="Close label preview" className="p-1 rounded text-slate-400 hover:text-[#0B2B48]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Layout controls */}
        <div className="px-5 py-3 bg-[#F4F6F8] border-b border-slate-200 space-y-2.5 text-xs print:hidden">
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Label Size</span>
              <select value={size} onChange={(e) => setSize(e.target.value as LabelSize)} className="w-full px-2 py-1 rounded border border-slate-300 bg-white">
                {Object.entries(SIZE_STYLES).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Status Band</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as LabelStatus)} className="w-full px-2 py-1 rounded border border-slate-300 bg-white">
                {Object.entries(STATUS_META).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-semibold text-[#756E62]">Certificate No. (Optional override)</span>
            <input value={certNo} onChange={(e) => setCertNo(e.target.value)} placeholder="e.g. DTC-CAL-2026-00001" className="w-full px-2 py-1 rounded border border-slate-300 font-mono bg-white" />
          </label>
          <div className="flex flex-wrap gap-3 text-[11px] text-slate-700">
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={showQr} onChange={(e) => setShowQr(e.target.checked)} /> QR Code</label>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={showSerial} onChange={(e) => setShowSerial(e.target.checked)} /> Serial No.</label>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={showCustomer} onChange={(e) => setShowCustomer(e.target.checked)} /> Customer</label>
          </div>
          <div className="text-[10px] text-[#756E62]">
            QR target:{' '}
            <span className="font-semibold text-[#0B2B48]">
              {target.verificationUrl ? 'Certificate Verification URL (/verify/...)' : 'Instrument Asset Tag Lookup'}
            </span>
          </div>
        </div>

        {/* Printable Label Surface */}
        <div className="p-6 flex justify-center dtc-label-print">
          <div className={`${sizeMeta.className} border-2 border-[#0B2B48] rounded-md overflow-hidden bg-white`}>
            <div className="bg-[#0B2B48] text-white px-2.5 py-1 flex items-center justify-between">
              <span className="font-display font-extrabold text-[11px] tracking-wider">DTC LAB</span>
              <span className={`px-1.5 py-0.5 text-[8px] font-mono font-bold rounded-xs ${statusMeta.bar}`}>
                {statusMeta.label}
              </span>
            </div>
            <div className="p-2.5 flex items-center gap-2.5">
              {showQr && qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${target.assetTag}`}
                  style={{ width: sizeMeta.qrPx, height: sizeMeta.qrPx }}
                  className="shrink-0 border border-slate-200 rounded-xs p-0.5"
                />
              )}
              <div className="min-w-0 flex-1 text-[10px] leading-snug space-y-0.5">
                <div className="font-mono font-bold text-[#D92014] text-[11px] truncate">
                  {target.assetTag || 'NO-TAG'}
                </div>
                <div className="font-semibold text-[#0B2B48] truncate">{target.name}</div>
                {showSerial && target.serialNumber && (
                  <div className="font-mono text-[9px] text-[#756E62] truncate">S/N: {target.serialNumber}</div>
                )}
                {showCustomer && (
                  <div className="text-[9px] text-[#756E62] truncate">{target.customerName}</div>
                )}
                {certNo && (
                  <div className="text-[9px] font-mono font-semibold text-[#0B2B48] truncate">
                    Cert: {certNo}
                  </div>
                )}
                <div className="pt-1 border-t border-slate-100 flex justify-between text-[9px]">
                  <span className="text-[#756E62]">CAL:</span>
                  <span className="font-mono text-[#0B2B48]">{target.lastCalibrationDate || '—'}</span>
                </div>
                <div className="flex justify-between text-[9px]">
                  <span className="text-[#756E62]">DUE:</span>
                  <span className="font-mono font-bold text-[#0B2B48]">{target.nextDueDate || '—'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[#F4F6F8] border-t border-slate-200 flex items-center justify-end gap-2 print:hidden">
          <Button variant="secondary" size="sm" onClick={onClose}>Close</Button>
          <Button variant="primary" size="sm" onClick={() => window.print()}>
            <Printer className="w-3.5 h-3.5" /> Print Label
          </Button>
        </div>
      </div>
    </div>
  );
}
