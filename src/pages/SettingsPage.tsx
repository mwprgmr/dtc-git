import { useState } from 'react';
import { CheckCircle2, Database, KeyRound, Lock, RefreshCw, Terminal, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { ROLE_PERMISSIONS_SUMMARY, ALL_ROLES } from '../config/navigation';
import type { SupabaseHealthStatus } from '../types/database';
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
  const { isConfigured, serverStatus } = useAuth();
  const [health, setHealth] = useState<SupabaseHealthStatus | null>(null);
  const [checking, setChecking] = useState(false);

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

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <Terminal className="w-4 h-4 text-[#D92014]" />
          <h2 className="font-display text-base font-bold text-[#0B2B48]">
            Database Migration Steps
          </h2>
        </div>
        <ol className="text-xs text-slate-700 space-y-2 list-decimal list-inside leading-relaxed">
          <li>Create a PostgreSQL project in the Supabase Dashboard.</li>
          <li>
            Apply{' '}
            <code className="font-mono text-[11px] bg-[#F3F1ED] text-[#0B2B48] px-1 py-0.5 rounded">
              supabase/migrations/20261222000001_initial_foundation.sql
            </code>{' '}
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
