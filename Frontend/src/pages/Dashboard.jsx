import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Plus, RefreshCw } from 'lucide-react';
import { api } from '../services/apiClient.js';
import { useERP } from '../context/ERPContext.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import StatusLabel from '../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../components/ui/StateBanner.jsx';
import { formatDate, formatINR, formatINRCompact } from '../utils/formatters.js';

const COLORS = ['#0d9488', '#0284c7', '#2563eb', '#d97706', '#dc2626'];

export default function Dashboard() {
  const navigate = useNavigate();
  const { activeBranchId, activeFinancialYear, scopeQuery, hasPermission, isPlatformAdmin } = useERP();

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  const loadDashboard = async () => {
    if (isPlatformAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.get(
        '/dashboard',
        scopeQuery({
          ...(startDate ? { start_date: startDate } : {}),
          ...(endDate ? { end_date: endDate } : {}),
        })
      );
      setData(res?.data || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [activeBranchId, activeFinancialYear, startDate, endDate, isPlatformAdmin]);

  if (isPlatformAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-700 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Platform Super Admin Workspace</h2>
        <p className="text-xs text-slate-600">
          Use the left navigation to manage global SaaS Plans, Tenant Subscriptions, and Booking Provider catalogs.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigate('/admin/subscriptions')}
            className="px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md"
          >
            Subscriptions &amp; Plans
          </button>
          <button
            type="button"
            onClick={() => navigate('/providers')}
            className="px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-md"
          >
            Booking Providers
          </button>
        </div>
      </div>
    );
  }

  const fin = data?.financials || {};
  const opsData = data
    ? [
        { name: 'Total Enquiries', count: data.enquiries?.total || 0 },
        { name: 'Pending Enq.', count: data.enquiries?.pending || 0 },
        { name: 'Quotations', count: data.quotations?.total || 0 },
        { name: 'Confirmed Bkg.', count: data.bookings?.confirmed || 0 },
        { name: 'Cancelled Bkg.', count: data.bookings?.cancelled || 0 },
      ]
    : [];

  const financialBarData = data
    ? [
        { metric: 'Sales', amount: fin.total_sales || 0 },
        { metric: 'Purchases', amount: fin.total_purchases || 0 },
        { metric: 'Revenue', amount: fin.revenue || 0 },
        { metric: 'Expenses', amount: fin.expenses || 0 },
        { metric: 'Receivables', amount: fin.receivables || 0 },
        { metric: 'Payables', amount: fin.payables || 0 },
      ]
    : [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Executive Dashboard"
        subtitle={`Live tenant operational & double-entry accounting KPIs (FY ${activeFinancialYear})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              title="From date"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              title="To date"
            />
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            {hasPermission('travel_operations.create') && (
              <button
                type="button"
                onClick={() => navigate('/bookings?new=1')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
              >
                <Plus className="w-3.5 h-3.5" /> New Booking
              </button>
            )}
          </div>
        }
      />

      <ErrorState message={error} onRetry={loadDashboard} />

      {loading ? (
        <LoadingState label="Loading aggregated metrics from MongoDB..." />
      ) : (
        data && (
          <>
            {/* Top KPI Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-xs text-slate-500">Enquiries &amp; Quotations</div>
                <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                  {data.enquiries?.total || 0} / {data.quotations?.total || 0}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {data.enquiries?.pending || 0} pending enquiries · {data.quotations?.approved || 0} approved
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-xs text-slate-500">Bookings Summary</div>
                <div className="text-xl font-bold font-mono-num text-teal-700 mt-1">
                  {data.bookings?.confirmed || 0} Confirmed
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {data.bookings?.upcoming || 0} upcoming · {data.bookings?.cancelled || 0} cancelled
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-xs text-slate-500">Sales &amp; Receivables</div>
                <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                  {formatINRCompact(fin.total_sales || 0)}
                </div>
                <div className="text-[11px] text-amber-700 mt-1">
                  Receivables: {formatINR(fin.receivables || 0)}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <div className="text-xs text-slate-500">Net Accounting Profit</div>
                <div
                  className={`text-xl font-bold font-mono-num mt-1 ${
                    (fin.profit || 0) >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatINR(fin.profit || 0)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Payables: {formatINR(fin.payables || 0)}
                </div>
              </div>
            </div>

            {/* Secondary Metrics */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 text-xs">
              <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                <div className="text-slate-500">Total Purchases</div>
                <div className="text-sm font-semibold font-mono-num mt-0.5">{formatINR(fin.total_purchases || 0)}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                <div className="text-slate-500">Customer Receipts</div>
                <div className="text-sm font-semibold font-mono-num text-emerald-700 mt-0.5">
                  {formatINR(fin.receipts || 0)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                <div className="text-slate-500">Vendor Payments</div>
                <div className="text-sm font-semibold font-mono-num mt-0.5">
                  {formatINR(fin.vendor_payments || 0)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                <div className="text-slate-500">Overdue Invoices / Pending Bills</div>
                <div className="text-sm font-semibold font-mono-num text-red-700 mt-0.5">
                  {data.pending_activities?.overdue_invoices || 0} / {data.pending_activities?.pending_bills || 0}
                </div>
              </div>
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">Financial Position Overview (INR)</h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={financialBarData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => formatINR(v)} />
                      <Bar dataKey="amount" fill="#0d9488" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">Travel Pipeline Volume</h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={opsData} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={85} label>
                        {opsData.map((_, idx) => (
                          <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Recent Bookings & Transactions */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">Recent Bookings</span>
                  <button
                    type="button"
                    onClick={() => navigate('/bookings')}
                    className="text-xs text-teal-700 hover:underline"
                  >
                    View all
                  </button>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {(data.recent_bookings || []).length === 0 ? (
                    <div className="p-6 text-center text-slate-500">No bookings recorded yet.</div>
                  ) : (
                    data.recent_bookings.map((b) => (
                      <div key={b.booking_id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono-num font-semibold text-slate-900">{b.booking_number}</div>
                          <div className="text-[11px] text-slate-500">
                            {b.party_id?.party_name || '-'} · {formatDate(b.booking_date)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono-num font-semibold">{formatINR(b.total_amount)}</div>
                          <StatusLabel status={b.booking_status} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">Recent Posted Financial Transactions</span>
                  <button
                    type="button"
                    onClick={() => navigate('/receipts')}
                    className="text-xs text-teal-700 hover:underline"
                  >
                    View ledger
                  </button>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {(data.recent_transactions || []).length === 0 ? (
                    <div className="p-6 text-center text-slate-500">No posted financial transactions yet.</div>
                  ) : (
                    data.recent_transactions.map((t) => (
                      <div key={t.transaction_id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono-num font-semibold text-slate-900">
                            {t.transaction_number} ({t.transaction_type})
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {t.party_id?.party_name || t.description || '-'} · {formatDate(t.transaction_date)}
                          </div>
                        </div>
                        <div className="font-mono-num font-semibold text-slate-900">
                          {formatINR(t.total_amount ?? t.amount)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}
