import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { formatDate, formatINR, toISODate } from '../../utils/formatters.js';

export default function CreditNotes() {
  const { state, enriched, saveCreditNote } = useERP();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    date: toISODate(),
    customerId: state.customers[0]?.id || '',
    invoiceId: '',
    bookingId: '',
    branchId: 'BR-JAI',
    taxableAmount: 0,
    gstRate: 5,
    reason: '',
  });

  const rows = enriched.creditNotes.map((cn) => ({
    ...cn,
    customerName: state.customers.find((c) => c.id === cn.customerId)?.name || 'Customer',
    invoiceNumber: state.salesInvoices.find((i) => i.id === cn.invoiceId)?.invoiceNumber || '-',
  }));

  const columns = [
    { key: 'noteNumber', header: 'Credit Note #', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.noteNumber}</span> },
    { key: 'date', header: 'Date', sortable: true, render: (r) => <span className="font-mono-num">{formatDate(r.date)}</span> },
    { key: 'customerName', header: 'Customer', sortable: true },
    { key: 'invoiceNumber', header: 'Linked Invoice', render: (r) => <span className="font-mono-num">{r.invoiceNumber}</span> },
    { key: 'reason', header: 'Reason' },
    { key: 'totalGst', header: 'GST Reversed', align: 'right', render: (r) => formatINR(r.totalGst) },
    { key: 'grandTotal', header: 'Total Credit', align: 'right', sortable: true, render: (r) => <span className="font-semibold">{formatINR(r.grandTotal)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
  ];

  const handleSubmit = (e) => {
    e.preventDefault();
    saveCreditNote({ ...form, taxableAmount: Number(form.taxableAmount || 0), gstRate: Number(form.gstRate || 0) });
    setOpen(false);
  };

  return (
    <div>
      <PageHeader
        title="Credit Notes"
        subtitle="Issue customer sales return & discount credit notes with automatic Output GST and Receivable adjustments"
        actions={
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
            <Plus className="w-3.5 h-3.5" /> Issue Credit Note
          </button>
        }
      />

      <DataTable data={rows} columns={columns} searchPlaceholder="Search credit note #, customer..." searchKeys={['noteNumber', 'customerName', 'invoiceNumber', 'reason']} />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Issue Customer Credit Note"
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" form="cn-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">Issue & Post</button>
          </>
        }
      >
        <form id="cn-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Date</label>
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block font-medium mb-1">Customer *</label>
            <select value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {state.customers.map((c) => <option key={c.id} value={c.id}>{c.companyName || c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Against Invoice</label>
            <select value={form.invoiceId} onChange={(e) => setForm({ ...form, invoiceId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              <option value="">General Credit</option>
              {state.salesInvoices.filter((i) => i.customerId === form.customerId && i.status !== 'Draft').map((i) => (
                <option key={i.id} value={i.id}>{i.invoiceNumber} ({formatINR(i.grandTotal)})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Taxable Amount (INR) *</label>
            <input type="number" min="1" required value={form.taxableAmount} onChange={(e) => setForm({ ...form, taxableAmount: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium mb-1">GST Rate %</label>
            <select value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Reason *</label>
            <input required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          </div>
        </form>
      </Modal>
    </div>
  );
}
