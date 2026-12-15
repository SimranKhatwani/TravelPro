import { useState } from 'react';
import { Download, Printer, Save } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { exportToCSV, formatDate, formatINR, round2 } from '../../utils/formatters.js';

export default function TcsManagement() {
  const { state, enriched, updateSettingsSection } = useERP();
  const [cfg, setCfg] = useState(state.tcsConfig);

  const tcsInvoices = enriched.invoices.filter(
    (i) => i.status !== 'Draft' && i.status !== 'Cancelled' && (i.applyTcs || i.tcsAmount > 0)
  );
  const totalTcsCollected = round2(tcsInvoices.reduce((s, i) => s + Number(i.tcsAmount || 0), 0));
  const tcsPayableLedger = enriched.statements.balances.find((b) => b.id === '2003')?.netBalance || 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="TCS Management (Section 206C(1G) Illustrative Demo)"
        subtitle="Configure outbound tour package TCS rates, track TCS collected per customer, and export register"
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToCSV(
                  'tcs_register.csv',
                  ['Invoice #', 'Date', 'Customer', 'PAN', 'Package Value', 'TCS Rate %', 'TCS Collected'],
                  tcsInvoices.map((i) => {
                    const c = state.customers.find((x) => x.id === i.customerId);
                    return [i.invoiceNumber, i.invoiceDate, i.customerName, c?.pan || '', i.taxableAmount, i.tcsRate, i.tcsAmount];
                  })
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-slate-900 text-white rounded-md">
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </>
        }
      />

      <div className="bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2 text-xs text-amber-900">
        {cfg.note}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">TCS Invoices Count</div>
          <div className="text-base font-semibold font-mono-num mt-0.5">{tcsInvoices.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Total TCS Collected</div>
          <div className="text-base font-semibold font-mono-num text-teal-700 mt-0.5">{formatINR(totalTcsCollected)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">TCS Payable (Ledger 2003)</div>
          <div className="text-base font-semibold font-mono-num text-slate-900 mt-0.5">{formatINR(tcsPayableLedger)}</div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 no-print">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">TCS Configuration Rules</h3>
          <button
            type="button"
            onClick={() => updateSettingsSection('tcsConfig', cfg, 'TCS Configuration')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-600 text-white rounded-md"
          >
            <Save className="w-3.5 h-3.5" /> Save TCS Rules
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Standard Rate % (Up to Threshold)</label>
            <input type="number" step="0.5" value={cfg.overseasPackageRateStandard} onChange={(e) => setCfg({ ...cfg, overseasPackageRateStandard: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium mb-1">Higher Rate % (Above Threshold)</label>
            <input type="number" step="0.5" value={cfg.overseasPackageRateHigh} onChange={(e) => setCfg({ ...cfg, overseasPackageRateHigh: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium mb-1">Annual Threshold (INR)</label>
            <input type="number" value={cfg.thresholdAmount} onChange={(e) => setCfg({ ...cfg, thresholdAmount: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 font-medium">
              <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
              Enable TCS Calculation
            </label>
          </div>
        </div>
      </div>

      <div className="print-container bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm">TCS Transaction Register</div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="px-3.5 py-2">Invoice #</th>
              <th className="px-3.5 py-2">Date</th>
              <th className="px-3.5 py-2">Customer</th>
              <th className="px-3.5 py-2">PAN</th>
              <th className="px-3.5 py-2 text-right">Package + GST</th>
              <th className="px-3.5 py-2 text-right">TCS Rate</th>
              <th className="px-3.5 py-2 text-right">TCS Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tcsInvoices.map((inv) => {
              const cust = state.customers.find((c) => c.id === inv.customerId);
              return (
                <tr key={inv.id}>
                  <td className="px-3.5 py-2 font-mono-num font-medium">{inv.invoiceNumber}</td>
                  <td className="px-3.5 py-2 font-mono-num">{formatDate(inv.invoiceDate)}</td>
                  <td className="px-3.5 py-2">{inv.customerName}</td>
                  <td className="px-3.5 py-2 font-mono-num">{cust?.pan || '-'}</td>
                  <td className="px-3.5 py-2 text-right font-mono-num">{formatINR(inv.taxableAmount + inv.totalGst)}</td>
                  <td className="px-3.5 py-2 text-right font-mono-num">{inv.tcsRate}%</td>
                  <td className="px-3.5 py-2 text-right font-mono-num font-semibold text-teal-700">{formatINR(inv.tcsAmount)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
