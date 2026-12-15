import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { formatDate, formatINR, toISODate } from '../../utils/formatters.js';

export default function DebitNotes() {
  const { state, enriched, saveDebitNote } = useERP();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    date: toISODate(),
    vendorId: state.vendors[0]?.id || '',
    billId: '',
    branchId: 'BR-JAI',
    taxableAmount: 0,
    gstRate: 5,
    reason: '',
  });

  const rows = enriched.debitNotes.map((dn) => ({
    ...dn,
    vendorName: state.vendors.find((v) => v.id === dn.vendorId)?.name || 'Vendor',
    billNumber: state.purchaseBills.find((b) => b.id === dn.billId)?.billNumber || '-',
  }));

  const columns = [
    { key: 'noteNumber', header: 'Debit Note #', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.noteNumber}</span> },
    { key: 'date', header: 'Date', sortable: true, render: (r) => <span className="font-mono-num">{formatDate(r.date)}</span> },
    { key: 'vendorName', header: 'Vendor', sortable: true },
    { key: 'billNumber', header: 'Linked Bill', render: (r) => <span className="font-mono-num">{r.billNumber}</span> },
    { key: 'reason', header: 'Reason' },
    { key: 'totalGst', header: 'ITC Reversed', align: 'right', render: (r) => formatINR(r.totalGst) },
    { key: 'grandTotal', header: 'Total Debit', align: 'right', sortable: true, render: (r) => <span className="font-semibold">{formatINR(r.grandTotal)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
  ];

  const handleSubmit = (e) => {
    e.preventDefault();
    saveDebitNote({ ...form, taxableAmount: Number(form.taxableAmount || 0), gstRate: Number(form.gstRate || 0) });
    setOpen(false);
  };

  return (
    <div>
      <PageHeader
        title="Debit Notes"
        subtitle="Record supplier return & rate-difference debit notes adjusting Accounts Payable and Input ITC"
        actions={
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
            <Plus className="w-3.5 h-3.5" /> Issue Debit Note
          </button>
        }
      />

      <DataTable data={rows} columns={columns} searchPlaceholder="Search debit note #, vendor..." searchKeys={['noteNumber', 'vendorName', 'billNumber', 'reason']} />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Issue Vendor Debit Note"
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" form="dn-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">Issue & Post</button>
          </>
        }
      >
        <form id="dn-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Date</label>
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block font-medium mb-1">Vendor *</label>
            <select value={form.vendorId} onChange={(e) => setForm({ ...form, vendorId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {state.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Against Purchase Bill</label>
            <select value={form.billId} onChange={(e) => setForm({ ...form, billId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              <option value="">General Adjustment</option>
              {state.purchaseBills.filter((b) => b.vendorId === form.vendorId && b.status !== 'Draft').map((b) => (
                <option key={b.id} value={b.id}>{b.billNumber} ({formatINR(b.grandTotal)})</option>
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
