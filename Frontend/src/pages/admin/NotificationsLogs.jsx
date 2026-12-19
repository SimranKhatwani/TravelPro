import { useEffect, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate } from '../../utils/formatters.js';

/**
 * Tenant Admin portal page for viewing in-app, email, and SMS notifications.
 * Consumes tenant notification state and read-acknowledgement actions from `useERP`.
 */
export function NotificationsPage() {
  const { notifications, unreadCount, refreshNotifications, markNotificationRead, markAllNotificationsRead } = useERP();
  const [loading, setLoading] = useState(false);

  const handleRefresh = async () => {
    setLoading(true);
    await refreshNotifications();
    setLoading(false);
  };

  return (
    <div>
      <PageHeader
        title="Notifications Center"
        subtitle="Tenant in-app alerts, email, and SMS delivery logs backed by backend Notifications"
        actions={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            <button
              type="button"
              disabled={unreadCount === 0}
              onClick={markAllNotificationsRead}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Check className="w-3.5 h-3.5" /> Mark All Read
            </button>
          </div>
        }
      />

      {loading ? (
        <LoadingState label="Refreshing notifications..." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No notifications recorded for this tenant.</div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.notification_id}
                className={`p-4 flex items-center justify-between gap-4 ${!n.is_read ? 'bg-teal-50/30' : ''}`}
              >
                <div>
                  <div className="text-sm font-medium text-slate-900 flex items-center gap-2">
                    {n.title}
                    <span className="text-[10px] uppercase px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded">
                      {n.channel || 'in_app'}
                    </span>
                    {n.delivery_status && <StatusLabel status={n.delivery_status} />}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                  <div className="text-[11px] text-slate-400 mt-1 font-mono-num">
                    {formatDate(n.createdAt)} · {n.module}
                  </div>
                </div>
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => markNotificationRead(n.notification_id)}
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded-md shrink-0 hover:bg-slate-50"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Tenant Admin portal page for inspecting paginated tenant audit logs.
 * Fetches sanitized financial, RBAC, and operational events via tenant-scoped `api`.
 */
export function AuditLogsPage() {
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Load server-paginated audit logs for the current tenant workspace
  const loadLogs = async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/audit-logs', { page: targetPage, limit: 20 });
      setRows(Array.isArray(res?.data) ? res.data : []);
      setPagination(res?.pagination || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs(1);
  }, []);

  const columns = [
    { key: 'createdAt', header: 'Timestamp', render: (r) => <span className="font-mono-num text-[11px]">{formatDate(r.createdAt)}</span> },
    { key: 'user', header: 'User', render: (r) => r.user_id?.full_name || r.user_id?.email || '-' },
    { key: 'module', header: 'Module' },
    { key: 'action', header: 'Action', render: (r) => <span className="font-medium text-slate-900">{r.action}</span> },
    { key: 'entity_type', header: 'Entity' },
    { key: 'summary', header: 'Details' },
  ];

  return (
    <div>
      <PageHeader
        title="Audit Logs"
        subtitle="Sanitized, tamper-evident trail of tenant financial, RBAC, and operational mutations"
      />
      <ErrorState message={error} onRetry={() => loadLogs(page)} />
      <DataTable
        data={rows}
        columns={columns}
        rowKey="audit_log_id"
        loading={loading}
        searchPlaceholder="Search action, module, summary..."
        searchKeys={['module', 'action', 'summary', 'entity_type']}
        serverPagination={
          pagination
            ? {
                ...pagination,
                onPageChange: (nextPage) => {
                  setPage(nextPage);
                  loadLogs(nextPage);
                },
              }
            : null
        }
      />
    </div>
  );
}
