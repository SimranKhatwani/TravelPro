import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Pencil, Paperclip } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { EXPENSE_CATEGORIES, PAYMENT_MODES, formatDate, formatINR, round2, toISODate } from '../../utils/formatters.js';

const EMPTY_EXP = {
  date: toISODate(),
  category: 'Office Supplies',
  description: '',
  vendorName: '',
  amount: 0,
  gstRate: 18,
  paymentMode: 'Bank Transfer',
  paymentAccountId: '1002',
  branchId: 'BR-JAI',
  attachmentName: '',
};

export default function Expenses() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { state, enriched, saveExpense } = useERP();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_EXP);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setForm(EMPTY_EXP);
      setOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const totalBase = round2(enriched.expenses.reduce((s, e) => s + Number(e.amount || 0), 0));
  const totalGst = round2(enriched.expenses.reduce((s, e) => s + Number(e.gstAmount || 0), 0));

  const handleSubmit = (e) => {
    e.preventDefault();
    saveExpense({ ...form, amount: Number(form.amount), gstRate: Number(form.gstRate) });
    setOpen(false);
  };

  const columns = [
    { key: 'expenseNumber', header: 'Expense #', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.expenseNumber}</span> },
    { key: 'date', header: 'Date', sortable: true, render: (r) => <span className="font-mono-num">{formatDate(r.date)}</span> },
    { key: 'category', header: 'Category', sortable: true },
    {
      key: 'description',
      header: 'Description & Payee',
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.description}</div>
          <div className="text-[11px] text-slate-500">{r.vendorName || '-'} · {r.paymentMode}</div>
        </div>
      ),
    },
    { key: 'amount', header: 'Base Amt', align: 'right', sortable: true, render: (r) => formatINR(r.amount) },
    { key: 'gstAmount', header: 'GST ITC', align: 'right', render: (r) => formatINR(r.gstAmount) },
    { key: 'total', header: 'Total Paid', align: 'right', render: (r) => <span className="font-semibold">{formatINR(Number(r.amount) + Number(r.gstAmount || 0))}</span> },
    {
      key: 'attachmentName',
      header: 'Proof',
      render: (r) => (r.attachmentName ? <span className="inline-flex items-center gap-1 text-[11px] text-teal-700"><Paperclip className="w-3 h-3" /> {r.attachmentName}</span> : '-'),
    },
    {
      key: 'actions',
      header: 'Edit',
      render: (r) => (
        <button type="button" onClick={() => { setForm(r); setOpen(true); }} className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100">
          <Pencil className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Operating Expenses"
        subtitle="Track agency rent, payroll, software, marketing, utilities, and Input GST eligible expenses"
        actions={
          <button type="button" onClick={() => { setForm(EMPTY_EXP); setOpen(true); }} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
            <Plus className="w-3.5 h-3.5" /> Record Expense
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Total Base Expenses</div>
          <div className="text-base font-semibold font-mono-num mt-0.5">{formatINR(totalBase)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Input GST Claimable</div>
          <div className="text-base font-semibold font-mono-num text-teal-700 mt-0.5">{formatINR(totalGst)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Total Expense Outflow</div>
          <div className="text-base font-semibold font-mono-num mt-0.5">{formatINR(totalBase + totalGst)}</div>
        </div>
      </div>

      <DataTable
        data={enriched.expenses}
        columns={columns}
        searchPlaceholder="Search expense #, description, payee..."
        searchKeys={['expenseNumber', 'category', 'description', 'vendorName']}
        filters={[
          { key: 'category', label: 'Categories', options: EXPENSE_CATEGORIES },
          { key: 'paymentMode', label: 'Modes', options: PAYMENT_MODES },
        ]}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? `Edit Expense ${form.expenseNumber}` : 'Record Expense'}
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" form="exp-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">Save & Post</button>
          </>
        }
      >
        <form id="exp-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Date</label>
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block font-medium mb-1">Category</label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium mb-1">Description *</label>
            <input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block font-medium mb-1">Payee / Vendor Name</label>
            <input value={form.vendorName} onChange={(e) => setForm({ ...form, vendorName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block font-medium mb-1">Base Amount (INR) *</label>
            <input type="number" min="1" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium mb-1">GST %</label>
            <select value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Payment Mode</label>
            <select value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Paid From Account</label>
            <select value={form.paymentAccountId} onChange={(e) => setForm({ ...form, paymentAccountId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Attachment (Receipt / Bill)</label>
            <input
              type="file"
              onChange={(e) => setForm({ ...form, attachmentName: e.target.files?.[0]?.name || form.attachmentName })}
              className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-xs"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
