import { useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { formatDate } from '../../utils/formatters.js';

export function NotificationsPage() {
  const navigate = useNavigate();
  const { state, markNotificationRead, markAllNotificationsRead } = useERP();

  return (
    <div>
      <PageHeader
        title="Notifications Center"
        subtitle="Operational alerts for overdue invoices, upcoming travel departures, and GST compliance"
        actions={
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            <Check className="w-3.5 h-3.5" /> Mark All Read
          </button>
        }
      />

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
        {state.notifications.map((n) => (
          <div key={n.id} className={`p-4 flex items-center justify-between gap-4 ${!n.read ? 'bg-teal-50/30' : ''}`}>
            <div>
              <div className="text-sm font-medium text-slate-900">{n.title}</div>
              <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
              <div className="text-[11px] text-slate-400 mt-1 font-mono-num">{formatDate(n.date)}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {n.link && (
                <button type="button" onClick={() => { markNotificationRead(n.id); navigate(n.link); }} className="px-3 py-1.5 text-xs font-medium bg-teal-600 text-white rounded-md">
                  Open
                </button>
              )}
              {!n.read && (
                <button type="button" onClick={() => markNotificationRead(n.id)} className="px-3 py-1.5 text-xs border border-slate-300 rounded-md">
                  Mark Read
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AuditLogsPage() {
  const { state } = useERP();
  const columns = [
    { key: 'timestamp', header: 'Timestamp', sortable: true, render: (r) => <span className="font-mono-num text-[11px]">{r.timestamp}</span> },
    { key: 'user', header: 'User', sortable: true, render: (r) => <span className="font-medium">{r.user}</span> },
    { key: 'module', header: 'Module', sortable: true },
    { key: 'action', header: 'Action' },
    { key: 'details', header: 'Details', render: (r) => <span className="text-slate-500">{r.details || '-'}</span> },
  ];

  return (
    <div>
      <PageHeader title="System Audit Logs" subtitle="Immutable activity trail of financial postings, edits, and configuration updates" />
      <DataTable data={state.auditLogs} columns={columns} searchPlaceholder="Search user, module, action..." searchKeys={['user', 'module', 'action', 'details']} defaultPageSize={25} />
    </div>
  );
}
