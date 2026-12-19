/**
 * @fileoverview Chart of Accounts page in the Accounting & Taxation module.
 * Lists tenant ledger accounts merged with live Trial Balance period/closing figures,
 * and supports creating, editing, deleting non-system accounts, and drilling into ledgers.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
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
  status: 'active',
};

/**
 * Chart of Accounts management component with RBAC-gated CRUD modals and
 * Trial Balance reconciliation.
 */
export default function ChartOfAccounts() {
  const navigate = useNavigate();
  const { hasPermission, activeBranchId, activeFinancialYear, scopeQuery, showToast } = useERP();
  const canManage = hasPermission('accounting_taxation.manage') || hasPermission('accounting_taxation.create');
  const canEditOrDelete = hasPermission('accounting_taxation.manage');

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_ACC);
  const [deleteTarget, setDeleteTarget] = useState(null);

  /**
   * Fetches `/accounts` and `/reports/accounting/trial-balance` in parallel, then merges
   * period Dr/Cr and closing Dr/Cr totals onto each account row by `account_id`.
   */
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
  }, [activeBranchId, activeFinancialYear]);

  /** Creates a new ledger account or updates an existing account (status/name/opening). */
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
        ...(form.account_id ? { status: form.status || 'active' } : {}),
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

  /** Permanently deletes an account that has no posted journal entries. */
  const handleDeleteAccount = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/accounts/${deleteTarget.account_id}`);
      showToast(`Deleted account ${deleteTarget.account_code} - ${deleteTarget.account_name}`);
      await loadAccounts();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const columns = [
    {
      key: 'account_code',
      header: 'Code',
      sortable: true,
      render: (r) => <span className="font-mono-num font-bold text-slate-900">{r.account_code}</span>,
    },
    {
      key: 'account_name',
      header: 'Account Name',
      sortable: true,
      render: (r) => <span className="font-semibold text-slate-900">{r.account_name}</span>,
    },
    {
      key: 'account_type',
      header: 'Type / Group',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-slate-800">{r.account_type}</div>
          {r.account_group && <div className="text-[11px] text-slate-500 leading-tight">{r.account_group}</div>}
        </div>
      ),
    },
    {
      key: 'opening_balance',
      header: 'Opening',
      align: 'right',
      render: (r) => <span className="font-mono-num">{formatINR(r.opening_balance || 0)}</span>,
    },
    {
      key: 'period_debit',
      header: 'Period Dr',
      align: 'right',
      render: (r) => <span className="font-mono-num">{formatINR(r.period_debit)}</span>,
    },
    {
      key: 'period_credit',
      header: 'Period Cr',
      align: 'right',
      render: (r) => <span className="font-mono-num">{formatINR(r.period_credit)}</span>,
    },
    {
      key: 'closing',
      header: 'Closing',
      align: 'right',
      render: (r) => (
        <span className="font-bold font-mono-num text-slate-900">
          {r.closing_debit > 0
            ? `${formatINR(r.closing_debit)} Dr`
            : r.closing_credit > 0
            ? `${formatINR(r.closing_credit)} Cr`
            : formatINR(0)}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => navigate(`/accounting/books?book=general-ledger&account_id=${r.account_id}`)}
            className="p-1.5 text-teal-700 hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
            title="View Account Ledger"
            aria-label="View Account Ledger"
          >
            <BookOpen className="w-4 h-4" />
          </button>
          {canEditOrDelete && (
            <>
              <button
                type="button"
                onClick={() => {
                  setForm({
                    account_id: r.account_id,
                    account_code: r.account_code,
                    account_name: r.account_name,
                    account_type: r.account_type,
                    account_group: r.account_group || '',
                    opening_balance: r.opening_balance || 0,
                    description: r.description || '',
                    status: r.status || 'active',
                    is_system_account: Boolean(r.is_system_account),
                  });
                  setOpen(true);
                }}
                className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                title="Edit Account"
                aria-label="Edit Account"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(r)}
                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                title="Delete Account"
                aria-label="Delete Account"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Chart of Accounts"
        subtitle="Tenant ledger accounts stored in MongoDB and reconciled with posted journal balances"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAccounts}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold text-slate-700 bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 shadow-xs transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 text-slate-500" /> Refresh
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setForm(EMPTY_ACC);
                  setOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Account
              </button>
            )}
          </div>
        }
      />

      <ErrorState message={error} onRetry={loadAccounts} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="account_id"
        loading={loading}
        compact
        noHorizontalScroll
        searchPlaceholder="Search account code, name, group..."
        searchKeys={['account_code', 'account_name', 'account_type', 'account_group']}
        emptyTitle="No ledger accounts found"
        emptyDescription="Create a ledger account in the database to track balances and journal postings."
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.account_id ? 'Edit Ledger Account' : 'Create Ledger Account'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Account Code *</label>
              <input
                required
                readOnly={Boolean(form.account_id)}
                value={form.account_code}
                onChange={(e) => setForm({ ...form, account_code: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl font-mono-num read-only:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Account Type *</label>
              <select
                disabled={Boolean(form.account_id)}
                value={form.account_type}
                onChange={(e) => setForm({ ...form, account_type: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl disabled:bg-slate-100"
              >
                {['Asset', 'Liability', 'Equity', 'Income', 'Expense'].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Account Name *</label>
              <input
                required
                value={form.account_name}
                onChange={(e) => setForm({ ...form, account_name: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Account Group</label>
              <input
                value={form.account_group}
                onChange={(e) => setForm({ ...form, account_group: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Opening Balance (₹)</label>
              <input
                type="number"
                step="0.01"
                value={form.opening_balance}
                onChange={(e) => setForm({ ...form, opening_balance: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl font-mono-num"
              />
            </div>
            {form.account_id && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Status</label>
                <select
                  value={form.status || 'active'}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-100">
            <div>
              {form.account_id && !form.is_system_account && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setDeleteTarget(form);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" /> Delete Account
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm bg-teal-600 text-white font-semibold rounded-xl hover:bg-teal-700 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Account'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteAccount}
        title="Delete Ledger Account"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.account_code} - ${deleteTarget.account_name}" permanently from the database? Accounts with posted journal entries cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Account"
      />
    </div>
  );
}
