import { useState } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { formatDate, formatINR, round2, toISODate } from '../../utils/formatters.js';

export default function Commissions() {
  const { state, enriched, saveCommission } = useERP();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    date: toISODate(),
    commissionType: 'Vendor Commission',
    direction: 'Receivable',
    partyType: 'Vendor',
    partyId: state.vendors[0]?.id || '',
    partyName: state.vendors[0]?.name || '',
    bookingId: state.bookings[0]?.id || '',
    calcBasis: 'Percentage',
    rate: 3,
    baseAmount: 50000,
    amount: 1500,
    status: 'Receivable',
    accountId: '1002',
    branchId: 'BR-JAI',
    notes: '',
  });

  const receivableTotal = round2(enriched.commissions.filter((c) => c.direction === 'Receivable').reduce((s, c) => s + Number(c.amount), 0));
  const receivedTotal = round2(enriched.commissions.filter((c) => c.status === 'Received').reduce((s, c) => s + Number(c.amount), 0));
  const payableTotal = round2(enriched.commissions.filter((c) => c.direction === 'Payable').reduce((s, c) => s + Number(c.amount), 0));

  const updateCalc = (patch) => {
    const next = { ...form, ...patch };
    const amt =
      next.calcBasis === 'Percentage'
        ? round2((Number(next.baseAmount || 0) * Number(next.rate || 0)) / 100)
        : round2(Number(next.rate || 0));
    setForm({ ...next, amount: amt });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    saveCommission(form);
    setOpen(false);
  };

  const columns = [
    { key: 'commissionNumber', header: 'Comm #', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.commissionNumber}</span> },
    { key: 'date', header: 'Date', sortable: true, render: (r) => <span className="font-mono-num">{formatDate(r.date)}</span> },
    { key: 'commissionType', header: 'Type', sortable: true },
    { key: 'partyName', header: 'Vendor / Agent / Staff', sortable: true },
    {
      key: 'calcBasis',
      header: 'Rule',
      render: (r) => (r.calcBasis === 'Percentage' ? `${r.rate}% of ${formatINR(r.baseAmount)}` : 'Fixed'),
    },
    { key: 'amount', header: 'Commission', align: 'right', sortable: true, render: (r) => <span className="font-semibold">{formatINR(r.amount)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Settle',
      render: (r) =>
        r.status === 'Receivable' || r.status === 'Payable' ? (
          <button
            type="button"
            onClick={() => saveCommission({ ...r, status: r.direction === 'Receivable' ? 'Received' : 'Paid' })}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-teal-600 text-white rounded hover:bg-teal-700"
          >
            <CheckCircle2 className="w-3 h-3" /> {r.direction === 'Receivable' ? 'Mark Received' : 'Mark Paid'}
          </button>
        ) : (
          <span className="text-[11px] text-slate-400">Settled</span>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Commissions Management"
        subtitle="Track vendor overrides, booking commissions, and employee/agent incentives"
        actions={
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
            <Plus className="w-3.5 h-3.5" /> Record Commission
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Total Vendor / Booking Commission</div>
          <div className="text-base font-semibold font-mono-num text-teal-700 mt-0.5">{formatINR(receivableTotal)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Commission Received</div>
          <div className="text-base font-semibold font-mono-num text-emerald-700 mt-0.5">{formatINR(receivedTotal)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Staff & Agent Commission Payouts</div>
          <div className="text-base font-semibold font-mono-num text-slate-900 mt-0.5">{formatINR(payableTotal)}</div>
        </div>
      </div>

      <DataTable
        data={enriched.commissions}
        columns={columns}
        searchPlaceholder="Search commission #, party..."
        searchKeys={['commissionNumber', 'commissionType', 'partyName']}
        filters={[
          { key: 'commissionType', label: 'Types', options: ['Vendor Commission', 'Booking Commission', 'Employee Commission', 'Agent Commission'] },
          { key: 'status', label: 'Statuses', options: ['Receivable', 'Received', 'Payable', 'Paid'] },
        ]}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record Commission Entry"
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" form="com-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">Save & Post</button>
          </>
        }
      >
        <form id="com-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Commission Type</label>
            <select
              value={form.commissionType}
              onChange={(e) => {
                const t = e.target.value;
                const isRec = t === 'Vendor Commission' || t === 'Booking Commission';
                const list = isRec ? state.vendors : state.employeesAgents;
                setForm({
                  ...form,
                  commissionType: t,
                  direction: isRec ? 'Receivable' : 'Payable',
                  status: isRec ? 'Receivable' : 'Payable',
                  partyId: list[0]?.id || '',
                  partyName: list[0]?.name || '',
                });
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            >
              {['Vendor Commission', 'Booking Commission', 'Employee Commission', 'Agent Commission'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Party</label>
            <select
              value={form.partyId}
              onChange={(e) => {
                const list = form.direction === 'Receivable' ? state.vendors : state.employeesAgents;
                const p = list.find((x) => x.id === e.target.value);
                setForm({ ...form, partyId: e.target.value, partyName: p?.name || '' });
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            >
              {(form.direction === 'Receivable' ? state.vendors : state.employeesAgents).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Calculation Basis</label>
            <select value={form.calcBasis} onChange={(e) => updateCalc({ calcBasis: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              <option value="Percentage">Percentage (%)</option>
              <option value="Fixed">Fixed Amount</option>
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">{form.calcBasis === 'Percentage' ? 'Rate (%)' : 'Fixed Amount (INR)'}</label>
            <input type="number" min="0" step="0.5" value={form.rate} onChange={(e) => updateCalc({ rate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium mb-1">Base Amount (INR)</label>
            <input type="number" min="0" value={form.baseAmount} onChange={(e) => updateCalc({ baseAmount: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium mb-1">Calculated Commission</label>
            <div className="px-3 py-2 bg-slate-100 border border-slate-200 rounded-md font-mono-num font-semibold">{formatINR(form.amount)}</div>
          </div>
          <div>
            <label className="block font-medium mb-1">Status</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {form.direction === 'Receivable' ? (
                <>
                  <option value="Receivable">Receivable (Accrued)</option>
                  <option value="Received">Received in Bank</option>
                </>
              ) : (
                <>
                  <option value="Payable">Payable (Accrued)</option>
                  <option value="Paid">Paid</option>
                </>
              )}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Bank Account</label>
            <select value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
}
