import { CheckCircle2, Database, KeyRound, Lock, Terminal, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_PERMISSIONS_SUMMARY, ALL_ROLES } from '../config/navigation';

function StatusLine({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <div className="flex items-start gap-3 py-3 border-b border-slate-100 last:border-b-0">
      {ok ? (
        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
      ) : (
        <XCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
      )}
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-900">{label}</div>
        <p className="text-xs text-slate-600 mt-0.5">{detail}</p>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { isConfigured, serverStatus } = useAuth();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Settings</h1>
        <p className="text-sm text-slate-600 mt-1">
          Supabase connection readiness, environment variable requirements, and role access matrix.
        </p>
      </div>

      {/* Organization & Supabase readiness */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <Database className="w-4 h-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">Supabase Integration Readiness</h2>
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
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <KeyRound className="w-4 h-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">Required Environment Variables</h2>
          </div>
          <p className="text-xs text-slate-600 mb-3 leading-relaxed">
            Copy <code className="font-mono text-[11px] bg-slate-100 px-1 py-0.5 rounded">.env.example</code>{' '}
            to <code className="font-mono text-[11px] bg-slate-100 px-1 py-0.5 rounded">.env</code>.
            Never prefix secret keys with <code className="font-mono text-[11px]">VITE_</code>.
          </p>
          <pre className="bg-slate-950 text-slate-100 rounded-lg p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed">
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

      {/* Migration instructions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <Terminal className="w-4 h-4 text-blue-700" />
          <h2 className="text-sm font-semibold text-slate-900">Database Migration Steps</h2>
        </div>
        <ol className="text-xs text-slate-700 space-y-2 list-decimal list-inside leading-relaxed">
          <li>Create a PostgreSQL project in the Supabase Dashboard.</li>
          <li>
            Apply <code className="font-mono text-[11px] bg-slate-100 px-1 py-0.5 rounded">supabase/migrations/20261222000001_initial_foundation.sql</code>{' '}
            using the Supabase CLI (<code className="font-mono text-[11px]">supabase db push</code>)
            or the SQL Editor.
          </li>
          <li>
            Enable Email authentication in Supabase Authentication settings and register your first
            user account.
          </li>
          <li>
            Promote the first user to <code className="font-mono text-[11px]">Admin</code> in the
            SQL Editor by updating <code className="font-mono text-[11px]">public.profiles</code>.
          </li>
        </ol>
      </div>

      {/* RBAC Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <Lock className="w-4 h-4 text-blue-700" />
          <h2 className="text-sm font-semibold text-slate-900">Role-Based Access Matrix</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80">
                <th className="px-5 py-2.5 text-xs font-medium text-slate-600">Role</th>
                <th className="px-5 py-2.5 text-xs font-medium text-slate-600">
                  Foundation Access Scope
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {ALL_ROLES.map((role) => (
                <tr key={role} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3 font-semibold text-slate-900 whitespace-nowrap">
                    {role}
                  </td>
                  <td className="px-5 py-3 text-slate-600">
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
