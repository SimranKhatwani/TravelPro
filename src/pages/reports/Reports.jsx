import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { computeFinancialStatements } from '../../services/accountingEngine.js';
import { exportToCSV, formatDate, formatINR, round2, toISODate } from '../../utils/formatters.js';

export default function Reports({ reportType = 'profit-loss' }) {
  const { state, enriched } = useERP();
  const [fromDate, setFromDate] = useState('2026-04-01');
  const [toDate, setToDate] = useState('2027-03-31');
  const [search, setSearch] = useState('');
  const [subTab, setSubTab] = useState('primary');
  const today = toISODate();

  const statements = useMemo(
    () => computeFinancialStatements(state.chartOfAccounts, enriched.journalEntries, fromDate, toDate),
    [state.chartOfAccounts, enriched.journalEntries, fromDate, toDate]
  );

  const daysDiff = (d1, d2) => {
    const t1 = new Date(d1).getTime();
    const t2 = new Date(d2).getTime();
    return Math.max(0, Math.floor((t2 - t1) / 86400000));
  };

  const titleMap = {
    'profit-loss': 'Profit & Loss Statement',
    'balance-sheet': 'Balance Sheet',
    'trial-balance': 'Trial Balance',
    'cash-flow': 'Cash Flow Statement',
    sales: 'Sales & Service-wise Revenue Reports',
    purchases: 'Purchase & Expense Summary Reports',
    bookings: 'Booking Register, Profit & Commission Reports',
    outstanding: 'Outstanding & Ageing Analysis Reports',
    gst: 'GST Summary Report',
    tcs: 'TCS Summary Report',
  };

  const activeInvoices = useMemo(
    () =>
      enriched.invoices.filter(
        (i) =>
          i.status !== 'Draft' &&
          i.status !== 'Cancelled' &&
          i.invoiceDate >= fromDate &&
          i.invoiceDate <= toDate &&
          (i.invoiceNumber.toLowerCase().includes(search.toLowerCase()) || i.customerName.toLowerCase().includes(search.toLowerCase()))
      ),
    [enriched.invoices, fromDate, toDate, search]
  );

  const activeBills = useMemo(
    () =>
      enriched.bills.filter(
        (b) =>
          b.status !== 'Draft' &&
          b.status !== 'Cancelled' &&
          b.billDate >= fromDate &&
          b.billDate <= toDate &&
          (b.billNumber.toLowerCase().includes(search.toLowerCase()) || b.vendorName.toLowerCase().includes(search.toLowerCase()))
      ),
    [enriched.bills, fromDate, toDate, search]
  );

  const filteredBookings = useMemo(
    () =>
      enriched.bookings.filter(
        (b) =>
          b.bookingDate >= fromDate &&
          b.bookingDate <= toDate &&
          (b.bookingNumber.toLowerCase().includes(search.toLowerCase()) ||
            b.customerName.toLowerCase().includes(search.toLowerCase()) ||
            b.destination.toLowerCase().includes(search.toLowerCase()))
      ),
    [enriched.bookings, fromDate, toDate, search]
  );

  const handleCSV = () => {
    if (reportType === 'trial-balance') {
      exportToCSV(
        'trial_balance.csv',
        ['Code', 'Account', 'Type', 'Closing Debit', 'Closing Credit'],
        statements.trialBalance.rows.map((r) => [r.code, r.name, r.type, r.closingDebit, r.closingCredit])
      );
    } else if (reportType === 'sales') {
      exportToCSV(
        'sales_register.csv',
        ['Invoice #', 'Date', 'Customer', 'Taxable', 'GST', 'TCS', 'Grand Total', 'Outstanding'],
        activeInvoices.map((i) => [i.invoiceNumber, i.invoiceDate, i.customerName, i.taxableAmount, i.totalGst, i.tcsAmount, i.grandTotal, i.outstanding])
      );
    } else if (reportType === 'purchases') {
      exportToCSV(
        'purchase_register.csv',
        ['Bill #', 'Date', 'Vendor', 'Taxable', 'Input GST', 'TDS', 'Net Payable', 'Outstanding'],
        activeBills.map((b) => [b.billNumber, b.billDate, b.vendorName, b.taxableAmount, b.totalGst, b.tdsAmount, b.netPayableAfterTds, b.outstanding])
      );
    } else if (reportType === 'bookings') {
      exportToCSV(
        'booking_profit_report.csv',
        ['Booking #', 'Date', 'Customer', 'Category', 'Destination', 'Selling Price', 'Vendor Cost', 'Expected Margin', 'Status'],
        filteredBookings.map((b) => [b.bookingNumber, b.bookingDate, b.customerName, b.category, b.destination, b.sellingPrice, b.vendorCost, b.expectedProfit, b.status])
      );
    } else if (reportType === 'outstanding') {
      exportToCSV(
        'outstanding_ageing.csv',
        ['Party', 'Invoice #', 'Due Date', 'Total', 'Outstanding', 'Ageing Bucket'],
        enriched.invoices
          .filter((i) => i.outstanding > 0)
          .map((i) => {
            const days = daysDiff(i.dueDate, today);
            const bucket = days <= 30 ? '0-30 Days' : days <= 60 ? '31-60 Days' : '60+ Days';
            return [i.customerName, i.invoiceNumber, i.dueDate, i.grandTotal, i.outstanding, bucket];
          })
      );
    } else {
      exportToCSV(
        `${reportType}_summary.csv`,
        ['Account', 'Type', 'Amount'],
        statements.balances.map((b) => [b.name, b.type, b.netBalance])
      );
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={titleMap[reportType] || 'Financial Reports'}
        subtitle={`${state.company.name} · Period: ${formatDate(fromDate)} to ${formatDate(toDate)}`}
        actions={
          <>
            <button type="button" onClick={handleCSV} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-white border border-slate-300 rounded-md hover:bg-slate-50">
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-slate-900 text-white rounded-md">
              <Printer className="w-3.5 h-3.5" /> Print Report
            </button>
          </>
        }
      />

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center gap-3 text-xs no-print">
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">From Date</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-md" />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">To Date</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-md" />
        </div>
        <div className="flex-1 min-w-[200px]">
          <label className="block text-[11px] text-slate-500 mb-1">Filter by Party / Number</label>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search..." className="w-full max-w-xs px-3 py-1.5 border border-slate-300 rounded-md" />
        </div>
      </div>

      {/* Report Content */}
      <div className="print-container space-y-4">
        {reportType === 'profit-loss' && (
          <div className="bg-white border border-slate-200 rounded-lg p-5 max-w-4xl text-xs space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2 mb-2">Direct & Operating Income</h3>
                {statements.profitAndLoss.incomeAccounts.map((a) => (
                  <div key={a.id} className="flex justify-between py-1.5 border-b border-slate-100">
                    <span>{a.name}</span>
                    <span className="font-mono-num">{formatINR(a.netBalance)}</span>
                  </div>
                ))}
                <div className="flex justify-between py-2 font-bold text-slate-900">
                  <span>Total Accounting Revenue</span>
                  <span className="font-mono-num">{formatINR(statements.profitAndLoss.totalIncome)}</span>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2 mb-2">Direct Costs & Indirect Expenses</h3>
                {[...statements.profitAndLoss.directExpenseAccounts, ...statements.profitAndLoss.indirectExpenseAccounts].map((a) => (
                  <div key={a.id} className="flex justify-between py-1.5 border-b border-slate-100">
                    <span>{a.name}</span>
                    <span className="font-mono-num">{formatINR(a.netBalance)}</span>
                  </div>
                ))}
                <div className="flex justify-between py-2 font-bold text-slate-900">
                  <span>Total Expenses</span>
                  <span className="font-mono-num">{formatINR(statements.profitAndLoss.totalDirectExpenses + statements.profitAndLoss.totalIndirectExpenses)}</span>
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md grid grid-cols-3 gap-4">
              <div>
                <div className="text-slate-500">Gross Profit (Margin)</div>
                <div className="text-base font-bold font-mono-num">{formatINR(statements.profitAndLoss.grossProfit)}</div>
              </div>
              <div>
                <div className="text-slate-500">Operating Expenses</div>
                <div className="text-base font-bold font-mono-num">{formatINR(statements.profitAndLoss.totalIndirectExpenses)}</div>
              </div>
              <div>
                <div className="text-slate-500">Net Profit / (Loss)</div>
                <div className={`text-base font-bold font-mono-num ${statements.profitAndLoss.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {formatINR(statements.profitAndLoss.netProfit)}
                </div>
              </div>
            </div>
          </div>
        )}

        {reportType === 'balance-sheet' && (
          <div className="bg-white border border-slate-200 rounded-lg p-5 max-w-4xl text-xs space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2 mb-2">Assets</h3>
                {statements.balanceSheet.assetAccounts.map((a) => (
                  <div key={a.id} className="flex justify-between py-1.5 border-b border-slate-100">
                    <span>{a.name}</span>
                    <span className="font-mono-num">{formatINR(a.netBalance)}</span>
                  </div>
                ))}
                <div className="flex justify-between py-2 font-bold text-sm border-t border-slate-300 mt-2">
                  <span>Total Assets</span>
                  <span className="font-mono-num">{formatINR(statements.balanceSheet.totalAssets)}</span>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2 mb-2">Liabilities & Equity</h3>
                {statements.balanceSheet.liabilityAccounts.map((a) => (
                  <div key={a.id} className="flex justify-between py-1.5 border-b border-slate-100">
                    <span>{a.name}</span>
                    <span className="font-mono-num">{formatINR(a.netBalance)}</span>
                  </div>
                ))}
                {statements.balanceSheet.equityAccounts.map((a) => (
                  <div key={a.id} className="flex justify-between py-1.5 border-b border-slate-100">
                    <span>{a.name}</span>
                    <span className="font-mono-num">{formatINR(a.netBalance)}</span>
                  </div>
                ))}
                <div className="flex justify-between py-1.5 border-b border-slate-100 text-teal-700 font-medium">
                  <span>Current Period Profit / Surplus</span>
                  <span className="font-mono-num">{formatINR(statements.balanceSheet.currentYearProfit)}</span>
                </div>
                <div className="flex justify-between py-2 font-bold text-sm border-t border-slate-300 mt-2">
                  <span>Total Liabilities & Equity</span>
                  <span className="font-mono-num">{formatINR(statements.balanceSheet.totalLiabilitiesAndEquity)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {reportType === 'trial-balance' && (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden max-w-4xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5">Code</th>
                  <th className="px-3.5 py-2.5">Account Name</th>
                  <th className="px-3.5 py-2.5">Group</th>
                  <th className="px-3.5 py-2.5 text-right">Debit (Dr)</th>
                  <th className="px-3.5 py-2.5 text-right">Credit (Cr)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {statements.trialBalance.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3.5 py-2 font-mono-num">{r.code}</td>
                    <td className="px-3.5 py-2 font-medium">{r.name}</td>
                    <td className="px-3.5 py-2 text-slate-500">{r.group}</td>
                    <td className="px-3.5 py-2 text-right font-mono-num">{r.closingDebit > 0 ? formatINR(r.closingDebit) : '-'}</td>
                    <td className="px-3.5 py-2 text-right font-mono-num">{r.closingCredit > 0 ? formatINR(r.closingCredit) : '-'}</td>
                  </tr>
                ))}
                <tr className="bg-slate-100 font-bold">
                  <td colSpan={3} className="px-3.5 py-2.5">Total ({statements.trialBalance.isBalanced ? 'Balanced' : 'Check'})</td>
                  <td className="px-3.5 py-2.5 text-right font-mono-num">{formatINR(statements.trialBalance.totalDebit)}</td>
                  <td className="px-3.5 py-2.5 text-right font-mono-num">{formatINR(statements.trialBalance.totalCredit)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'cash-flow' && (() => {
          const receipts = round2(enriched.receipts.filter((r) => r.date >= fromDate && r.date <= toDate).reduce((s, r) => s + r.amount, 0));
          const payments = round2(enriched.payments.filter((p) => p.date >= fromDate && p.date <= toDate).reduce((s, p) => s + p.amount, 0));
          const expOut = round2(enriched.expenses.filter((e) => e.date >= fromDate && e.date <= toDate).reduce((s, e) => s + e.amount + (e.gstAmount || 0), 0));
          const netOperating = round2(receipts - payments - expOut);
          return (
            <div className="bg-white border border-slate-200 rounded-lg p-5 max-w-3xl text-xs space-y-3">
              <h3 className="text-sm font-semibold">Direct Method Cash Flow Summary</h3>
              <div className="flex justify-between py-2 border-b border-slate-100"><span>Cash Inflow from Customer Receipts</span><span className="font-mono-num text-emerald-700">+{formatINR(receipts)}</span></div>
              <div className="flex justify-between py-2 border-b border-slate-100"><span>Cash Outflow to Travel Vendors</span><span className="font-mono-num text-red-700">-{formatINR(payments)}</span></div>
              <div className="flex justify-between py-2 border-b border-slate-100"><span>Cash Outflow for Operating Expenses</span><span className="font-mono-num text-red-700">-{formatINR(expOut)}</span></div>
              <div className="flex justify-between py-2 font-bold text-sm"><span>Net Operating Cash Flow</span><span className="font-mono-num">{formatINR(netOperating)}</span></div>
              <div className="flex justify-between py-2 bg-slate-50 px-3 rounded border border-slate-200 font-semibold"><span>Closing Cash & Bank Liquidity</span><span className="font-mono-num text-teal-700">{formatINR(statements.cashSummary.totalLiquidity)}</span></div>
            </div>
          );
        })()}

        {reportType === 'sales' && (
          <div className="space-y-4">
            <div className="flex gap-2 no-print">
              <button type="button" onClick={() => setSubTab('primary')} className={`px-3 py-1.5 text-xs font-medium rounded ${subTab === 'primary' ? 'bg-teal-600 text-white' : 'bg-white border border-slate-200'}`}>Sales Register</button>
              <button type="button" onClick={() => setSubTab('secondary')} className={`px-3 py-1.5 text-xs font-medium rounded ${subTab === 'secondary' ? 'bg-teal-600 text-white' : 'bg-white border border-slate-200'}`}>Service-wise Sales</button>
            </div>
            {subTab === 'primary' ? (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr><th className="px-3 py-2">Invoice #</th><th className="px-3 py-2">Date</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2 text-right">Taxable</th><th className="px-3 py-2 text-right">GST+TCS</th><th className="px-3 py-2 text-right">Total</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeInvoices.map((i) => (
                      <tr key={i.id}><td className="px-3 py-2 font-mono-num">{i.invoiceNumber}</td><td className="px-3 py-2 font-mono-num">{formatDate(i.invoiceDate)}</td><td className="px-3 py-2">{i.customerName}</td><td className="px-3 py-2 text-right font-mono-num">{formatINR(i.taxableAmount)}</td><td className="px-3 py-2 text-right font-mono-num">{formatINR(i.totalGst + i.tcsAmount)}</td><td className="px-3 py-2 text-right font-mono-num font-semibold">{formatINR(i.grandTotal)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden max-w-2xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200"><tr><th className="px-3 py-2">Travel Service</th><th className="px-3 py-2 text-right">Bookings</th><th className="px-3 py-2 text-right">Gross Sales</th><th className="px-3 py-2 text-right">Margin</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {Object.entries(
                      filteredBookings.reduce((acc, b) => {
                        if (b.status === 'Cancelled') return acc;
                        if (!acc[b.category]) acc[b.category] = { count: 0, sales: 0, profit: 0 };
                        acc[b.category].count += 1;
                        acc[b.category].sales += b.sellingPrice - (b.discount || 0);
                        acc[b.category].profit += b.expectedProfit;
                        return acc;
                      }, {})
                    ).map(([cat, v]) => (
                      <tr key={cat}><td className="px-3 py-2 font-medium">{cat}</td><td className="px-3 py-2 text-right font-mono-num">{v.count}</td><td className="px-3 py-2 text-right font-mono-num">{formatINR(v.sales)}</td><td className="px-3 py-2 text-right font-mono-num text-teal-700 font-semibold">{formatINR(v.profit)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {reportType === 'purchases' && (
          <div className="space-y-4">
            <div className="flex gap-2 no-print">
              <button type="button" onClick={() => setSubTab('primary')} className={`px-3 py-1.5 text-xs font-medium rounded ${subTab === 'primary' ? 'bg-teal-600 text-white' : 'bg-white border border-slate-200'}`}>Purchase Register</button>
              <button type="button" onClick={() => setSubTab('secondary')} className={`px-3 py-1.5 text-xs font-medium rounded ${subTab === 'secondary' ? 'bg-teal-600 text-white' : 'bg-white border border-slate-200'}`}>Expense Summary</button>
            </div>
            {subTab === 'primary' ? (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200"><tr><th className="px-3 py-2">Bill #</th><th className="px-3 py-2">Date</th><th className="px-3 py-2">Vendor</th><th className="px-3 py-2 text-right">Taxable</th><th className="px-3 py-2 text-right">Input GST</th><th className="px-3 py-2 text-right">Net Payable</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeBills.map((b) => (
                      <tr key={b.id}><td className="px-3 py-2 font-mono-num">{b.billNumber}</td><td className="px-3 py-2 font-mono-num">{formatDate(b.billDate)}</td><td className="px-3 py-2">{b.vendorName}</td><td className="px-3 py-2 text-right font-mono-num">{formatINR(b.taxableAmount)}</td><td className="px-3 py-2 text-right font-mono-num">{formatINR(b.totalGst)}</td><td className="px-3 py-2 text-right font-mono-num font-semibold">{formatINR(b.netPayableAfterTds)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden max-w-2xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200"><tr><th className="px-3 py-2">Expense Category</th><th className="px-3 py-2 text-right">Entries</th><th className="px-3 py-2 text-right">Base Amount</th><th className="px-3 py-2 text-right">GST</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {Object.entries(
                      enriched.expenses.reduce((acc, e) => {
                        if (!acc[e.category]) acc[e.category] = { count: 0, base: 0, gst: 0 };
                        acc[e.category].count += 1;
                        acc[e.category].base += e.amount;
                        acc[e.category].gst += e.gstAmount || 0;
                        return acc;
                      }, {})
                    ).map(([cat, v]) => (
                      <tr key={cat}><td className="px-3 py-2 font-medium">{cat}</td><td className="px-3 py-2 text-right font-mono-num">{v.count}</td><td className="px-3 py-2 text-right font-mono-num">{formatINR(v.base)}</td><td className="px-3 py-2 text-right font-mono-num">{formatINR(v.gst)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {reportType === 'bookings' && (
          <div className="space-y-4">
            <div className="flex gap-2 no-print">
              <button type="button" onClick={() => setSubTab('primary')} className={`px-3 py-1.5 text-xs font-medium rounded ${subTab === 'primary' ? 'bg-teal-600 text-white' : 'bg-white border border-slate-200'}`}>Booking Register & Profit</button>
              <button type="button" onClick={() => setSubTab('secondary')} className={`px-3 py-1.5 text-xs font-medium rounded ${subTab === 'secondary' ? 'bg-teal-600 text-white' : 'bg-white border border-slate-200'}`}>Commission Report</button>
            </div>
            {subTab === 'primary' ? (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200"><tr><th className="px-3 py-2">Booking #</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2">Destination</th><th className="px-3 py-2 text-right">Selling</th><th className="px-3 py-2 text-right">Vendor Cost</th><th className="px-3 py-2 text-right">Net Margin</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredBookings.map((b) => (
                      <tr key={b.id}><td className="px-3 py-2 font-mono-num">{b.bookingNumber}</td><td className="px-3 py-2">{b.customerName}</td><td className="px-3 py-2">{b.category} · {b.destination}</td><td className="px-3 py-2 text-right font-mono-num">{formatINR(b.sellingPrice - (b.discount || 0))}</td><td className="px-3 py-2 text-right font-mono-num">{formatINR(b.vendorCost)}</td><td className="px-3 py-2 text-right font-mono-num font-semibold text-teal-700">{formatINR(b.expectedProfit)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200"><tr><th className="px-3 py-2">Comm #</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Party</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2">Status</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {enriched.commissions.map((c) => (
                      <tr key={c.id}><td className="px-3 py-2 font-mono-num">{c.commissionNumber}</td><td className="px-3 py-2">{c.commissionType}</td><td className="px-3 py-2">{c.partyName}</td><td className="px-3 py-2 text-right font-mono-num font-semibold">{formatINR(c.amount)}</td><td className="px-3 py-2">{c.status}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {reportType === 'outstanding' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm">Customer Outstanding & Ageing Analysis</div>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200"><tr><th className="px-3 py-2">Customer</th><th className="px-3 py-2">Invoice</th><th className="px-3 py-2">Ageing</th><th className="px-3 py-2 text-right">Balance</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {enriched.invoices.filter((i) => i.outstanding > 0).map((i) => {
                    const days = daysDiff(i.dueDate, today);
                    const bucket = days === 0 ? 'Current' : days <= 30 ? '1-30 Days' : days <= 60 ? '31-60 Days' : '60+ Days';
                    return (
                      <tr key={i.id}><td className="px-3 py-2 font-medium">{i.customerName}</td><td className="px-3 py-2 font-mono-num">{i.invoiceNumber}</td><td className="px-3 py-2 text-amber-700">{bucket}</td><td className="px-3 py-2 text-right font-mono-num font-semibold">{formatINR(i.outstanding)}</td></tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm">Vendor Payable Outstanding</div>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200"><tr><th className="px-3 py-2">Vendor</th><th className="px-3 py-2">Bill #</th><th className="px-3 py-2">Due Date</th><th className="px-3 py-2 text-right">Balance</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {enriched.bills.filter((b) => b.outstanding > 0).map((b) => (
                    <tr key={b.id}><td className="px-3 py-2 font-medium">{b.vendorName}</td><td className="px-3 py-2 font-mono-num">{b.billNumber}</td><td className="px-3 py-2 font-mono-num">{formatDate(b.dueDate)}</td><td className="px-3 py-2 text-right font-mono-num font-semibold text-red-700">{formatINR(b.outstanding)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {reportType === 'gst' && (
          <div className="bg-white border border-slate-200 rounded-lg p-5 max-w-3xl text-xs space-y-3">
            <h3 className="text-sm font-semibold">GST Summary Report (Output vs Input ITC)</h3>
            <div className="flex justify-between py-2 border-b border-slate-100"><span>Output CGST</span><span className="font-mono-num">{formatINR(activeInvoices.reduce((s, i) => s + i.cgst, 0))}</span></div>
            <div className="flex justify-between py-2 border-b border-slate-100"><span>Output SGST</span><span className="font-mono-num">{formatINR(activeInvoices.reduce((s, i) => s + i.sgst, 0))}</span></div>
            <div className="flex justify-between py-2 border-b border-slate-100"><span>Output IGST</span><span className="font-mono-num">{formatINR(activeInvoices.reduce((s, i) => s + i.igst, 0))}</span></div>
            <div className="flex justify-between py-2 border-b border-slate-100"><span>Input ITC on Purchase Bills</span><span className="font-mono-num text-emerald-700">-{formatINR(activeBills.reduce((s, b) => s + b.totalGst, 0))}</span></div>
            <div className="flex justify-between py-2 border-b border-slate-100"><span>Input ITC on Operating Expenses</span><span className="font-mono-num text-emerald-700">-{formatINR(enriched.expenses.reduce((s, e) => s + (e.gstAmount || 0), 0))}</span></div>
            <div className="flex justify-between py-2 font-bold text-sm"><span>Net Illustrative GST Liability</span><span className="font-mono-num text-teal-700">{formatINR(Math.max(0, activeInvoices.reduce((s, i) => s + i.totalGst, 0) - activeBills.reduce((s, b) => s + b.totalGst, 0) - enriched.expenses.reduce((s, e) => s + (e.gstAmount || 0), 0)))}</span></div>
          </div>
        )}

        {reportType === 'tcs' && (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden max-w-4xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200"><tr><th className="px-3 py-2">Invoice #</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2 text-right">Taxable</th><th className="px-3 py-2 text-right">TCS %</th><th className="px-3 py-2 text-right">TCS Collected</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {activeInvoices.filter((i) => i.tcsAmount > 0).map((i) => (
                  <tr key={i.id}><td className="px-3 py-2 font-mono-num">{i.invoiceNumber}</td><td className="px-3 py-2">{i.customerName}</td><td className="px-3 py-2 text-right font-mono-num">{formatINR(i.taxableAmount)}</td><td className="px-3 py-2 text-right font-mono-num">{i.tcsRate}%</td><td className="px-3 py-2 text-right font-mono-num font-semibold">{formatINR(i.tcsAmount)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
