import { useState } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { PAYMENT_MODES, formatDate, formatINR, toISODate } from '../../utils/formatters.js';

export default function Refunds() {
  const { state, enriched, saveRefund } = useERP();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    date: toISODate(),
    refundType: 'Customer Refund',
    refundScope: 'Partial Refund',
    partyId: state.customers[0]?.id || '',
    partyName: state.customers[0]?.companyName || state.customers[0]?.name || '',
    bookingId: '',
    referenceDoc: '',
    grossAmount: 0,
    cancellationCharges: 0,
    paymentMode: 'Bank Transfer',
    accountId: '1002',
    status: 'Processed',
    branchId: 'BR-JAI',
    notes: '',
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    saveRefund(form);
    setOpen(false);
  };

  const columns = [
    { key: 'refundNumber', header: 'Refund #', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.refundNumber}</span> },
    { key: 'date', header: 'Date', sortable: true, render: (r) => <span className="font-mono-num">{formatDate(r.date)}</span> },
    { key: 'refundType', header: 'Type', render: (r) => <div><div>{r.refundType}</div><div className="text-[11px] text-slate-500">{r.refundScope}</div></div> },
    { key: 'partyName', header: 'Customer / Vendor', sortable: true },
    { key: 'referenceDoc', header: 'Original Ref', render: (r) => <span className="font-mono-num">{r.referenceDoc || '-'}</span> },
    { key: 'grossAmount', header: 'Gross', align: 'right', render: (r) => formatINR(r.grossAmount) },
    { key: 'cancellationCharges', header: 'Cancel Fee', align: 'right', render: (r) => formatINR(r.cancellationCharges) },
    { key: 'netRefundAmount', header: 'Net Refund', align: 'right', sortable: true, render: (r) => <span className="font-semibold">{formatINR(r.netRefundAmount)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Action',
      render: (r) =>
        r.status === 'Pending' ? (
          <button
            type="button"
            onClick={() => saveRefund({ ...r, status: 'Processed' })}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-emerald-600 text-white rounded hover:bg-emerald-700"
          >
            <CheckCircle2 className="w-3 h-3" /> Process
          </button>
        ) : (
          <span className="text-[11px] text-slate-400">Posted</span>
        ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Refunds & Cancellations"
        subtitle="Manage full/partial customer refunds, supplier refunds, and cancellation fee accounting"
        actions={
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
            <Plus className="w-3.5 h-3.5" /> Record Refund
          </button>
        }
      />

      <DataTable
        data={enriched.refunds}
        columns={columns}
        searchPlaceholder="Search refund #, party, booking ref..."
        searchKeys={['refundNumber', 'partyName', 'referenceDoc']}
        filters={[
          { key: 'refundType', label: 'Types', options: ['Customer Refund', 'Vendor Refund'] },
          { key: 'status', label: 'Statuses', options: ['Pending', 'Processed'] },
        ]}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create Refund Record"
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" form="ref-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">Save Refund</button>
          </>
        }
      >
        <form id="ref-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Refund Direction</label>
            <select
              value={form.refundType}
              onChange={(e) => {
                const isCust = e.target.value === 'Customer Refund';
                const first = isCust ? state.customers[0] : state.vendors[0];
                setForm({ ...form, refundType: e.target.value, partyId: first?.id || '', partyName: first?.companyName || first?.name || '' });
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            >
              <option value="Customer Refund">Customer Refund (Payout)</option>
              <option value="Vendor Refund">Vendor Refund (Received Back)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Scope</label>
            <select value={form.refundScope} onChange={(e) => setForm({ ...form, refundScope: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              <option value="Partial Refund">Partial Refund</option>
              <option value="Full Refund">Full Refund</option>
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Party</label>
            <select
              value={form.partyId}
              onChange={(e) => {
                const list = form.refundType === 'Customer Refund' ? state.customers : state.vendors;
                const p = list.find((x) => x.id === e.target.value);
                setForm({ ...form, partyId: e.target.value, partyName: p?.companyName || p?.name || '' });
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            >
              {(form.refundType === 'Customer Refund' ? state.customers : state.vendors).map((p) => (
                <option key={p.id} value={p.id}>{p.companyName || p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Original Transaction / Booking Ref</label>
            <input value={form.referenceDoc} onChange={(e) => setForm({ ...form, referenceDoc: e.target.value })} placeholder="e.g. WNT-BKG-2610" className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium mb-1">Gross Amount (INR)</label>
            <input type="number" min="1" required value={form.grossAmount} onChange={(e) => setForm({ ...form, grossAmount: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium mb-1">Cancellation Charges (INR)</label>
            <input type="number" min="0" value={form.cancellationCharges} onChange={(e) => setForm({ ...form, cancellationCharges: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium mb-1">Mode & Account</label>
            <div className="flex gap-2">
              <select value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })} className="flex-1 px-2 py-2 border border-slate-300 rounded-md">
                {PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <select value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })} className="flex-1 px-2 py-2 border border-slate-300 rounded-md">
                {state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Status</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              <option value="Processed">Processed (Post Entry)</option>
              <option value="Pending">Pending Approval</option>
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
}
