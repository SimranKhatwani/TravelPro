import { useState } from 'react';
import { Compass, Shield, Building2, AlertCircle } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';

export default function Login() {
  const { loginTenant, loginPlatformAdmin } = useERP();
  const [mode, setMode] = useState('tenant'); // 'tenant' | 'platform'
  const [tenantCode, setTenantCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'tenant') {
        await loginTenant({
          tenant_code: tenantCode.trim().toUpperCase(),
          email: email.trim(),
          password,
        });
      } else {
        await loginPlatformAdmin({
          email: email.trim(),
          password,
        });
      }
    } catch (err) {
      setError(err?.message || 'Authentication failed. Check your credentials and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDevDemo = (preset) => {
    if (preset === 'tenant_admin') {
      setMode('tenant');
      setTenantCode('WANDERNEST');
      setEmail('admin@wandernest.in');
      setPassword('Password@123');
    } else if (preset === 'accountant') {
      setMode('tenant');
      setTenantCode('WANDERNEST');
      setEmail('accountant@wandernest.in');
      setPassword('Password@123');
    } else if (preset === 'platform') {
      setMode('platform');
      setEmail('superadmin@travelpro.platform');
      setPassword('PlatformAdmin@123');
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-10 px-4">
      <div className="max-w-md w-full mx-auto bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="bg-[#0B192C] px-6 py-5 text-white flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-teal-600 flex items-center justify-center shrink-0">
            <Compass className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">TravelPro SaaS ERP</h1>
            <p className="text-xs text-slate-300">
              Multi-Tenant Travel Operations &amp; Double-Entry Accounting
            </p>
          </div>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode('tenant');
              setError('');
            }}
            className={`py-3 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
              mode === 'tenant'
                ? 'border-teal-600 text-teal-700 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Tenant Workspace
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('platform');
              setError('');
            }}
            className={`py-3 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
              mode === 'platform'
                ? 'border-teal-600 text-teal-700 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Platform Super Admin
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'tenant' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tenant Code *
              </label>
              <input
                type="text"
                required
                value={tenantCode}
                onChange={(e) => setTenantCode(e.target.value.toUpperCase())}
                placeholder="e.g. WANDERNEST"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num uppercase focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Email Address *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={mode === 'tenant' ? 'admin@wandernest.in' : 'superadmin@travelpro.platform'}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Password *
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 text-sm font-semibold bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white rounded-md transition-colors"
          >
            {submitting
              ? 'Signing in...'
              : mode === 'tenant'
              ? 'Sign In to Workspace'
              : 'Sign In as Platform Super Admin'}
          </button>

          {import.meta.env.DEV && (
            <div className="pt-3 border-t border-slate-100">
              <div className="text-[11px] font-medium text-slate-400 mb-2">
                Development Quick-Fill (Seeded Backend Accounts)
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => fillDevDemo('tenant_admin')}
                  className="px-2.5 py-1 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                >
                  WANDERNEST Admin
                </button>
                <button
                  type="button"
                  onClick={() => fillDevDemo('accountant')}
                  className="px-2.5 py-1 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                >
                  WANDERNEST Accountant
                </button>
                <button
                  type="button"
                  onClick={() => fillDevDemo('platform')}
                  className="px-2.5 py-1 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                >
                  Platform Super Admin
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
