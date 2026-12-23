import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileBadge2,
  GitBranch,
  History,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatApiError } from '../lib/api';
import type { CertificateRecord } from '../types/database';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, LoadingSpinner } from '../components/ui/StateViews';
import {
  CertificateDesignerModal,
  type CertificateDesignerMode,
} from '../components/ui/CertificateDesignerModal';
import {
  CalibrationLabelModal,
  type LabelTarget,
} from '../components/ui/CalibrationLabelModal';

const PAGE_SIZE = 15;

function getDisplayStatus(cert: CertificateRecord): 'issued' | 'superseded' | 'revoked' | 'draft' {
  if (cert.superseded_by_certificate_id) return 'superseded';
  if (cert.status === 'revoked' || cert.revoked_at) return 'revoked';
  if (cert.status === 'issued') return 'issued';
  return 'draft';
}

function StatusBadge({ cert }: { cert: CertificateRecord }) {
  const st = getDisplayStatus(cert);
  if (st === 'issued') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold uppercase tracking-wide">
        Issued
      </span>
    );
  }
  if (st === 'superseded') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold uppercase tracking-wide">
        Superseded
      </span>
    );
  }
  if (st === 'revoked') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-red-50 border border-red-200 text-[#B8180E] text-[10px] font-bold uppercase tracking-wide">
        Revoked
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-bold uppercase tracking-wide">
      {cert.status}
    </span>
  );
}

