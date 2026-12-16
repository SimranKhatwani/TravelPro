import { useEffect, useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { formatINR } from '../../utils/formatters.js';

const EMPTY_ACC = {
  account_code: '',
  account_name: '',
  account_type: 'Expense',
  account_group: 'Operating Expenses',
  opening_balance: 0,
  description: '',
};

export default function ChartOfAccounts() {
  const { hasPermission, activeBranchId, scopeQuery, showToast } = useERP();
  const canManage = hasPermission('accounting_taxation.manage') || hasPermission('accounting_taxation.create');

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_ACC);

  const loadAccounts = async () => {
    setLoading(true);
    setError('');
    try {
      const [accRes, tbRes] = await Promise.all([
        api.get('/accounts'),
        api.get('/reports/accounting/trial-balance', scopeQuery()).catch(() => ({ data: { rows: [] } })),
      ]);
      const tbMap = new Map((tbRes?.data?.rows || []).map((r) => [String(r.account_id), r]));
      const merged = (accRes?.data || []).map((acc) => {
        const tb = tbMap.get(String(acc.account_id));
        return {
          ...acc,
          period_debit: tb?.period_debit || 0,
          period_credit: tb?.period_credit || 0,
          closing_debit: tb?.closing_debit || 0,
          closing_credit: tb?.closing_credit || 0,
        };
      });
      setRows(merged);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, [activeBranchId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        account_code: form.account_code,
        account_name: form.account_name,
        account_type: form.account_type,
        account_group: form.account_group,
        opening_balance: Number(form.opening_balance || 0),
        description: form.description,
      };
      if (form.account_id) {
        await api.put(`/accounts/${form.account_id}`, payload);
        showToast('Account updated');
      } else {
        await api.post('/accounts', payload);
        showToast('Ledger account created');
      }
      setOpen(false);
      await loadAccounts();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { key: 'account_code', header: 'Code', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.account_code}</span> },
    { key: 'account_name', header: 'Account Name', sortable: true, render: (r) => <span className="font-medium text-slate-900">{r.account_name}</span> },
    { key: 'account_type', header: 'Type', sortable: true },
    { key: 'account_group', header: 'Group', sortable: true },
    { key: 'opening_balance', header: 'Opening', align: 'right', render: (r) => formatINR(r.opening_balance || 0) },
    { key: 'period_debit', header: 'Period Dr', align: 'right', render: (r) => formatINR(r.period_debit) },
    { key: 'period_credit', header: 'Period Cr', align: 'right', render: (r) => formatINR(r.period_credit) },
    {
      key: 'closing',
      header: 'Closing Balance',
      align: 'right',
      render: (r) => (
        <span className="font-semibold text-slate-900">
          {r.closing_debit > 0
            ? `${formatINR(r.closing_debit)} Dr`
            : r.closing_credit > 0
            ? `${formatINR(r.closing_credit)} Cr`
            : formatINR(0)}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (r) =>
              !r.is_system_account ? (
                <button
                  type="button"
                  onClick={() => {
                    setForm(r);
                    setOpen(true);
                  }}
                  className="p-1.5 text-slate-500 hover:bg-slate-100 rounded"
                  title="Edit Account"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              ) : (
                <span className="text-[10px] text-slate-400">System</span>
              ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="Chart of Accounts"
        subtitle="Hierarchical Assets, Liabilities, Equity, Income, and Expense ledgers reconciled from posted journals"
        actions={
          canManage && (
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_ACC);
                setOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> Add Account
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={loadAccounts} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="account_id"
        loading={loading}
        searchPlaceholder="Search account code, name, group..."
        searchKeys={['account_code', 'account_name', 'account_type', 'account_group']}
      />

      <Modal open={open} onClose={() => setOpen(false)} title={form.account_id ? 'Edit Ledger Account' : 'Create Ledger Account'} size="md">
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Account Code *</label>
              <input required readOnly={Boolean(form.account_id)} value={form.account_code} onChange={(e) => setForm({ ...form, account_code: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num read-only:bg-slate-100" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Account Type *</label>
              <select value={form.account_type} onChange={(e) => setForm({ ...form, account_type: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                {['Asset', 'Liability', 'Equity', 'Income', 'Expense'].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Account Name *</label>
              <input required value={form.account_name} onChange={(e) => setForm({ ...form, account_name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Account Group</label>
              <input value={form.account_group} onChange={(e) => setForm({ ...form, account_group: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Opening Balance</label>
              <input type="number" step="0.01" value={form.opening_balance} onChange={(e) => setForm({ ...form, opening_balance: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">{saving ? 'Saving...' : 'Save Account'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
