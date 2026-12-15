import { useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { formatINR } from '../../utils/formatters.js';

const EMPTY_ACC = {
  code: '',
  name: '',
  type: 'Expense',
  group: 'Indirect Expenses',
  openingBalance: 0,
};

export default function ChartOfAccounts() {
  const { enriched, saveAccount } = useERP();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_ACC);

  const handleSubmit = (e) => {
    e.preventDefault();
    saveAccount({ ...form, openingBalance: Number(form.openingBalance || 0) });
    setOpen(false);
  };

  const columns = [
    { key: 'code', header: 'Code', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.code}</span> },
    { key: 'name', header: 'Account Name', sortable: true, render: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
    { key: 'type', header: 'Account Type', sortable: true },
    { key: 'group', header: 'Sub-Group', sortable: true },
    { key: 'openingBalance', header: 'Opening Bal.', align: 'right', render: (r) => formatINR(r.openingBalance) },
    { key: 'periodDebit', header: 'Total Debit', align: 'right', render: (r) => formatINR(r.periodDebit) },
    { key: 'periodCredit', header: 'Total Credit', align: 'right', render: (r) => formatINR(r.periodCredit) },
    {
      key: 'netBalance',
      header: 'Closing Balance',
      align: 'right',
      sortable: true,
      render: (r) => (
        <span className="font-semibold text-slate-900">
          {formatINR(Math.abs(r.netBalance))} {r.netBalance >= 0 ? (r.normalBalance === 'Debit' ? 'Dr' : 'Cr') : r.normalBalance === 'Debit' ? 'Cr' : 'Dr'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <button
          type="button"
          onClick={() => {
            setForm(r);
            setOpen(true);
          }}
          className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          title="Edit Account"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Chart of Accounts"
        subtitle="Double-entry ledger accounts across Assets, Liabilities, Equity, Income, and Expenses"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_ACC);
              setOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
          >
            <Plus className="w-3.5 h-3.5" /> New Ledger Account
          </button>
        }
      />

      <DataTable
        data={enriched.statements.balances}
        columns={columns}
        searchPlaceholder="Search account code, name, group..."
        searchKeys={['code', 'name', 'type', 'group']}
        filters={[{ key: 'type', label: 'Account Types', options: ['Asset', 'Liability', 'Equity', 'Income', 'Expense'] }]}
        defaultPageSize={25}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Ledger Account' : 'Create Ledger Account'}
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" form="coa-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">
              Save Account
            </button>
          </>
        }
      >
        <form id="coa-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Account Code *</label>
            <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Account Name *</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Account Type</label>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              {['Asset', 'Liability', 'Equity', 'Income', 'Expense'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Group</label>
            <input value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Opening Balance (INR)</label>
            <input type="number" value={form.openingBalance} onChange={(e) => setForm({ ...form, openingBalance: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
        </form>
      </Modal>
    </div>
  );
}