export function CertificatesPage() {
  const { accessToken, isConfigured, effectiveRole } = useAuth();
  const canIssueOrManage =
    effectiveRole === 'Admin' || effectiveRole === 'Manager' || effectiveRole === 'QA';

  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    message: string;
    verificationUrl?: string;
    certRef?: string;
  } | null>(null);

  // Filters & pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'issued' | 'superseded' | 'revoked'>('all');
  const [customerFilter, setCustomerFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  // Modals
  const [designerMode, setDesignerMode] = useState<CertificateDesignerMode | null>(null);
  const [labelTarget, setLabelTarget] = useState<LabelTarget | null>(null);
  const [historyCert, setHistoryCert] = useState<CertificateRecord | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<CertificateRecord | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  // PDF Preview state
  const [previewCert, setPreviewCert] = useState<CertificateRecord | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewIsBlob, setPreviewIsBlob] = useState(false);
  const [issuedUrls, setIssuedUrls] = useState<Record<string, string>>({});

  const loadCertificates = useCallback(async () => {
    if (!isConfigured || !accessToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ certificates: CertificateRecord[] }>('/api/certificates', {
        accessToken,
      });
      setCertificates(res.certificates || []);
    } catch (err) {
      setError(formatApiError(err, 'Unable to load calibration certificates.'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isConfigured]);

  useEffect(() => {
    void loadCertificates();
  }, [loadCertificates]);

  // Cleanup object URLs created for preview modal
  useEffect(() => {
    return () => {
      if (previewIsBlob && previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewIsBlob, previewUrl]);

  const customers = useMemo(() => {
    const names = new Set<string>();
    for (const c of certificates) {
      if (c.customer?.name) names.add(c.customer.name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [certificates]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return certificates.filter((c) => {
      const st = getDisplayStatus(c);
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (customerFilter !== 'all' && c.customer?.name !== customerFilter) return false;
      const issuedDay = (c.issued_at || c.created_at || '').slice(0, 10);
      if (dateFrom && issuedDay < dateFrom) return false;
      if (dateTo && issuedDay > dateTo) return false;
      if (!q) return true;
      return [
        c.document_reference,
        c.customer?.name,
        c.instrument?.name,
        c.instrument?.asset_tag,
        c.instrument?.serial_number,
        c.work_order?.reference_code,
        c.generated_by_profile?.full_name,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [certificates, customerFilter, dateFrom, dateTo, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, customerFilter, dateFrom, dateTo]);

  const summary = useMemo(() => {
    let issued = 0;
    let superseded = 0;
    let revoked = 0;
    for (const c of certificates) {
      const st = getDisplayStatus(c);
      if (st === 'issued') issued += 1;
      else if (st === 'superseded') superseded += 1;
      else if (st === 'revoked') revoked += 1;
    }
    return { total: certificates.length, issued, superseded, revoked };
  }, [certificates]);

  const revisionChain = useMemo(() => {
    if (!historyCert) return [];
    return certificates
      .filter((c) => c.work_order_id === historyCert.work_order_id)
      .sort((a, b) => (b.revision_number ?? 1) - (a.revision_number ?? 1));
  }, [certificates, historyCert]);

  const closePreview = () => {
    if (previewIsBlob && previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewCert(null);
    setPreviewUrl(null);
    setPreviewIsBlob(false);
    setPreviewError(null);
  };

  const openPreview = async (cert: CertificateRecord) => {
    if (!accessToken) return;
    closePreview();
    setPreviewCert(cert);
    setPreviewLoading(true);
    setPreviewError(null);

    try {
      // Primary: short-lived signed URL (5-minute TTL, RLS-scoped)
      const signed = await apiRequest<{ signedUrl: string }>(
        `/api/certificates/${encodeURIComponent(cert.id)}/signed-url`,
        { accessToken }
      );
      setPreviewUrl(signed.signedUrl);
      setPreviewIsBlob(false);
    } catch {
      // Fallback: authenticated inline PDF stream
      try {
        const res = await fetch(`/api/certificates/${encodeURIComponent(cert.id)}/download?inline=1`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => ({}));
          throw new Error(payload.error || 'Failed to load PDF preview.');
        }
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        setPreviewUrl(objUrl);
        setPreviewIsBlob(true);
      } catch (err) {
        setPreviewError(formatApiError(err, 'Unable to preview PDF certificate.'));
      }
    } finally {
      setPreviewLoading(false);
    }
  };

  const downloadPdf = async (cert: CertificateRecord) => {
    if (!accessToken) return;
    setError(null);
    try {
      const res = await fetch(`/api/certificates/${encodeURIComponent(cert.id)}/download`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.error || 'Failed to download certificate PDF.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(cert.document_reference || cert.id).replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(formatApiError(err, 'Failed to download certificate PDF.'));
    }
  };

  const printPreview = () => {
    const iframe = document.getElementById('dtc-cert-preview-frame') as HTMLIFrameElement | null;
    if (iframe?.contentWindow) {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        return;
      } catch {
        // Cross-origin signed URL may block programmatic iframe.print; fallback below
      }
    }
    window.print();
  };

  const handleRevokeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !revokeTarget || revokeReason.trim().length < 3) return;
    setRevoking(true);
    setRevokeError(null);
    try {
      await apiRequest(`/api/certificates/${encodeURIComponent(revokeTarget.id)}/revoke`, {
        method: 'POST',
        accessToken,
        body: { reason: revokeReason.trim() },
      });
      setBanner({
        message: `Certificate ${revokeTarget.document_reference || ''} has been revoked and recorded in the audit log.`,
      });
      setRevokeTarget(null);
      setRevokeReason('');
      await loadCertificates();
    } catch (err) {
      setRevokeError(formatApiError(err, 'Unable to revoke certificate.'));
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-5 animate-enter-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-xs font-display font-bold tracking-[0.16em] text-[#938B7D] mb-1">
            DTC-TC-006/F02 DOCUMENT CONTROL
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B2B48] tracking-tight">
            Calibration Certificates
          </h1>
          <p className="text-sm text-[#756E62] mt-1">
            Issued A4 calibration certificates, revision chains, short-lived PDF access, and QR verification controls.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="secondary" size="sm" onClick={() => void loadCertificates()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Compact Registry Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] font-semibold text-[#756E62]">Total Records</div>
          <div className="text-xl font-display font-extrabold text-[#0B2B48] font-mono mt-0.5">{summary.total}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] font-semibold text-[#756E62]">Active Issued</div>
          <div className="text-xl font-display font-extrabold text-emerald-700 font-mono mt-0.5">{summary.issued}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] font-semibold text-[#756E62]">Superseded</div>
          <div className="text-xl font-display font-extrabold text-amber-700 font-mono mt-0.5">{summary.superseded}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
          <div className="text-[11px] font-semibold text-[#756E62]">Revoked</div>
          <div className="text-xl font-display font-extrabold text-[#B8180E] font-mono mt-0.5">{summary.revoked}</div>
        </div>
      </div>

      {banner && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="font-semibold">{banner.message}</div>
            {banner.verificationUrl && (
              <div className="font-mono text-[11px] break-all">
                Public QR link: {banner.verificationUrl}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            {banner.verificationUrl && (
              <a
                href={banner.verificationUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-emerald-300 text-emerald-900 font-semibold hover:bg-emerald-100"
              >
                <ExternalLink className="w-3 h-3" /> Open Verification
              </a>
            )}
            <button type="button" onClick={() => setBanner(null)} className="text-emerald-700 hover:text-emerald-950" aria-label="Dismiss notice">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {error && <ErrorState title="Certificate Registry Error" message={error} onRetry={() => void loadCertificates()} />}

      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
        <div className="md:col-span-4 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search cert #, customer, instrument, serial, WO..."
            className="w-full pl-8 pr-3 py-1.5 rounded border border-slate-300 focus:outline-none focus:ring-1 focus:ring-[#0B2B48]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="md:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="issued">Issued</option>
          <option value="superseded">Superseded</option>
          <option value="revoked">Revoked</option>
        </select>
        <select
          value={customerFilter}
          onChange={(e) => setCustomerFilter(e.target.value)}
          className="md:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 bg-white"
        >
          <option value="all">All Customers</option>
          {customers.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="Issued date from"
          className="md:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 font-mono"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="Issued date to"
          className="md:col-span-2 px-2.5 py-1.5 rounded border border-slate-300 font-mono"
        />
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-12">
            <LoadingSpinner label="Loading issued certificates..." />
          </div>
        ) : pageRows.length === 0 ? (
          <div className="py-10 px-4">
            <EmptyState
              icon={<FileBadge2 className="w-5 h-5" />}
              title={certificates.length === 0 ? 'No certificates issued yet' : 'No certificates match current filters'}
              description={
                certificates.length === 0
                  ? 'Approve a completed calibration work order under Work Orders or the Calibration Workspace to generate an official DTC-TC-006/F02 PDF certificate.'
                  : 'Adjust your search query, status filter, or date range to see matching certificates.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F4F6F8] border-b border-slate-200 text-[11px] font-display font-bold text-[#756E62] uppercase tracking-wider">
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Certificate #</th>
                  <th className="px-3.5 py-2.5">Customer</th>
                  <th className="px-3.5 py-2.5">Instrument</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Work Order</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Cal Date</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Due Date</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Status</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Rev</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Generated By</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Issued Date</th>
                  <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pageRows.map((cert) => {
                  const st = getDisplayStatus(cert);
                  const knownVerifyUrl = cert.document_reference ? issuedUrls[cert.document_reference] : undefined;
                  return (
                    <tr key={cert.id} className="hover:bg-[#F4F6F8]/60 transition-colors">
                      <td className="px-3.5 py-2.5 font-mono font-bold text-[#0B2B48] whitespace-nowrap">
                        <div>{cert.document_reference || cert.id.slice(0, 8)}</div>
                        <div className="text-[10px] font-normal text-[#938B7D]">
                          {cert.form_code || 'DTC-TC-006/F02'}
                          {cert.verification_code_hint ? ` · QR:${cert.verification_code_hint}` : ''}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-800 max-w-[160px] truncate">
                        {cert.customer?.name || '—'}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-[#0B2B48] truncate max-w-[180px]">
                          {cert.instrument?.name || '—'}
                        </div>
                        <div className="text-[10px] font-mono text-[#756E62]">
                          {[cert.instrument?.asset_tag, cert.instrument?.serial_number ? `S/N:${cert.instrument.serial_number}` : null]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {cert.work_order?.reference_code || cert.work_order_id.slice(0, 8)}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {cert.calibration_date || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {cert.due_date || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <StatusBadge cert={cert} />
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[#0B2B48] whitespace-nowrap">
                        Rev {cert.revision_number ?? 1}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {cert.generated_by_profile?.full_name || cert.authorized_signatory_name || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {cert.issued_at ? cert.issued_at.slice(0, 10) : '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Preview & Print PDF"
                            onClick={() => void openPreview(cert)}
                            className="p-1.5 rounded border border-slate-200 text-[#0B2B48] hover:bg-slate-100"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Download PDF"
                            onClick={() => void downloadPdf(cert)}
                            className="p-1.5 rounded border border-slate-200 text-[#0B2B48] hover:bg-slate-100"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Printable Calibration Label & QR"
                            onClick={() =>
                              setLabelTarget({
                                assetTag: cert.instrument?.asset_tag || 'INSTRUMENT',
                                name: cert.instrument?.name || 'Instrument',
                                customerName: cert.customer?.name || 'Customer',
                                certificateNumber: cert.document_reference,
                                serialNumber: cert.instrument?.serial_number,
                                lastCalibrationDate: cert.calibration_date || cert.instrument?.last_calibration_date,
                                nextDueDate: cert.due_date || cert.instrument?.next_due_date,
                                verificationUrl: knownVerifyUrl,
                              })
                            }
                            className="p-1.5 rounded border border-slate-200 text-[#0B2B48] hover:bg-slate-100"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Revision History"
                            onClick={() => setHistoryCert(cert)}
                            className="p-1.5 rounded border border-slate-200 text-[#0B2B48] hover:bg-slate-100"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          {canIssueOrManage && st === 'issued' && (
                            <>
                              <button
                                type="button"
                                title="Issue New Revision"
                                onClick={() =>
                                  setDesignerMode({
                                    kind: 'revise',
                                    previousCertificateId: cert.id,
                                    previousReference: cert.document_reference || undefined,
                                    instrumentName: cert.instrument?.name,
                                    customerName: cert.customer?.name,
                                  })
                                }
                                className="p-1.5 rounded border border-slate-200 text-[#0B2B48] hover:bg-slate-100"
                              >
                                <GitBranch className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Revoke Certificate"
                                onClick={() => {
                                  setRevokeTarget(cert);
                                  setRevokeReason('');
                                  setRevokeError(null);
                                }}
                                className="p-1.5 rounded border border-red-200 text-[#B8180E] hover:bg-red-50"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!loading && filtered.length > 0 && (
          <div className="px-4 py-2.5 bg-[#F4F6F8] border-t border-slate-200 flex items-center justify-between text-xs text-[#756E62]">
            <span>
              Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of{' '}
              {filtered.length}
            </span>
            <div className="flex items-center gap-1.5">
              <Button variant="secondary" size="sm" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </Button>
              <span className="font-mono px-2 text-[#0B2B48]">
                {safePage} / {totalPages}
              </span>
              <Button variant="secondary" size="sm" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                Next <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* PDF Preview Modal */}
      {previewCert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Certificate PDF Preview">
          <div className="fixed inset-0 bg-[#061829]/60" onClick={closePreview} aria-hidden="true" />
          <div className="relative z-10 w-full max-w-5xl h-[90vh] bg-white rounded-xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-5 py-3 bg-[#F4F6F8] border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-extrabold text-[#0B2B48] truncate">
                  {previewCert.document_reference || 'Certificate'} · Rev {previewCert.revision_number ?? 1}
                </h2>
                <p className="text-[11px] text-[#756E62] truncate">
                  {previewCert.customer?.name} · {previewCert.instrument?.name} · Short-lived private access URL
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button variant="secondary" size="sm" onClick={() => void downloadPdf(previewCert)}>
                  <Download className="w-3.5 h-3.5" /> Download
                </Button>
                <Button variant="navy" size="sm" onClick={printPreview} disabled={!previewUrl}>
                  <Printer className="w-3.5 h-3.5" /> Print
                </Button>
                <button type="button" onClick={closePreview} className="p-1 text-slate-500 hover:text-[#0B2B48]" aria-label="Close preview">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-200 overflow-hidden flex items-center justify-center">
              {previewLoading ? (
                <LoadingSpinner label="Preparing signed certificate PDF..." />
              ) : previewError ? (
                <div className="p-6 max-w-md bg-white rounded-lg border border-red-200 text-xs text-[#B8180E]">
                  {previewError}
                </div>
              ) : previewUrl ? (
                <iframe
                  id="dtc-cert-preview-frame"
                  src={previewUrl}
                  title={`Certificate PDF ${previewCert.document_reference || previewCert.id}`}
                  className="w-full h-full border-0 bg-white"
                />
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Revision History Modal */}
      {historyCert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Certificate Revision History">
          <div className="fixed inset-0 bg-[#061829]/55" onClick={() => setHistoryCert(null)} aria-hidden="true" />
          <div className="relative z-10 w-full max-w-2xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 bg-[#F4F6F8] border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#D92014]" />
                <h2 className="font-display text-sm font-extrabold text-[#0B2B48]">
                  Revision History · WO {historyCert.work_order?.reference_code || historyCert.work_order_id.slice(0, 8)}
                </h2>
              </div>
              <button type="button" onClick={() => setHistoryCert(null)} className="text-slate-500 hover:text-[#0B2B48]" aria-label="Close history">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-3 text-xs">
              {revisionChain.map((rev) => (
                <div key={rev.id} className="border border-slate-200 rounded-lg p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-mono font-bold text-[#0B2B48]">
                      {rev.document_reference || rev.id.slice(0, 8)} · Rev {rev.revision_number ?? 1}
                    </div>
                    <StatusBadge cert={rev} />
                  </div>
                  <div className="text-[11px] text-[#756E62]">
                    Issued: <span className="font-mono">{rev.issued_at ? rev.issued_at.slice(0, 19).replace('T', ' ') : '—'}</span>
                    {' · '}Generated by: {rev.generated_by_profile?.full_name || rev.authorized_signatory_name || '—'}
                    {rev.qa_approved_profile?.full_name ? ` · QA: ${rev.qa_approved_profile.full_name}` : ''}
                  </div>
                  {rev.revision_reason && (
                    <div className="text-[11px] text-slate-700 bg-slate-50 border border-slate-100 rounded p-2">
                      <strong>Revision Reason:</strong> {rev.revision_reason}
                    </div>
                  )}
                  {rev.revocation_reason && (
                    <div className="text-[11px] text-[#B8180E] bg-red-50 border border-red-100 rounded p-2">
                      <strong>Revocation / Supersession Note:</strong> {rev.revocation_reason}
                      {rev.revoked_at ? ` (${rev.revoked_at.slice(0, 10)})` : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Revoke Certificate Modal */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Revoke Certificate">
          <div className="fixed inset-0 bg-[#061829]/55" onClick={() => setRevokeTarget(null)} aria-hidden="true" />
          <form onSubmit={handleRevokeSubmit} className="relative z-10 w-full max-w-md bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 bg-red-50 border-b border-red-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#B8180E]">
                <ShieldAlert className="w-4 h-4" />
                <h2 className="font-display text-sm font-extrabold">Revoke Certificate</h2>
              </div>
              <button type="button" onClick={() => setRevokeTarget(null)} className="text-red-400 hover:text-[#B8180E]" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-700">
                Revoking <strong className="font-mono">{revokeTarget.document_reference}</strong> preserves the record for audit traceability and immediately marks its QR verification token as revoked.
              </p>
              {revokeError && <div className="p-2 rounded bg-red-50 border border-red-200 text-[#B8180E]">{revokeError}</div>}
              <label className="block space-y-1">
                <span className="font-semibold text-[#0B2B48]">Revocation Reason *</span>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  placeholder="Enter reason for revoking this issued certificate..."
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300"
                />
              </label>
            </div>
            <div className="px-5 py-3 bg-[#F4F6F8] border-t border-slate-200 flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setRevokeTarget(null)}>Cancel</Button>
              <Button type="submit" variant="primary" size="sm" disabled={revoking || revokeReason.trim().length < 3}>
                {revoking ? 'Revoking...' : 'Confirm Revocation'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Designer Modal (Revise) */}
      <CertificateDesignerModal
        mode={designerMode}
        onClose={() => setDesignerMode(null)}
        onIssued={(verificationUrl, certRef) => {
          setIssuedUrls((prev) => ({ ...prev, [certRef]: verificationUrl }));
          setBanner({
            message: `Certificate ${certRef} issued and stored securely in Supabase Storage.`,
            verificationUrl,
            certRef,
          });
          void loadCertificates();
        }}
      />

      {/* Printable Calibration Label & QR Modal */}
      <CalibrationLabelModal target={labelTarget} onClose={() => setLabelTarget(null)} />
    </div>
  );
}
