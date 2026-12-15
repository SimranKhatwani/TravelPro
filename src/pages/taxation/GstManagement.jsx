import { useMemo, useState } from 'react';
import { Download, Printer, Save } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { SAC_CATALOG, exportToCSV, formatDate, formatINR, round2 } from '../../utils/formatters.js';

export default function GstManagement() {
  const { state, enriched, updateSettingsSection } = useERP();
  const [tab, setTab] = useState('summary');
  const [gstConfig, setGstConfig] = useState(state.gstConfig);
  const [reconMatchedIds, setReconMatchedIds] = useState(() =>
    enriched.bills.filter((b) => b.status !== 'Draft').map((b) => b.id)
  );

  const gstMetrics = useMemo(() => {
    const activeInvoices = enriched.invoices.filter((i) => i.status !== 'Draft' && i.status !== 'Cancelled');
    const activeBills = enriched.bills.filter((b) => b.status !== 'Draft' && b.status !== 'Cancelled');

    const outCgst = round2(activeInvoices.reduce((s, i) => s + Number(i.cgst || 0), 0));
    const outSgst = round2(activeInvoices.reduce((s, i) => s + Number(i.sgst || 0), 0));
    const outIgst = round2(activeInvoices.reduce((s, i) => s + Number(i.igst || 0), 0));
    const cnGst = round2(enriched.creditNotes.reduce((s, c) => s + Number(c.totalGst || 0), 0));
    const netOutput = round2(Math.max(0, outCgst + outSgst + outIgst - cnGst));

    const billItcCgst = round2(activeBills.reduce((s, b) => s + Number(b.cgst || 0), 0));
    const billItcSgst = round2(activeBills.reduce((s, b) => s + Number(b.sgst || 0), 0));
    const billItcIgst = round2(activeBills.reduce((s, b) => s + Number(b.igst || 0), 0));
    const expItc = round2(enriched.expenses.reduce((s, e) => s + Number(e.gstAmount || 0), 0));
    const dnGst = round2(enriched.debitNotes.reduce((s, d) => s + Number(d.totalGst || 0), 0));
    const totalItc = round2(Math.max(0, billItcCgst + billItcSgst + billItcIgst + expItc - dnGst));
    const netPayable = round2(Math.max(0, netOutput - totalItc));

    const b2bInvoices = activeInvoices.filter((i) => {
      const c = state.customers.find((x) => x.id === i.customerId);
      return Boolean(c?.gstin);
    });
    const b2cInvoices = activeInvoices.filter((i) => {
      const c = state.customers.find((x) => x.id === i.customerId);
      return !c?.gstin;
    });

    return {
      activeInvoices,
      activeBills,
      outCgst,
      outSgst,
      outIgst,
      cnGst,
      netOutput,
      billItcCgst,
      billItcSgst,
      billItcIgst,
      expItc,
      dnGst,
      totalItc,
      netPayable,
      b2bInvoices,
      b2cInvoices,
    };
  }, [enriched, state.customers]);

  const toggleRecon = (id) => {
    setReconMatchedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="GST Management & Returns (Illustrative Demo)"
        subtitle="Configurable travel service GST rules, Output vs Input ITC registers, GSTR-1, GSTR-3B, and GSTR-2B reconciliation"
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToCSV(
                  'gst_register.csv',
                  ['Invoice #', 'Date', 'Customer', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total GST'],
                  gstMetrics.activeInvoices.map((i) => [
                    i.invoiceNumber, i.invoiceDate, i.customerName, i.taxableAmount, i.cgst, i.sgst, i.igst, i.totalGst,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
            >
              <Download className="w-3.5 h-3.5" /> Export GST CSV
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-slate-900 text-white rounded-md">
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </>
        }
      />

      <div className="bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2 text-xs text-amber-900">
        Note: Tax rates, GSTR-1/3B summaries, and GSTR-2B reconciliation figures are illustrative ERP demo computations based on configured service rules. Consult your CA/tax advisor before statutory portal filing.
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Output GST (Net of CN)</div>
          <div className="text-base font-semibold font-mono-num text-slate-900 mt-0.5">{formatINR(gstMetrics.netOutput)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">CGST {formatINR(gstMetrics.outCgst)} · SGST {formatINR(gstMetrics.outSgst)} · IGST {formatINR(gstMetrics.outIgst)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Input Tax Credit (ITC)</div>
          <div className="text-base font-semibold font-mono-num text-emerald-700 mt-0.5">{formatINR(gstMetrics.totalItc)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Bills + Expenses ITC net of DN</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Net GST Payable</div>
          <div className="text-base font-semibold font-mono-num text-teal-700 mt-0.5">{formatINR(gstMetrics.netPayable)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">After adjusting Input ITC</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">B2B vs B2C Supplies</div>
          <div className="text-base font-semibold font-mono-num text-slate-900 mt-0.5">
            {gstMetrics.b2bInvoices.length} B2B / {gstMetrics.b2cInvoices.length} B2C
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Active posted tax invoices</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 no-print">
        {[
          { id: 'summary', label: 'GST Registers' },
          { id: 'gstr1', label: 'GSTR-1 Preparation' },
          { id: 'gstr3b', label: 'GSTR-3B Summary' },
          { id: 'gstr2b', label: 'GSTR-2B Reconciliation Demo' },
          { id: 'sac', label: 'HSN / SAC Directory' },
          { id: 'config', label: 'Service Tax Rules' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === t.id ? 'bg-teal-600 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'summary' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm">Output GST Sales Register</div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Invoice #</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Place of Supply</th>
                  <th className="px-3 py-2 text-right">Taxable</th>
                  <th className="px-3 py-2 text-right">CGST</th>
                  <th className="px-3 py-2 text-right">SGST</th>
                  <th className="px-3 py-2 text-right">IGST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gstMetrics.activeInvoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-3 py-2 font-mono-num font-medium">{inv.invoiceNumber}</td>
                    <td className="px-3 py-2 font-mono-num">{formatDate(inv.invoiceDate)}</td>
                    <td className="px-3 py-2">{inv.customerName}</td>
                    <td className="px-3 py-2">{inv.placeOfSupplyCode}-{inv.placeOfSupply}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{formatINR(inv.taxableAmount)}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{formatINR(inv.cgst)}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{formatINR(inv.sgst)}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{formatINR(inv.igst)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'gstr1' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
            <h3 className="text-sm font-semibold text-slate-900">Table 4A: B2B Registered Supplies</h3>
            <p className="text-slate-500">Invoices issued to GSTIN-registered business customers</p>
            <div className="pt-2 space-y-1.5 border-t border-slate-100">
              <div className="flex justify-between"><span>No. of Invoices</span><span className="font-mono-num font-semibold">{gstMetrics.b2bInvoices.length}</span></div>
              <div className="flex justify-between"><span>Total Taxable Value</span><span className="font-mono-num font-semibold">{formatINR(gstMetrics.b2bInvoices.reduce((s, i) => s + i.taxableAmount, 0))}</span></div>
              <div className="flex justify-between"><span>Total GST</span><span className="font-mono-num font-semibold text-teal-700">{formatINR(gstMetrics.b2bInvoices.reduce((s, i) => s + i.totalGst, 0))}</span></div>
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
            <h3 className="text-sm font-semibold text-slate-900">Table 7: B2C Unregistered Supplies</h3>
            <p className="text-slate-500">Invoices issued to individual retail travelers</p>
            <div className="pt-2 space-y-1.5 border-t border-slate-100">
              <div className="flex justify-between"><span>No. of Invoices</span><span className="font-mono-num font-semibold">{gstMetrics.b2cInvoices.length}</span></div>
              <div className="flex justify-between"><span>Total Taxable Value</span><span className="font-mono-num font-semibold">{formatINR(gstMetrics.b2cInvoices.reduce((s, i) => s + i.taxableAmount, 0))}</span></div>
              <div className="flex justify-between"><span>Total GST</span><span className="font-mono-num font-semibold text-teal-700">{formatINR(gstMetrics.b2cInvoices.reduce((s, i) => s + i.totalGst, 0))}</span></div>
            </div>
          </div>
        </div>
      )}

      {tab === 'gstr3b' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 max-w-3xl text-xs space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">GSTR-3B Monthly/Annual Liability Summary</h3>
          <table className="w-full border border-slate-200">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 text-left">Section</th>
                <th className="px-3 py-2 text-right">Taxable Value</th>
                <th className="px-3 py-2 text-right">IGST</th>
                <th className="px-3 py-2 text-right">CGST</th>
                <th className="px-3 py-2 text-right">SGST</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-3 py-2 font-medium">3.1(a) Outward Taxable Supplies</td>
                <td className="px-3 py-2 text-right font-mono-num">{formatINR(gstMetrics.activeInvoices.reduce((s, i) => s + i.taxableAmount, 0))}</td>
                <td className="px-3 py-2 text-right font-mono-num">{formatINR(gstMetrics.outIgst)}</td>
                <td className="px-3 py-2 text-right font-mono-num">{formatINR(gstMetrics.outCgst)}</td>
                <td className="px-3 py-2 text-right font-mono-num">{formatINR(gstMetrics.outSgst)}</td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-medium">4(A) Eligible Input Tax Credit (Bills + Exp)</td>
                <td className="px-3 py-2 text-right font-mono-num">-</td>
                <td className="px-3 py-2 text-right font-mono-num text-emerald-700">{formatINR(gstMetrics.billItcIgst)}</td>
                <td className="px-3 py-2 text-right font-mono-num text-emerald-700">{formatINR(gstMetrics.billItcCgst + gstMetrics.expItc / 2)}</td>
                <td className="px-3 py-2 text-right font-mono-num text-emerald-700">{formatINR(gstMetrics.billItcSgst + gstMetrics.expItc / 2)}</td>
              </tr>
              <tr className="bg-slate-50 font-semibold">
                <td className="px-3 py-2">6.1 Net Tax Payable in Cash Ledger</td>
                <td className="px-3 py-2 text-right font-mono-num">-</td>
                <td colSpan={3} className="px-3 py-2 text-right font-mono-num text-teal-700">{formatINR(gstMetrics.netPayable)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {tab === 'gstr2b' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex justify-between items-center">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">GSTR-2B ITC Reconciliation Demo</h3>
              <p className="text-[11px] text-slate-500">Toggle vendor purchase bills as matched against portal GSTR-2B auto-drafted statement</p>
            </div>
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2">Bill #</th>
                <th className="px-3 py-2">Vendor</th>
                <th className="px-3 py-2">Supplier Inv #</th>
                <th className="px-3 py-2 text-right">ITC Amount</th>
                <th className="px-3 py-2 text-right">2B Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {gstMetrics.activeBills.map((b) => {
                const matched = reconMatchedIds.includes(b.id);
                return (
                  <tr key={b.id}>
                    <td className="px-3 py-2 font-mono-num font-medium">{b.billNumber}</td>
                    <td className="px-3 py-2">{b.vendorName}</td>
                    <td className="px-3 py-2 font-mono-num">{b.vendorInvoiceNumber}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{formatINR(b.totalGst)}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => toggleRecon(b.id)}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                          matched ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-amber-50 border-amber-200 text-amber-700'
                        }`}
                      >
                        {matched ? 'Matched in 2B' : 'Not in 2B'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'sac' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-3.5 py-2.5">SAC Code</th>
                <th className="px-3.5 py-2.5">Service Description</th>
                <th className="px-3.5 py-2.5 text-right">Default GST %</th>
                <th className="px-3.5 py-2.5">Taxability Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {SAC_CATALOG.map((s) => (
                <tr key={s.code}>
                  <td className="px-3.5 py-2.5 font-mono-num font-semibold">{s.code}</td>
                  <td className="px-3.5 py-2.5 font-medium">{s.description}</td>
                  <td className="px-3.5 py-2.5 text-right font-mono-num">{s.defaultGstRate}%</td>
                  <td className="px-3.5 py-2.5 text-slate-600">{s.taxNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'config' && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Configurable Travel Service GST Rules</h3>
              <p className="text-xs text-slate-500">Adjust default GST rate and SAC code applied per travel category</p>
            </div>
            <button
              type="button"
              onClick={() => updateSettingsSection('gstConfig', gstConfig, 'GST Configuration')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md"
            >
              <Save className="w-3.5 h-3.5" /> Save Rules
            </button>
          </div>
          <table className="w-full text-xs text-left border border-slate-200">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2">Travel Service</th>
                <th className="px-3 py-2">SAC Code</th>
                <th className="px-3 py-2">GST Rate %</th>
                <th className="px-3 py-2">Valuation Basis</th>
                <th className="px-3 py-2">ITC Eligible</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Object.entries(gstConfig.categoryRates).map(([cat, cfg]) => (
                <tr key={cat}>
                  <td className="px-3 py-2 font-medium">{cat}</td>
                  <td className="px-3 py-2">
                    <input
                      value={cfg.sac}
                      onChange={(e) =>
                        setGstConfig({
                          ...gstConfig,
                          categoryRates: { ...gstConfig.categoryRates, [cat]: { ...cfg, sac: e.target.value } },
                        })
                      }
                      className="w-24 px-2 py-1 border border-slate-300 rounded font-mono-num"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={cfg.gstRate}
                      onChange={(e) =>
                        setGstConfig({
                          ...gstConfig,
                          categoryRates: { ...gstConfig.categoryRates, [cat]: { ...cfg, gstRate: Number(e.target.value) } },
                        })
                      }
                      className="px-2 py-1 border border-slate-300 rounded font-mono-num"
                    >
                      {[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-2 text-slate-600">{cfg.applyOn}</td>
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={cfg.itcEligible}
                      onChange={(e) =>
                        setGstConfig({
                          ...gstConfig,
                          categoryRates: { ...gstConfig.categoryRates, [cat]: { ...cfg, itcEligible: e.target.checked } },
                        })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
