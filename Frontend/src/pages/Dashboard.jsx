/**
 * @fileoverview Executive Dashboard page for the TravelPro ERP workspace.
 * Aggregates live tenant operational KPIs (enquiries, quotations, bookings) and
 * double-entry financial metrics (sales, purchases, profit, receivables, payables)
 * scoped to the active branch, financial year, and optional date range.
 */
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
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Compass,
  CreditCard,
  Plane,
  Plus,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { api } from '../services/apiClient.js';
import { useERP } from '../context/ERPContext.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import StatusLabel from '../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../components/ui/StateBanner.jsx';
import { formatDate, formatINR, formatINRCompact } from '../utils/formatters.js';

const PIPELINE_COLORS = ['#0d9488', '#0284c7', '#4f46e5', '#10b981', '#e11d48'];
const BAR_COLORS = ['#0d9488', '#64748b', '#0284c7', '#f59e0b', '#6366f1', '#e11d48'];

/**
 * Executive Dashboard component displaying KPI cards, cashflow summary tiles,
 * Recharts financial/pipeline visualizations, and recent activity feeds.
 */
export default function Dashboard() {
  const navigate = useNavigate();
  const { activeBranchId, activeFinancialYear, scopeQuery, hasPermission } = useERP();

  // Optional date-range filters and aggregated dashboard payload state
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  /** Fetches scoped operational and ledger KPIs from `/dashboard`. */
  const loadDashboard = async () => {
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

  // Reload metrics whenever active branch, financial year, or date bounds change
  useEffect(() => {
    loadDashboard();
  }, [activeBranchId, activeFinancialYear, startDate, endDate]);

  // Shape API response into Recharts datasets for financial bars and pipeline donut
  const fin = data?.financials || {};
  const opsData = data
    ? [
        { name: 'Total Enquiries', count: data.enquiries?.total || 0 },
        { name: 'Pending Enquiries', count: data.enquiries?.pending || 0 },
        { name: 'Quotations', count: data.quotations?.total || 0 },
        { name: 'Confirmed Bookings', count: data.bookings?.confirmed || 0 },
        { name: 'Cancelled Bookings', count: data.bookings?.cancelled || 0 },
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

  const hasFinancialData = financialBarData.some((d) => Number(d.amount) !== 0);
  const totalPipeline = opsData.reduce((sum, item) => sum + (item.count || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Dashboard"
        subtitle={`Live tenant operational & double-entry accounting KPIs · FY ${activeFinancialYear}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
            <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200/90 rounded-xl px-3 py-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] w-full sm:w-auto">
              <span className="text-xs font-medium text-slate-400">From</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="text-[13px] font-medium text-slate-700 bg-transparent focus:outline-none cursor-pointer min-w-0 flex-1 sm:flex-none"
                title="From date"
              />
              <span className="text-slate-300 px-1 hidden xs:inline">|</span>
              <span className="text-xs font-medium text-slate-400">To</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="text-[13px] font-medium text-slate-700 bg-transparent focus:outline-none cursor-pointer min-w-0 flex-1 sm:flex-none"
                title="To date"
              />
            </div>

            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold text-slate-700 bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 text-slate-500" /> Refresh
            </button>

            {hasPermission('travel_operations.create') && (
              <button
                type="button"
                onClick={() => navigate('/bookings?new=1')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" /> New Booking
              </button>
            )}
          </div>
        }
      />

      <ErrorState message={error} onRetry={loadDashboard} />

      {loading ? (
        <LoadingState label="Loading aggregated operational and accounting metrics..." />
      ) : (
        data && (
          <>
            {/* Primary KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-slate-300/90 transition-all">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-medium text-slate-500">Enquiries &amp; Quotations</div>
                    <div className="text-[28px] font-bold font-mono-num text-slate-900 mt-2 leading-none">
                      {data.enquiries?.total || 0}{' '}
                      <span className="text-slate-300 font-normal">/</span>{' '}
                      {data.quotations?.total || 0}
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-sky-600 shrink-0">
                    <Compass className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[13px] text-slate-600">
                  <span>{data.enquiries?.pending || 0} pending enquiries</span>
                  <span className="font-semibold text-sky-700">{data.quotations?.approved || 0} approved</span>
                </div>
              </div>

              <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-slate-300/90 transition-all">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-medium text-slate-500">Bookings Summary</div>
                    <div className="text-[28px] font-bold font-mono-num text-teal-700 mt-2 leading-none">
                      {data.bookings?.confirmed || 0}{' '}
                      <span className="text-base font-semibold text-teal-600">Confirmed</span>
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-600 shrink-0">
                    <Plane className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[13px] text-slate-600">
                  <span>{data.bookings?.upcoming || 0} upcoming trips</span>
                  <span className="font-medium text-slate-500">{data.bookings?.cancelled || 0} cancelled</span>
                </div>
              </div>

              <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-slate-300/90 transition-all">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-medium text-slate-500">Sales &amp; Receivables</div>
                    <div className="text-[28px] font-bold font-mono-num text-slate-900 mt-2 leading-none">
                      {formatINRCompact(fin.total_sales || 0)}
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0">
                    <Receipt className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[13px]">
                  <span className="text-slate-500">Open Receivables</span>
                  <span className="font-semibold font-mono-num text-amber-700">
                    {formatINR(fin.receivables || 0)}
                  </span>
                </div>
              </div>

              <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-slate-300/90 transition-all">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-medium text-slate-500">Net Accounting Profit</div>
                    <div
                      className={`text-[28px] font-bold font-mono-num mt-2 leading-none ${
                        (fin.profit || 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatINR(fin.profit || 0)}
                    </div>
                  </div>
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                      (fin.profit || 0) >= 0
                        ? 'bg-emerald-50 border-emerald-100 text-emerald-600'
                        : 'bg-rose-50 border-rose-100 text-rose-600'
                    }`}
                  >
                    <TrendingUp className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[13px]">
                  <span className="text-slate-500">Vendor Payables</span>
                  <span className="font-semibold font-mono-num text-slate-700">
                    {formatINR(fin.payables || 0)}
                  </span>
                </div>
              </div>
            </div>

            {/* Cashflow & Pending Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200/80 rounded-2xl px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium text-slate-500">Total Purchases</div>
                  <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                    {formatINR(fin.total_purchases || 0)}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                  <CreditCard className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-slate-200/80 rounded-2xl px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium text-slate-500">Customer Receipts</div>
                  <div className="text-xl font-bold font-mono-num text-emerald-700 mt-1">
                    {formatINR(fin.receipts || 0)}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
                  <ArrowDownLeft className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-slate-200/80 rounded-2xl px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium text-slate-500">Vendor Payments</div>
                  <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                    {formatINR(fin.vendor_payments || 0)}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
                  <ArrowUpRight className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-white border border-slate-200/80 rounded-2xl px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium text-slate-500">Overdue Invoices / Bills</div>
                  <div className="text-xl font-bold font-mono-num text-rose-700 mt-1">
                    {data.pending_activities?.overdue_invoices || 0}{' '}
                    <span className="text-slate-300 font-normal">/</span>{' '}
                    {data.pending_activities?.pending_bills || 0}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-rose-50 flex items-center justify-center text-rose-600 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <div className="xl:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col">
                <div className="flex flex-wrap items-start justify-between gap-2 mb-5">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Financial Position Overview</h3>
                    <p className="text-[13px] text-slate-500 mt-0.5">
                      Period comparison across billing, ledger revenue, expenses, and open balances
                    </p>
                  </div>
                  <span className="px-2.5 py-1 text-xs font-semibold bg-slate-100 text-slate-700 rounded-full">
                    INR (₹)
                  </span>
                </div>

                {hasFinancialData ? (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={financialBarData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                        <XAxis
                          dataKey="metric"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 12, fill: '#64748b', fontWeight: 500 }}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 12, fill: '#64748b' }}
                          tickFormatter={(v) => formatINRCompact(v)}
                          width={64}
                        />
                        <Tooltip
                          cursor={{ fill: '#f8fafc' }}
                          contentStyle={{
                            borderRadius: '12px',
                            border: '1px solid #e2e8f0',
                            boxShadow: '0 10px 25px -5px rgba(15,23,42,0.1)',
                            fontSize: '13px',
                          }}
                          formatter={(v) => [formatINR(v), 'Amount']}
                        />
                        <Bar dataKey="amount" radius={[8, 8, 0, 0]} maxBarSize={44}>
                          {financialBarData.map((_, idx) => (
                            <Cell key={idx} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="flex-1 min-h-[260px] rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 flex flex-col justify-between">
                    <div className="flex flex-col items-center text-center my-auto py-4">
                      <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 shadow-xs mb-3">
                        <BarChart3 className="w-5 h-5" />
                      </div>
                      <p className="text-sm font-semibold text-slate-800">
                        No posted financial movements in this period yet
                      </p>
                      <p className="text-[13px] text-slate-500 mt-1 max-w-md">
                        Issue a sales invoice, record a customer receipt, or post a vendor bill to see live financial bars here.
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        {hasPermission('sales_purchases.create') && (
                          <button
                            type="button"
                            onClick={() => navigate('/invoices?new=1')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-xl text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 text-teal-600" /> New Sales Invoice
                          </button>
                        )}
                        {hasPermission('financial_management.create') && (
                          <button
                            type="button"
                            onClick={() => navigate('/financial?tab=receipts&new=1')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-xl text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <Wallet className="w-3.5 h-3.5 text-teal-600" /> Record Receipt
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-4 border-t border-slate-200/80">
                      {financialBarData.map((item, idx) => (
                        <div key={item.metric} className="text-center">
                          <div className="text-[11px] font-medium text-slate-500 flex items-center justify-center gap-1">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: BAR_COLORS[idx % BAR_COLORS.length] }}
                            />
                            {item.metric}
                          </div>
                          <div className="text-xs font-bold font-mono-num text-slate-700 mt-0.5">
                            {formatINR(item.amount)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="xl:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col">
                <div className="mb-5">
                  <h3 className="text-base font-bold text-slate-900">Travel Pipeline Volume</h3>
                  <p className="text-[13px] text-slate-500 mt-0.5">
                    Stage distribution from customer enquiries to confirmed bookings
                  </p>
                </div>

                <div className="flex-1 flex flex-col sm:flex-row items-center gap-6">
                  <div className="relative w-48 h-48 shrink-0">
                    {totalPipeline > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={opsData}
                            dataKey="count"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={56}
                            outerRadius={84}
                            paddingAngle={3}
                            stroke="none"
                          >
                            {opsData.map((_, idx) => (
                              <Cell key={idx} fill={PIPELINE_COLORS[idx % PIPELINE_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              borderRadius: '12px',
                              border: '1px solid #e2e8f0',
                              fontSize: '13px',
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <div className="w-40 h-40 rounded-full border-[16px] border-slate-100 flex flex-col items-center justify-center text-center">
                          <span className="text-2xl font-bold font-mono-num text-slate-900">0</span>
                          <span className="text-xs font-medium text-slate-500">Total Records</span>
                        </div>
                      </div>
                    )}
                    {totalPipeline > 0 && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                        <span className="text-2xl font-bold font-mono-num text-slate-900">{totalPipeline}</span>
                        <span className="text-[11px] font-medium text-slate-500">Total Stages</span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 w-full space-y-2.5">
                    {opsData.map((stage, idx) => (
                      <div
                        key={stage.name}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50/80 border border-slate-100"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: PIPELINE_COLORS[idx % PIPELINE_COLORS.length] }}
                          />
                          <span className="text-[13px] font-medium text-slate-700 truncate">
                            {stage.name}
                          </span>
                        </div>
                        <span className="text-sm font-bold font-mono-num text-slate-900 pl-2">
                          {stage.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Recent Bookings & Transactions */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Recent Bookings</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Latest travel reservations in selected scope</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/bookings')}
                    className="inline-flex items-center gap-1 text-[13px] font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    View all <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {(data.recent_bookings || []).length === 0 ? (
                    <div className="px-6 py-10 text-center">
                      <Plane className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm font-semibold text-slate-700">No bookings recorded yet</p>
                      <p className="text-[13px] text-slate-500 mt-1">
                        Convert an approved quotation or create a direct booking to see it here.
                      </p>
                    </div>
                  ) : (
                    data.recent_bookings.map((b) => (
                      <div
                        key={b.booking_id}
                        className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold font-mono-num text-slate-900 truncate">
                            {b.booking_number}
                          </div>
                          <div className="text-[13px] text-slate-500 mt-0.5 truncate">
                            {b.party_id?.party_name || '-'} · {formatDate(b.booking_date)}
                          </div>
                        </div>
                        <div className="text-right shrink-0 space-y-1">
                          <div className="text-sm font-bold font-mono-num text-slate-900">
                            {formatINR(b.total_amount)}
                          </div>
                          <StatusLabel status={b.booking_status} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Recent Financial Transactions</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Latest posted receipts, payments &amp; expenses</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/financial?tab=receipts')}
                    className="inline-flex items-center gap-1 text-[13px] font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    View ledger <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {(data.recent_transactions || []).length === 0 ? (
                    <div className="px-6 py-10 text-center">
                      <Wallet className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm font-semibold text-slate-700">No posted financial transactions yet</p>
                      <p className="text-[13px] text-slate-500 mt-1">
                        Customer receipts, vendor payments, and operating expenses appear here once posted.
                      </p>
                    </div>
                  ) : (
                    data.recent_transactions.map((t) => (
                      <div
                        key={t.transaction_id}
                        className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold font-mono-num text-slate-900 truncate">
                            {t.transaction_number}{' '}
                            <span className="text-xs font-semibold text-slate-500">({t.transaction_type})</span>
                          </div>
                          <div className="text-[13px] text-slate-500 mt-0.5 truncate">
                            {t.party_id?.party_name || t.description || '-'} · {formatDate(t.transaction_date)}
                          </div>
                        </div>
                        <div className="text-sm font-bold font-mono-num text-slate-900 shrink-0">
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
