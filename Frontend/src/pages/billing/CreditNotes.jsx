import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { formatDate, formatINR } from '../../utils/formatters.js';

export default function CreditNotes() {
  const { hasPermission, activeBranchId, scopeQuery, showToast } = useERP();
  const canCreate = hasPermission('sales_purchases.create');

  const [rows, setRows] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ target_invoice_id: '', subtotal: 0, tax_rate: 5, reason: '' });

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [notesRes, invRes] = await Promise.all([
        api.get('/adjustment-notes', scopeQuery({ note_type: 'credit_note' })),
        api.get('/sales-invoices', { limit: 100 }).catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(notesRes?.data) ? notesRes.data : []);
      const openInvs = (invRes?.data || []).filter(
        (i) => !['draft', 'cancelled'].includes(i.invoice_status) && i.outstanding_amount > 0
      );
      setInvoices(openInvs);
      if (openInvs[0] && !form.target_invoice_id) {
        setForm((p) => ({ ...p, target_invoice_id: openInvs[0].invoice_id }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeBranchId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/adjustment-notes', {
        note_type: 'credit_note',
        target_invoice_id: form.target_invoice_id,
        subtotal: Number(form.subtotal),
        tax_rate: Number(form.tax_rate || 0),
        reason: form.reason,
      });
      showToast('Credit note posted against Sales Invoice via AdjustmentNote');
      setOpen(false);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const columns = [
    { key: 'note_number', header: 'Credit Note #', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.note_number}</span> },
    { key: 'note_date', header: 'Date', sortable: true, render: (r) => <span className="font-mono-num">{formatDate(r.note_date)}</span> },
    { key: 'party', header: 'Customer', render: (r) => r.party_id?.party_name || '-' },
    { key: 'invoice', header: 'Target Invoice', render: (r) => <span className="font-mono-num">{r.target_invoice_id?.invoice_number || '-'}</span> },
    { key: 'reason', header: 'Reason' },
    { key: 'tax_amount', header: 'GST Reversed', align: 'right', render: (r) => formatINR(r.tax_amount) },
    { key: 'total_amount', header: 'Total Credit', align: 'right', render: (r) => <span className="font-semibold">{formatINR(r.total_amount)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
  ];

  return (
    <div>
      <PageHeader
        title="Credit Notes"
        subtitle="Customer adjustment notes backed by the unified AdjustmentNote model, automatically reversing Output GST & AR"
        actions={
          canCreate && (
            <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
              <Plus className="w-3.5 h-3.5" /> Issue Credit Note
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={loadData} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="note_id"
        loading={loading}
        searchPlaceholder="Search credit note #, reason..."
        searchKeys={['note_number', 'reason']}
      />

      <Modal open={open} onClose={() => setOpen(false)} title="Issue Customer Credit Note" size="md">
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Target Sales Invoice *</label>
            <select required value={form.target_invoice_id} onChange={(e) => setForm({ ...form, target_invoice_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              <option value="">Select Open Sales Invoice</option>
              {invoices.map((i) => (
                <option key={i.invoice_id} value={i.invoice_id}>
                  {i.invoice_number} · {i.party_id?.party_name} (O/S {formatINR(i.outstanding_amount)})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Taxable Credit *</label>
              <input type="number" required min={1} step="0.01" value={form.subtotal} onChange={(e) => setForm({ ...form, subtotal: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">GST Rate %</label>
              <input type="number" min={0} value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Reason *</label>
            <input required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">Post Credit Note</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
