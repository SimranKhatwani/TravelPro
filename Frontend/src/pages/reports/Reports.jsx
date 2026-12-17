import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileSpreadsheet, FileText, RefreshCw } from 'lucide-react';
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
  sales: { title: 'Sales Register', category: 'Operational Registers', endpoint: '/reports/sales-register' },
  purchases: { title: 'Purchase Register', category: 'Operational Registers', endpoint: '/reports/purchase-register' },
  bookings: { title: 'Booking Register', category: 'Operational Registers', endpoint: '/reports/travel/bookings' },
  outstanding: { title: 'Invoice & Bill Outstanding Report', category: 'Operational Registers', endpoint: '/reports/invoice-outstanding' },
  gst: { title: 'GST Summary Report', category: 'Taxation Schedules', endpoint: '/reports/tax/gst-summary' },
  tcs: { title: 'TCS & TDS Summary Report', category: 'Taxation Schedules', endpoint: '/reports/tax/tcs-tds-summary' },
};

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
                <button type="button" onClick={() => handleExport('pdf')} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-slate-900 text-white rounded-md hover:bg-slate-800">
                  <FileText className="w-3.5 h-3.5" /> PDF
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
            <span>Balanced Status: <StatusLabel status={data.totals?.is_balanced ? 'Posted' : 'Failed'} /></span>
            <span className="font-mono-num break-words">
              Opening Dr/Cr: {formatINR(data.totals?.opening_debit || 0)} / {formatINR(data.totals?.opening_credit || 0)} · Closing Dr/Cr: {formatINR(data.totals?.closing_debit || 0)} / {formatINR(data.totals?.closing_credit || 0)}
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
