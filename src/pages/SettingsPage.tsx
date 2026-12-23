import { useEffect, useState, type FormEvent } from 'react';
import { Building2, CheckCircle2, Database, KeyRound, Lock, RefreshCw, Save, Terminal, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatApiError } from '../lib/api';
import { ROLE_PERMISSIONS_SUMMARY, ALL_ROLES } from '../config/navigation';
import type { LabSettingsRecord, SupabaseHealthStatus } from '../types/database';
import { Button } from '../components/ui/Button';

function StatusLine({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <div className="flex items-start gap-3 py-3 border-b border-slate-100 last:border-b-0">
      {ok ? (
        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
      ) : (
        <XCircle className="w-4 h-4 text-[#938B7D] shrink-0 mt-0.5" />
      )}
      <div className="min-w-0">
        <div className="text-xs font-semibold text-[#0B2B48]">{label}</div>
        <p className="text-xs text-[#756E62] mt-0.5">{detail}</p>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { isConfigured, serverStatus, accessToken, effectiveRole } = useAuth();
  const canEditLabSettings = effectiveRole === 'Admin' || effectiveRole === 'Manager';
  const [health, setHealth] = useState<SupabaseHealthStatus | null>(null);
  const [checking, setChecking] = useState(false);

  const [labForm, setLabForm] = useState<Partial<LabSettingsRecord>>({
    company_name: 'Dorar Tammam Contracting EST',
    lab_division: 'Calibration Laboratory',
    address: 'Riyadh, Saudi Arabia',
    phone: '',
    fax: '',
    email: '',
    website: '',
    cr_number: '',
    vat_number: '',
    main_office_address: '',
    form_code: 'DTC-TC-006/F02',
    form_revision: '00',
    form_effective_date: '01 DEC 2024',
    work_order_prefix: 'WO',
    work_order_next_seq: 1,
    certificate_prefix: 'DTC',
    certificate_next_seq: 1,
    certificate_number_format: 'DTC/YY/XXXX',
    default_coverage_factor: 2,
    default_guardband_percent: 0,
    default_signatory_name: '',
    default_signatory_title: 'Quality Assurance Reviewer',
    uncertainty_statement_template: '',
    decision_rule_default: '',
    certification_statement_template: '',
    stability_statement_template: '',
    certificate_disclaimer: '',
    public_verify_show_customer: true,
  });
  const [labLoading, setLabLoading] = useState(false);
  const [labSaving, setLabSaving] = useState(false);
  const [labMsg, setLabMsg] = useState<string | null>(null);
  const [labErr, setLabErr] = useState<string | null>(null);

  useEffect(() => {
    if (!isConfigured || !accessToken || !canEditLabSettings) return;
    setLabLoading(true);
    setLabErr(null);
    apiRequest<{ settings: LabSettingsRecord | null }>('/api/lab-settings', { accessToken })
      .then((res) => {
        if (res.settings) setLabForm(res.settings);
      })
      .catch((err) => setLabErr(formatApiError(err, 'Unable to load laboratory settings.')))
      .finally(() => setLabLoading(false));
  }, [accessToken, canEditLabSettings, isConfigured]);

  const handleSaveLabSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setLabSaving(true);
    setLabErr(null);
    setLabMsg(null);
    try {
      const res = await apiRequest<{ settings: LabSettingsRecord }>('/api/lab-settings', {
        method: 'PATCH',
        accessToken,
        body: {
          company_name: labForm.company_name,
          lab_division: labForm.lab_division,
          address: labForm.address,
          phone: labForm.phone || null,
          fax: labForm.fax || null,
          email: labForm.email || null,
          website: labForm.website || null,
          cr_number: labForm.cr_number || null,
          vat_number: labForm.vat_number || null,
          main_office_address: labForm.main_office_address || null,
          form_code: labForm.form_code || 'DTC-TC-006/F02',
          form_revision: labForm.form_revision || '00',
          form_effective_date: labForm.form_effective_date || '01 DEC 2024',
          work_order_prefix: labForm.work_order_prefix,
          work_order_next_seq: Number(labForm.work_order_next_seq) || 1,
          certificate_prefix: labForm.certificate_prefix,
          certificate_next_seq: Number(labForm.certificate_next_seq) || 1,
          certificate_number_format: labForm.certificate_number_format || 'PREFIX-YYYY-SEQ',
          default_coverage_factor: Number(labForm.default_coverage_factor) || 2,
          default_guardband_percent: Number(labForm.default_guardband_percent) || 0,
          default_signatory_name: labForm.default_signatory_name || null,
          default_signatory_title: labForm.default_signatory_title || null,
          uncertainty_statement_template: labForm.uncertainty_statement_template || '',
          decision_rule_default: labForm.decision_rule_default || '',
          certification_statement_template: labForm.certification_statement_template || '',
          stability_statement_template: labForm.stability_statement_template || '',
          certificate_disclaimer: labForm.certificate_disclaimer || '',
          public_verify_show_customer: labForm.public_verify_show_customer !== false,
        },
      });
      setLabForm(res.settings);
      setLabMsg('Laboratory profile and numbering sequences saved.');
    } catch (err) {
      setLabErr(formatApiError(err, 'Failed to save laboratory settings.'));
    } finally {
      setLabSaving(false);
    }
  };

  const runHealthCheck = async () => {
    setChecking(true);
    try {
      const res = await apiRequest<SupabaseHealthStatus>('/api/health/supabase');
      setHealth(res);
    } catch {
      setHealth({
        envConfigured: Boolean(serverStatus?.supabaseConfigured),
        reachable: false,
        schemaReady: false,
        message: 'Failed to reach backend health endpoint.',
      });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-6 animate-enter-up">
      <div>
        <div className="text-xs font-display font-bold tracking-[0.16em] text-[#938B7D] mb-1">
          ADMINISTRATION
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0B2B48] tracking-tight">
          Settings
        </h1>
        <p className="text-sm text-[#756E62] mt-1">
          Supabase connection readiness, environment variable requirements, and role access matrix.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="bg-white border border-slate-200 rounded-xl p-5 dtc-card-interactive">
          <div className="flex items-center gap-2 mb-3">
            <Database className="w-4 h-4 text-[#D92014]" />
            <h2 className="font-display text-base font-bold text-[#0B2B48]">
              Supabase Integration Readiness
            </h2>
          </div>

          <div>
            <StatusLine
              ok={isConfigured}
              label="Browser Client Credentials"
              detail={
                isConfigured
                  ? 'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are configured.'
                  : 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.'
              }
            />
            <StatusLine
              ok={Boolean(serverStatus?.supabaseConfigured)}
              label="Server API Connection Config"
              detail={
                serverStatus?.supabaseConfigured
                  ? 'Node.js backend detects Supabase URL and anon key.'
                  : 'Set SUPABASE_URL and SUPABASE_ANON_KEY for server-side JWT verification.'
              }
            />
            <StatusLine
              ok={Boolean(serverStatus?.hasServiceRole)}
              label="Server Service Role Key (Optional for Admin Tasks)"
              detail={
                serverStatus?.hasServiceRole
                  ? 'SUPABASE_SERVICE_ROLE_KEY is present on the server only.'
                  : 'Not set yet. Required later for server-side user provisioning or administrative jobs.'
              }
            />
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 space-y-2.5">
            <Button variant="secondary" size="sm" onClick={() => void runHealthCheck()} disabled={checking}>
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Testing Connection...' : 'Verify Live Supabase Connection'}
            </Button>
            {health && (
              <div
                className={`text-xs rounded-lg p-3 border ${
                  health.schemaReady
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-[#F3F1ED] border-[#DFD9CF] text-[#0B2B48]'
                }`}
              >
                <div className="font-semibold">
                  Env: {health.envConfigured ? 'Set' : 'Missing'} · Reachable:{' '}
                  {health.reachable ? 'Yes' : 'No'} · Schema:{' '}
                  {health.schemaReady ? 'Ready' : 'Not Ready'}
                </div>
                <p className="mt-0.5 text-[11px]">{health.message}</p>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 dtc-card-interactive">
          <div className="flex items-center gap-2 mb-3">
            <KeyRound className="w-4 h-4 text-[#D92014]" />
            <h2 className="font-display text-base font-bold text-[#0B2B48]">
              Required Environment Variables
            </h2>
          </div>
          <p className="text-xs text-[#756E62] mb-3 leading-relaxed">
            Copy{' '}
            <code className="font-mono text-[11px] bg-[#F3F1ED] text-[#0B2B48] px-1 py-0.5 rounded">
              .env.example
            </code>{' '}
            to{' '}
            <code className="font-mono text-[11px] bg-[#F3F1ED] text-[#0B2B48] px-1 py-0.5 rounded">
              .env
            </code>
            . Never prefix secret keys with <code className="font-mono text-[11px]">VITE_</code>.
          </p>
          <pre className="bg-[#0B2B48] text-slate-100 rounded-lg p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed">
{`# Browser-safe public keys
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-public-key>

# Server-side Node.js only
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<anon-public-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-secret>`}
          </pre>
        </div>
      </div>

      {canEditLabSettings && (
        <form onSubmit={handleSaveLabSettings} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#D92014]" />
              <h2 className="font-display text-base font-bold text-[#0B2B48]">
                Laboratory Profile &amp; Numbering Sequences
              </h2>
            </div>
            <Button type="submit" variant="navy" size="sm" disabled={labSaving || !isConfigured || labLoading}>
              <Save className="w-3.5 h-3.5" />
              {labSaving ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
          {!isConfigured && (
            <p className="text-xs text-[#756E62]">
              Connect Supabase environment variables and run migrations to persist laboratory settings.
            </p>
          )}
          {labErr && <div className="text-xs bg-red-50 border border-red-200 text-[#B8180E] rounded-lg p-2.5">{labErr}</div>}
          {labMsg && <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg p-2.5">{labMsg}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Company Name</span>
              <input value={labForm.company_name || ''} onChange={(e) => setLabForm((p) => ({ ...p, company_name: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Laboratory Division</span>
              <input value={labForm.lab_division || ''} onChange={(e) => setLabForm((p) => ({ ...p, lab_division: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Address</span>
              <input value={labForm.address || ''} onChange={(e) => setLabForm((p) => ({ ...p, address: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Phone</span>
              <input value={labForm.phone || ''} onChange={(e) => setLabForm((p) => ({ ...p, phone: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Email</span>
              <input type="email" value={labForm.email || ''} onChange={(e) => setLabForm((p) => ({ ...p, email: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Website</span>
              <input value={labForm.website || ''} onChange={(e) => setLabForm((p) => ({ ...p, website: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Work Order Prefix</span>
              <input value={labForm.work_order_prefix || ''} onChange={(e) => setLabForm((p) => ({ ...p, work_order_prefix: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Next Work Order Seq</span>
              <input type="number" min={1} value={labForm.work_order_next_seq ?? 1} onChange={(e) => setLabForm((p) => ({ ...p, work_order_next_seq: Number(e.target.value) }))} className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Certificate Prefix</span>
              <input value={labForm.certificate_prefix || ''} onChange={(e) => setLabForm((p) => ({ ...p, certificate_prefix: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Next Certificate Seq</span>
              <input type="number" min={1} value={labForm.certificate_next_seq ?? 1} onChange={(e) => setLabForm((p) => ({ ...p, certificate_next_seq: Number(e.target.value) }))} className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Default Coverage Factor (k)</span>
              <input type="number" step="0.01" min={0.1} max={10} value={labForm.default_coverage_factor ?? 2} onChange={(e) => setLabForm((p) => ({ ...p, default_coverage_factor: Number(e.target.value) }))} className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Default Guardband (%)</span>
              <input type="number" step="0.1" min={0} max={99} value={labForm.default_guardband_percent ?? 0} onChange={(e) => setLabForm((p) => ({ ...p, default_guardband_percent: Number(e.target.value) }))} className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Certificate Number Format</span>
              <select
                value={labForm.certificate_number_format || 'PREFIX-YYYY-SEQ'}
                onChange={(e) => setLabForm((p) => ({ ...p, certificate_number_format: e.target.value as LabSettingsRecord['certificate_number_format'] }))}
                className="w-full px-3 py-1.5 rounded border border-slate-300 bg-white font-mono"
              >
                <option value="DTC/YY/XXXX">DTC/YY/XXXX (SOP DTC-TC-006 §8.2.2)</option>
                <option value="DTC YY MM XX">DTC YY MM XX</option>
                <option value="PREFIX-YYYY-SEQ">PREFIX-YYYY-00001</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Form Code</span>
              <input value={labForm.form_code || ''} onChange={(e) => setLabForm((p) => ({ ...p, form_code: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono" placeholder="DTC-TC-006/F02" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Form Revision / Effective Date</span>
              <div className="flex gap-2">
                <input value={labForm.form_revision || ''} onChange={(e) => setLabForm((p) => ({ ...p, form_revision: e.target.value }))} className="w-16 px-2 py-1.5 rounded border border-slate-300 font-mono" placeholder="00" />
                <input value={labForm.form_effective_date || ''} onChange={(e) => setLabForm((p) => ({ ...p, form_effective_date: e.target.value }))} className="flex-1 px-2 py-1.5 rounded border border-slate-300 font-mono" placeholder="01 DEC 2024" />
              </div>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">CR Number (Footer)</span>
              <input value={labForm.cr_number || ''} onChange={(e) => setLabForm((p) => ({ ...p, cr_number: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono" placeholder="Optional official CR #" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">VAT Number (Footer)</span>
              <input value={labForm.vat_number || ''} onChange={(e) => setLabForm((p) => ({ ...p, vat_number: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono" placeholder="Optional official VAT #" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Fax (Footer)</span>
              <input value={labForm.fax || ''} onChange={(e) => setLabForm((p) => ({ ...p, fax: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300 font-mono" />
            </label>
            <label className="space-y-1 sm:col-span-3">
              <span className="font-semibold text-[#756E62]">Main Office Address (Footer)</span>
              <input value={labForm.main_office_address || ''} onChange={(e) => setLabForm((p) => ({ ...p, main_office_address: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-[#756E62]">Default Signatory Name</span>
              <input value={labForm.default_signatory_name || ''} onChange={(e) => setLabForm((p) => ({ ...p, default_signatory_name: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-semibold text-[#756E62]">Default Signatory Title</span>
              <input value={labForm.default_signatory_title || ''} onChange={(e) => setLabForm((p) => ({ ...p, default_signatory_title: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="inline-flex items-center gap-2 sm:col-span-3 text-[#0B2B48] font-medium cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={labForm.public_verify_show_customer !== false}
                onChange={(e) => setLabForm((p) => ({ ...p, public_verify_show_customer: e.target.checked }))}
              />
              Display customer organization name by default on public QR verification pages
            </label>
            <label className="space-y-1 sm:col-span-3">
              <span className="font-semibold text-[#756E62]">Certification &amp; Traceability Statement</span>
              <textarea rows={2} value={labForm.certification_statement_template || ''} onChange={(e) => setLabForm((p) => ({ ...p, certification_statement_template: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1 sm:col-span-3">
              <span className="font-semibold text-[#756E62]">Default Decision Rule Statement</span>
              <textarea rows={2} value={labForm.decision_rule_default || ''} onChange={(e) => setLabForm((p) => ({ ...p, decision_rule_default: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1 sm:col-span-3">
              <span className="font-semibold text-[#756E62]">Uncertainty Statement Template</span>
              <textarea rows={2} value={labForm.uncertainty_statement_template || ''} onChange={(e) => setLabForm((p) => ({ ...p, uncertainty_statement_template: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1 sm:col-span-3">
              <span className="font-semibold text-[#756E62]">Stability Statement</span>
              <textarea rows={2} value={labForm.stability_statement_template || ''} onChange={(e) => setLabForm((p) => ({ ...p, stability_statement_template: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
            <label className="space-y-1 sm:col-span-3">
              <span className="font-semibold text-[#756E62]">Certificate NOTE / Disclaimer</span>
              <textarea rows={2} value={labForm.certificate_disclaimer || ''} onChange={(e) => setLabForm((p) => ({ ...p, certificate_disclaimer: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </label>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <Terminal className="w-4 h-4 text-[#D92014]" />
          <h2 className="font-display text-base font-bold text-[#0B2B48]">
            Database Migration Steps
          </h2>
        </div>
        <ol className="text-xs text-slate-700 space-y-2 list-decimal list-inside leading-relaxed">
          <li>Create or connect your PostgreSQL project in the Supabase Dashboard.</li>
          <li>
            Apply these 6 migrations in order via Supabase CLI (<code className="font-mono text-[11px]">supabase db push</code>) or SQL Editor:
            <ul className="mt-1.5 ml-6 space-y-1 list-disc font-mono text-[11px] text-[#0B2B48]">
              <li>supabase/migrations/20261222000001_initial_foundation.sql</li>
              <li>supabase/migrations/20261222000002_audit_hardening_and_modules.sql</li>
              <li>supabase/migrations/20261222000003_admin_rbac_and_qa_integrity.sql</li>
              <li>supabase/migrations/20261223000001_enterprise_lab_workflow.sql</li>
              <li>supabase/migrations/20261223000002_workflow_rls_and_history_fix.sql</li>
              <li>supabase/migrations/20261223000003_dtc_tc006_certificate_module.sql</li>
            </ul>
          </li>
          <li>
            Enable Email authentication in Supabase Authentication settings and register your first user account.
          </li>
          <li>
            Promote the first user to <code className="font-mono text-[11px]">Admin</code> in the SQL Editor by updating <code className="font-mono text-[11px]">public.profiles</code>.
          </li>
        </ol>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#D92014]" />
          <h2 className="font-display text-base font-bold text-[#0B2B48]">
            Role-Based Access Matrix
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F4F6F8]">
                <th className="px-5 py-3 text-xs font-display font-bold text-[#756E62]">Role</th>
                <th className="px-5 py-3 text-xs font-display font-bold text-[#756E62]">
                  Foundation Access Scope
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {ALL_ROLES.map((role) => (
                <tr key={role} className="hover:bg-[#F4F6F8]/70 transition-colors">
                  <td className="px-5 py-3 font-display font-bold text-[#0B2B48] whitespace-nowrap">
                    {role}
                  </td>
                  <td className="px-5 py-3 text-[#756E62]">
                    {ROLE_PERMISSIONS_SUMMARY[role].join(' · ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
