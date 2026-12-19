/**
 * @fileoverview Financial & Taxation Reports page.
 * Renders live MongoDB aggregation statements (Profit & Loss, Balance Sheet,
 * Trial Balance, Cash Flow, GST Summary, and TCS/TDS Schedules) with CSV, XLSX,
 * PDF download, and Print support.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileSpreadsheet, FileText, Printer, RefreshCw } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate, formatINR } from '../../utils/formatters.js';

const REPORT_ENDPOINTS = {
  'profit-loss': { title: 'Profit & Loss Statement', category: 'Financial Statements', endpoint: '/reports/accounting/profit-loss' },
  'balance-sheet': { title: 'Balance Sheet', category: 'Financial Statements', endpoint: '/reports/accounting/balance-sheet' },
  'trial-balance': { title: 'Trial Balance', category: 'Financial Statements', endpoint: '/reports/accounting/trial-balance' },
  'cash-flow': { title: 'Cash Flow Report', category: 'Financial Statements', endpoint: '/reports/accounting/cash-flow' },
  gst: { title: 'GST Summary Report', category: 'Taxation Schedules', endpoint: '/reports/tax/gst-summary' },
  tcs: { title: 'TCS & TDS Summary Report', category: 'Taxation Schedules', endpoint: '/reports/tax/tcs-tds-summary' },
};

/**
 * Unified Reports page synchronized with `?type=` URL query parameter and scoped
 * to active branch, financial year, and optional start/end date filters.
 */
