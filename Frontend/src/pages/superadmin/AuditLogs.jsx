import { useEffect, useState } from 'react';
import { History, RefreshCw, Search } from 'lucide-react';
import { platformApi } from '../../services/apiClient.js';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate } from '../../utils/formatters.js';

/**
 * Platform Super Admin (`/sd`) page for inspecting cross-tenant and platform-scope audit logs.
 * Queries sanitized governance events and tenant filter options via `platformApi`.
 */
export default function AuditLogs() {
  const [logs, setLogs] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Query filters sent to `/audit-logs` (scope, tenant, action/entity, date window, and search)
  const [filters, setFilters] = useState({
    scope: 'ALL',
    tenant_id: 'ALL',
    action: '',
    entity_type: '',
    date_from: '',
    date_to: '',
    search: '',
  });

  // Fetch filtered audit logs and tenant code options via `platformApi`
  const loadLogs = async () => {
    setLoading(true);
    setError('');
    try {
      const [logRes, tenRes] = await Promise.all([
        platformApi.get('/audit-logs', {
          scope: filters.scope !== 'ALL' ? filters.scope : undefined,
          tenant_id: filters.tenant_id !== 'ALL' ? filters.tenant_id : undefined,
          action: filters.action.trim() || undefined,
          entity_type: filters.entity_type.trim() || undefined,
          date_from: filters.date_from || undefined,
          date_to: filters.date_to || undefined,
          search: filters.search.trim() || undefined,
          limit: 100,
        }),
        platformApi.get('/tenants', { limit: 200 }).catch(() => ({ data: [] })),
      ]);
      setLogs(Array.isArray(logRes?.data) ? logRes.data : []);
      setTenants(Array.isArray(tenRes?.data) ? tenRes.data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Auto-refresh logs when scope or tenant dropdown filters change
  useEffect(() => {
    loadLogs();
  }, [filters.scope, filters.tenant_id]);

  const handleFilterSubmit = (e) => {
    e.preventDefault();
    loadLogs();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Platform Audit Logs"
        subtitle="Sanitized platform governance and cross-tenant security audit trail (credentials redacted)"
        actions={
          <button
            type="button"
            onClick={loadLogs}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        }
      />

      <form onSubmit={handleFilterSubmit} className="bg-white p-3.5 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
        <div className="relative lg:col-span-2">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            placeholder="Search summary, actor, action..."
            className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-md"
          />
        </div>
        <select
          value={filters.scope}
          onChange={(e) => setFilters({ ...filters, scope: e.target.value })}
          className="px-2.5 py-1.5 border border-slate-300 rounded-md"
        >
          <option value="ALL">All Scopes</option>
          <option value="platform">Platform Only</option>
          <option value="tenant">Tenant Events</option>
        </select>
        <select
          value={filters.tenant_id}
          onChange={(e) => setFilters({ ...filters, tenant_id: e.target.value })}
          className="px-2.5 py-1.5 border border-slate-300 rounded-md"
        >
          <option value="ALL">All Tenants</option>
          {tenants.map((t) => (
            <option key={t.tenant_id} value={t.tenant_id}>
              {t.tenant_code}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={filters.date_from}
          onChange={(e) => setFilters({ ...filters, date_from: e.target.value })}
          className="px-2.5 py-1.5 border border-slate-300 rounded-md"
          title="From Date"
        />
        <div className="flex gap-1.5">
          <input
            type="date"
            value={filters.date_to}
            onChange={(e) => setFilters({ ...filters, date_to: e.target.value })}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
            title="To Date"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-teal-600 text-white text-xs font-semibold rounded-xl hover:bg-teal-700 shrink-0 cursor-pointer"
          >
            Filter
          </button>
        </div>
      </form>

      <ErrorState message={error} onRetry={loadLogs} />

      {loading ? (
        <LoadingState label="Loading platform audit logs..." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100">
            {logs.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-slate-500">
                <History className="w-5 h-5 mx-auto mb-1 text-slate-300" />
                No matching audit log events.
              </div>
            ) : (
              logs.map((log) => (
                <div key={log.audit_log_id} className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono-num font-semibold text-slate-900 break-words">{log.action}</div>
                      {log.entity_type && <div className="text-[11px] text-slate-500">{log.entity_type}</div>}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0 ${
                        log.scope === 'platform'
                          ? 'bg-teal-50 text-teal-800 border border-teal-200'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {log.scope || 'tenant'}
                    </span>
                  </div>
                  <div className="text-slate-600 break-words">{log.summary || '-'}</div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                    <span className="break-all">
                      {log.tenant_id?.tenant_code ? `${log.tenant_id.tenant_code} · ` : ''}
                      {log.actor_email || log.user_id?.email || '-'}
                    </span>
                    <span className="font-mono-num">{formatDate(log.createdAt)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Scope</th>
                  <th className="px-4 py-3">Tenant</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action / Entity</th>
                  <th className="px-4 py-3">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      <History className="w-5 h-5 mx-auto mb-1 text-slate-300" />
                      No matching audit log events.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.audit_log_id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono-num whitespace-nowrap">{formatDate(log.createdAt)}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            log.scope === 'platform'
                              ? 'bg-teal-50 text-teal-800 border border-teal-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {log.scope || 'tenant'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono-num">
                        {log.tenant_id?.tenant_code || '-'}
                      </td>
                      <td className="px-4 py-2.5">{log.actor_email || log.user_id?.email || '-'}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-mono-num font-medium text-slate-900">{log.action}</div>
                        {log.entity_type && (
                          <div className="text-[10px] text-slate-500">{log.entity_type}</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{log.summary || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
