import type { Request, Response, NextFunction } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createUserScopedClient, getServerSupabaseConfig } from '../supabase.ts';

export type UserRole = 'Admin' | 'Manager' | 'Technician' | 'QA' | 'Customer';

export interface AuthenticatedProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  department: string | null;
  phone: string | null;
  customer_id: string | null;
  is_active: boolean;
}

export interface AuthenticatedRequest extends Request {
  accessToken?: string;
  supabaseClient?: SupabaseClient;
  userProfile?: AuthenticatedProfile;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const config = getServerSupabaseConfig();
  if (!config.isConfigured) {
    res.status(503).json({
      error: 'Supabase backend is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY.',
      code: 'SUPABASE_NOT_CONFIGURED',
    });
    return;
  }

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token is required.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  try {
    const client = createUserScopedClient(token);
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser(token);

    if (authError || !user) {
      res.status(401).json({ error: 'Invalid or expired authentication session.' });
      return;
    }

    const { data: profile, error: profileError } = await client
      .from('profiles')
      .select('id, email, full_name, role, department, phone, customer_id, is_active')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      res.status(403).json({
        error: 'User profile record not found. Contact your administrator.',
      });
      return;
    }

    if (!profile.is_active) {
      res.status(403).json({ error: 'This user account is deactivated.' });
      return;
    }

    req.accessToken = token;
    req.supabaseClient = client;
    req.userProfile = profile as AuthenticatedProfile;
    next();
  } catch (err) {
    console.error('Auth verification failure:', err);
    res.status(500).json({ error: 'Unable to verify authentication session.' });
  }
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const role = req.userProfile?.role;
    if (!role || (role !== 'Admin' && !allowedRoles.includes(role))) {
      res.status(403).json({
        error: `Insufficient permissions for this resource. Role '${role ?? 'none'}' is not permitted.`,
        code: 'FORBIDDEN',
      });
      return;
    }
    next();
  };
}
