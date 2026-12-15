import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Eye, Printer } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { PAYMENT_MODES, formatDate, formatINR, toISODate } from '../../utils/formatters.js';

export default function CustomerReceipts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { state, enriched, recordCustomerReceipt } = useERP();
  const [open, setOpen] = useState(false);
  const [viewReceipt, setViewReceipt] = useState(null);
  const [form, setForm] = useState({
    customerId: state.customers[0]?.id || '',
    invoiceId: '',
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

  const rows = enriched.receipts.map((r) => ({
    ...r,
    customerName: state.customers.find((c) => c.id === r.customerId)?.name || 'Customer',
    invoiceNumber: state.salesInvoices.find((i) => i.id === r.invoiceId)?.invoiceNumber || (r.isAdvance ? 'Advance' : '-'),
    accountName: state.bankAccounts.find((b) => b.id === r.accountId)?.name || r.accountId,
  }));

  const customerOpenInvoices = enriched.invoices.filter(
    (i) => i.customerId === form.customerId && i.outstanding > 0 && i.status !== 'Draft' && i.status !== 'Cancelled'
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    const res = recordCustomerReceipt({ ...form, amount: Number(form.amount) });
    if (res) setOpen(false);
  };

  const columns = [
    { key: 'receiptNumber', header: 'Receipt #', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.receiptNumber}</span> },
    { key: 'date', header: 'Date', sortable: true, render: (r) => <span className="font-mono-num">{formatDate(r.date)}</span> },
    { key: 'customerName', header: 'Customer', sortable: true },
    { key: 'invoiceNumber', header: 'Invoice / Type', render: (r) => <span className="font-mono-num">{r.invoiceNumber}</span> },
    { key: 'paymentMode', header: 'Mode', render: (r) => `${r.paymentMode} · ${r.accountName}` },
    { key: 'referenceNumber', header: 'Ref #', render: (r) => <span className="font-mono-num text-[11px]">{r.referenceNumber || '-'}</span> },
    { key: 'amount', header: 'Amount', align: 'right', sortable: true, render: (r) => <span className="font-semibold text-emerald-700">{formatINR(r.amount)}</span> },
    {
      key: 'actions',
      header: 'Voucher',
      render: (r) => (
        <button type="button" onClick={() => setViewReceipt(r)} className="p-1.5 rounded text-slate-500 hover:text-teal-700 hover:bg-slate-100" title="View Receipt Voucher">
          <Eye className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Customer Receipts"
        subtitle="Record advance, partial, and full customer collections across Cash, UPI, Bank, Card, and Gateway"
        actions={
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
            <Plus className="w-3.5 h-3.5" /> Record Receipt
          </button>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        searchPlaceholder="Search receipt #, customer, invoice, UTR..."
        searchKeys={['receiptNumber', 'customerName', 'invoiceNumber', 'referenceNumber', 'paymentMode']}
        filters={[{ key: 'paymentMode', label: 'Modes', options: PAYMENT_MODES }]}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record Customer Receipt"
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" form="rcp-form" className="px-4 py-2 text-xs font-medium bg-emerald-600 text-white rounded-md">Save & Post Receipt</button>
          </>
        }
      >
        <form id="rcp-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Customer *</label>
            <select
              value={form.customerId}
              onChange={(e) => setForm({ ...form, customerId: e.target.value, invoiceId: '' })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            >
              {state.customers.map((c) => <option key={c.id} value={c.id}>{c.companyName || c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Against Invoice (Optional for Advance)</label>
            <select
              value={form.invoiceId}
              onChange={(e) => {
                const inv = customerOpenInvoices.find((i) => i.id === e.target.value);
                setForm({
                  ...form,
                  invoiceId: e.target.value,
                  bookingId: inv?.bookingId || form.bookingId,
                  amount: inv ? inv.outstanding : form.amount,
                });
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            >
              <option value="">Customer Advance (No Invoice)</option>
              {customerOpenInvoices.map((i) => (
                <option key={i.id} value={i.id}>{i.invoiceNumber} — Bal: {formatINR(i.outstanding)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Linked Booking</label>
            <select value={form.bookingId} onChange={(e) => setForm({ ...form, bookingId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              <option value="">None</option>
              {state.bookings.filter((b) => b.customerId === form.customerId).map((b) => (
                <option key={b.id} value={b.id}>{b.bookingNumber} · {b.destination}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Receipt Date</label>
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
            <label className="block font-medium mb-1">Deposit To Bank/Cash Account</label>
            <select value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Reference / UTR / Cheque #</label>
            <input value={form.referenceNumber} onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium mb-1">Notes</label>
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(viewReceipt)}
        onClose={() => setViewReceipt(null)}
        title={`Receipt Voucher ${viewReceipt?.receiptNumber || ''}`}
        size="md"
        footer={
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs bg-slate-900 text-white rounded-md">
            <Printer className="w-3.5 h-3.5" /> Print Voucher
          </button>
        }
      >
        {viewReceipt && (
          <div className="print-container p-4 border border-slate-200 rounded space-y-3 text-xs">
            <div className="flex justify-between border-b border-slate-200 pb-2">
              <div>
                <div className="font-bold text-sm">{state.company.name}</div>
                <div className="text-slate-500">Receipt Voucher</div>
              </div>
              <div className="text-right font-mono-num">
                <div className="font-semibold">{viewReceipt.receiptNumber}</div>
                <div>{formatDate(viewReceipt.date)}</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><span className="text-slate-500">Received From:</span> {viewReceipt.customerName}</div>
              <div><span className="text-slate-500">Against:</span> {viewReceipt.invoiceNumber}</div>
              <div><span className="text-slate-500">Mode:</span> {viewReceipt.paymentMode} ({viewReceipt.accountName})</div>
              <div><span className="text-slate-500">Ref #:</span> {viewReceipt.referenceNumber || '-'}</div>
            </div>
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded flex justify-between items-center font-semibold text-sm">
              <span>Amount Received</span>
              <span className="font-mono-num text-emerald-800">{formatINR(viewReceipt.amount)}</span>
            </div>
            {viewReceipt.notes && <div className="text-slate-600">Notes: {viewReceipt.notes}</div>}
          </div>
        )}
      </Modal>
    </div>
  );
}
