import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, X } from 'lucide-react';
import { Button } from './Button';

export interface LabelTarget {
  assetTag: string;
  name: string;
  customerName: string;
  serialNumber?: string | null;
  lastCalibrationDate?: string | null;
  nextDueDate?: string | null;
  verificationUrl?: string;
}

export function CalibrationLabelModal({
  target,
  onClose,
}: {
  target: LabelTarget | null;
  onClose: () => void;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!target) return;
    const payload = target.verificationUrl || `${window.location.origin}/instruments?tag=${encodeURIComponent(target.assetTag)}`;
    QRCode.toDataURL(payload, {
      margin: 1,
      width: 140,
      color: { dark: '#0B2B48', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [target]);

  if (!target) return null;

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
      <div className="relative z-10 w-full max-w-sm bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden animate-scale-in">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between print:hidden">
          <h3 className="font-display text-sm font-bold text-[#0B2B48]">Calibration Label Preview</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close label preview"
            className="p-1 rounded text-slate-400 hover:text-[#0B2B48]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable Label Surface */}
        <div className="p-5">
          <div className="border-2 border-[#0B2B48] rounded-lg overflow-hidden bg-white">
            <div className="bg-[#0B2B48] text-white px-3 py-1.5 flex items-center justify-between border-b-2 border-[#D92014]">
              <span className="font-display font-extrabold text-xs tracking-wider">DTC</span>
              <span className="text-[10px] font-semibold tracking-wide">EQUIPMENT LABEL</span>
            </div>
            <div className="p-3 flex items-center gap-3">
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${target.assetTag}`}
                  className="w-20 h-20 shrink-0 border border-slate-200 rounded p-0.5"
                />
              )}
              <div className="min-w-0 flex-1 text-[11px] leading-snug space-y-1">
                <div className="font-mono font-bold text-[#D92014] text-xs truncate">
                  {target.assetTag || 'NO-TAG'}
                </div>
                <div className="font-semibold text-[#0B2B48] truncate">{target.name}</div>
                <div className="text-[#756E62] truncate">{target.customerName}</div>
                <div className="pt-1 border-t border-slate-100 flex justify-between text-[10px]">
                  <span className="text-[#756E62]">Cal Date:</span>
                  <span className="font-mono text-[#0B2B48]">{target.lastCalibrationDate || '—'}</span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span className="text-[#756E62]">Next Due:</span>
                  <span className="font-mono font-semibold text-[#0B2B48]">{target.nextDueDate || '—'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[#F4F6F8] border-t border-slate-200 flex items-center justify-end gap-2 print:hidden">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button variant="primary" size="sm" onClick={() => window.print()}>
            <Printer className="w-3.5 h-3.5" />
            Print Label
          </Button>
        </div>
      </div>
    </div>
  );
}
