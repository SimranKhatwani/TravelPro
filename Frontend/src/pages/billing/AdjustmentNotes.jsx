/**
 * @fileoverview Adjustment Notes page in the Sales & Purchases billing module.
 * Issues Credit Notes against open Sales Invoices (reversing Output GST & AR) and
 * Debit Notes against open Purchase Bills (reversing Input ITC & AP).
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { formatDate, formatINR } from '../../utils/formatters.js';

/**
 * Tabbed Credit/Debit Adjustment Notes view synchronized with `?type=debit_note`.
 * Filters target invoices/bills to non-draft, non-cancelled documents with open balances.
 */
export default function AdjustmentNotes() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasPermission, activeBranchId, scopeQuery, showToast } = useERP();
  const canCreate = hasPermission('sales_purchases.create');

  const initialTab = searchParams.get('type') === 'debit_note' ? 'debit_note' : 'credit_note';
  const [noteType, setNoteType] = useState(initialTab);
  const [rows, setRows] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    target_invoice_id: '',
    target_bill_id: '',
    subtotal: 0,
    tax_rate: 5,
    reason: '',
  });

  /** Loads adjustment notes for the active type alongside open invoices and bills. */
  const loadData = async (activeType = noteType) => {
    setLoading(true);
    setError('');
    try {
      const [notesRes, invRes, billRes] = await Promise.all([
        api.get('/adjustment-notes', scopeQuery({ note_type: activeType })),
        api.get('/sales-invoices', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/purchase-bills', { limit: 100 }).catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(notesRes?.data) ? notesRes.data : []);
      const openInvs = (invRes?.data || []).filter(
        (i) => !['draft', 'cancelled'].includes(i.invoice_status) && i.outstanding_amount > 0
      );
      const openBills = (billRes?.data || []).filter(
        (b) => !['draft', 'cancelled'].includes(b.status) && b.outstanding_amount > 0
      );
      setInvoices(openInvs);
      setBills(openBills);
      setForm((p) => ({
        ...p,
        target_invoice_id: p.target_invoice_id || openInvs[0]?.invoice_id || '',
        target_bill_id: p.target_bill_id || openBills[0]?.bill_id || '',
      }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(noteType);
  }, [noteType, activeBranchId]);

  /** Switches between Credit Note and Debit Note tabs and updates `?type=`. */
  const handleTabSwitch = (nextType) => {
    setNoteType(nextType);
    setSearchParams(nextType === 'debit_note' ? { type: 'debit_note' } : {}, { replace: true });
  };

  /** Posts a new Credit or Debit Note with taxable subtotal and GST rate against its target doc. */
  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/adjustment-notes', {
        note_type: noteType,
        ...(noteType === 'credit_note'
          ? { target_invoice_id: form.target_invoice_id }
          : { target_bill_id: form.target_bill_id }),
        subtotal: Number(form.subtotal),
        tax_rate: Number(form.tax_rate || 0),
        reason: form.reason,
      });
      showToast(
        noteType === 'credit_note'
          ? 'Credit note posted against Sales Invoice'
          : 'Debit note posted against Purchase Bill'
      );
      setOpen(false);
      await loadData(noteType);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const isCredit = noteType === 'credit_note';

  const columns = [
    {
      key: 'note_number',
      header: isCredit ? 'Credit Note #' : 'Debit Note #',
      sortable: true,
      render: (r) => <span className="font-mono-num font-semibold">{r.note_number}</span>,
    },
    {
      key: 'note_date',
      header: 'Date',
      sortable: true,
      render: (r) => <span className="font-mono-num">{formatDate(r.note_date)}</span>,
    },
    {
      key: 'party',
      header: isCredit ? 'Customer' : 'Supplier',
      render: (r) => (
        <div>
          <div>{r.party_id?.party_name || '-'}</div>
          {(r.party_id?.GSTIN || r.party_id?.PAN) && (
            <div className="text-[11px] font-mono-num text-slate-500">
              {r.party_id?.GSTIN || ''}
              {r.party_id?.GSTIN && r.party_id?.PAN ? ' · ' : ''}
              {r.party_id?.PAN ? `PAN: ${r.party_id.PAN}` : ''}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'target',
      header: isCredit ? 'Target Invoice' : 'Target Bill',
      render: (r) => (
        <span className="font-mono-num">
          {isCredit ? r.target_invoice_id?.invoice_number || '-' : r.target_bill_id?.bill_number || '-'}
        </span>
      ),
    },
    { key: 'reason', header: 'Reason' },
    {
      key: 'tax_amount',
      header: isCredit ? 'GST Reversed' : 'ITC Reversed',
      align: 'right',
      render: (r) => formatINR(r.tax_amount),
    },
    {
      key: 'total_amount',
      header: isCredit ? 'Total Credit' : 'Total Debit',
      align: 'right',
      render: (r) => <span className="font-semibold">{formatINR(r.total_amount)}</span>,
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Adjustment Notes"
        subtitle="Issue Credit Notes (Sales Invoices) and Debit Notes (Purchase Bills) under unified AdjustmentNote accounting"
        actions={
          canCreate && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> {isCredit ? 'Issue Credit Note' : 'Issue Debit Note'}
            </button>
          )
        }
      />

      <div className="flex gap-2 border-b border-slate-200 text-xs font-medium">
        <button
          type="button"
          onClick={() => handleTabSwitch('credit_note')}
          className={`px-3 py-2 border-b-2 transition-colors ${
            isCredit ? 'border-teal-600 text-teal-700' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Credit Notes (Sales)
        </button>
        <button
          type="button"
          onClick={() => handleTabSwitch('debit_note')}
          className={`px-3 py-2 border-b-2 transition-colors ${
            !isCredit ? 'border-teal-600 text-teal-700' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Debit Notes (Purchases)
        </button>
      </div>

      <ErrorState message={error} onRetry={() => loadData(noteType)} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="note_id"
        loading={loading}
        searchPlaceholder={isCredit ? 'Search credit note #, reason...' : 'Search debit note #, reason...'}
        searchKeys={['note_number', 'reason']}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={isCredit ? 'Issue Customer Credit Note' : 'Issue Supplier Debit Note'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {isCredit ? (
            <div>
              <label className="block font-medium text-slate-700 mb-1">Target Sales Invoice *</label>
              <select
                required
                value={form.target_invoice_id}
                onChange={(e) => setForm({ ...form, target_invoice_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                <option value="">Select Open Sales Invoice</option>
                {invoices.map((i) => (
                  <option key={i.invoice_id} value={i.invoice_id}>
                    {i.invoice_number} · {i.party_id?.party_name} (O/S {formatINR(i.outstanding_amount)})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block font-medium text-slate-700 mb-1">Target Purchase Bill *</label>
              <select
                required
                value={form.target_bill_id}
                onChange={(e) => setForm({ ...form, target_bill_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                <option value="">Select Open Purchase Bill</option>
                {bills.map((b) => (
                  <option key={b.bill_id} value={b.bill_id}>
                    {b.bill_number} · {b.party_id?.party_name} (O/S {formatINR(b.outstanding_amount)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                {isCredit ? 'Taxable Credit *' : 'Taxable Debit *'}
              </label>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={form.subtotal}
                onChange={(e) => setForm({ ...form, subtotal: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tax Rate %</label>
              <input
                type="number"
                min={0}
                step="0.1"
                value={form.tax_rate}
                onChange={(e) => setForm({ ...form, tax_rate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Reason *</label>
            <input
              required
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder={isCredit ? 'Service downgrade / cancellation credit' : 'Supplier fare adjustment / discount'}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700">
              {isCredit ? 'Post Credit Note' : 'Post Debit Note'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
