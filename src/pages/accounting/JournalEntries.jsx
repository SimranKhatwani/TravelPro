import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Eye, RotateCcw, Trash2 } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { formatDate, formatINR, round2, toISODate } from '../../utils/formatters.js';

export default function JournalEntries() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { state, enriched, postManualJournalEntry, reverseJournalEntry } = useERP();
  const [open, setOpen] = useState(false);
  const [viewEntry, setViewEntry] = useState(null);
  const [reverseTarget, setReverseTarget] = useState(null);
  const [form, setForm] = useState({
    date: toISODate(),
    voucherType: 'Journal',
    narration: '',
    lines: [
      { accountId: '5002', debit: 0, credit: 0 },
      { accountId: '1001', debit: 0, credit: 0 },
    ],
  });

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const totalDr = round2(form.lines.reduce((s, l) => s + Number(l.debit || 0), 0));
  const totalCr = round2(form.lines.reduce((s, l) => s + Number(l.credit || 0), 0));

  const handleSubmit = (e) => {
    e.preventDefault();
    const ok = postManualJournalEntry(form);
    if (ok) {
      setOpen(false);
      setForm({
        date: toISODate(),
        voucherType: 'Journal',
        narration: '',
        lines: [
          { accountId: '5002', debit: 0, credit: 0 },
          { accountId: '1001', debit: 0, credit: 0 },
        ],
      });
    }
  };

  const columns = [
    { key: 'voucherNo', header: 'Voucher #', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.voucherNo}</span> },
    { key: 'date', header: 'Date', sortable: true, render: (r) => <span className="font-mono-num">{formatDate(r.date)}</span> },
    { key: 'voucherType', header: 'Voucher Type', sortable: true },
    { key: 'narration', header: 'Narration' },
    { key: 'totalAmount', header: 'Amount (Dr = Cr)', align: 'right', sortable: true, render: (r) => <span className="font-semibold">{formatINR(r.totalAmount)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status || 'Posted'} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setViewEntry(r)} className="p-1.5 rounded text-slate-500 hover:text-teal-700 hover:bg-slate-100" title="View Lines">
            <Eye className="w-3.5 h-3.5" />
          </button>
          {r.status !== 'Reversed' && (
            <button type="button" onClick={() => setReverseTarget(r)} className="p-1.5 rounded text-slate-500 hover:text-amber-700 hover:bg-slate-100" title="Reverse Entry">
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Journal Entries & Vouchers"
        subtitle="Double-entry accounting register across Sales, Purchase, Receipt, Payment, Contra, and Manual Journals"
        actions={
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
            <Plus className="w-3.5 h-3.5" /> Post Journal Voucher
          </button>
        }
      />

      <DataTable
        data={enriched.journalEntries}
        columns={columns}
        searchPlaceholder="Search voucher #, narration, reference..."
        searchKeys={['voucherNo', 'narration', 'voucherType', 'referenceNumber']}
        filters={[{ key: 'voucherType', label: 'Voucher Types', options: ['Sales', 'Purchase', 'Receipt', 'Payment', 'Contra', 'Credit Note', 'Debit Note', 'Journal'] }]}
        defaultPageSize={25}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Post Balanced Journal Voucher"
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" form="je-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">Post Voucher</button>
          </>
        }
      >
        <form id="je-form" onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Date</label>
              <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium mb-1">Voucher Type</label>
              <select value={form.voucherType} onChange={(e) => setForm({ ...form, voucherType: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
                {['Journal', 'Contra', 'Receipt', 'Payment'].map((t) => <option key={t} value={t}>{t} Voucher</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Narration *</label>
              <input required value={form.narration} onChange={(e) => setForm({ ...form, narration: e.target.value })} placeholder="Being adjustment for..." className="w-full px-3 py-2 border border-slate-300 rounded-md" />
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="flex justify-between items-center">
              <span className="font-semibold">Debit & Credit Lines</span>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, lines: [...p.lines, { accountId: '1002', debit: 0, credit: 0 }] }))}
                className="text-teal-700 hover:underline"
              >
                + Add Line
              </button>
            </div>
            {form.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                <select
                  value={line.accountId}
                  onChange={(e) => setForm({ ...form, lines: form.lines.map((l, i) => (i === idx ? { ...l, accountId: e.target.value } : l)) })}
                  className="col-span-6 px-2 py-1.5 bg-white border border-slate-300 rounded"
                >
                  {state.chartOfAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.code} - {a.name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Debit"
                  value={line.debit}
                  onChange={(e) => setForm({ ...form, lines: form.lines.map((l, i) => (i === idx ? { ...l, debit: e.target.value, credit: Number(e.target.value) > 0 ? 0 : l.credit } : l)) })}
                  className="col-span-2 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono-num text-right"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Credit"
                  value={line.credit}
                  onChange={(e) => setForm({ ...form, lines: form.lines.map((l, i) => (i === idx ? { ...l, credit: e.target.value, debit: Number(e.target.value) > 0 ? 0 : l.debit } : l)) })}
                  className="col-span-3 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono-num text-right"
                />
                {form.lines.length > 2 && (
                  <button type="button" onClick={() => setForm({ ...form, lines: form.lines.filter((_, i) => i !== idx) })} className="col-span-1 text-red-600 flex justify-center">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className={`p-3 rounded border flex justify-between font-mono-num font-semibold ${Math.abs(totalDr - totalCr) < 0.05 && totalDr > 0 ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
            <span>Total Debit: {formatINR(totalDr)}</span>
            <span>Total Credit: {formatINR(totalCr)}</span>
            <span>Difference: {formatINR(Math.abs(totalDr - totalCr))}</span>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(viewEntry)} onClose={() => setViewEntry(null)} title={`Voucher ${viewEntry?.voucherNo || ''}`} subtitle={viewEntry ? `${viewEntry.voucherType} · ${formatDate(viewEntry.date)}` : ''} size="lg">
        {viewEntry && (
          <div className="space-y-3 text-xs">
            <p className="text-slate-700"><span className="font-semibold">Narration:</span> {viewEntry.narration}</p>
            <table className="w-full border border-slate-200">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-left">Account</th>
                  <th className="px-3 py-2 text-left">Party</th>
                  <th className="px-3 py-2 text-right">Debit</th>
                  <th className="px-3 py-2 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(viewEntry.lines || []).map((l, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2 font-medium">{l.accountId} · {l.accountName}</td>
                    <td className="px-3 py-2 text-slate-500">{l.partyName || '-'}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{l.debit > 0 ? formatINR(l.debit) : '-'}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{l.credit > 0 ? formatINR(l.credit) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        onConfirm={(reason) => reverseJournalEntry(reverseTarget.id, reason)}
        title="Reverse Posted Journal Entry"
        message={`Posted entries cannot be deleted. Reversing ${reverseTarget?.voucherNo} will generate an equal and opposite contra journal entry.`}
        confirmLabel="Post Reversal"
        requireReason
        reasonLabel="Reversal Reason"
      />
    </div>
  );
}
