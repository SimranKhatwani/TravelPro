import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { formatDate, formatINR, round2 } from '../../utils/formatters.js';

export default function Refunds() {
  const { hasPermission, activeBranchId, scopeQuery, showToast } = useERP();
  const canApprove = hasPermission('financial_management.approve');

  const [refundRows, setRefundRows] = useState([]);
  const [refundablePayments, setRefundablePayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ payment_id: '', amount: 0, reason: '' });

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [txRes, payRes] = await Promise.all([
        api.get('/transactions', scopeQuery({ transaction_type: 'refund', limit: 50 })),
        api.get('/payments', scopeQuery({ limit: 50 })).catch(() => ({ data: [] })),
      ]);
      setRefundRows(Array.isArray(txRes?.data) ? txRes.data : []);
      const eligible = (payRes?.data || []).filter(
        (p) => ['SUCCESS', 'PARTIALLY_REFUNDED'].includes(p.status) && round2(p.amount - (p.refunded_amount || 0)) > 0.01
      );
      setRefundablePayments(eligible);
      if (eligible[0]) {
        setForm({
          payment_id: eligible[0].payment_id,
          amount: round2(eligible[0].amount - (eligible[0].refunded_amount || 0)),
          reason: '',
        });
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

  const handleRefund = async (e) => {
    e.preventDefault();
    if (!form.payment_id) return;
    setSaving(true);
    try {
      await api.post(`/payments/${form.payment_id}/refund`, {
        amount: Number(form.amount),
        reason: form.reason || 'Customer refund processed',
      });
      showToast('Refund posted with reversal journal & negative TransactionAllocation');
      setOpen(false);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { key: 'transaction_number', header: 'Refund #', render: (r) => <span className="font-mono-num font-semibold">{r.transaction_number}</span> },
    { key: 'transaction_date', header: 'Date', render: (r) => <span className="font-mono-num">{formatDate(r.transaction_date)}</span> },
    { key: 'party', header: 'Customer', render: (r) => r.party_id?.party_name || '-' },
    { key: 'reference_number', header: 'Original Payment Ref', render: (r) => <span className="font-mono-num">{r.reference_number || '-'}</span> },
    { key: 'description', header: 'Reason' },
    { key: 'total_amount', header: 'Refund Amount', align: 'right', render: (r) => <span className="font-semibold text-red-700">{formatINR(r.total_amount)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
  ];

  const selectedPay = refundablePayments.find((p) => p.payment_id === form.payment_id);
  const maxRefundable = selectedPay ? round2(selectedPay.amount - (selectedPay.refunded_amount || 0)) : 0;

  return (
    <div>
      <PageHeader
        title="Customer Refunds & Reversals"
        subtitle="Process partial or full refunds against eligible payments with auditable accounting & allocation reversals"
        actions={
          canApprove && (
            <button
              type="button"
              disabled={refundablePayments.length === 0}
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700 disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Process Payment Refund
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={loadData} />

      <DataTable data={refundRows} columns={columns} rowKey="transaction_id" loading={loading} searchPlaceholder="Search refund #, payment ref..." searchKeys={['transaction_number', 'reference_number', 'description']} />

      <Modal open={open} onClose={() => setOpen(false)} title="Process Demo Payment Refund" size="md">
        <form onSubmit={handleRefund} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Select Eligible Payment *</label>
            <select
              required
              value={form.payment_id}
              onChange={(e) => {
                const pm = refundablePayments.find((p) => p.payment_id === e.target.value);
                setForm({
                  ...form,
                  payment_id: e.target.value,
                  amount: pm ? round2(pm.amount - (pm.refunded_amount || 0)) : 0,
                });
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              {refundablePayments.map((p) => (
                <option key={p.payment_id} value={p.payment_id}>
                  {p.payment_reference} ({p.receipt_number}) · Refundable: {formatINR(round2(p.amount - (p.refunded_amount || 0)))}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Refund Amount * (Max {formatINR(maxRefundable)})
            </label>
            <input
              type="number"
              required
              min={1}
              max={maxRefundable}
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Refund Reason *</label>
            <input
              required
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Cancellation / partial service drop"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-red-600 text-white font-medium rounded-md hover:bg-red-700">
              {saving ? 'Refunding...' : 'Confirm Refund'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
