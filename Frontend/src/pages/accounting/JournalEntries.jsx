/**
 * @fileoverview Double-Entry Journal Entries page in the Accounting & Taxation module.
 * Supports viewing immutable journals, creating balanced manual vouchers (draft or posted),
 * posting drafts, and issuing equal-and-opposite reversal entries.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Eye, RotateCcw, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { formatDate, formatINR, round2, toISODate } from '../../utils/formatters.js';

/**
 * Journal Entries ledger view with server-side pagination, balanced line validation,
 * draft posting, and formal journal reversal confirmation.
 */
export default function JournalEntries() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasPermission, branches, activeBranchId, scopeQuery, showToast } = useERP();
  const canCreate = hasPermission('accounting_taxation.create');
  const canApprove = hasPermission('accounting_taxation.approve');

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [viewEntry, setViewEntry] = useState(null);
  const [reverseTarget, setReverseTarget] = useState(null);

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

  const [form, setForm] = useState({
    entry_date: toISODate(),
    branch_id: defaultBranchId,
    voucher_type: 'Journal',
    narration: '',
    post_immediately: true,
    lines: [
      { account_id: '', debit_amount: 0, credit_amount: 0, description: '' },
      { account_id: '', debit_amount: 0, credit_amount: 0, description: '' },
    ],
  });

  /** Loads paginated journal entries and Chart of Accounts options for manual entry lines. */
  const loadData = async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const [jeRes, accRes] = await Promise.all([
        api.get('/journal-entries', scopeQuery({ page: targetPage, limit: 10 })),
        api.get('/accounts').catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(jeRes?.data) ? jeRes.data : []);
      setPagination(jeRes?.pagination || null);
      const accs = Array.isArray(accRes?.data) ? accRes.data : [];
      setAccounts(accs);
      if (accs.length >= 2 && !form.lines[0].account_id) {
        setForm((p) => ({
          ...p,
          branch_id: defaultBranchId,
          lines: [
            { account_id: accs[0].account_id, debit_amount: 0, credit_amount: 0, description: '' },
            { account_id: accs[1].account_id, debit_amount: 0, credit_amount: 0, description: '' },
          ],
        }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(1);
    setPage(1);
  }, [activeBranchId]);

  useEffect(() => {
    if (searchParams.get('new') === '1' && canCreate) {
      setOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams]);

  // Compute live debit/credit totals and enforce double-entry balance within ₹0.01
  const totalDr = round2(form.lines.reduce((s, l) => s + Number(l.debit_amount || 0), 0));
  const totalCr = round2(form.lines.reduce((s, l) => s + Number(l.credit_amount || 0), 0));
  const isBalanced = Math.abs(totalDr - totalCr) <= 0.01 && totalDr > 0;

  /** Creates a manual journal entry as either a draft or immediately posted voucher. */
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/journal-entries', {
        branch_id: form.branch_id || null,
        entry_date: form.entry_date,
        voucher_type: form.voucher_type,
        narration: form.narration,
        post_immediately: Boolean(form.post_immediately),
        lines: form.lines.map((l) => ({
          account_id: l.account_id,
          debit_amount: Number(l.debit_amount || 0),
          credit_amount: Number(l.credit_amount || 0),
          description: l.description,
        })),
      });
      showToast(form.post_immediately ? 'Balanced journal posted' : 'Draft journal saved');
      setOpen(false);
      await loadData(page);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  /** Fetches full journal header and line items for the detail inspection modal. */
  const openDetail = async (id) => {
    try {
      const res = await api.get(`/journal-entries/${id}`);
      setViewEntry(res.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Posts an existing draft journal entry into the immutable general ledger. */
  const handlePostDraft = async (id) => {
    try {
      await api.post(`/journal-entries/${id}/post`, {});
      showToast('Draft journal posted');
      await loadData(page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const columns = [
    { key: 'entry_number', header: 'Journal #', sortable: true, render: (r) => <span className="font-mono-num font-semibold">{r.entry_number}</span> },
    { key: 'entry_date', header: 'Date', sortable: true, render: (r) => <span className="font-mono-num">{formatDate(r.entry_date)}</span> },
    { key: 'voucher_type', header: 'Voucher' },
    { key: 'source_type', header: 'Source' },
    { key: 'narration', header: 'Narration' },
    { key: 'total_debit', header: 'Debit', align: 'right', render: (r) => formatINR(r.total_debit) },
    { key: 'total_credit', header: 'Credit', align: 'right', render: (r) => formatINR(r.total_credit) },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => openDetail(r.journal_entry_id)} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded" title="View Journal Lines">
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canApprove && r.status === 'draft' && (
            <button type="button" onClick={() => handlePostDraft(r.journal_entry_id)} className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded" title="Post Draft Journal">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </button>
          )}
          {canApprove && r.status === 'posted' && (
            <button type="button" onClick={() => setReverseTarget(r)} className="p-1.5 text-amber-700 hover:bg-amber-50 rounded" title="Reverse Posted Journal">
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
        title="Journal Entries (Double-Entry)"
        subtitle="Immutable general journal ledger: create drafts, post balanced entries, and issue formal reversals"
        actions={
          canCreate && (
            <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
              <Plus className="w-3.5 h-3.5" /> Manual Journal Entry
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={() => loadData(page)} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="journal_entry_id"
        loading={loading}
        searchPlaceholder="Search entry #, narration..."
        searchKeys={['entry_number', 'narration', 'source_type']}
        serverPagination={
          pagination
            ? {
                ...pagination,
                onPageChange: (nextPage) => {
                  setPage(nextPage);
                  loadData(nextPage);
                },
              }
            : null
        }
      />

      <Modal open={open} onClose={() => setOpen(false)} title="Create Manual Journal Entry" size="xl">
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Entry Date</label>
              <input type="date" value={form.entry_date} onChange={(e) => setForm({ ...form, entry_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Voucher Type</label>
              <select value={form.voucher_type} onChange={(e) => setForm({ ...form, voucher_type: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="Journal">Journal</option>
                <option value="Contra">Contra</option>
                <option value="Adjustment">Adjustment</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Branch</label>
              <select value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">Default / Head Office</option>
                {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block font-medium text-slate-700 mb-1">Narration *</label>
              <input required value={form.narration} onChange={(e) => setForm({ ...form, narration: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-800">Journal Lines (Debits Must Equal Credits)</span>
              <button type="button" onClick={() => setForm((p) => ({ ...p, lines: [...p.lines, { account_id: accounts[0]?.account_id || '', debit_amount: 0, credit_amount: 0, description: '' }] }))} className="text-teal-700 hover:underline font-medium">
                + Add Line
              </button>
            </div>
            {form.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                <select value={line.account_id} onChange={(e) => { const lines = [...form.lines]; lines[idx].account_id = e.target.value; setForm({ ...form, lines }); }} className="col-span-2 sm:col-span-5 px-2 py-1.5 border border-slate-300 rounded bg-white">
                  <option value="">Select Account</option>
                  {accounts.map((a) => <option key={a.account_id} value={a.account_id}>{a.account_code} - {a.account_name}</option>)}
                </select>
                <input placeholder="Line description" value={line.description} onChange={(e) => { const lines = [...form.lines]; lines[idx].description = e.target.value; setForm({ ...form, lines }); }} className="col-span-2 sm:col-span-3 px-2 py-1.5 border border-slate-300 rounded bg-white" />
                <input type="number" min={0} step="0.01" placeholder="Debit" value={line.debit_amount} onChange={(e) => { const lines = [...form.lines]; lines[idx].debit_amount = e.target.value; setForm({ ...form, lines }); }} className="col-span-1 sm:col-span-2 px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                <input type="number" min={0} step="0.01" placeholder="Credit" value={line.credit_amount} onChange={(e) => { const lines = [...form.lines]; lines[idx].credit_amount = e.target.value; setForm({ ...form, lines }); }} className="col-span-1 sm:col-span-2 px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded border border-slate-200">
            <label className="inline-flex items-center gap-2 font-medium">
              <input type="checkbox" checked={form.post_immediately} onChange={(e) => setForm({ ...form, post_immediately: e.target.checked })} />
              Post Immediately (otherwise save as Draft)
            </label>
            <div className={`font-mono-num font-semibold ${isBalanced ? 'text-emerald-700' : 'text-red-700'}`}>
              Total Dr: {formatINR(totalDr)} | Total Cr: {formatINR(totalCr)} {isBalanced ? '✓ Balanced' : '✕ Unbalanced'}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={saving || (form.post_immediately && !isBalanced)} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md disabled:opacity-50">
              {saving ? 'Saving...' : form.post_immediately ? 'Post Journal' : 'Save Draft'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(viewEntry)} onClose={() => setViewEntry(null)} title={`Journal ${viewEntry?.entry_number || ''}`} size="lg">
        {viewEntry && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap justify-between items-start gap-2 bg-slate-50 p-3 rounded border border-slate-200">
              <div className="min-w-0">
                <div>Date: <strong className="font-mono-num">{formatDate(viewEntry.entry_date)}</strong> · {viewEntry.voucher_type}</div>
                <div className="text-slate-600 mt-0.5 break-words">{viewEntry.narration}</div>
              </div>
              <StatusLabel status={viewEntry.status} />
            </div>
            <div className="md:hidden border border-slate-200 rounded divide-y divide-slate-100">
              {(viewEntry.lines || []).map((l) => (
                <div key={l.journal_line_id} className="p-2.5 space-y-1">
                  <div className="font-medium text-slate-900 break-words">{l.account_id?.account_code} - {l.account_id?.account_name}</div>
                  {l.description && <div className="text-slate-500 break-words">{l.description}</div>}
                  <div className="flex justify-between font-mono-num pt-1">
                    <span>Dr: <strong>{formatINR(l.debit_amount)}</strong></span>
                    <span>Cr: <strong>{formatINR(l.credit_amount)}</strong></span>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block border border-slate-200 rounded overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-3 py-2">Account</th>
                    <th className="px-3 py-2">Description</th>
                    <th className="px-3 py-2 text-right">Debit</th>
                    <th className="px-3 py-2 text-right">Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(viewEntry.lines || []).map((l) => (
                    <tr key={l.journal_line_id}>
                      <td className="px-3 py-2 font-medium">{l.account_id?.account_code} - {l.account_id?.account_name}</td>
                      <td className="px-3 py-2">{l.description || '-'}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{formatINR(l.debit_amount)}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{formatINR(l.credit_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title="Reverse Posted Journal Entry"
        message={`Create an equal & opposite Reversal Journal for ${reverseTarget?.entry_number}? Original posted records remain immutable.`}
        confirmLabel="Create Reversal Entry"
        requireReason
        onConfirm={async (reason) => {
          try {
            await api.post(`/journal-entries/${reverseTarget.journal_entry_id}/reverse`, { reason });
            showToast('Reversal journal entry posted');
            await loadData(page);
          } catch (err) {
            showToast(err.message, 'error');
          }
        }}
      />
    </div>
  );
}
