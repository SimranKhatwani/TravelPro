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

export default function DebitNotes() {
  const { hasPermission, activeBranchId, scopeQuery, showToast } = useERP();
  const canCreate = hasPermission('sales_purchases.create');

  const [rows, setRows] = useState([]);
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ target_bill_id: '', subtotal: 0, tax_rate: 5, reason: '' });

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [notesRes, billRes] = await Promise.all([
        api.get('/adjustment-notes', scopeQuery({ note_type: 'debit_note' })),
        api.get('/purchase-bills', { limit: 100 }).catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(notesRes?.data) ? notesRes.data : []);
      const openBills = (billRes?.data || []).filter(
        (b) => !['draft', 'cancelled'].includes(b.status) && b.outstanding_amount > 0
      );
      setBills(openBills);
      if (openBills[0] && !form.target_bill_id) {
        setForm((p) => ({ ...p, target_bill_id: openBills[0].bill_id }));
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
        note_type: 'debit_note',
        target_bill_id: form.target_bill_id,
        subtotal: Number(form.subtotal),
        tax_rate: Number(form.tax_rate || 0),
        reason: form.reason,
      });
      showToast('Debit note posted against Purchase Bill via AdjustmentNote');
      setOpen(false);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const columns = [
    { key: 'note_number', header: 'Debit Note #', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.note_number}</span> },
    { key: 'note_date', header: 'Date', sortable: true, render: (r) => <span className="font-mono-num">{formatDate(r.note_date)}</span> },
    { key: 'party', header: 'Supplier', render: (r) => r.party_id?.party_name || '-' },
    { key: 'bill', header: 'Target Bill', render: (r) => <span className="font-mono-num">{r.target_bill_id?.bill_number || '-'}</span> },
    { key: 'reason', header: 'Reason' },
    { key: 'tax_amount', header: 'ITC Reversed', align: 'right', render: (r) => formatINR(r.tax_amount) },
    { key: 'total_amount', header: 'Total Debit', align: 'right', render: (r) => <span className="font-semibold">{formatINR(r.total_amount)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
  ];

  return (
    <div>
      <PageHeader
        title="Debit Notes"
        subtitle="Supplier adjustment notes backed by AdjustmentNote, automatically reducing AP & reversing Input ITC"
        actions={
          canCreate && (
            <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
              <Plus className="w-3.5 h-3.5" /> Issue Debit Note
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
        searchPlaceholder="Search debit note #, reason..."
        searchKeys={['note_number', 'reason']}
      />

      <Modal open={open} onClose={() => setOpen(false)} title="Issue Supplier Debit Note" size="md">
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Target Purchase Bill *</label>
            <select required value={form.target_bill_id} onChange={(e) => setForm({ ...form, target_bill_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              <option value="">Select Open Purchase Bill</option>
              {bills.map((b) => (
                <option key={b.bill_id} value={b.bill_id}>
                  {b.bill_number} · {b.party_id?.party_name} (O/S {formatINR(b.outstanding_amount)})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Taxable Debit *</label>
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
            <button type="submit" className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">Post Debit Note</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
