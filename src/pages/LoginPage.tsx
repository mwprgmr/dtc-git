import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, Eye, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/Button';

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

  const handleEnterPreview = () => {
    enterLayoutPreview('Admin');
    navigate(redirectPath, { replace: true });
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      {/* Left enterprise brand panel */}
      <div className="hidden lg:flex flex-col justify-between bg-[#0B192C] text-white p-12">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600 text-white font-semibold text-sm flex items-center justify-center">
              DTC
            </div>
            <div>
              <div className="text-base font-semibold tracking-tight">
                DTC Calibration Management System
              </div>
              <div className="text-xs text-slate-400">
                Dorar Tammam Contracting EST · Riyadh, Saudi Arabia
              </div>
            </div>
          </div>

          <div className="mt-16 max-w-md">
            <h1 className="text-3xl font-semibold tracking-tight leading-tight text-balance">
              Centralized calibration operations and quality oversight.
            </h1>
            <p className="mt-4 text-sm text-slate-300 leading-relaxed">
              Manage instruments, work orders, reference standards, QA approvals, and customer
              certificate records through a role-protected enterprise portal backed by Supabase
              PostgreSQL.
            </p>
          </div>
        </div>

        <div className="space-y-4 border-t border-white/10 pt-8 text-xs text-slate-300">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-medium text-white">Row-Level Security &amp; Role Access</div>
              <p className="text-slate-400 mt-0.5 leading-relaxed">
                Dedicated access scopes for Admin, Manager, Technician, QA, and Customer accounts
                enforced in PostgreSQL.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Lock className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-medium text-white">Server-Verified Authentication</div>
              <p className="text-slate-400 mt-0.5 leading-relaxed">
                Protected routes and API endpoints verify active Supabase Auth sessions before
                returning operational data.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right authentication panel */}
      <div className="flex flex-col justify-center items-center px-6 py-12 sm:px-10 bg-slate-50 lg:bg-white">
        <div className="w-full max-w-md">
          {/* Mobile brand mark */}
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="w-9 h-9 rounded-lg bg-[#0B192C] text-white font-semibold text-xs flex items-center justify-center">
              DTC
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                DTC Calibration Management System
              </div>
              <div className="text-xs text-slate-500">Dorar Tammam Contracting EST</div>
            </div>
          </div>

          <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
            {mode === 'signin'
              ? 'Sign in to your account'
              : mode === 'signup'
                ? 'Request portal access'
                : 'Reset your password'}
          </h2>
          <p className="text-sm text-slate-600 mt-1.5">
            {mode === 'signin'
              ? 'Enter your credentials to access the calibration workspace.'
              : mode === 'signup'
                ? 'New self-registered accounts default to the Customer role until assigned by an Admin.'
                : 'Enter your registered email address to receive reset instructions.'}
          </p>

          {!isConfigured && (
            <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
              <div className="font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                Supabase Credentials Not Configured
              </div>
              <p className="text-amber-800 leading-relaxed">
                Set <code className="font-mono text-[11px]">VITE_SUPABASE_URL</code> and{' '}
                <code className="font-mono text-[11px]">VITE_SUPABASE_ANON_KEY</code> to enable
                authentication and live database access. You can inspect the empty application shell
                and role-based navigation below.
              </p>
              <div className="pt-1">
                <Button variant="secondary" size="sm" onClick={handleEnterPreview}>
                  <Eye className="w-3.5 h-3.5" />
                  Inspect Application Shell
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}

          {(authError || formError) && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{formError || authError}</span>
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'signup' && (
              <div>
                <label htmlFor="full-name" className="block text-xs font-medium text-slate-700 mb-1.5">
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
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-xs font-medium text-slate-700 mb-1.5">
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
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="password" className="block text-xs font-medium text-slate-700">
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
                      className="text-xs font-medium text-blue-700 hover:text-blue-800"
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
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            )}

            <Button
              type="submit"
              className="w-full mt-2"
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

          <div className="mt-6 text-center text-xs text-slate-600">
            {mode === 'signin' ? (
              <>
                Need an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setSuccessMessage(null);
                    setMode('signup');
                  }}
                  className="font-medium text-blue-700 hover:text-blue-800"
                >
                  Register here
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setSuccessMessage(null);
                  setMode('signin');
                }}
                className="font-medium text-blue-700 hover:text-blue-800"
              >
                Back to sign in
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
