import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { ServerConfigStatus, UserProfile, UserRole } from '../types/database';
import { apiRequest } from '../lib/api';

interface AuthContextValue {
  session: Session | null;
  accessToken: string | null;
  profile: UserProfile | null;
  effectiveRole: UserRole | null;
  isLoading: boolean;
  authError: string | null;
  isConfigured: boolean;
  isLayoutPreview: boolean;
  previewRole: UserRole;
  serverStatus: ServerConfigStatus | null;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
    fullName: string
  ) => Promise<{ error: string | null; message?: string }>;
  sendPasswordReset: (email: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  enterLayoutPreview: (role?: UserRole) => void;
  exitLayoutPreview: () => void;
  setPreviewRole: (role: UserRole) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerConfigStatus | null>(null);

  // Layout preview is strictly unavailable when real Supabase credentials are configured.
  const [isLayoutPreview, setIsLayoutPreview] = useState<boolean>(false);
  const [previewRole, setPreviewRoleState] = useState<UserRole>('Admin');

  useEffect(() => {
    let active = true;
    apiRequest<ServerConfigStatus>('/api/config/status')
      .then((status) => {
        if (active) setServerStatus(status);
      })
      .catch(() => {
        if (active) setServerStatus(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) return;
    setAuthError(null);
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, full_name, role, department, phone, customer_id, is_active, created_at, updated_at')
      .eq('id', userId)
      .single();

    if (error) {
      setProfile(null);
      setAuthError(
        'Unable to load user profile from Supabase. Verify database migrations have been applied.'
      );
      return;
    }

    if (!data.is_active) {
      setProfile(null);
      setAuthError('This account has been deactivated. Contact your laboratory administrator.');
      await supabase.auth.signOut();
      return;
    }

    setProfile(data as UserProfile);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setIsLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data: { session: currentSession }, error }) => {
        if (!mounted) return;
        if (error) {
          setAuthError('Failed to verify existing session.');
          setIsLoading(false);
          return;
        }
        setSession(currentSession);
        if (currentSession?.user) {
          await loadProfile(currentSession.user.id);
        }
        if (mounted) setIsLoading(false);
      })
      .catch(() => {
        if (mounted) {
          setAuthError('Unable to reach authentication service.');
          setIsLoading(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        void loadProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) {
      return { error: 'Supabase credentials are not configured yet.' };
    }
    setAuthError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      return { error: error.message };
    }
    setIsLayoutPreview(false);
    return { error: null };
  }, []);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    if (!supabase) {
      return { error: 'Supabase credentials are not configured yet.' };
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName.trim(),
        },
      },
    });
    if (error) {
      return { error: error.message };
    }
    if (!data.session) {
      return {
        error: null,
        message: 'Account created. Check your email inbox to confirm your address before signing in.',
      };
    }
    return { error: null };
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!supabase) {
      return { error: 'Supabase credentials are not configured yet.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    return { error: error ? error.message : null };
  }, []);

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
    setIsLayoutPreview(false);
    setAuthError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session?.user) {
      await loadProfile(session.user.id);
    }
  }, [session, loadProfile]);

  const enterLayoutPreview = useCallback((role: UserRole = 'Admin') => {
    if (isSupabaseConfigured) return;
    setPreviewRoleState(role);
    setIsLayoutPreview(true);
  }, []);

  const exitLayoutPreview = useCallback(() => {
    setIsLayoutPreview(false);
  }, []);

  const setPreviewRole = useCallback((role: UserRole) => {
    if (isSupabaseConfigured) return;
    setPreviewRoleState(role);
  }, []);

  const effectiveRole: UserRole | null = useMemo(() => {
    if (isSupabaseConfigured) return profile?.role ?? null;
    if (isLayoutPreview) return previewRole;
    return null;
  }, [profile, isLayoutPreview, previewRole]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      accessToken: session?.access_token ?? null,
      profile,
      effectiveRole,
      isLoading,
      authError,
      isConfigured: isSupabaseConfigured,
      isLayoutPreview: !isSupabaseConfigured && isLayoutPreview,
      previewRole,
      serverStatus,
      signIn,
      signUp,
      sendPasswordReset,
      signOut,
      refreshProfile,
      enterLayoutPreview,
      exitLayoutPreview,
      setPreviewRole,
    }),
    [
      session,
      profile,
      effectiveRole,
      isLoading,
      authError,
      isLayoutPreview,
      previewRole,
      serverStatus,
      signIn,
      signUp,
      sendPasswordReset,
      signOut,
      refreshProfile,
      enterLayoutPreview,
      exitLayoutPreview,
      setPreviewRole,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
