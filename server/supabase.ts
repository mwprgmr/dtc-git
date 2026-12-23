import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function getServerSupabaseConfig() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  return {
    url: url.trim(),
    anonKey: anonKey.trim(),
    serviceRoleKey: serviceRoleKey.trim(),
    isConfigured: Boolean(url.trim() && anonKey.trim()),
    hasServiceRole: Boolean(url.trim() && serviceRoleKey.trim()),
  };
}

/**
 * Creates a request-scoped Supabase client acting strictly as the authenticated user.
 * PostgreSQL Row Level Security (RLS) policies remain fully enforced.
 */
export function createUserScopedClient(accessToken: string): SupabaseClient {
  const { url, anonKey, isConfigured } = getServerSupabaseConfig();
  if (!isConfigured) {
    throw new Error('Supabase server environment variables are not configured.');
  }

  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Creates an administrative Supabase client using SUPABASE_SERVICE_ROLE_KEY.
 * Use strictly for privileged server-only operations after explicit RBAC checks.
 */
export function createServiceRoleClient(): SupabaseClient {
  const { url, serviceRoleKey, hasServiceRole } = getServerSupabaseConfig();
  if (!hasServiceRole) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured on the server.');
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
