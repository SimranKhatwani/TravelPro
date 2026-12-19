import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Building2,
  CheckCircle2,
  CreditCard,
  Globe,
  Layers,
  PauseCircle,
  RefreshCw,
} from 'lucide-react';
import { platformApi } from '../../services/apiClient.js';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate } from '../../utils/formatters.js';

/** Summary KPI card for platform-wide tenant, subscription, plan, and provider counts. */
function StatCard({ title, value, subtitle, icon: Icon }) {
  return (
    <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="text-[13px] font-medium text-slate-500">{title}</span>
          <div className="text-2xl sm:text-[28px] font-bold font-mono-num text-slate-900 mt-2 leading-none">{value}</div>
        </div>
        {Icon && (
          <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-600 shrink-0">
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
      {subtitle && <div className="text-[13px] text-slate-500 mt-3 pt-3 border-t border-slate-100 break-words">{subtitle}</div>}
    </div>
  );
}

/**
 * Platform Super Admin (`/sd`) overview dashboard.
 * Fetches SaaS governance telemetry, monthly tenant growth, recent onboardings,
 * and cross-tenant audit activity from `platformApi.get('/dashboard')`.
 */
export default function SuperAdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Load aggregated platform telemetry via `platformApi`
  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await platformApi.get('/dashboard');
      setData(res?.data || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading) return <LoadingState label="Loading platform governance telemetry..." />;
  if (error) return <ErrorState message={error} onRetry={loadDashboard} />;

  const tenants = data?.tenants || {};
  const subs = data?.subscriptions || {};
  const plans = data?.plans || {};
  const providers = data?.providers || {};
  const growth = data?.tenant_growth || [];
  const recentTenants = data?.recent_tenants || [];
  const recentActivity = data?.recent_activity || [];
  const maxGrowth = Math.max(1, ...growth.map((g) => g.registrations || 0));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Super Admin Dashboard"
        subtitle="Real-time SaaS tenant overview, subscription lifecycle, plan adoption, and governance audit activity"
        actions={
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 shadow-xs cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-slate-500" /> Refresh Telemetry
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Tenants"
          value={tenants.total ?? 0}
          subtitle={`${tenants.active ?? 0} active · ${tenants.inactive ?? 0} inactive/suspended`}
          icon={Building2}
        />
        <StatCard
          title="Active Subscriptions"
          value={subs.active ?? 0}
          subtitle={`${subs.total ?? 0} total · ${subs.pending ?? 0} pending · ${subs.expired ?? 0} expired`}
          icon={CreditCard}
        />
        <StatCard
          title="SaaS Plans"
          value={plans.active ?? 0}
          subtitle={`${plans.total ?? 0} configured catalog plans`}
          icon={Layers}
        />
        <StatCard
          title="Global Providers"
          value={providers.active ?? 0}
          subtitle={`${providers.total ?? 0} total booking adapters`}
          icon={Globe}
        />
      </div>

      {/* Status Breakdown Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <div className="text-[13px] font-medium text-slate-500">Active Tenants</div>
            <div className="text-2xl font-bold font-mono-num text-emerald-700 mt-1">{tenants.active ?? 0}</div>
          </div>
          <CheckCircle2 className="w-7 h-7 text-emerald-500" />
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <div className="text-[13px] font-medium text-slate-500">Inactive / Suspended Tenants</div>
            <div className="text-2xl font-bold font-mono-num text-amber-700 mt-1">{tenants.inactive ?? 0}</div>
          </div>
          <PauseCircle className="w-7 h-7 text-amber-500" />
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <div className="text-[13px] font-medium text-slate-500">Expired Subscriptions</div>
            <div className="text-2xl font-bold font-mono-num text-rose-700 mt-1">{subs.expired ?? 0}</div>
          </div>
          <Activity className="w-7 h-7 text-rose-500" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly Tenant Growth */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <h2 className="text-base font-bold text-slate-900 mb-4">Monthly Tenant Growth</h2>
          {growth.length === 0 ? (
            <div className="text-sm text-slate-500 py-8 text-center">No tenant registration history recorded yet.</div>
          ) : (
            <div className="space-y-3">
              {growth.map((item) => (
                <div key={item.month} className="space-y-1.5">
                  <div className="flex justify-between text-[13px]">
                    <span className="font-mono-num font-medium text-slate-600">{item.month}</span>
                    <span className="font-mono-num font-bold text-slate-900">
                      {item.registrations} onboarded
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-600 rounded-full"
                      style={{ width: `${Math.round(((item.registrations || 0) / maxGrowth) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Tenant Registrations */}
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Recent Tenant Registrations</h2>
            <Link to="/sd/tenants" className="text-[13px] font-semibold text-teal-700 hover:underline">
              View All
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {recentTenants.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No tenants onboarded yet.</div>
            ) : (
              recentTenants.map((t) => (
                <div key={t.tenant_id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/sd/tenants/${t.tenant_id}`}
                      className="text-sm font-semibold text-slate-900 hover:text-teal-700 truncate block"
                    >
                      {t.tenant_name}{' '}
                      <span className="font-mono-num text-slate-500">({t.tenant_code})</span>
                    </Link>
                    <div className="text-[13px] text-slate-500 truncate mt-0.5">
                      {t.owner_name} · {t.email}
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <StatusLabel status={t.status} />
                    <div className="text-xs text-slate-400 font-mono-num">{formatDate(t.createdAt)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Platform Activity */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">Recent Platform Activity</h2>
          <Link to="/sd/audit-logs" className="text-[13px] font-semibold text-teal-700 hover:underline">
            Full Audit Log
          </Link>
        </div>
        <div className="md:hidden divide-y divide-slate-100">
          {recentActivity.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500">
              No activity entries recorded yet.
            </div>
          ) : (
            recentActivity.map((log) => (
              <div key={log.audit_log_id} className="p-4 space-y-2 text-[13px]">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-mono-num font-semibold text-slate-900 break-words min-w-0">
                    {log.action}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase shrink-0 ${
                      log.scope === 'platform'
                        ? 'bg-teal-50 text-teal-800 border border-teal-200'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {log.scope || 'tenant'}
                  </span>
                </div>
                <div className="text-slate-600 break-words">{log.summary || '-'}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
                  <span className="break-all">{log.actor_email || log.user_id?.email || '-'}</span>
                  <span className="font-mono-num">{formatDate(log.createdAt)}</span>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/90 text-slate-500 uppercase text-xs font-semibold">
              <tr>
                <th className="px-5 py-3.5">Timestamp</th>
                <th className="px-5 py-3.5">Scope</th>
                <th className="px-5 py-3.5">Actor</th>
                <th className="px-5 py-3.5">Action</th>
                <th className="px-5 py-3.5">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentActivity.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    No activity entries recorded yet.
                  </td>
                </tr>
              ) : (
                recentActivity.map((log) => (
                  <tr key={log.audit_log_id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono-num whitespace-nowrap">{formatDate(log.createdAt)}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase ${
                          log.scope === 'platform'
                            ? 'bg-teal-50 text-teal-800 border border-teal-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {log.scope || 'tenant'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700">
                      {log.actor_email || log.user_id?.email || '-'}
                    </td>
                    <td className="px-5 py-3.5 font-mono-num font-medium">{log.action}</td>
                    <td className="px-5 py-3.5 text-slate-600">{log.summary || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
