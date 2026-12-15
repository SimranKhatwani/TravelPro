import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Plus, ArrowRight } from 'lucide-react';
import { useERP } from '../context/ERPContext.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import StatusLabel from '../components/ui/StatusLabel.jsx';
import { formatDate, formatINR, formatINRCompact, round2, toISODate } from '../utils/formatters.js';

const CHART_COLORS = ['#0d9488', '#0284c7', '#2563eb', '#d97706', '#7c3aed', '#059669', '#dc2626', '#475569'];

const FY_MONTHS = [
  { key: '2026-04', label: 'Apr' },
  { key: '2026-05', label: 'May' },
  { key: '2026-06', label: 'Jun' },
  { key: '2026-07', label: 'Jul' },
  { key: '2026-08', label: 'Aug' },
  { key: '2026-09', label: 'Sep' },
  { key: '2026-10', label: 'Oct' },
  { key: '2026-11', label: 'Nov' },
  { key: '2026-12', label: 'Dec' },
];

export default function Dashboard() {
  const navigate = useNavigate();
  const { state, enriched } = useERP();
  const today = toISODate();

  const metrics = useMemo(() => {
    const activeInvoices = enriched.invoices.filter((i) => i.status !== 'Draft' && i.status !== 'Cancelled');
    const totalSales = round2(activeInvoices.reduce((s, i) => s + Number(i.grandTotal || 0), 0));
    const totalBookings = enriched.bookings.length;
    const activeBookingsCount = enriched.bookings.filter((b) => b.status !== 'Cancelled').length;

    const pnl = enriched.statements.profitAndLoss;
    const totalRevenue = pnl.totalIncome;
    const totalExpenses = round2(pnl.totalDirectExpenses + pnl.totalIndirectExpenses);
    const netProfit = pnl.netProfit;

    const customerReceivables = round2(
      enriched.invoices.reduce((s, i) => s + Number(i.outstanding || 0), 0)
    );
    const vendorPayables = round2(
      enriched.bills.reduce((s, b) => s + Number(b.outstanding || 0), 0)
    );

    const cashBalance = enriched.statements.cashSummary.cashBalance;
    const bankBalance = enriched.statements.cashSummary.bankBalance;

    const outputGst = enriched.statements.balances.find((b) => b.id === '2002')?.netBalance || 0;
    const inputGst = enriched.statements.balances.find((b) => b.id === '1103')?.netBalance || 0;
    const gstPayable = round2(Math.max(0, outputGst - inputGst));
    const tcsPayable = enriched.statements.balances.find((b) => b.id === '2003')?.netBalance || 0;

    return {
      totalSales,
      totalBookings,
      activeBookingsCount,
      totalRevenue,
      customerReceivables,
      vendorPayables,
      totalExpenses,
      netProfit,
      cashBalance,
      bankBalance,
      gstPayable,
      tcsPayable,
    };
  }, [enriched]);

  const monthlySeries = useMemo(() => {
    return FY_MONTHS.map((m) => {
      const monthInvoices = enriched.invoices.filter(
        (i) => i.status !== 'Draft' && i.status !== 'Cancelled' && (i.invoiceDate || '').startsWith(m.key)
      );
      const monthBills = enriched.bills.filter(
        (b) => b.status !== 'Draft' && b.status !== 'Cancelled' && (b.billDate || '').startsWith(m.key)
      );
      const monthExpenses = enriched.expenses.filter((e) => (e.date || '').startsWith(m.key));
      const monthBookings = enriched.bookings.filter((b) => (b.bookingDate || '').startsWith(m.key));
      const monthReceipts = enriched.receipts.filter((r) => (r.date || '').startsWith(m.key));
      const monthPayments = enriched.payments.filter((p) => (p.date || '').startsWith(m.key));

      const sales = round2(monthInvoices.reduce((s, i) => s + Number(i.taxableAmount || 0), 0));
      const directCost = round2(monthBills.reduce((s, b) => s + Number(b.taxableAmount || 0), 0));
      const opex = round2(monthExpenses.reduce((s, e) => s + Number(e.amount || 0), 0));
      const totalExp = round2(directCost + opex);
      const profit = round2(sales - totalExp);
      const collections = round2(monthReceipts.reduce((s, r) => s + Number(r.amount || 0), 0));
      const payouts = round2(monthPayments.reduce((s, p) => s + Number(p.amount || 0), 0));

      return {
        month: m.label,
        sales,
        expenses: totalExp,
        profit,
        bookings: monthBookings.length,
        collections,
        payouts,
      };
    });
  }, [enriched]);

  const serviceRevenue = useMemo(() => {
    const map = {};
    enriched.bookings
      .filter((b) => b.status !== 'Cancelled')
      .forEach((b) => {
        const key = b.category || 'Other';
        map[key] = round2((map[key] || 0) + Number(b.sellingPrice || 0) - Number(b.discount || 0));
      });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [enriched.bookings]);

  const recentBookings = enriched.bookings.slice(0, 4);
  const recentInvoices = enriched.invoices.slice(0, 4);
  const recentPayments = useMemo(() => {
    const combined = [
      ...enriched.receipts.map((r) => ({
        id: r.id,
        date: r.date,
        number: r.receiptNumber,
        party: state.customers.find((c) => c.id === r.customerId)?.name || 'Customer',
        type: 'Receipt',
        mode: r.paymentMode,
        amount: r.amount,
      })),
      ...enriched.payments.map((p) => ({
        id: p.id,
        date: p.date,
        number: p.paymentNumber,
        party: state.vendors.find((v) => v.id === p.vendorId)?.name || 'Vendor',
        type: 'Payment',
        mode: p.paymentMode,
        amount: p.amount,
      })),
    ];
    return combined.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 4);
  }, [enriched.receipts, enriched.payments, state.customers, state.vendors]);

  const upcomingTravel = useMemo(() => {
    return enriched.bookings
      .filter((b) => b.status !== 'Cancelled' && b.travelStartDate >= today)
      .sort((a, b) => (a.travelStartDate > b.travelStartDate ? 1 : -1))
      .slice(0, 4);
  }, [enriched.bookings, today]);

  const overdueInvoices = useMemo(
    () => enriched.invoices.filter((i) => i.status === 'Overdue' || (i.status === 'Partially Paid' && i.outstanding > 0)),
    [enriched.invoices]
  );

  const pendingVendorBills = useMemo(
    () => enriched.bills.filter((b) => b.status === 'Overdue' || b.status === 'Unpaid' || b.status === 'Partially Paid'),
    [enriched.bills]
  );

  const kpiCards = [
    {
      label: 'Total Sales (Invoiced)',
      value: formatINR(metrics.totalSales),
      sub: `${metrics.totalBookings} bookings · ${metrics.activeBookingsCount} active`,
      link: '/invoices',
    },
    {
      label: 'Accounting Revenue',
      value: formatINR(metrics.totalRevenue),
      sub: 'Net sales + fees + commission',
      link: '/reports/profit-loss',
    },
    {
      label: 'Total Expenses & Costs',
      value: formatINR(metrics.totalExpenses),
      sub: 'Service costs + operating exp',
      link: '/expenses',
    },
    {
      label: `Net Profit (FY ${state.activeFinancialYear})`,
      value: formatINR(metrics.netProfit),
      sub: metrics.netProfit >= 0 ? 'Operating surplus' : 'Operating deficit',
      link: '/reports/profit-loss',
      highlight: true,
    },
    {
      label: 'Customer Receivables',
      value: formatINR(metrics.customerReceivables),
      sub: `${overdueInvoices.length} pending/overdue invoices`,
      link: '/reports/outstanding',
    },
    {
      label: 'Vendor Payables',
      value: formatINR(metrics.vendorPayables),
      sub: `${pendingVendorBills.length} unpaid/partial bills`,
      link: '/bills',
    },
    {
      label: 'Cash & Bank Balance',
      value: formatINR(metrics.cashBalance + metrics.bankBalance),
      sub: `Cash ${formatINRCompact(metrics.cashBalance)} · Bank ${formatINRCompact(metrics.bankBalance)}`,
      link: '/accounting/bank-book',
    },
    {
      label: 'GST & TCS Payable',
      value: formatINR(metrics.gstPayable + metrics.tcsPayable),
      sub: `GST ${formatINRCompact(metrics.gstPayable)} · TCS ${formatINRCompact(metrics.tcsPayable)}`,
      link: '/gst',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="[&>div]:mb-0">
        <PageHeader
          title="Financial Dashboard"
          subtitle={`${state.company.name} · Jaipur, Rajasthan · FY ${state.activeFinancialYear}`}
          actions={
            <>
              <button
                type="button"
                onClick={() => navigate('/bookings?new=1')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> New Booking
              </button>
              <button
                type="button"
                onClick={() => navigate('/invoices?new=1')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> New Invoice
              </button>
            </>
          }
        />
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {kpiCards.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => navigate(kpi.link)}
            className="bg-white border border-slate-200 rounded-lg px-3.5 py-3 text-left hover:border-teal-400 transition-colors"
          >
            <div className="text-[11px] font-medium text-slate-500">{kpi.label}</div>
            <div
              className={`text-base font-semibold mt-0.5 font-mono-num ${
                kpi.highlight
                  ? metrics.netProfit >= 0
                    ? 'text-emerald-700'
                    : 'text-red-700'
                  : 'text-slate-900'
              }`}
            >
              {kpi.value}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">{kpi.sub}</div>
          </button>
        ))}
      </div>

      {/* Charts Row 1: Monthly Sales vs Expenses + Profit Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">Monthly Sales vs Expenses</h2>
              <p className="text-[11px] text-slate-500">Taxable invoiced sales vs direct & operating costs</p>
            </div>
          </div>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 10, fill: '#64748b' }} width={52} />
                <Tooltip formatter={(val) => formatINR(val)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="sales" name="Sales" fill="#0d9488" radius={[3, 3, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#64748b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">Profit & Booking Trends</h2>
              <p className="text-[11px] text-slate-500">Monthly net operating margin (INR)</p>
            </div>
          </div>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis yAxisId="left" tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 10, fill: '#64748b' }} width={52} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10, fill: '#64748b' }} width={28} />
                <Tooltip formatter={(val, name) => (name === 'Bookings' ? val : formatINR(val))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line yAxisId="left" type="monotone" dataKey="profit" name="Net Margin" stroke="#0284c7" strokeWidth={2} dot={{ r: 2.5 }} />
                <Line yAxisId="right" type="monotone" dataKey="bookings" name="Bookings" stroke="#d97706" strokeWidth={2} dot={{ r: 2.5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Revenue by Service + Payment Collection Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="mb-2">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">Revenue by Travel Service</h2>
            <p className="text-[11px] text-slate-500">Gross booking volume split across travel categories</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={serviceRevenue}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={36}
                    outerRadius={64}
                    paddingAngle={2}
                  >
                    {serviceRevenue.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatINR(val)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
              {serviceRevenue.map((s, idx) => (
                <div key={s.name} className="flex items-center justify-between text-xs py-0.5 border-b border-slate-100 last:border-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2 h-2 rounded-sm shrink-0"
                      style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                    />
                    <span className="text-slate-700 truncate">{s.name}</span>
                  </div>
                  <span className="font-mono-num font-medium text-slate-900 shrink-0">{formatINRCompact(s.value)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="mb-2">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">Payment Collection & Payout Trends</h2>
            <p className="text-[11px] text-slate-500">Customer receipts collected vs vendor payouts</p>
          </div>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 10, fill: '#64748b' }} width={52} />
                <Tooltip formatter={(val) => formatINR(val)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="collections" name="Customer Receipts" stroke="#0d9488" fill="#ccfbf1" />
                <Area type="monotone" dataKey="payouts" name="Vendor Payments" stroke="#2563eb" fill="#dbeafe" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Operational Widgets Row 1: Upcoming Travel & Overdue Invoices */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">Upcoming Travel Departures</h2>
            <button
              type="button"
              onClick={() => navigate('/bookings')}
              className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              All Bookings <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                <tr>
                  <th className="px-3 py-1.5 whitespace-nowrap">Booking</th>
                  <th className="px-3 py-1.5">Customer</th>
                  <th className="px-3 py-1.5">Destination</th>
                  <th className="px-3 py-1.5 whitespace-nowrap">Departure</th>
                  <th className="px-3 py-1.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {upcomingTravel.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-3 py-1.5 font-mono-num font-medium text-slate-900 whitespace-nowrap">{b.bookingNumber}</td>
                    <td className="px-3 py-1.5 text-slate-700 truncate max-w-[140px]">{b.customerName}</td>
                    <td className="px-3 py-1.5 text-slate-600 truncate max-w-[130px]">{b.destination}</td>
                    <td className="px-3 py-1.5 font-mono-num text-slate-700 whitespace-nowrap">{formatDate(b.travelStartDate)}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap"><StatusLabel status={b.status} /></td>
                  </tr>
                ))}
                {upcomingTravel.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-slate-500">No upcoming departures scheduled.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">Overdue & Pending Customer Invoices</h2>
            <button
              type="button"
              onClick={() => navigate('/receipts?new=1')}
              className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Record Receipt <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                <tr>
                  <th className="px-3 py-1.5 whitespace-nowrap">Invoice #</th>
                  <th className="px-3 py-1.5">Customer</th>
                  <th className="px-3 py-1.5 whitespace-nowrap">Due Date</th>
                  <th className="px-3 py-1.5 text-right whitespace-nowrap">Balance</th>
                  <th className="px-3 py-1.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overdueInvoices.slice(0, 4).map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="px-3 py-1.5 font-mono-num font-medium text-slate-900 whitespace-nowrap">{i.invoiceNumber}</td>
                    <td className="px-3 py-1.5 text-slate-700 truncate max-w-[140px]">{i.customerName}</td>
                    <td className="px-3 py-1.5 font-mono-num text-slate-600 whitespace-nowrap">{formatDate(i.dueDate)}</td>
                    <td className="px-3 py-1.5 text-right font-mono-num font-semibold text-red-700 whitespace-nowrap">{formatINR(i.outstanding)}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap"><StatusLabel status={i.status} /></td>
                  </tr>
                ))}
                {overdueInvoices.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-slate-500">All invoices are settled.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Operational Widgets Row 2: Recent Bookings, Recent Invoices, Recent Payments & Pending Vendor Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">Recent Bookings</h2>
            <button type="button" onClick={() => navigate('/bookings')} className="text-xs text-teal-700 hover:underline whitespace-nowrap">
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {recentBookings.map((b) => (
              <div key={b.id} className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 truncate">{b.bookingNumber} · {b.destination}</div>
                  <div className="text-[11px] text-slate-500 truncate">{b.customerName} · {b.category}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono-num font-semibold text-slate-900">{formatINRCompact(b.sellingPrice)}</div>
                  <div className="text-[11px] text-slate-500">{b.status}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">Recent Sales Invoices</h2>
            <button type="button" onClick={() => navigate('/invoices')} className="text-xs text-teal-700 hover:underline whitespace-nowrap">
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {recentInvoices.map((inv) => (
              <div key={inv.id} className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-mono-num font-medium text-slate-900">{inv.invoiceNumber}</div>
                  <div className="text-[11px] text-slate-500 truncate">{inv.customerName} · {formatDate(inv.invoiceDate)}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono-num font-semibold text-slate-900">{formatINR(inv.grandTotal)}</div>
                  <StatusLabel status={inv.status} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">Recent Payments & Bills</h2>
            <button type="button" onClick={() => navigate('/bills')} className="text-xs text-teal-700 hover:underline whitespace-nowrap">
              Pay Bills
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {recentPayments.map((tx) => (
              <div key={tx.id} className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 truncate">{tx.number} · {tx.party}</div>
                  <div className="text-[11px] text-slate-500">{tx.type} · {tx.mode} · {formatDate(tx.date)}</div>
                </div>
                <div className={`font-mono-num font-semibold shrink-0 ${tx.type === 'Receipt' ? 'text-emerald-700' : 'text-blue-700'}`}>
                  {tx.type === 'Receipt' ? '+' : '-'}{formatINRCompact(tx.amount)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
