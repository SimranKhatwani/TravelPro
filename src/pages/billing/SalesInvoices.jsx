import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Eye, Pencil, Trash2, Printer, ArrowDownLeft, XCircle, FileMinus2 } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import {
  INDIAN_STATES,
  PAYMENT_MODES,
  SAC_CATALOG,
  formatDate,
  formatINR,
  numberToWordsINR,
  toISODate,
} from '../../utils/formatters.js';
import { calculateDocumentTotals } from '../../utils/taxEngine.js';

function emptyInvoice(state) {
  const firstCust = state.customers[0];
  return {
    invoiceDate: toISODate(),
    dueDate: toISODate(new Date(Date.now() + 15 * 86400000)),
    customerId: firstCust?.id || '',
    bookingId: '',
    branchId: state.activeBranchId === 'ALL' ? 'BR-JAI' : state.activeBranchId,
    placeOfSupplyCode: firstCust?.stateCode || state.company.stateCode,
    applyTcs: false,
    tcsRate: 0,
    status: 'Unpaid',
    items: [
      { description: 'Tour Package / Travel Service', sac: '998554', qty: 1, rate: 0, discount: 0, gstRate: 5 },
    ],
  };
}

export default function SalesInvoices() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    state,
    enriched,
    saveSalesInvoice,
    deleteDraftInvoice,
    cancelSalesInvoice,
    recordCustomerReceipt,
    saveCreditNote,
    showToast,
  } = useERP();

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(() => emptyInvoice(state));
  const [viewInv, setViewInv] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [payModal, setPayModal] = useState(null);
  const [cnModal, setCnModal] = useState(null);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setForm(emptyInvoice(state));
      setFormOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, state]);

  const liveCalc = calculateDocumentTotals({
    items: form.items,
    companyStateCode: state.company.stateCode,
    placeOfSupplyCode: form.placeOfSupplyCode,
    applyTcs: form.applyTcs,
    tcsRate: form.tcsRate,
    tcsConfig: state.tcsConfig,
  });

  const handleBookingPick = (bookingId) => {
    if (!bookingId) {
      setForm((p) => ({ ...p, bookingId: '' }));
      return;
    }
    const bkg = state.bookings.find((b) => b.id === bookingId);
    if (!bkg) return;
    const cust = state.customers.find((c) => c.id === bkg.customerId);
    setForm((p) => ({
      ...p,
      bookingId,
      customerId: bkg.customerId,
      placeOfSupplyCode: cust?.stateCode || state.company.stateCode,
      applyTcs: Boolean(bkg.applyTcs),
      tcsRate: Number(bkg.tcsRate || 0),
      items: bkg.services?.length
        ? bkg.services.map((s, idx) => ({
            description: s.description,
            sac: s.sac || '998554',
            qty: Number(s.qty || 1),
            rate: Number(s.rate || 0),
            discount: idx === 0 ? Number(bkg.discount || 0) : 0,
            gstRate: Number(s.gstRate ?? bkg.gstRate ?? 5),
          }))
        : [{ description: `${bkg.category} - ${bkg.destination}`, sac: '998554', qty: 1, rate: bkg.sellingPrice, discount: bkg.discount || 0, gstRate: bkg.gstRate || 5 }],
    }));
  };

  const handleSubmit = (e, targetStatus) => {
    e.preventDefault();
    if (!form.customerId || form.items.length === 0) {
      showToast('Customer and at least one line item are required.', 'error');
      return;
    }
    const res = saveSalesInvoice({ ...form, status: targetStatus || form.status });
    if (res) setFormOpen(false);
  };

  const columns = [
    {
      key: 'invoiceNumber',
      header: 'Invoice #',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-mono-num font-semibold text-slate-900">{r.invoiceNumber}</div>
          <div className="text-[11px] text-slate-500">{formatDate(r.invoiceDate)}</div>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.customerName}</div>
          <div className="text-[11px] text-slate-500">
            POS: {r.placeOfSupply} {r.isIntraState ? '(CGST+SGST)' : '(IGST)'}
          </div>
        </div>
      ),
    },
    { key: 'dueDate', header: 'Due Date', render: (r) => <span className="font-mono-num">{formatDate(r.dueDate)}</span> },
    { key: 'totalGst', header: 'GST + TCS', align: 'right', render: (r) => formatINR(r.totalGst + (r.tcsAmount || 0)) },
    { key: 'grandTotal', header: 'Grand Total', align: 'right', sortable: true, render: (r) => <span className="font-semibold">{formatINR(r.grandTotal)}</span> },
    {
      key: 'outstanding',
      header: 'Balance',
      align: 'right',
      sortable: true,
      render: (r) => <span className={r.outstanding > 0 ? 'font-semibold text-amber-700' : 'text-slate-600'}>{formatINR(r.outstanding)}</span>,
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setViewInv(r)} className="p-1.5 rounded text-slate-500 hover:text-teal-700 hover:bg-slate-100" title="View / Print A4 Invoice">
            <Eye className="w-3.5 h-3.5" />
          </button>
          {r.status === 'Draft' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setForm(r);
                  setFormOpen(true);
                }}
                className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                title="Edit Draft"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setDeleteTarget(r)} className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-slate-100" title="Delete Draft">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {r.outstanding > 0 && r.status !== 'Cancelled' && r.status !== 'Draft' && (
            <button
              type="button"
              onClick={() =>
                setPayModal({
                  customerId: r.customerId,
                  invoiceId: r.id,
                  bookingId: r.bookingId || '',
                  branchId: r.branchId,
                  date: toISODate(),
                  amount: r.outstanding,
                  paymentMode: 'Bank Transfer',
                  accountId: '1002',
                  referenceNumber: '',
                  notes: `Receipt for ${r.invoiceNumber}`,
                })
              }
              className="p-1.5 rounded text-slate-500 hover:text-emerald-700 hover:bg-slate-100"
              title="Record Payment"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
            </button>
          )}
          {r.status !== 'Draft' && r.status !== 'Cancelled' && (
            <>
              <button
                type="button"
                onClick={() =>
                  setCnModal({
                    date: toISODate(),
                    customerId: r.customerId,
                    invoiceId: r.id,
                    bookingId: r.bookingId || '',
                    branchId: r.branchId,
                    taxableAmount: Math.min(5000, r.taxableAmount),
                    gstRate: r.items?.[0]?.gstRate ?? 5,
                    reason: '',
                  })
                }
                className="p-1.5 rounded text-slate-500 hover:text-blue-700 hover:bg-slate-100"
                title="Issue Credit Note"
              >
                <FileMinus2 className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setCancelTarget(r)} className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-slate-100" title="Cancel Invoice">
                <XCircle className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const viewCustomer = viewInv ? state.customers.find((c) => c.id === viewInv.customerId) : null;
  const viewReceipts = viewInv ? state.customerReceipts.filter((r) => r.invoiceId === viewInv.id) : [];

  return (
    <div>
      <PageHeader
        title="Sales Invoices (GST Tax Invoices)"
        subtitle="Generate compliant GST & TCS invoices with automatic CGST/SGST/IGST split, A4 print view, and receipt tracking"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(emptyInvoice(state));
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
          >
            <Plus className="w-3.5 h-3.5" /> Create Invoice
          </button>
        }
      />

      <DataTable
        data={enriched.invoices}
        columns={columns}
        searchPlaceholder="Search invoice #, customer, place of supply..."
        searchKeys={['invoiceNumber', 'customerName', 'placeOfSupply']}
        filters={[{ key: 'status', label: 'Statuses', options: ['Draft', 'Unpaid', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled'] }]}
      />

      {/* Create / Edit Invoice Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? `Edit Draft Invoice ${form.invoiceNumber}` : 'Create GST Sales Invoice'}
        size="xl"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-md">Cancel</button>
            <button type="button" onClick={(e) => handleSubmit(e, 'Draft')} className="px-3.5 py-2 text-xs font-medium bg-slate-700 text-white rounded-md">Save as Draft</button>
            <button type="button" onClick={(e) => handleSubmit(e, 'Unpaid')} className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">Save & Post Invoice</button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Link Booking (Optional)</label>
              <select value={form.bookingId} onChange={(e) => handleBookingPick(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">Standalone Invoice</option>
                {state.bookings
                  .filter((b) => b.status !== 'Cancelled')
                  .map((b) => (
                    <option key={b.id} value={b.id}>{b.bookingNumber} · {b.destination}</option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Customer *</label>
              <select
                value={form.customerId}
                onChange={(e) => {
                  const c = state.customers.find((x) => x.id === e.target.value);
                  setForm({ ...form, customerId: e.target.value, placeOfSupplyCode: c?.stateCode || form.placeOfSupplyCode });
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                {state.customers.map((c) => <option key={c.id} value={c.id}>{c.companyName || c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Place of Supply</label>
              <select value={form.placeOfSupplyCode} onChange={(e) => setForm({ ...form, placeOfSupplyCode: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Invoice Date</label>
              <input type="date" value={form.invoiceDate} onChange={(e) => setForm({ ...form, invoiceDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input type="checkbox" checked={form.applyTcs} onChange={(e) => setForm({ ...form, applyTcs: e.target.checked, tcsRate: e.target.checked ? 5 : 0 })} />
                Apply TCS Sec 206C(1G)
              </label>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-slate-800">Invoice Line Items</h4>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, items: [...p.items, { description: '', sac: '998554', qty: 1, rate: 0, discount: 0, gstRate: 5 }] }))}
                className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Line Item
              </button>
            </div>
            <div className="space-y-2">
              {form.items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                  <input
                    placeholder="Service description"
                    value={item.description}
                    onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)) })}
                    className="col-span-12 sm:col-span-4 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded"
                  />
                  <select
                    value={item.sac}
                    onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, sac: e.target.value } : x)) })}
                    className="col-span-4 sm:col-span-2 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                  >
                    {SAC_CATALOG.map((s) => <option key={s.code} value={s.code}>{s.code}</option>)}
                  </select>
                  <input
                    type="number"
                    min="1"
                    placeholder="Qty"
                    value={item.qty}
                    onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)) })}
                    className="col-span-2 sm:col-span-1 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder="Rate"
                    value={item.rate}
                    onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, rate: Number(e.target.value) } : x)) })}
                    className="col-span-3 sm:col-span-2 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder="Disc"
                    value={item.discount}
                    onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, discount: Number(e.target.value) } : x)) })}
                    className="col-span-3 sm:col-span-1 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                  />
                  <select
                    value={item.gstRate}
                    onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, gstRate: Number(e.target.value) } : x)) })}
                    className="col-span-10 sm:col-span-1 px-1.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                  >
                    {[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}
                  </select>
                  {form.items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, items: form.items.filter((_, i) => i !== idx) })}
                      className="col-span-2 sm:col-span-1 p-1 text-red-600 hover:bg-red-50 rounded flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md p-3 text-xs grid grid-cols-2 sm:grid-cols-6 gap-3">
            <div><span className="text-slate-500 block">Taxable</span><span className="font-mono-num font-semibold">{formatINR(liveCalc.taxableAmount)}</span></div>
            <div><span className="text-slate-500 block">CGST</span><span className="font-mono-num">{formatINR(liveCalc.cgst)}</span></div>
            <div><span className="text-slate-500 block">SGST</span><span className="font-mono-num">{formatINR(liveCalc.sgst)}</span></div>
            <div><span className="text-slate-500 block">IGST</span><span className="font-mono-num">{formatINR(liveCalc.igst)}</span></div>
            <div><span className="text-slate-500 block">TCS ({liveCalc.tcsRate}%)</span><span className="font-mono-num">{formatINR(liveCalc.tcsAmount)}</span></div>
            <div><span className="text-slate-500 block">Grand Total</span><span className="font-mono-num font-bold text-teal-700">{formatINR(liveCalc.grandTotal)}</span></div>
          </div>
        </div>
      </Modal>

      {/* Printable A4 GST Tax Invoice */}
      <Modal
        open={Boolean(viewInv)}
        onClose={() => setViewInv(null)}
        title={viewInv ? `Tax Invoice ${viewInv.invoiceNumber}` : ''}
        size="xl"
        footer={
          <>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md">
              <Printer className="w-3.5 h-3.5" /> Print / Download PDF
            </button>
          </>
        }
      >
        {viewInv && (
          <div className="space-y-4">
            <div className="print-container bg-white border border-slate-300 p-6 rounded text-xs space-y-5">
              <div className="flex justify-between items-start border-b border-slate-300 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">{state.company.legalName}</h2>
                  <p className="text-slate-600">{state.company.address}, {state.company.city}, {state.company.state} - {state.company.pincode}</p>
                  <p className="text-slate-600 font-mono-num">GSTIN: {state.company.gstin} · PAN: {state.company.pan}</p>
                  <p className="text-slate-600">Email: {state.company.email} · Tel: {state.company.phone}</p>
                </div>
                <div className="text-right">
                  <div className="text-base font-bold text-teal-800 tracking-wide">TAX INVOICE</div>
                  <div className="font-mono-num font-semibold text-sm">{viewInv.invoiceNumber}</div>
                  <div className="text-slate-600">Date: {formatDate(viewInv.invoiceDate)}</div>
                  <div className="text-slate-600">Due Date: {formatDate(viewInv.dueDate)}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3 rounded border border-slate-200">
                <div>
                  <div className="font-semibold text-slate-500 uppercase text-[10px]">Bill To</div>
                  <div className="font-semibold text-slate-900 text-sm">{viewInv.customerName}</div>
                  <div>{viewCustomer?.address}, {viewCustomer?.state}</div>
                  <div className="font-mono-num">GSTIN: {viewCustomer?.gstin || 'Unregistered'} · Mobile: {viewCustomer?.mobile}</div>
                </div>
                <div className="text-right">
                  <div className="font-semibold text-slate-500 uppercase text-[10px]">Supply Details</div>
                  <div>Place of Supply: {viewInv.placeOfSupplyCode} - {viewInv.placeOfSupply}</div>
                  <div>Tax Type: {viewInv.isIntraState ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}</div>
                  <div>Status: {viewInv.status}</div>
                </div>
              </div>

              <table className="w-full border border-slate-300">
                <thead className="bg-slate-100 border-b border-slate-300">
                  <tr>
                    <th className="px-2.5 py-2 text-left">Description</th>
                    <th className="px-2.5 py-2">SAC</th>
                    <th className="px-2.5 py-2 text-right">Qty</th>
                    <th className="px-2.5 py-2 text-right">Rate</th>
                    <th className="px-2.5 py-2 text-right">Taxable</th>
                    <th className="px-2.5 py-2 text-right">GST %</th>
                    <th className="px-2.5 py-2 text-right">Tax Amt</th>
                    <th className="px-2.5 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(viewInv.items || []).map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-2.5 py-2">{item.description}</td>
                      <td className="px-2.5 py-2 text-center font-mono-num">{item.sac}</td>
                      <td className="px-2.5 py-2 text-right font-mono-num">{item.qty}</td>
                      <td className="px-2.5 py-2 text-right font-mono-num">{formatINR(item.rate)}</td>
                      <td className="px-2.5 py-2 text-right font-mono-num">{formatINR(item.taxableAmount)}</td>
                      <td className="px-2.5 py-2 text-right font-mono-num">{item.gstRate}%</td>
                      <td className="px-2.5 py-2 text-right font-mono-num">{formatINR(item.gstAmount)}</td>
                      <td className="px-2.5 py-2 text-right font-mono-num font-medium">{formatINR(item.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                <div className="space-y-2">
                  <div>
                    <span className="font-semibold text-slate-700">Amount in Words: </span>
                    <span>{numberToWordsINR(viewInv.grandTotal)}</span>
                  </div>
                  <div className="p-2.5 border border-slate-200 rounded bg-slate-50">
                    <div className="font-semibold text-slate-800 mb-1">Bank Details for Remittance</div>
                    <div className="font-mono-num">
                      {state.company.bankName} ({state.company.bankBranch}) · A/c: {state.company.bankAccountNo} · IFSC: {state.company.ifsc}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500">{state.company.terms}</div>
                </div>

                <div className="border border-slate-200 rounded p-3 space-y-1.5">
                  <div className="flex justify-between"><span>Taxable Value</span><span className="font-mono-num">{formatINR(viewInv.taxableAmount)}</span></div>
                  {viewInv.isIntraState ? (
                    <>
                      <div className="flex justify-between"><span>CGST</span><span className="font-mono-num">{formatINR(viewInv.cgst)}</span></div>
                      <div className="flex justify-between"><span>SGST</span><span className="font-mono-num">{formatINR(viewInv.sgst)}</span></div>
                    </>
                  ) : (
                    <div className="flex justify-between"><span>IGST</span><span className="font-mono-num">{formatINR(viewInv.igst)}</span></div>
                  )}
                  {viewInv.tcsAmount > 0 && (
                    <div className="flex justify-between"><span>TCS Sec 206C(1G) ({viewInv.tcsRate}% Demo)</span><span className="font-mono-num">{formatINR(viewInv.tcsAmount)}</span></div>
                  )}
                  <div className="flex justify-between"><span>Round Off</span><span className="font-mono-num">{formatINR(viewInv.roundOff)}</span></div>
                  <div className="flex justify-between font-bold text-sm border-t border-slate-200 pt-1.5">
                    <span>Grand Total</span><span className="font-mono-num">{formatINR(viewInv.grandTotal)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700"><span>Paid Till Date</span><span className="font-mono-num">{formatINR(viewInv.paidAmount)}</span></div>
                  <div className="flex justify-between font-semibold text-amber-700"><span>Balance Due</span><span className="font-mono-num">{formatINR(viewInv.outstanding)}</span></div>
                </div>
              </div>

              <div className="flex justify-between items-end pt-6 border-t border-slate-200">
                <div className="text-[11px] text-slate-500">This is a computer-generated GST tax invoice.</div>
                <div className="text-right">
                  <div className="font-semibold text-slate-800">For {state.company.legalName}</div>
                  <div className="mt-6 border-t border-slate-400 pt-1 text-[11px] text-slate-600">Authorized Signatory</div>
                </div>
              </div>
            </div>

            {viewReceipts.length > 0 && (
              <div className="no-print">
                <h4 className="text-xs font-semibold text-slate-800 mb-2">Payment History</h4>
                <div className="border border-slate-200 rounded overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-1.5">Receipt #</th>
                        <th className="px-3 py-1.5">Date</th>
                        <th className="px-3 py-1.5">Mode / Ref</th>
                        <th className="px-3 py-1.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {viewReceipts.map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-1.5 font-mono-num">{r.receiptNumber}</td>
                          <td className="px-3 py-1.5 font-mono-num">{formatDate(r.date)}</td>
                          <td className="px-3 py-1.5">{r.paymentMode} ({r.referenceNumber})</td>
                          <td className="px-3 py-1.5 text-right font-mono-num text-emerald-700 font-medium">{formatINR(r.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Record Receipt Modal */}
      <Modal
        open={Boolean(payModal)}
        onClose={() => setPayModal(null)}
        title="Record Invoice Receipt"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setPayModal(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">Cancel</button>
            <button
              type="button"
              onClick={() => {
                const res = recordCustomerReceipt(payModal);
                if (res) setPayModal(null);
              }}
              className="px-3.5 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded"
            >
              Post Receipt
            </button>
          </>
        }
      >
        {payModal && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Amount Received (INR)</label>
              <input type="number" value={payModal.amount} onChange={(e) => setPayModal({ ...payModal, amount: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" />
            </div>
            <div>
              <label className="block font-medium mb-1">Payment Date</label>
              <input type="date" value={payModal.date} onChange={(e) => setPayModal({ ...payModal, date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded" />
            </div>
            <div>
              <label className="block font-medium mb-1">Payment Mode</label>
              <select value={payModal.paymentMode} onChange={(e) => setPayModal({ ...payModal, paymentMode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded">
                {PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Deposit Account</label>
              <select value={payModal.accountId} onChange={(e) => setPayModal({ ...payModal, accountId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded">
                {state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Reference Number</label>
              <input value={payModal.referenceNumber} onChange={(e) => setPayModal({ ...payModal, referenceNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" />
            </div>
          </div>
        )}
      </Modal>

      {/* Credit Note Quick Issue Modal */}
      <Modal
        open={Boolean(cnModal)}
        onClose={() => setCnModal(null)}
        title="Issue Credit Note"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setCnModal(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">Cancel</button>
            <button
              type="button"
              onClick={() => {
                saveCreditNote(cnModal);
                setCnModal(null);
              }}
              className="px-3.5 py-1.5 text-xs font-medium bg-teal-600 text-white rounded"
            >
              Issue Credit Note
            </button>
          </>
        }
      >
        {cnModal && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Taxable Credit Amount (INR)</label>
              <input type="number" value={cnModal.taxableAmount} onChange={(e) => setCnModal({ ...cnModal, taxableAmount: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" />
            </div>
            <div>
              <label className="block font-medium mb-1">GST Rate %</label>
              <select value={cnModal.gstRate} onChange={(e) => setCnModal({ ...cnModal, gstRate: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded">
                {[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Reason</label>
              <input value={cnModal.reason} onChange={(e) => setCnModal({ ...cnModal, reason: e.target.value })} placeholder="Discount / partial cancellation" className="w-full px-3 py-2 border border-slate-300 rounded" />
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteDraftInvoice(deleteTarget.id)}
        title="Delete Draft Invoice"
        message={`Delete draft invoice ${deleteTarget?.invoiceNumber}?`}
        confirmLabel="Delete Draft"
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={(reason) => cancelSalesInvoice(cancelTarget.id, reason)}
        title="Cancel Posted Sales Invoice"
        message={`Posted invoices cannot be deleted. Cancelling ${cancelTarget?.invoiceNumber} will post an automatic accounting reversal journal entry.`}
        confirmLabel="Cancel & Reverse"
        requireReason
        reasonLabel="Cancellation Reason"
      />
    </div>
  );
}
