/**
 * @fileoverview Financial Management view for settling supplier purchase bills and recording vendor advances.
 */
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import DataTable from '../ui/DataTable.jsx';
import Modal from '../ui/Modal.jsx';
import StatusLabel from '../ui/StatusLabel.jsx';
import { ErrorState } from '../ui/StateBanner.jsx';
import { PAYMENT_MODES, formatDate, formatINR } from '../../utils/formatters.js';

/**
 * Displays vendor payment/advance history and provides a modal to settle open PurchaseBills.
 * @returns {JSX.Element}
 */
export default function VendorPaymentsView() {
  const { hasPermission, branches, activeBranchId, scopeQuery, showToast } = useERP();
  const canCreate = hasPermission('financial_management.create');

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [vendors, setVendors] = useState([]);
  const [bills, setBills] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    transaction_type: 'payment',
    party_id: '',
    bill_id: '',
    branch_id: '',
    payment_mode: 'Bank Transfer',
    account_id: '',
    amount: 0,
    reference_number: '',
    description: '',
  });

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

  // Loads payment/advance transactions, supplier parties, unpaid purchase bills, and cash/bank accounts.
  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [payRes, advRes, pRes, billRes, accRes] = await Promise.all([
        api.get('/transactions', scopeQuery({ transaction_type: 'payment', limit: 50 })),
        api.get('/transactions', scopeQuery({ transaction_type: 'advance_paid', limit: 50 })).catch(() => ({ data: [] })),
        api.get('/parties', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/purchase-bills', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/accounts').catch(() => ({ data: [] })),
      ]);
      setRows([...(payRes?.data || []), ...(advRes?.data || [])]);
      const vendList = (pRes?.data || []).filter((p) => ['vendor', 'supplier', 'agent'].includes(p.party_type));
      setVendors(vendList);
      setBills((billRes?.data || []).filter((b) => !['draft', 'cancelled'].includes(b.status) && b.outstanding_amount > 0));
      const banks = (accRes?.data || []).filter((a) => ['Cash & Cash Equivalents', 'Bank Accounts'].includes(a.account_group));
      setBankAccounts(banks);
      if (vendList[0] && !form.party_id) {
        setForm((p) => ({ ...p, party_id: vendList[0].party_id, branch_id: defaultBranchId, account_id: banks[0]?.account_id || '' }));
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

  // Posts a vendor payment or advance, optionally allocating it against an open PurchaseBill.
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/transactions', {
        transaction_type: form.transaction_type,
        party_id: form.party_id,
        branch_id: form.branch_id || null,
        payment_mode: form.payment_mode,
        account_id: form.account_id || null,
        amount: Number(form.amount),
        reference_number: form.reference_number,
        description: form.description || 'Vendor payment',
        allocations:
          form.transaction_type === 'payment' && form.bill_id
            ? [{ target_type: 'PurchaseBill', target_bill_id: form.bill_id, allocated_amount: Number(form.amount) }]
            : [],
      });
      showToast('Vendor payment posted & AP ledger updated');
      setOpen(false);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { key: 'transaction_number', header: 'Payment #', render: (r) => <span className="font-mono-num font-semibold">{r.transaction_number}</span> },
    { key: 'transaction_date', header: 'Date', render: (r) => <span className="font-mono-num">{formatDate(r.transaction_date)}</span> },
    { key: 'transaction_type', header: 'Type', render: (r) => <span className="capitalize">{r.transaction_type.replace('_', ' ')}</span> },
    { key: 'party', header: 'Vendor', render: (r) => r.party_id?.party_name || '-' },
    { key: 'payment_mode', header: 'Mode' },
    { key: 'reference_number', header: 'Reference', render: (r) => <span className="font-mono-num">{r.reference_number || '-'}</span> },
    { key: 'total_amount', header: 'Amount', align: 'right', render: (r) => <span className="font-semibold">{formatINR(r.total_amount)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          Settle purchase bills or record supplier advances with automated Accounts Payable &amp; Bank postings.
        </div>
        {canCreate && (
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
            <Plus className="w-3.5 h-3.5" /> Record Vendor Payment
          </button>
        )}
      </div>

      <ErrorState message={error} onRetry={loadData} />

      <DataTable data={rows} columns={columns} rowKey="transaction_id" loading={loading} searchPlaceholder="Search payment #, ref..." searchKeys={['transaction_number', 'reference_number']} />

      <Modal open={open} onClose={() => setOpen(false)} title="Record Vendor Payment / Advance" size="md">
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Type</label>
              <select value={form.transaction_type} onChange={(e) => setForm({ ...form, transaction_type: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="payment">Vendor Payment</option>
                <option value="advance_paid">Advance to Vendor</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Supplier / Vendor *</label>
              <select required value={form.party_id} onChange={(e) => setForm({ ...form, party_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">Select Supplier</option>
                {vendors.map((v) => <option key={v.party_id} value={v.party_id}>{v.party_name}</option>)}
              </select>
            </div>
            {form.transaction_type === 'payment' && (
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Allocate to Purchase Bill (Optional)</label>
                <select
                  value={form.bill_id}
                  onChange={(e) => {
                    const b = bills.find((x) => x.bill_id === e.target.value);
                    setForm({ ...form, bill_id: e.target.value, amount: b ? b.outstanding_amount : form.amount });
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  <option value="">On-Account Payment</option>
                  {bills.filter((b) => !form.party_id || (b.party_id?.party_id || b.party_id) === form.party_id).map((b) => (
                    <option key={b.bill_id} value={b.bill_id}>
                      {b.bill_number} (O/S {formatINR(b.outstanding_amount)})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block font-medium text-slate-700 mb-1">Amount *</label>
              <input type="number" required min={1} step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Payment Mode</label>
              <select value={form.payment_mode} onChange={(e) => setForm({ ...form, payment_mode: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                {PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Paid From Account</label>
              <select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">Default Bank/Cash</option>
                {bankAccounts.map((a) => <option key={a.account_id} value={a.account_id}>{a.account_code} - {a.account_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">UTR / Cheque #</label>
              <input value={form.reference_number} onChange={(e) => setForm({ ...form, reference_number: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">{saving ? 'Posting...' : 'Post Payment'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
