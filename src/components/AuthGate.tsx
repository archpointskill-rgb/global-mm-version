import { useState } from 'react';
import { Clock, Lock, LogIn, LogOut, RefreshCw, ShieldCheck, UserPlus } from 'lucide-react';
import type { TeamMember } from '../types/ekasa';

interface AuthGateProps {
  loading: boolean;
  isAuthenticated: boolean;
  member: TeamMember | null;
  errorMessage: string | null;
  onSignIn: () => void;
  onRefreshAccess: () => Promise<void>;
  onSignOut: () => void;
}

export function AuthGate({
  loading,
  isAuthenticated,
  member,
  errorMessage,
  onSignIn,
  onRefreshAccess,
  onSignOut,
}: AuthGateProps) {
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [refreshing, setRefreshing] = useState(false);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-8 text-center">
          <div className="w-7 h-7 border-2 border-[#1E3A5F] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="mt-4 text-sm text-slate-600">
            Verifying EKASA Global credentials...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 items-stretch bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="lg:col-span-6 bg-[#14273E] text-white p-8 lg:p-10 flex flex-col justify-between gap-8">
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-emerald-300" />
                </div>
                <span className="font-semibold text-base tracking-tight text-white">
                  EKASA Global
                </span>
              </div>

              <div className="space-y-3">
                <h1 className="text-2xl lg:text-3xl font-semibold leading-tight tracking-tight text-white" style={{ textWrap: 'balance' }}>
                  Multi-Modal Personality &amp; Advisory Report Platform
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed max-w-md">
                  Connect your public Google Sheet directly, run six deterministic scoring engines, manage counsellor verification, and export print-ready A4 reports.
                </p>
              </div>
            </div>

            <div className="space-y-4 pt-6 border-t border-white/10">
              <div className="grid grid-cols-2 gap-x-6 gap-y-4 text-xs">
                <div>
                  <div className="font-semibold text-white">Public Sheet Sync</div>
                  <div className="text-slate-300 mt-0.5">Direct CSV link with auto-mapping</div>
                </div>
                <div>
                  <div className="font-semibold text-white">6 Scoring Engines</div>
                  <div className="text-slate-300 mt-0.5">Astrology, Face, Palm, Voice, Script</div>
                </div>
                <div>
                  <div className="font-semibold text-white">Team Governance</div>
                  <div className="text-slate-300 mt-0.5">Role-based access &amp; audit trail</div>
                </div>
                <div>
                  <div className="font-semibold text-white">A4 Advisory Reports</div>
                  <div className="text-slate-300 mt-0.5">Print-ready &amp; shareable client portal</div>
                </div>
              </div>
              <div className="text-xs text-slate-400">
                Arch Point Wellness Pvt. Ltd.
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 p-8 lg:p-10 flex flex-col justify-center space-y-6">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-slate-900">
                {authMode === 'login' ? 'Sign in to workspace' : 'Create staff or client account'}
              </h2>
              <p className="text-sm text-slate-500">
                {authMode === 'login'
                  ? 'Continue with your verified Google account to access your assigned portal.'
                  : 'Register your Google account once. Roles and permissions are assigned inside Team Governance.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className={`flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  authMode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Log In</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('signup')}
                className={`flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  authMode === 'signup'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Sign Up</span>
              </button>
            </div>

            {errorMessage && (
              <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
                {errorMessage}
              </div>
            )}

            <button
              type="button"
              onClick={onSignIn}
              className="w-full flex items-center justify-center gap-3 px-4 py-2.5 text-sm font-medium text-[#1F1F1F] bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
            >
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"
                />
                <path
                  fill="#34A853"
                  d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
                />
                <path
                  fill="#FBBC05"
                  d="M3.964 10.707a5.41 5.41 0 0 1 0-3.414V4.961H.957a8.996 8.996 0 0 0 0 8.078l3.007-2.332z"
                />
                <path
                  fill="#EA4335"
                  d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.961L3.964 7.293C4.672 5.163 6.656 3.58 9 3.58z"
                />
              </svg>
              <span>
                {authMode === 'login' ? 'Continue with Google' : 'Sign Up with Google'}
              </span>
            </button>

            <div className="pt-4 border-t border-slate-200 text-xs text-slate-500 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                Verified Google identity enforced by Firestore security rules.
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (member && member.status !== 'active') {
    const handleRefresh = async () => {
      setRefreshing(true);
      try {
        await onRefreshAccess();
      } finally {
        setRefreshing(false);
      }
    };

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg p-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                {member.status === 'suspended'
                  ? 'Portal Access Suspended'
                  : 'Email Registered · Awaiting Portal Assignment'}
              </h1>
              <p className="text-xs text-slate-500 font-mono">
                {member.email}
              </p>
            </div>
          </div>

          <p className="mt-5 text-sm text-slate-600 leading-relaxed">
            {member.status === 'suspended'
              ? 'Your Arch Point Wellness account is currently suspended. Contact an Administrator inside the portal to restore access.'
              : 'Your verified email is registered. Once an Administrator assigns your email role inside Team & Permissions, click Refresh Access to enter.'}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {member.status !== 'suspended' && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleRefresh()}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? 'Checking...' : 'Refresh Access'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
