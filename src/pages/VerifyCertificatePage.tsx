import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo';
import { LoadingSpinner } from '../components/ui/StateViews';
import { Button } from '../components/ui/Button';
import { supabase } from '../lib/supabase';

interface VerificationResponse {
  valid: boolean;
  reason?: string;
  document_reference?: string;
  revision_number?: number;
  status?: string;
  issued_at?: string;
  calibration_date?: string;
  due_date?: string;
  revoked_at?: string;
  revocation_reason?: string;
  superseded_by_reference?: string;
  instrument_name?: string;
  instrument_asset_tag?: string;
  instrument_manufacturer?: string;
  instrument_model?: string;
  instrument_serial_number?: string;
  customer_organization?: string | null;
  message?: string;
}

export function VerifyCertificatePage() {
  const { token } = useParams<{ token: string }>();
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<VerificationResponse | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/verify/${encodeURIComponent(token || '')}`)
      .then(async (res) => {
        const data = (await res.json()) as VerificationResponse & { code?: string };
        if (res.status === 503 && supabase && token) {
          const encoded = new TextEncoder().encode(token.trim().toLowerCase());
          const digest = await crypto.subtle.digest('SHA-256', encoded);
          const hashHex = Array.from(new Uint8Array(digest))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
          const { data: rpcData, error: rpcErr } = await supabase.rpc('verify_certificate_by_hash', {
            p_token_hash: hashHex,
          });
          if (active) {
            setResult(
              rpcErr
                ? { valid: false, reason: 'lookup_failed' }
                : (rpcData as VerificationResponse)
            );
          }
          return;
        }
        if (active) setResult(data);
      })
      .catch(() => {
        if (active) {
          setResult({ valid: false, reason: 'network_error', message: 'Unable to reach verification service.' });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden animate-enter-up">
        <div className="bg-[#0B2B48] px-6 py-5 border-b-4 border-[#D92014] flex items-center justify-between gap-4">
          <BrandLogo onWhitePlate compact />
          <span className="font-display text-xs font-bold tracking-[0.14em] text-slate-200">
            DOCUMENT VERIFICATION
          </span>
        </div>

        <div className="p-6">
          {loading ? (
            <LoadingSpinner label="Checking registry token..." />
          ) : result?.valid ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <h1 className="font-display text-lg font-extrabold text-emerald-900">
                    Valid Issued Certificate
                  </h1>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    Matches an active issued record in the DTC Calibration Registry.
                  </p>
                </div>
              </div>

              <dl className="divide-y divide-slate-100 text-xs">
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#756E62] font-semibold">Certificate Number</dt>
                  <dd className="font-mono font-semibold text-[#0B2B48]">
                    {result.document_reference || '—'} · Rev {result.revision_number ?? 1}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#756E62] font-semibold">Instrument</dt>
                  <dd className="font-semibold text-[#0B2B48] text-right">
                    {result.instrument_name || '—'}
                    {result.instrument_asset_tag ? ` (${result.instrument_asset_tag})` : ''}
                  </dd>
                </div>
                {(result.instrument_manufacturer || result.instrument_model || result.instrument_serial_number) && (
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[#756E62] font-semibold">Make / Model / S/N</dt>
                    <dd className="font-mono text-[#0B2B48] text-right">
                      {[result.instrument_manufacturer, result.instrument_model, result.instrument_serial_number].filter(Boolean).join(' · ')}
                    </dd>
                  </div>
                )}
                {result.customer_organization && (
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[#756E62] font-semibold">Customer Organization</dt>
                    <dd className="text-[#0B2B48] text-right">{result.customer_organization}</dd>
                  </div>
                )}
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#756E62] font-semibold">Calibration Date</dt>
                  <dd className="font-mono text-[#0B2B48]">
                    {result.calibration_date || (result.issued_at ? new Date(result.issued_at).toISOString().slice(0, 10) : '—')}
                  </dd>
                </div>
                {result.due_date && (
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[#756E62] font-semibold">Next Due Date</dt>
                    <dd className="font-mono font-semibold text-[#0B2B48]">{result.due_date}</dd>
                  </div>
                )}
              </dl>

              <p className="text-[11px] text-[#756E62] leading-relaxed bg-[#F3F1ED] rounded-lg p-3 border border-[#DFD9CF]">
                This check confirms issuance status and revision metadata against the DTC registry.
                Full measurement records and uncertainty statements remain on the controlled PDF certificate.
              </p>
            </div>
          ) : result?.reason === 'superseded' ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <h1 className="font-display text-lg font-extrabold text-amber-900">
                    Certificate Superseded
                  </h1>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Document {result.document_reference || ''} (Rev {result.revision_number ?? 1}) has been replaced by a newer revision
                    {result.superseded_by_reference ? `: ${result.superseded_by_reference}.` : '.'}
                  </p>
                  {result.revocation_reason && (
                    <p className="text-xs text-[#756E62] mt-1">Note: {result.revocation_reason}</p>
                  )}
                </div>
              </div>
            </div>
          ) : result?.reason === 'revoked' ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-[#FEF2F1] p-4">
                <ShieldAlert className="w-5 h-5 text-[#D92014] shrink-0 mt-0.5" />
                <div>
                  <h1 className="font-display text-lg font-extrabold text-[#B8180E]">
                    Certificate Revoked
                  </h1>
                  <p className="text-xs text-[#B8180E] mt-0.5">
                    Document {result.document_reference || ''} (Rev {result.revision_number ?? 1}) has been revoked and is no longer valid.
                  </p>
                  {result.revocation_reason && (
                    <p className="text-xs text-[#756E62] mt-1">Reason: {result.revocation_reason}</p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-center py-4">
              <div className="w-11 h-11 rounded-full bg-slate-100 text-[#756E62] flex items-center justify-center mx-auto">
                {result?.reason === 'unconfigured' ? (
                  <AlertCircle className="w-5 h-5 text-amber-700" />
                ) : (
                  <XCircle className="w-5 h-5 text-[#D92014]" />
                )}
              </div>
              <h1 className="font-display text-xl font-extrabold text-[#0B2B48]">
                {result?.reason === 'unconfigured'
                  ? 'Registry Not Configured'
                  : 'Verification Token Not Found'}
              </h1>
              <p className="text-xs text-[#756E62] max-w-sm mx-auto leading-relaxed">
                {result?.message ||
                  'The provided verification token is invalid, malformed, or does not match an issued document.'}
              </p>
            </div>
          )}

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
            <span className="text-[11px] text-[#938B7D]">
              Dorar Tammam Contracting EST · Riyadh
            </span>
            <Link to="/login">
              <Button variant="secondary" size="sm">
                Portal Sign In
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
