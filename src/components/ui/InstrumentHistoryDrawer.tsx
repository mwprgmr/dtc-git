import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ClipboardList, FileBadge2, History, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest, formatApiError } from '../../lib/api';
import type { CertificateRecord, InstrumentRecord, OotEventRecord, RecentWorkOrder } from '../../types/database';
import { Button } from './Button';
import { LoadingSpinner } from './StateViews';

export function InstrumentHistoryDrawer({
  instrumentId,
  onClose,
}: {
  instrumentId: string | null;
  onClose: () => void;
}) {
  const { accessToken } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [instrument, setInstrument] = useState<InstrumentRecord | null>(null);
  const [workOrders, setWorkOrders] = useState<RecentWorkOrder[]>([]);
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [ootEvents, setOotEvents] = useState<OotEventRecord[]>([]);

  useEffect(() => {
    if (!instrumentId || !accessToken) return;
    setLoading(true);
    setError(null);
    apiRequest<{
      instrument: InstrumentRecord;
      workOrders: RecentWorkOrder[];
      certificates: CertificateRecord[];
      ootEvents: OotEventRecord[];
    }>(`/api/instruments/${encodeURIComponent(instrumentId)}/history`, { accessToken })
      .then((res) => {
        setInstrument(res.instrument);
        setWorkOrders(res.workOrders);
        setCertificates(res.certificates);
        setOotEvents(res.ootEvents);
      })
      .catch((err) => setError(formatApiError(err, 'Failed to load instrument history.')))
      .finally(() => setLoading(false));
  }, [accessToken, instrumentId]);

  if (!instrumentId) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Instrument calibration history">
      <div className="fixed inset-0 bg-[#061829]/45" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-display font-bold tracking-[0.14em] text-[#D92014] flex items-center gap-1">
              <History className="w-3 h-3" /> CALIBRATION HISTORY
            </div>
            <h2 className="font-display text-lg font-extrabold text-[#0B2B48] mt-0.5">
              {instrument?.name || 'Loading...'}
            </h2>
            <p className="text-[11px] font-mono text-[#756E62]">
              {instrument?.asset_tag || '—'} · S/N: {instrument?.serial_number || '—'} · {instrument?.customer?.name || ''}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-[#0B2B48]" aria-label="Close history">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {loading ? (
            <LoadingSpinner label="Loading instrument history..." />
          ) : error ? (
            <p className="text-[#D92014]">{error}</p>
          ) : (
            <>
              {instrument && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-[#F4F6F8] p-3 rounded border border-slate-200">
                  <div><div className="text-[10px] text-[#756E62]">Range</div><div className="font-mono font-semibold text-[#0B2B48]">{instrument.measurement_range || '—'}</div></div>
                  <div><div className="text-[10px] text-[#756E62]">Accuracy</div><div className="font-mono font-semibold text-[#0B2B48]">{instrument.accuracy_class || '—'}</div></div>
                  <div><div className="text-[10px] text-[#756E62]">Resolution</div><div className="font-mono font-semibold text-[#0B2B48]">{instrument.resolution || '—'}</div></div>
                  <div><div className="text-[10px] text-[#756E62]">Interval</div><div className="font-mono font-semibold text-[#0B2B48]">{instrument.calibration_interval_months ? `${instrument.calibration_interval_months} mo` : '—'}</div></div>
                  <div><div className="text-[10px] text-[#756E62]">Last Cal</div><div className="font-mono font-semibold text-[#0B2B48]">{instrument.last_calibration_date || '—'}</div></div>
                  <div><div className="text-[10px] text-[#756E62]">Next Due</div><div className="font-mono font-semibold text-[#D92014]">{instrument.next_due_date || '—'}</div></div>
                </div>
              )}

              <div>
                <h3 className="font-display font-bold text-[#0B2B48] flex items-center gap-1.5 mb-2">
                  <ClipboardList className="w-3.5 h-3.5 text-[#0B2B48]" /> Work Orders ({workOrders.length})
                </h3>
                {workOrders.length === 0 ? (
                  <p className="text-[#756E62]">No work orders recorded for this instrument.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 border border-slate-200 rounded">
                    {workOrders.map((wo) => (
                      <li key={wo.id} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono font-semibold text-[#0B2B48]">{wo.reference_code || wo.id.slice(0, 8)}</div>
                          <div className="text-[10px] text-[#756E62]">
                            Cal: {wo.calibration_date || wo.scheduled_date || '—'} · AF: {wo.as_found_status || 'unrated'} · AL: {wo.as_left_status || 'unrated'}
                          </div>
                        </div>
                        <Link to={`/testing/${wo.id}`} onClick={onClose} className="text-[11px] font-semibold text-[#D92014] hover:underline">
                          Open Workbench
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="font-display font-bold text-[#0B2B48] flex items-center gap-1.5 mb-2">
                  <FileBadge2 className="w-3.5 h-3.5 text-[#0B2B48]" /> Certificates ({certificates.length})
                </h3>
                {certificates.length === 0 ? (
                  <p className="text-[#756E62]">No certificates issued for this instrument.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 border border-slate-200 rounded">
                    {certificates.map((c) => (
                      <li key={c.id} className="px-3 py-2 flex items-center justify-between">
                        <div>
                          <div className="font-mono font-semibold text-[#0B2B48]">{c.document_reference} · Rev {c.revision_number ?? 1}</div>
                          <div className="text-[10px] text-[#756E62]">Issued: {c.issued_at?.slice(0, 10) || '—'} · Due: {c.due_date || '—'}</div>
                        </div>
                        <span className={`font-mono text-[10px] uppercase font-bold ${c.status === 'issued' ? 'text-emerald-700' : 'text-[#D92014]'}`}>{c.status}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="font-display font-bold text-[#0B2B48] flex items-center gap-1.5 mb-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#D92014]" /> OOT / CAPA Events ({ootEvents.length})
                </h3>
                {ootEvents.length === 0 ? (
                  <p className="text-[#756E62]">No out-of-tolerance events recorded.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 border border-slate-200 rounded">
                    {ootEvents.map((ev) => (
                      <li key={ev.id} className="px-3 py-2">
                        <div className="flex justify-between font-semibold text-[#0B2B48]">
                          <span className="truncate pr-2">{ev.description}</span>
                          <span className="font-mono text-[10px] uppercase text-[#D92014]">{ev.status}</span>
                        </div>
                        {ev.corrective_action && <div className="text-[10px] text-[#756E62] mt-0.5">CA: {ev.corrective_action}</div>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 flex justify-end">
          <Button variant="secondary" size="sm" onClick={onClose}>Close</Button>
        </div>
      </div>
    </div>
  );
}
