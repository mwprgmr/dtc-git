import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Lock,
  ShieldCheck,
  UserCog,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/Button';
import { BrandLogo } from '../components/ui/BrandLogo';
import { DEMO_ROLE_ACCOUNTS } from '../data/demoData';
import type { UserRole } from '../types/database';

const DEMO_LOGIN_LIST: Array<{
  role: UserRole;
  icon: typeof ShieldCheck;
  accent: string;
}> = [
  { role: 'Admin', icon: UserCog, accent: 'text-[#D92014] bg-[#FEF2F1]' },
  { role: 'Manager', icon: Briefcase, accent: 'text-[#0B2B48] bg-[#0B2B48]/8' },
  { role: 'Technician', icon: Wrench, accent: 'text-[#113A5F] bg-sky-50' },
  { role: 'QA', icon: ShieldCheck, accent: 'text-amber-700 bg-amber-50' },
  { role: 'Customer', icon: Building2, accent: 'text-emerald-700 bg-emerald-50' },
];

type AuthMode = 'signin' | 'signup' | 'reset';

export function LoginPage() {
  const {
    session,
    profile,
    isConfigured,
    isLayoutPreview,
    authError,
    signIn,
    signUp,
    sendPasswordReset,
    enterLayoutPreview,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectPath = (location.state as { from?: string } | null)?.from || '/';

  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if ((isConfigured && session && profile) || (!isConfigured && isLayoutPreview)) {
    return <Navigate to={redirectPath} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    if (!isConfigured) {
      setFormError(
        'Supabase environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) must be configured before signing in.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const res = await signIn(email.trim(), password);
        if (res.error) {
          setFormError(res.error);
        } else {
          navigate(redirectPath, { replace: true });
        }
      } else if (mode === 'signup') {
        if (!fullName.trim()) {
          setFormError('Please enter your full name.');
          return;
        }
        const res = await signUp(email.trim(), password, fullName.trim());
        if (res.error) {
          setFormError(res.error);
        } else if (res.message) {
          setSuccessMessage(res.message);
          setMode('signin');
          setPassword('');
        } else {
          navigate(redirectPath, { replace: true });
        }
      } else {
        const res = await sendPasswordReset(email.trim());
        if (res.error) {
          setFormError(res.error);
        } else {
          setSuccessMessage('Password reset instructions have been sent to your email address.');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnterPreview = (role: UserRole) => {
    enterLayoutPreview(role);
    navigate(redirectPath, { replace: true });
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      {/* Left enterprise brand panel using official DTC Navy + subtle geometric SVG accent */}
      <div className="hidden lg:flex relative flex-col justify-between bg-[#0B2B48] text-white p-12 overflow-hidden">
        {/* Subtle industrial chamfer geometry echoing DTC logo angles */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 800"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-[0.07]"
          preserveAspectRatio="xMidYMid slice"
        >
          <polygon points="360,-40 640,-40 640,340 480,340" fill="#D92014" />
          <polygon points="40,840 310,480 420,480 180,840" fill="#938B7D" />
          <line x1="0" y1="540" x2="600" y2="120" stroke="#FFFFFF" strokeWidth="1.5" />
          <line x1="120" y1="800" x2="600" y2="380" stroke="#D92014" strokeWidth="2" />
        </svg>

        <div className="relative z-10 animate-enter-up">
          <BrandLogo onWhitePlate className="inline-flex h-16 px-4 py-2.5 shadow-lg" />

          <div className="mt-14 max-w-md">
            <div className="text-xs font-display font-bold tracking-[0.2em] text-[#D92014] mb-3">
              CALIBRATION MANAGEMENT SYSTEM
            </div>
            <h1 className="font-display text-4xl font-extrabold tracking-tight leading-[1.08] text-balance">
              Precision operations built for laboratory control.
            </h1>
            <p className="mt-5 text-sm text-slate-300 leading-relaxed">
              Manage instruments, calibration schedules, work orders, reference standards, QA
              approvals, and customer records through a role-protected platform backed by Supabase
              PostgreSQL.
            </p>
          </div>
        </div>

        <div className="relative z-10 space-y-5 border-t border-white/15 pt-8 text-xs text-slate-300 animate-enter-up" style={{ animationDelay: '120ms' }}>
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-[#E82C1E] shrink-0 mt-0.5" />
            <div>
              <div className="font-display font-bold text-sm text-white tracking-wide">
                Row-Level Security &amp; Role Access
              </div>
              <p className="text-slate-300/90 mt-0.5 leading-relaxed">
                Dedicated scopes for Admin, Manager, Technician, QA, and Customer accounts enforced
                directly in PostgreSQL.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Lock className="w-4 h-4 text-[#E82C1E] shrink-0 mt-0.5" />
            <div>
              <div className="font-display font-bold text-sm text-white tracking-wide">
                Server-Verified Authentication
              </div>
              <p className="text-slate-300/90 mt-0.5 leading-relaxed">
                Protected routes and API endpoints verify active Supabase Auth sessions before
                returning operational data.
              </p>
            </div>
          </div>
          <div className="pt-2 text-[11px] font-display tracking-[0.14em] text-[#B8B0A2]">
            DORAR TAMMAM CONTRACTING EST · RIYADH, SAUDI ARABIA
          </div>
        </div>
      </div>

      {/* Right authentication panel */}
      <div className="flex flex-col justify-center items-center px-6 py-12 sm:px-10 bg-[#F4F6F8] lg:bg-white">
        <div className="w-full max-w-md animate-enter-up">
          {/* Mobile official logo */}
          <div className="lg:hidden mb-8">
            <BrandLogo className="inline-flex h-12 justify-start" />
          </div>

          <h2 className="font-display text-3xl font-extrabold text-[#0B2B48] tracking-tight">
            {mode === 'signin'
              ? 'Sign in to DTC CMS'
              : mode === 'signup'
                ? 'Request portal access'
                : 'Reset your password'}
          </h2>
          <p className="text-sm text-[#756E62] mt-1.5">
            {mode === 'signin'
              ? 'Enter your credentials to access the calibration workspace.'
              : mode === 'signup'
                ? 'New self-registered accounts default to the Customer role until assigned by an Admin.'
                : 'Enter your registered email address to receive reset instructions.'}
          </p>

          {/* Animated Auth Mode Tabs */}
          {mode !== 'reset' && (
            <div className="mt-6 grid grid-cols-2 p-1 bg-[#F4F6F8] rounded-lg border border-slate-200/80">
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setSuccessMessage(null);
                  setMode('signin');
                }}
                className={`py-1.5 text-xs font-display font-bold tracking-wide rounded-md transition-all duration-150 ${
                  mode === 'signin'
                    ? 'bg-white text-[#0B2B48] shadow-xs'
                    : 'text-[#756E62] hover:text-[#0B2B48]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setSuccessMessage(null);
                  setMode('signup');
                }}
                className={`py-1.5 text-xs font-display font-bold tracking-wide rounded-md transition-all duration-150 ${
                  mode === 'signup'
                    ? 'bg-white text-[#0B2B48] shadow-xs'
                    : 'text-[#756E62] hover:text-[#0B2B48]'
                }`}
              >
                Register
              </button>
            </div>
          )}

          {!isConfigured && (
            <div className="mt-5 rounded-xl border border-[#DFD9CF] bg-[#F3F1ED] p-4 space-y-3">
              <div>
                <div className="font-display font-bold text-sm text-[#0B2B48] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-[#D92014] shrink-0" />
                  Client Review Demo Logins
                </div>
                <p className="text-[11px] text-[#756E62] mt-1 leading-relaxed">
                  Select a role to enter instantly with no password required (preview only; disabled
                  once Supabase is configured).
                </p>
              </div>

              <div className="space-y-1.5">
                {DEMO_LOGIN_LIST.map(({ role, icon: RoleIcon, accent }) => {
                  const account = DEMO_ROLE_ACCOUNTS[role];
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => handleEnterPreview(role)}
                      className="group w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white border border-slate-200/90 hover:border-[#0B2B48]/40 hover:shadow-xs transition-all duration-150 active:scale-[0.99] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 ${accent}`}
                          aria-hidden="true"
                        >
                          <RoleIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-display text-xs font-extrabold text-[#0B2B48]">
                              {role}
                            </span>
                            <span className="text-[11px] text-[#938B7D] truncate">
                              {account.fullName}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#756E62] truncate">
                            {account.email} · {account.summary}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#D92014] group-hover:translate-x-0.5 shrink-0 transition-all" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {(authError || formError) && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-red-200 bg-[#FEF2F1] px-3.5 py-2.5 text-xs text-[#B8180E] flex items-start gap-2 animate-scale-in"
            >
              <AlertCircle className="w-4 h-4 text-[#D92014] shrink-0 mt-0.5" />
              <span>{formError || authError}</span>
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2 animate-scale-in"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'signup' && (
              <div className="animate-enter-fade">
                <label htmlFor="full-name" className="block text-xs font-semibold text-[#0B2B48] mb-1.5">
                  Full name
                </label>
                <input
                  id="full-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-[#0B2B48] placeholder:text-slate-400 focus:border-[#0B2B48] focus:outline-none focus:ring-2 focus:ring-[#D92014]/20 transition-colors"
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-xs font-semibold text-[#0B2B48] mb-1.5">
                Work email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-[#0B2B48] placeholder:text-slate-400 focus:border-[#0B2B48] focus:outline-none focus:ring-2 focus:ring-[#D92014]/20 transition-colors"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="password" className="block text-xs font-semibold text-[#0B2B48]">
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setSuccessMessage(null);
                        setMode('reset');
                      }}
                      className="text-xs font-semibold text-[#D92014] hover:text-[#B8180E] transition-colors"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="password"
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-[#0B2B48] placeholder:text-slate-400 focus:border-[#0B2B48] focus:outline-none focus:ring-2 focus:ring-[#D92014]/20 transition-colors"
                />
              </div>
            )}

            <Button
              type="submit"
              variant="navy"
              className="w-full mt-2 py-2.5"
              disabled={submitting || !isConfigured}
            >
              {submitting
                ? 'Please wait...'
                : mode === 'signin'
                  ? 'Sign In'
                  : mode === 'signup'
                    ? 'Create Account'
                    : 'Send Reset Link'}
            </Button>
          </form>

          {mode === 'reset' && (
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setSuccessMessage(null);
                  setMode('signin');
                }}
                className="text-xs font-semibold text-[#0B2B48] hover:text-[#D92014] transition-colors"
              >
                ← Back to sign in
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
