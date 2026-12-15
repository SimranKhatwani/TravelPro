import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Eye, Printer } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { PAYMENT_MODES, formatDate, formatINR, toISODate } from '../../utils/formatters.js';

export default function VendorPayments() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { state, enriched, recordVendorPayment } = useERP();
  const [open, setOpen] = useState(false);
  const [viewPay, setViewPay] = useState(null);
  const [form, setForm] = useState({
    vendorId: state.vendors[0]?.id || '',
    billId: '',
    bookingId: '',
    branchId: 'BR-JAI',
    date: toISODate(),
    amount: 0,
    paymentMode: 'Bank Transfer',
    accountId: '1002',
    referenceNumber: '',
    notes: '',
  });

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const rows = enriched.payments.map((p) => ({
    ...p,
    vendorName: state.vendors.find((v) => v.id === p.vendorId)?.name || 'Vendor',
    billNumber: state.purchaseBills.find((b) => b.id === p.billId)?.billNumber || (p.isAdvance ? 'Vendor Advance' : '-'),
    accountName: state.bankAccounts.find((b) => b.id === p.accountId)?.name || p.accountId,
  }));

  const vendorOpenBills = enriched.bills.filter(
    (b) => b.vendorId === form.vendorId && b.outstanding > 0 && b.status !== 'Draft' && b.status !== 'Cancelled'
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    const res = recordVendorPayment({ ...form, amount: Number(form.amount) });
    if (res) setOpen(false);
  };

  const columns = [
    { key: 'paymentNumber', header: 'Payment #', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.paymentNumber}</span> },
    { key: 'date', header: 'Date', sortable: true, render: (r) => <span className="font-mono-num">{formatDate(r.date)}</span> },
    { key: 'vendorName', header: 'Vendor', sortable: true },
    { key: 'billNumber', header: 'Purchase Bill / Type', render: (r) => <span className="font-mono-num">{r.billNumber}</span> },
    { key: 'paymentMode', header: 'Mode & Account', render: (r) => `${r.paymentMode} · ${r.accountName}` },
    { key: 'referenceNumber', header: 'UTR / Ref', render: (r) => <span className="font-mono-num text-[11px]">{r.referenceNumber || '-'}</span> },
    { key: 'amount', header: 'Amount Paid', align: 'right', sortable: true, render: (r) => <span className="font-semibold text-blue-700">{formatINR(r.amount)}</span> },
    {
      key: 'actions',
      header: 'Voucher',
      render: (r) => (
        <button type="button" onClick={() => setViewPay(r)} className="p-1.5 rounded text-slate-500 hover:text-teal-700 hover:bg-slate-100" title="View Payment Voucher">
          <Eye className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Vendor Payments"
        subtitle="Record supplier payouts against Purchase Bills or vendor advances and auto-post Payment Vouchers"
        actions={
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
            <Plus className="w-3.5 h-3.5" /> Record Payment
          </button>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        searchPlaceholder="Search payment #, vendor, bill, UTR..."
        searchKeys={['paymentNumber', 'vendorName', 'billNumber', 'referenceNumber']}
        filters={[{ key: 'paymentMode', label: 'Modes', options: PAYMENT_MODES }]}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record Vendor Payment"
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" form="pay-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">Save & Post Payment</button>
          </>
        }
      >
        <form id="pay-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Vendor *</label>
            <select value={form.vendorId} onChange={(e) => setForm({ ...form, vendorId: e.target.value, billId: '' })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {state.vendors.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.type})</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Against Purchase Bill</label>
            <select
              value={form.billId}
              onChange={(e) => {
                const bill = vendorOpenBills.find((b) => b.id === e.target.value);
                setForm({ ...form, billId: e.target.value, bookingId: bill?.bookingId || '', amount: bill ? bill.outstanding : form.amount });
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            >
              <option value="">Vendor Advance (No Bill)</option>
              {vendorOpenBills.map((b) => (
                <option key={b.id} value={b.id}>{b.billNumber} — Bal: {formatINR(b.outstanding)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Payment Date</label>
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block font-medium mb-1">Amount (INR) *</label>
            <input type="number" min="1" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium mb-1">Payment Mode</label>
            <select value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Paid From Account</label>
            <select value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">UTR / Cheque Reference</label>
            <input value={form.referenceNumber} onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium mb-1">Notes</label>
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(viewPay)}
        onClose={() => setViewPay(null)}
        title={`Payment Voucher ${viewPay?.paymentNumber || ''}`}
        size="md"
        footer={
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs bg-slate-900 text-white rounded-md">
            <Printer className="w-3.5 h-3.5" /> Print Voucher
          </button>
        }
      >
        {viewPay && (
          <div className="print-container p-4 border border-slate-200 rounded space-y-3 text-xs">
            <div className="flex justify-between border-b border-slate-200 pb-2">
              <div><div className="font-bold text-sm">{state.company.name}</div><div className="text-slate-500">Payment Voucher</div></div>
              <div className="text-right font-mono-num"><div className="font-semibold">{viewPay.paymentNumber}</div><div>{formatDate(viewPay.date)}</div></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><span className="text-slate-500">Paid To:</span> {viewPay.vendorName}</div>
              <div><span className="text-slate-500">Against Bill:</span> {viewPay.billNumber}</div>
              <div><span className="text-slate-500">Mode:</span> {viewPay.paymentMode} ({viewPay.accountName})</div>
              <div><span className="text-slate-500">UTR / Ref:</span> {viewPay.referenceNumber || '-'}</div>
            </div>
            <div className="p-3 bg-blue-50 border border-blue-200 rounded flex justify-between items-center font-semibold text-sm">
              <span>Amount Paid</span>
              <span className="font-mono-num text-blue-800">{formatINR(viewPay.amount)}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
