/**
 * @fileoverview Tenant Workspace Sign-In page for TravelPro SaaS ERP.
 * Authenticates agency users via tenant code, email, and password using ERPContext.
 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Compass,
  Eye,
  EyeOff,
  GitBranch,
  Lock,
  Mail,
  Plane,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';

/**
 * Tenant login screen featuring a platform overview panel and credential form.
 * Normalizes tenant code to uppercase before invoking `loginTenant`.
 */
export default function Login() {
  const navigate = useNavigate();
  const { loginTenant } = useERP();
  const [tenantCode, setTenantCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  /** Submits tenant credentials to ERPContext and redirects to dashboard on success. */
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await loginTenant({
        tenant_code: tenantCode.trim().toUpperCase(),
        email: email.trim(),
        password,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err?.message || 'Authentication failed. Check your credentials and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden w-full bg-slate-50 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Showcase Panel */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden bg-gradient-to-br from-[#071324] via-[#0B192C] to-[#0F293A] text-white p-8 xl:p-11 flex-col justify-between">
        <div
          className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-teal-500/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-20 w-80 h-80 rounded-full bg-sky-500/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center shadow-inner">
            <Compass className="w-5 h-5 text-teal-300" />
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight text-white">TravelPro</div>
            <div className="text-[13px] font-medium uppercase tracking-widest text-teal-300/90">
              Agency SaaS ERP
            </div>
          </div>
        </div>

        <div className="relative z-10 max-w-xl space-y-5 my-auto">
          <div className="space-y-3">
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold tracking-wide bg-teal-500/15 text-teal-200 border border-teal-400/25">
              Travel Operations &amp; Finance Platform
            </span>
            <h1 className="text-2xl xl:text-3xl font-bold tracking-tight leading-tight text-white">
              Run multi-branch travel operations and double-entry accounting in one place.
            </h1>
            <p className="text-sm xl:text-base text-slate-300 leading-relaxed">
              Manage enquiries, quotations, bookings, GST/TCS invoicing, receipts, and statutory ledgers with branch &amp; role access control.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-white/5 border border-white/10 backdrop-blur-sm">
              <div className="w-8 h-8 rounded-lg bg-teal-500/20 flex items-center justify-center shrink-0">
                <Plane className="w-4 h-4 text-teal-300" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">End-to-End Travel Desk</div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Enquiries, quotations, supplier bookings, passengers, and travel documents.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-white/5 border border-white/10 backdrop-blur-sm">
              <div className="w-8 h-8 rounded-lg bg-teal-500/20 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4 text-teal-300" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Automated Double-Entry Ledger</div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Invoices, payment receipts, GST/TCS schedules, P&amp;L, and Balance Sheet.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-white/5 border border-white/10 backdrop-blur-sm">
              <div className="w-8 h-8 rounded-lg bg-teal-500/20 flex items-center justify-center shrink-0">
                <GitBranch className="w-4 h-4 text-teal-300" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Tenant &amp; Branch Isolation</div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Role-based permissions and branch-scoped visibility enforced across APIs.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 border-t border-white/10 pt-3.5">
          <span>TravelPro Multi-Tenant ERP</span>
          <span className="font-mono-num text-teal-300/80">Enterprise RBAC · Protected</span>
        </div>
      </div>

      {/* Right Sign-In Form Panel */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-8 lg:p-10 bg-white overflow-y-auto">
        <div className="w-full max-w-md space-y-5">
          <div>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-teal-700 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to TravelPro Overview
            </Link>
          </div>
          {/* Mobile Brand Header */}
          <div className="flex lg:hidden items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0B192C] flex items-center justify-center text-teal-400">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <div className="text-lg font-bold text-slate-900">TravelPro SaaS ERP</div>
              <div className="text-xs text-slate-500">Agency Tenant Workspace</div>
            </div>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Sign in to workspace
            </h2>
            <p className="text-sm sm:text-base text-slate-500">
              Enter your agency code and account credentials to continue.
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Tenant Code <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={tenantCode}
                  onChange={(e) => setTenantCode(e.target.value.toUpperCase())}
                  placeholder="e.g. WANDERNEST"
                  className="w-full pl-10 pr-4 py-2.5 text-base bg-slate-50/70 border border-slate-300 rounded-lg font-mono-num uppercase text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Email Address <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@agency.com"
                  className="w-full pl-10 pr-4 py-2.5 text-base bg-slate-50/70 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Password <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-11 py-2.5 text-base bg-slate-50/70 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 mt-1 text-base font-semibold bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white rounded-lg shadow-sm shadow-teal-600/20 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{submitting ? 'Signing in...' : 'Sign In to Workspace'}</span>
              {!submitting && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <div className="pt-4 mt-2 border-t border-slate-100 text-center text-sm font-medium text-slate-600">
            Designed &amp; Developed by <span className="text-rose-500">♥</span>{' '}
            <a
              href="https://www.requingroup.com"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#0B192C] underline underline-offset-4 hover:text-teal-700"
            >
              Requin Solutions Pvt. Ltd.
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
