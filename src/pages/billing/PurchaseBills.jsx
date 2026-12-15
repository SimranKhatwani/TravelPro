import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Eye, Pencil, Trash2, Printer, ArrowUpRight } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { PAYMENT_MODES, SAC_CATALOG, formatDate, formatINR, toISODate } from '../../utils/formatters.js';
import { calculateDocumentTotals } from '../../utils/taxEngine.js';

function emptyBill(state) {
  const firstVen = state.vendors[0];
  return {
    billDate: toISODate(),
    dueDate: toISODate(new Date(Date.now() + 15 * 86400000)),
    vendorId: firstVen?.id || '',
    vendorInvoiceNumber: '',
    bookingId: '',
    branchId: state.activeBranchId === 'ALL' ? 'BR-JAI' : state.activeBranchId,
    tdsRate: firstVen?.tdsRate || 0,
    status: 'Unpaid',
    items: [{ description: 'Supplier Travel Service Cost', sac: '998554', qty: 1, rate: 0, discount: 0, gstRate: 5 }],
  };
}

export default function PurchaseBills() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { state, enriched, savePurchaseBill, deleteDraftBill, recordVendorPayment, showToast } = useERP();
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(() => emptyBill(state));
  const [viewBill, setViewBill] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [payModal, setPayModal] = useState(null);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setForm(emptyBill(state));
      setFormOpen(true);
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const venObj = state.vendors.find((v) => v.id === form.vendorId);
  const liveCalc = calculateDocumentTotals({
    items: form.items,
    companyStateCode: state.company.stateCode,
    placeOfSupplyCode: venObj?.stateCode || state.company.stateCode,
    applyTcs: false,
    tdsRate: Number(form.tdsRate || 0),
  });

  const handleBookingPick = (bookingId) => {
    if (!bookingId) {
      setForm((p) => ({ ...p, bookingId: '' }));
      return;
    }
    const bkg = state.bookings.find((b) => b.id === bookingId);
    if (!bkg) return;
    const ven = state.vendors.find((v) => v.id === bkg.vendorId);
    const catRule = state.gstConfig.categoryRates[bkg.category];
    setForm((p) => ({
      ...p,
      bookingId,
      vendorId: bkg.vendorId || p.vendorId,
      vendorInvoiceNumber: bkg.vendorRef ? `VINV-${bkg.vendorRef}` : p.vendorInvoiceNumber,
      branchId: bkg.branchId || p.branchId,
      tdsRate: ven?.tdsRate || 0,
      items: [
        {
          description: `${bkg.category} B2B Supplier Cost (${bkg.destination})`,
          sac: catRule?.sac || '998554',
          qty: 1,
          rate: Number(bkg.vendorCost || 0),
          discount: 0,
          gstRate: Number(bkg.gstRate ?? catRule?.gstRate ?? 5),
        },
      ],
    }));
  };

  const handleSubmit = (e, targetStatus) => {
    e.preventDefault();
    const nextStatus = targetStatus || form.status;
    if (!form.vendorId || form.items.length === 0) {
      showToast('Vendor and at least one item are required.', 'error');
      return;
    }
    if (nextStatus !== 'Draft' && liveCalc.taxableAmount <= 0) {
      showToast('Please enter a line item rate greater than zero before posting.', 'error');
      return;
    }
    const res = savePurchaseBill({ ...form, status: nextStatus });
    if (res) setFormOpen(false);
  };

  const columns = [
    {
      key: 'billNumber',
      header: 'Bill #',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-mono-num font-semibold text-slate-900">{r.billNumber}</div>
          <div className="text-[11px] text-slate-500">Ref: {r.vendorInvoiceNumber || '-'}</div>
        </div>
      ),
    },
    {
      key: 'vendorName',
      header: 'Vendor',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.vendorName}</div>
          <div className="text-[11px] text-slate-500">{formatDate(r.billDate)} · Due {formatDate(r.dueDate)}</div>
        </div>
      ),
    },
    { key: 'totalGst', header: 'Input GST', align: 'right', render: (r) => formatINR(r.totalGst) },
    { key: 'tdsAmount', header: 'TDS', align: 'right', render: (r) => formatINR(r.tdsAmount) },
    { key: 'netPayableAfterTds', header: 'Net Payable', align: 'right', sortable: true, render: (r) => <span className="font-semibold">{formatINR(r.netPayableAfterTds)}</span> },
    {
      key: 'outstanding',
      header: 'Balance O/S',
      align: 'right',
      sortable: true,
      render: (r) => <span className={r.outstanding > 0 ? 'font-semibold text-red-700' : 'text-slate-600'}>{formatINR(r.outstanding)}</span>,
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setViewBill(r)} className="p-1.5 rounded text-slate-500 hover:text-teal-700 hover:bg-slate-100" title="View / Print">
            <Eye className="w-3.5 h-3.5" />
          </button>
          {r.status === 'Draft' && (
            <>
              <button type="button" onClick={() => { setForm(r); setFormOpen(true); }} className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100" title="Edit Draft">
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setDeleteTarget(r)} className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-slate-100" title="Delete Draft">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {r.outstanding > 0 && r.status !== 'Draft' && r.status !== 'Cancelled' && (
            <button
              type="button"
              onClick={() =>
                setPayModal({
                  vendorId: r.vendorId,
                  billId: r.id,
                  bookingId: r.bookingId || '',
                  branchId: r.branchId,
                  date: toISODate(),
                  amount: r.outstanding,
                  paymentMode: 'Bank Transfer',
                  accountId: '1002',
                  referenceNumber: '',
                  notes: `Payment for ${r.billNumber}`,
                })
              }
              className="p-1.5 rounded text-slate-500 hover:text-blue-700 hover:bg-slate-100"
              title="Record Payment"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const billPayments = viewBill ? state.vendorPayments.filter((p) => p.billId === viewBill.id) : [];

  return (
    <div>
      <PageHeader
        title="Purchase Bills (Vendor Invoices)"
        subtitle="Track airline, hotel, and DMC supplier bills with Input GST ITC, TDS deductions, and payable balances"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(emptyBill(state));
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
          >
            <Plus className="w-3.5 h-3.5" /> Record Purchase Bill
          </button>
        }
      />

      <DataTable
        data={enriched.bills}
        columns={columns}
        searchPlaceholder="Search bill #, vendor, supplier invoice..."
        searchKeys={['billNumber', 'vendorName', 'vendorInvoiceNumber']}
        filters={[{ key: 'status', label: 'Statuses', options: ['Draft', 'Unpaid', 'Partially Paid', 'Paid', 'Overdue'] }]}
      />

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? `Edit Draft Bill ${form.billNumber}` : 'New Vendor Purchase Bill'}
        size="xl"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-md hover:bg-slate-50">Cancel</button>
            <button type="button" onClick={(e) => handleSubmit(e, 'Draft')} className="px-3.5 py-2 text-xs font-medium bg-slate-700 text-white rounded-md hover:bg-slate-800">Save Draft</button>
            <button type="button" onClick={(e) => handleSubmit(e, 'Unpaid')} className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">Post Purchase Bill</button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vendor *</label>
              <select
                value={form.vendorId}
                onChange={(e) => {
                  const v = state.vendors.find((x) => x.id === e.target.value);
                  setForm({ ...form, vendorId: e.target.value, tdsRate: v?.tdsRate || 0 });
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                {state.vendors.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.type})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vendor Invoice No.</label>
              <input
                placeholder="e.g. 6E/26/1204"
                value={form.vendorInvoiceNumber}
                onChange={(e) => setForm({ ...form, vendorInvoiceNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Linked Booking (Optional)</label>
              <select
                value={form.bookingId}
                onChange={(e) => handleBookingPick(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                <option value="">Standalone Bill (None)</option>
                {state.bookings
                  .filter((b) => b.status !== 'Cancelled')
                  .map((b) => {
                    const hasBill = state.purchaseBills.some(
                      (pb) => pb.bookingId === b.id && pb.status !== 'Cancelled' && pb.id !== form.id
                    );
                    return (
                      <option key={b.id} value={b.id} disabled={hasBill}>
                        {b.bookingNumber} · {b.destination}{hasBill ? ' (Bill exists)' : ''}
                      </option>
                    );
                  })}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Bill Date</label>
              <input type="date" value={form.billDate} onChange={(e) => setForm({ ...form, billDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">TDS Rate %</label>
                <input type="number" min="0" max="30" step="0.5" value={form.tdsRate} onChange={(e) => setForm({ ...form, tdsRate: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Branch</label>
                <select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md">
                  {state.branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.code}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="flex justify-between items-center">
              <h4 className="text-xs font-semibold text-slate-800">Line Items</h4>
              <button type="button" onClick={() => setForm((p) => ({ ...p, items: [...p.items, { description: '', sac: '998554', qty: 1, rate: 0, discount: 0, gstRate: 5 }] }))} className="text-xs font-medium text-teal-700 hover:underline">
                + Add Line
              </button>
            </div>
            <div className="grid grid-cols-12 gap-2 px-2 text-[11px] font-medium text-slate-500">
              <span className="col-span-5">Description</span>
              <span className="col-span-2">SAC</span>
              <span className="col-span-1">Qty</span>
              <span className="col-span-2">Rate (INR)</span>
              <span className="col-span-1">GST %</span>
              <span className="col-span-1" />
            </div>
            {form.items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                <input
                  placeholder="Service description"
                  value={item.description}
                  onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)) })}
                  className="col-span-5 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded"
                />
                <select
                  value={item.sac}
                  onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, sac: e.target.value } : x)) })}
                  className="col-span-2 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                >
                  {SAC_CATALOG.map((s) => <option key={s.code} value={s.code}>{s.code}</option>)}
                </select>
                <input
                  type="number"
                  min="1"
                  value={item.qty}
                  onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)) })}
                  className="col-span-1 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={item.rate}
                  onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, rate: Number(e.target.value) } : x)) })}
                  className="col-span-2 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                />
                <select
                  value={item.gstRate}
                  onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, gstRate: Number(e.target.value) } : x)) })}
                  className="col-span-1 px-1.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                >
                  {[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}
                </select>
                {form.items.length > 1 && (
                  <button type="button" onClick={() => setForm({ ...form, items: form.items.filter((_, i) => i !== idx) })} className="col-span-1 text-red-600 flex justify-center">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div><span className="text-slate-500 block">Taxable</span><span className="font-mono-num">{formatINR(liveCalc.taxableAmount)}</span></div>
            <div><span className="text-slate-500 block">Input GST</span><span className="font-mono-num">{formatINR(liveCalc.totalGst)}</span></div>
            <div><span className="text-slate-500 block">Gross Total</span><span className="font-mono-num">{formatINR(liveCalc.grandTotal)}</span></div>
            <div><span className="text-slate-500 block">TDS ({liveCalc.tdsRate}%)</span><span className="font-mono-num text-amber-700">-{formatINR(liveCalc.tdsAmount)}</span></div>
            <div><span className="text-slate-500 block">Net Payable</span><span className="font-mono-num font-bold text-teal-700">{formatINR(liveCalc.netPayableAfterTds)}</span></div>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(viewBill)}
        onClose={() => setViewBill(null)}
        title={viewBill ? `Purchase Bill ${viewBill.billNumber}` : ''}
        size="lg"
        footer={
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md">
            <Printer className="w-3.5 h-3.5" /> Print / PDF
          </button>
        }
      >
        {viewBill && (
          <div className="print-container space-y-4 text-xs">
            <div className="flex justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="font-bold text-sm">{viewBill.vendorName}</div>
                <div className="text-slate-500">Vendor Invoice: {viewBill.vendorInvoiceNumber}</div>
              </div>
              <div className="text-right font-mono-num">
                <div className="font-semibold">{viewBill.billNumber}</div>
                <div>Date: {formatDate(viewBill.billDate)} · Due: {formatDate(viewBill.dueDate)}</div>
              </div>
            </div>
            <table className="w-full border border-slate-200">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-2.5 py-2 text-left">Description</th>
                  <th className="px-2.5 py-2">SAC</th>
                  <th className="px-2.5 py-2 text-right">Taxable</th>
                  <th className="px-2.5 py-2 text-right">GST</th>
                  <th className="px-2.5 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(viewBill.items || []).map((i, idx) => (
                  <tr key={idx}>
                    <td className="px-2.5 py-2">{i.description}</td>
                    <td className="px-2.5 py-2 text-center font-mono-num">{i.sac}</td>
                    <td className="px-2.5 py-2 text-right font-mono-num">{formatINR(i.taxableAmount)}</td>
                    <td className="px-2.5 py-2 text-right font-mono-num">{formatINR(i.gstAmount)}</td>
                    <td className="px-2.5 py-2 text-right font-mono-num">{formatINR(i.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <h4 className="font-semibold mb-1.5">Payment History</h4>
                {billPayments.length === 0 ? (
                  <p className="text-slate-500">No payments recorded yet.</p>
                ) : (
                  billPayments.map((p) => (
                    <div key={p.id} className="flex justify-between py-1 border-b border-slate-100">
                      <span>{p.paymentNumber} ({formatDate(p.date)})</span>
                      <span className="font-mono-num text-emerald-700">{formatINR(p.amount)}</span>
                    </div>
                  ))
                )}
              </div>
              <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-1">
                <div className="flex justify-between"><span>Gross Bill</span><span className="font-mono-num">{formatINR(viewBill.grandTotal)}</span></div>
                <div className="flex justify-between"><span>TDS Deducted</span><span className="font-mono-num">-{formatINR(viewBill.tdsAmount)}</span></div>
                <div className="flex justify-between font-bold border-t border-slate-200 pt-1"><span>Net Payable</span><span className="font-mono-num">{formatINR(viewBill.netPayableAfterTds)}</span></div>
                <div className="flex justify-between text-red-700 font-semibold"><span>Outstanding</span><span className="font-mono-num">{formatINR(viewBill.outstanding)}</span></div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(payModal)}
        onClose={() => setPayModal(null)}
        title="Record Vendor Payment"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setPayModal(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">Cancel</button>
            <button
              type="button"
              onClick={() => {
                const res = recordVendorPayment(payModal);
                if (res) setPayModal(null);
              }}
              className="px-3.5 py-1.5 text-xs font-medium bg-teal-600 text-white rounded"
            >
              Post Payment
            </button>
          </>
        }
      >
        {payModal && (
          <div className="space-y-3 text-xs">
            <div><label className="block font-medium mb-1">Amount (INR)</label><input type="number" value={payModal.amount} onChange={(e) => setPayModal({ ...payModal, amount: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" /></div>
            <div><label className="block font-medium mb-1">Mode</label><select value={payModal.paymentMode} onChange={(e) => setPayModal({ ...payModal, paymentMode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded">{PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}</select></div>
            <div><label className="block font-medium mb-1">Account</label><select value={payModal.accountId} onChange={(e) => setPayModal({ ...payModal, accountId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded">{state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
            <div><label className="block font-medium mb-1">UTR / Reference</label><input value={payModal.referenceNumber} onChange={(e) => setPayModal({ ...payModal, referenceNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" /></div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteDraftBill(deleteTarget.id)}
        title="Delete Draft Bill"
        message={`Delete draft bill ${deleteTarget?.billNumber}?`}
        confirmLabel="Delete Draft"
      />
    </div>
  );
}