export default function Reports({ reportType: defaultReportType = 'profit-loss' }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramType = searchParams.get('type');
  const resolvedInitial = REPORT_ENDPOINTS[paramType] ? paramType : defaultReportType;
  const [reportType, setReportType] = useState(resolvedInitial);

  useEffect(() => {
    if (paramType && REPORT_ENDPOINTS[paramType]) {
      setReportType(paramType);
    }
  }, [paramType]);

  const handleSelectReport = (nextType) => {
    setReportType(nextType);
    setSearchParams({ type: nextType }, { replace: true });
  };
  const { activeBranchId, activeFinancialYear, scopeQuery, hasPermission, showToast } = useERP();
  const canExport = hasPermission('reports.export');

  const cfg = REPORT_ENDPOINTS[reportType] || REPORT_ENDPOINTS['profit-loss'];
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  const query = scopeQuery({
    ...(startDate ? { start_date: startDate } : {}),
    ...(endDate ? { end_date: endDate } : {}),
  });

  /** Fetches the active report's aggregated JSON payload from its configured endpoint. */
  const loadReport = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(cfg.endpoint, query);
      setData(res?.data || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [reportType, activeBranchId, activeFinancialYear, startDate, endDate]);

  /** Downloads the current scoped report in `csv`, `xlsx`, or `pdf` format. */
  const handleExport = async (format) => {
    try {
      await api.download(cfg.endpoint, `${reportType}_${activeFinancialYear}.${format}`, {
        ...query,
        format,
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Opens the server-generated PDF in a print dialog via `api.printPdf`. */
  const handlePrintPdf = async () => {
    try {
      await api.printPdf(cfg.endpoint, { ...query, format: 'pdf' });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={cfg.title}
        subtitle={`Live MongoDB aggregation report (FY ${activeFinancialYear})`}
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="flex-1 sm:flex-initial min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md" />
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="flex-1 sm:flex-initial min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md" />
            <button type="button" onClick={loadReport} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            {canExport && (
              <>
                <button type="button" onClick={() => handleExport('csv')} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md hover:bg-slate-50">
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                <button type="button" onClick={() => handleExport('xlsx')} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md hover:bg-slate-50">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> XLSX
                </button>
                <button type="button" onClick={() => handleExport('pdf')} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-slate-900 text-white rounded-md hover:bg-slate-800 cursor-pointer">
                  <FileText className="w-3.5 h-3.5" /> PDF
                </button>
                <button type="button" onClick={handlePrintPdf} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 text-slate-800 rounded-md hover:bg-slate-50 cursor-pointer">
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
              </>
            )}
          </div>
        }
      />

      <ErrorState message={error} onRetry={loadReport} />

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 text-xs font-medium">
        {Object.entries(REPORT_ENDPOINTS).map(([key, meta]) => (
          <button
            key={key}
            type="button"
            onClick={() => handleSelectReport(key)}
            className={`px-3 py-2 border-b-2 transition-colors ${
              reportType === key
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {meta.title.replace(' Statement', '').replace(' Report', '')}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label={`Running ${cfg.title} aggregation...`} />
      ) : !data ? null : reportType === 'trial-balance' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>Balanced Status: <StatusLabel status={data.totals?.is_balanced ? 'Balanced' : 'Unbalanced'} /></span>
            <span className="font-mono-num break-words">
              Opening Dr/Cr: {formatINR(data.totals?.opening_debit || 0)} / {formatINR(data.totals?.opening_credit || 0)} · Period Dr/Cr: {formatINR(data.totals?.period_debit || 0)} / {formatINR(data.totals?.period_credit || 0)} · Closing Dr/Cr: {formatINR(data.totals?.closing_debit || 0)} / {formatINR(data.totals?.closing_credit || 0)}
            </span>
          </div>
          <div className="md:hidden divide-y divide-slate-100 text-xs">
            {(data.rows || []).map((r) => (
              <div key={r.account_id} className="p-3.5 space-y-2">
                <div className="font-semibold text-slate-900">
                  <span className="font-mono-num text-teal-700 mr-1.5">{r.account_code}</span>
                  <span>{r.account_name}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono-num text-[11px] pt-1 border-t border-slate-100">
                  <div><span className="text-slate-400 block">Opening Dr / Cr</span>{formatINR(r.opening_debit)} / {formatINR(r.opening_credit)}</div>
                  <div><span className="text-slate-400 block">Period Dr / Cr</span>{formatINR(r.period_debit)} / {formatINR(r.period_credit)}</div>
                  <div className="col-span-2 font-semibold text-slate-900">
                    <span className="text-slate-400 font-normal mr-1">Closing Dr / Cr:</span>
                    {formatINR(r.closing_debit)} / {formatINR(r.closing_credit)}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Account</th>
                  <th className="px-3 py-2 text-right">Opening Dr</th>
                  <th className="px-3 py-2 text-right">Opening Cr</th>
                  <th className="px-3 py-2 text-right">Period Dr</th>
                  <th className="px-3 py-2 text-right">Period Cr</th>
                  <th className="px-3 py-2 text-right">Closing Dr</th>
                  <th className="px-3 py-2 text-right">Closing Cr</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.rows || []).map((r) => (
                  <tr key={r.account_id}>
                    <td className="px-3 py-2 font-mono-num font-semibold">{r.account_code}</td>
                    <td className="px-3 py-2">{r.account_name}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{formatINR(r.opening_debit)}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{formatINR(r.opening_credit)}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{formatINR(r.period_debit)}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{formatINR(r.period_credit)}</td>
                    <td className="px-3 py-2 text-right font-mono-num font-semibold">{formatINR(r.closing_debit)}</td>
                    <td className="px-3 py-2 text-right font-mono-num font-semibold">{formatINR(r.closing_credit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : reportType === 'profit-loss' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Income</h3>
            {(data.income || []).map((i) => (
              <div key={i.account_id} className="flex justify-between py-1 border-b border-slate-100">
                <span>{i.account_code} - {i.account_name}</span>
                <span className="font-mono-num">{formatINR(i.amount)}</span>
              </div>
            ))}
            <div className="flex justify-between font-bold text-slate-900 pt-2">
              <span>Total Income</span>
              <span className="font-mono-num">{formatINR(data.total_income)}</span>
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Expenses</h3>
            {(data.expenses || []).map((e) => (
              <div key={e.account_id} className="flex justify-between py-1 border-b border-slate-100">
                <span>{e.account_code} - {e.account_name}</span>
                <span className="font-mono-num">{formatINR(e.amount)}</span>
              </div>
            ))}
            <div className="flex justify-between font-bold text-slate-900 pt-2">
              <span>Total Expenses</span>
              <span className="font-mono-num">{formatINR(data.total_expenses)}</span>
            </div>
            <div className={`flex justify-between font-bold text-sm pt-2 border-t ${data.net_profit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              <span>Net Profit / (Loss)</span>
              <span className="font-mono-num">{formatINR(data.net_profit)}</span>
            </div>
          </div>
        </div>
      ) : reportType === 'balance-sheet' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Assets</h3>
            {(data.assets || []).map((a) => (
              <div key={a.account_id} className="flex justify-between py-1 border-b border-slate-100">
                <span>{a.account_code} - {a.account_name}</span>
                <span className="font-mono-num">{formatINR(a.balance)}</span>
              </div>
            ))}
            <div className="flex justify-between font-bold text-slate-900 pt-2">
              <span>Total Assets</span>
              <span className="font-mono-num">{formatINR(data.total_assets)}</span>
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Liabilities &amp; Equity</h3>
            {(data.liabilities || []).map((l) => (
              <div key={l.account_id} className="flex justify-between py-1 border-b border-slate-100">
                <span>{l.account_code} - {l.account_name}</span>
                <span className="font-mono-num">{formatINR(l.balance)}</span>
              </div>
            ))}
            {(data.equity || []).map((eq) => (
              <div key={eq.account_id} className="flex justify-between py-1 border-b border-slate-100">
                <span>{eq.account_code} - {eq.account_name}</span>
                <span className="font-mono-num">{formatINR(eq.balance)}</span>
              </div>
            ))}
            <div className="flex justify-between py-1 border-b border-slate-100">
              <span>Current Period Net Profit</span>
              <span className="font-mono-num">{formatINR(data.current_period_net_profit)}</span>
            </div>
            <div className="flex justify-between font-bold text-slate-900 pt-2">
              <span>Total Liabilities &amp; Equity ({data.is_balanced ? 'Balanced' : 'Unbalanced'})</span>
              <span className="font-mono-num">{formatINR(data.total_liabilities_and_equity)}</span>
            </div>
          </div>
        </div>
      ) : reportType === 'cash-flow' ? (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-slate-500">Operating Inflows</div>
              <div className="text-lg font-bold font-mono-num text-emerald-700 mt-1">
                {formatINR(data.operating_inflows || 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">Receipts & customer advances</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-slate-500">Operating Outflows</div>
              <div className="text-lg font-bold font-mono-num text-rose-700 mt-1">
                {formatINR(data.operating_outflows || 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">Vendor payouts, expenses & refunds</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-slate-500">Net Cash Flow</div>
              <div className={`text-lg font-bold font-mono-num mt-1 ${(data.net_cash_flow || 0) >= 0 ? 'text-teal-700' : 'text-red-700'}`}>
                {formatINR(data.net_cash_flow || 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">Inflows minus outflows</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-slate-500">Closing Cash &amp; Bank</div>
              <div className="text-lg font-bold font-mono-num text-slate-900 mt-1">
                {formatINR(data.closing_cash_and_bank || 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">Total across Cash &amp; Bank A/Cs</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 font-semibold text-slate-900">
              Cash Flow Breakdown
            </div>
            <div className="divide-y divide-slate-100">
              <div className="px-4 py-2.5 flex items-center justify-between">
                <span className="text-slate-700">Customer Receipts &amp; Advances Received</span>
                <span className="font-mono-num font-semibold text-emerald-700">+{formatINR(data.operating_inflows || 0)}</span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between">
                <span className="text-slate-700">Vendor Payments, Expenses &amp; Refunds Paid</span>
                <span className="font-mono-num font-semibold text-rose-700">-{formatINR(data.operating_outflows || 0)}</span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between bg-slate-50 font-semibold text-slate-900">
                <span>Net Period Cash Movement</span>
                <span className="font-mono-num">{formatINR(data.net_cash_flow || 0)}</span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between font-bold text-slate-900">
                <span>Closing Cash &amp; Bank Balance (incl. Opening Balances)</span>
                <span className="font-mono-num text-teal-700">{formatINR(data.closing_cash_and_bank || 0)}</span>
              </div>
            </div>
          </div>
        </div>
      ) : reportType === 'gst' ? (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-slate-500">Net Output GST (Sales - Credit Notes)</div>
              <div className="text-lg font-bold font-mono-num text-slate-900 mt-1">
                {formatINR(data.output_gst?.total || 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Taxable Sales: {formatINR(data.output_gst?.taxable_value || 0)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-slate-500">Net Input ITC (Purchases - Debit Notes)</div>
              <div className="text-lg font-bold font-mono-num text-emerald-700 mt-1">
                {formatINR(data.input_itc?.total || 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Taxable Purchases: {formatINR(data.input_itc?.taxable_value || 0)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-slate-500">Net GST Liability / (Credit)</div>
              <div className={`text-lg font-bold font-mono-num mt-1 ${(data.net_gst_payable || 0) > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                {formatINR(data.net_gst_payable || 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">Output GST minus Input ITC</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 font-semibold text-slate-900">
              GST Component Schedule (CGST / SGST / IGST)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5 text-right">Taxable Value</th>
                    <th className="px-4 py-2.5 text-right">CGST</th>
                    <th className="px-4 py-2.5 text-right">SGST</th>
                    <th className="px-4 py-2.5 text-right">IGST</th>
                    <th className="px-4 py-2.5 text-right">Total GST</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">Output GST (Sales &amp; Credit Notes)</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(data.output_gst?.taxable_value || 0)}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(data.output_gst?.cgst || 0)}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(data.output_gst?.sgst || 0)}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(data.output_gst?.igst || 0)}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num font-semibold">{formatINR(data.output_gst?.total || 0)}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">Input ITC (Purchases &amp; Debit Notes)</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(data.input_itc?.taxable_value || 0)}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(data.input_itc?.cgst || 0)}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(data.input_itc?.sgst || 0)}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(data.input_itc?.igst || 0)}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-emerald-700">{formatINR(data.input_itc?.total || 0)}</td>
                  </tr>
                  <tr className="bg-slate-50 font-bold text-slate-900">
                    <td className="px-4 py-2.5">Net Payable GST</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">-</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR((data.output_gst?.cgst || 0) - (data.input_itc?.cgst || 0))}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR((data.output_gst?.sgst || 0) - (data.input_itc?.sgst || 0))}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR((data.output_gst?.igst || 0) - (data.input_itc?.igst || 0))}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-amber-700">{formatINR(data.net_gst_payable || 0)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : reportType === 'tcs' ? (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-slate-500">Total TCS Collected (Sales Invoices)</div>
              <div className="text-lg font-bold font-mono-num text-slate-900 mt-1">
                {formatINR(data.tcs_collected?.total_tcs || 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {(data.tcs_collected?.entries || []).length} invoice(s) with TCS
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-slate-500">Total TDS Deducted (Purchase Bills)</div>
              <div className="text-lg font-bold font-mono-num text-slate-900 mt-1">
                {formatINR(data.tds_deducted?.total_tds || 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {(data.tds_deducted?.entries || []).length} bill(s) with TDS
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 font-semibold text-slate-900">
              TCS Collected Schedule (Sec 206C)
            </div>
            {(data.tcs_collected?.entries || []).length === 0 ? (
              <div className="p-6 text-center text-slate-500">No TCS invoices recorded in this period.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-4 py-2">Invoice #</th>
                      <th className="px-4 py-2">Date</th>
                      <th className="px-4 py-2">Customer &amp; PAN</th>
                      <th className="px-4 py-2 text-right">Taxable Value</th>
                      <th className="px-4 py-2 text-right">Rate %</th>
                      <th className="px-4 py-2 text-right">TCS Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.tcs_collected.entries.map((row, idx) => (
                      <tr key={row.invoice_id || idx}>
                        <td className="px-4 py-2 font-mono-num font-semibold">{row.invoice_number}</td>
                        <td className="px-4 py-2 font-mono-num">{formatDate(row.invoice_date)}</td>
                        <td className="px-4 py-2">
                          {row.party_id?.party_name || '-'}
                          {row.party_id?.PAN ? <span className="ml-1.5 text-[11px] text-slate-500">({row.party_id.PAN})</span> : null}
                        </td>
                        <td className="px-4 py-2 text-right font-mono-num">{formatINR(row.taxable_amount)}</td>
                        <td className="px-4 py-2 text-right font-mono-num">{row.tcs_rate || 0}%</td>
                        <td className="px-4 py-2 text-right font-mono-num font-semibold">{formatINR(row.tcs_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 font-semibold text-slate-900">
              TDS Deducted Schedule
            </div>
            {(data.tds_deducted?.entries || []).length === 0 ? (
              <div className="p-6 text-center text-slate-500">No TDS purchase bills recorded in this period.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-4 py-2">Bill #</th>
                      <th className="px-4 py-2">Date</th>
                      <th className="px-4 py-2">Vendor &amp; PAN</th>
                      <th className="px-4 py-2 text-right">Taxable Value</th>
                      <th className="px-4 py-2 text-right">Rate %</th>
                      <th className="px-4 py-2 text-right">TDS Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.tds_deducted.entries.map((row, idx) => (
                      <tr key={row.bill_id || idx}>
                        <td className="px-4 py-2 font-mono-num font-semibold">{row.bill_number}</td>
                        <td className="px-4 py-2 font-mono-num">{formatDate(row.bill_date)}</td>
                        <td className="px-4 py-2">
                          {row.party_id?.party_name || '-'}
                          {row.party_id?.PAN ? <span className="ml-1.5 text-[11px] text-slate-500">({row.party_id.PAN})</span> : null}
                        </td>
                        <td className="px-4 py-2 text-right font-mono-num">{formatINR(row.taxable_amount)}</td>
                        <td className="px-4 py-2 text-right font-mono-num">{row.tds_rate || 0}%</td>
                        <td className="px-4 py-2 text-right font-mono-num font-semibold">{formatINR(row.tds_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4 text-xs">
          {data.summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {Object.entries(data.summary).map(([k, v]) => (
                <div key={k} className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500 capitalize">{k.replace(/_/g, ' ')}</div>
                  <div className="text-sm font-semibold font-mono-num mt-0.5">
                    {typeof v === 'number' ? formatINR(v) : String(v)}
                  </div>
                </div>
              ))}
            </div>
          )}
          {Array.isArray(data.rows) && (
            <div className="border border-slate-200 rounded overflow-hidden">
              {data.rows.length === 0 ? (
                <div className="p-8 text-center text-slate-500">No records matched the selected report filters.</div>
              ) : (
                <>
                  <div className="md:hidden divide-y divide-slate-100">
                    {data.rows.map((r, idx) => {
                      const cols = Object.keys(data.rows[0]).filter((k) => !k.endsWith('_id')).slice(0, 8);
                      return (
                        <div key={idx} className="p-3.5 space-y-1.5">
                          {cols.map((k) => {
                            const val = r[k];
                            const formatted = typeof val === 'number' && !k.includes('count')
                              ? formatINR(val)
                              : typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(val)
                              ? formatDate(val)
                              : typeof val === 'object' && val !== null
                              ? val.party_name || val.booking_number || JSON.stringify(val)
                              : String(val ?? '-');
                            return (
                              <div key={k} className="grid grid-cols-[110px_minmax(0,1fr)] gap-2 items-start">
                                <span className="text-[10.5px] uppercase font-semibold text-slate-400 capitalize">{k.replace(/_/g, ' ')}</span>
                                <span className="font-mono-num text-slate-800 break-words">{formatted}</span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                    <tr>
                      {Object.keys(data.rows[0])
                        .filter((k) => !k.endsWith('_id'))
                        .slice(0, 8)
                        .map((k) => (
                          <th key={k} className="px-3 py-2">{k.replace(/_/g, ' ')}</th>
                        ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.rows.map((r, idx) => (
                      <tr key={idx}>
                        {Object.keys(data.rows[0])
                          .filter((k) => !k.endsWith('_id'))
                          .slice(0, 8)
                          .map((k) => {
                            const val = r[k];
                            return (
                              <td key={k} className="px-3 py-2 font-mono-num">
                                {typeof val === 'number' && !k.includes('count')
                                  ? formatINR(val)
                                  : typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(val)
                                  ? formatDate(val)
                                  : typeof val === 'object' && val !== null
                                  ? val.party_name || val.booking_number || JSON.stringify(val)
                                  : String(val ?? '-')}
                              </td>
                            );
                          })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                  </div>
                </>
              )}
            </div>
          )}
          {!Array.isArray(data.rows) && !data.summary && (
            <pre className="bg-slate-50 p-3 rounded text-[11px] overflow-x-auto">
              {JSON.stringify(data, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
