/**
 * @fileoverview Financial Management view for recording and listing operating expenses with Input GST (ITC).
 */
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import DataTable from '../ui/DataTable.jsx';
import Modal from '../ui/Modal.jsx';
import StatusLabel from '../ui/StatusLabel.jsx';
import { ErrorState } from '../ui/StateBanner.jsx';
import { EXPENSE_CATEGORIES, PAYMENT_MODES, formatDate, formatINR, round2 } from '../../utils/formatters.js';

/**
 * Displays operating expense transactions and provides a modal to post new expenses with Input GST.
 * @param {object} props
 * @param {boolean} [props.openNew=false] - Auto-opens the expense modal when triggered via Quick Create.
 * @param {Function} [props.onConsumeNew] - Callback invoked after consuming `openNew`.
 * @returns {JSX.Element}
 */
export default function ExpensesView({ openNew = false, onConsumeNew }) {
  const { hasPermission, branches, activeBranchId, scopeQuery, showToast } = useERP();
  const canCreate = hasPermission('financial_management.create');

  const [rows, setRows] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

  const [form, setForm] = useState({
    expense_category: 'Office Supplies',
    description: '',
    amount: 0,
    gstRate: 18,
    payment_mode: 'Bank Transfer',
    account_id: '',
    branch_id: defaultBranchId,
    reference_number: '',
  });

  // Loads branch/FY-scoped expense transactions alongside cash/bank accounts for payment selection.
  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [expRes, accRes] = await Promise.all([
        api.get('/transactions', scopeQuery({ transaction_type: 'expense', limit: 50 })),
        api.get('/accounts').catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(expRes?.data) ? expRes.data : []);
      const banks = (accRes?.data || []).filter((a) => ['Cash & Cash Equivalents', 'Bank Accounts'].includes(a.account_group));
      setBankAccounts(banks);
      if (banks[0] && !form.account_id) {
        setForm((p) => ({ ...p, account_id: banks[0].account_id, branch_id: defaultBranchId }));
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

  useEffect(() => {
    if (openNew && canCreate) {
      setOpen(true);
      onConsumeNew?.();
    }
  }, [openNew]);

  // Computes Input GST from base amount and posts the expense transaction to the ledger.
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const base = Number(form.amount);
      const gstAmt = round2((base * Number(form.gstRate || 0)) / 100);
      await api.post('/transactions', {
        transaction_type: 'expense',
        expense_category: form.expense_category,
        description: form.description || form.expense_category,
        amount: base,
        tax_amount: gstAmt,
        payment_mode: form.payment_mode,
        account_id: form.account_id || null,
        branch_id: form.branch_id || null,
        reference_number: form.reference_number,
      });
      showToast('Operating expense posted with balanced journal & Input GST');
      setOpen(false);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { key: 'transaction_number', header: 'Expense #', render: (r) => <span className="font-mono-num font-semibold">{r.transaction_number}</span> },
    { key: 'transaction_date', header: 'Date', render: (r) => <span className="font-mono-num">{formatDate(r.transaction_date)}</span> },
    { key: 'expense_category', header: 'Category' },
    { key: 'description', header: 'Description' },
    { key: 'amount', header: 'Base', align: 'right', render: (r) => formatINR(r.amount) },
    { key: 'tax_amount', header: 'Input GST', align: 'right', render: (r) => formatINR(r.tax_amount) },
    { key: 'total_amount', header: 'Total', align: 'right', render: (r) => <span className="font-semibold">{formatINR(r.total_amount)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          Record branch &amp; administrative expenses with automated Input GST (ITC) and Cash/Bank postings.
        </div>
        {canCreate && (
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
            <Plus className="w-3.5 h-3.5" /> Record Expense
          </button>
        )}
      </div>

      <ErrorState message={error} onRetry={loadData} />

      <DataTable data={rows} columns={columns} rowKey="transaction_id" loading={loading} searchPlaceholder="Search expense #, description..." searchKeys={['transaction_number', 'expense_category', 'description']} />

      <Modal open={open} onClose={() => setOpen(false)} title="Record Operating Expense" size="md">
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Expense Category *</label>
              <select value={form.expense_category} onChange={(e) => setForm({ ...form, expense_category: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Branch</label>
              <select value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">Default Branch</option>
                {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Description (Optional)</label>
              <input placeholder="Optional description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Base Amount *</label>
              <input type="number" required min={1} step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Input GST Rate %</label>
              <input type="number" min={0} value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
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
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">{saving ? 'Posting...' : 'Post Expense'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
