/**
 * @fileoverview Financial Management view for booking payment receipts (with PDF download/print)
 * and direct customer receipt / advance ledger entries.
 */
import { useEffect, useState } from 'react';
import { FileDown, Plus, Printer } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import DataTable from '../ui/DataTable.jsx';
import Modal from '../ui/Modal.jsx';
import StatusLabel from '../ui/StatusLabel.jsx';
import { ErrorState } from '../ui/StateBanner.jsx';
import { PAYMENT_MODES, formatDate, formatINR } from '../../utils/formatters.js';

/**
 * Manages customer payment receipts, PDF receipt downloads/printing, and invoice-allocated receipts.
 * @param {object} props
 * @param {boolean} [props.openNew=false] - Auto-opens the receipt modal when triggered via Quick Create.
 * @param {Function} [props.onConsumeNew] - Callback invoked after consuming `openNew`.
 * @returns {JSX.Element}
 */
export default function ReceiptsView({ openNew = false, onConsumeNew }) {
  const { hasPermission, branches, activeBranchId, scopeQuery, showToast } = useERP();
  const canCreate = hasPermission('financial_management.create');

  const [tab, setTab] = useState('demo_payments');
  const [payments, setPayments] = useState([]);
  const [txRows, setTxRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [customers, setCustomers] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);

  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    transaction_type: 'receipt',
    party_id: '',
    invoice_id: '',
    branch_id: '',
    payment_mode: 'Bank Transfer',
    account_id: '',
    amount: 0,
    reference_number: '',
    description: '',
  });

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

  // Loads booking payments, receipt/advance transactions, customer parties, open invoices, and cash/bank accounts.
  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [payRes, txRes, advRes, pRes, invRes, accRes] = await Promise.all([
        api.get('/payments', scopeQuery({ limit: 50 })).catch(() => ({ data: [] })),
        api.get('/transactions', scopeQuery({ transaction_type: 'receipt', limit: 50 })),
        api.get('/transactions', scopeQuery({ transaction_type: 'advance_received', limit: 50 })).catch(() => ({ data: [] })),
        api.get('/parties', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/sales-invoices', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/accounts').catch(() => ({ data: [] })),
      ]);
      setPayments(Array.isArray(payRes?.data) ? payRes.data : []);
      setTxRows([...(txRes?.data || []), ...(advRes?.data || [])]);
      const custList = (pRes?.data || []).filter((p) => ['customer', 'corporate', 'agent'].includes(p.party_type));
      setCustomers(custList);
      setInvoices((invRes?.data || []).filter((i) => !['draft', 'cancelled'].includes(i.invoice_status) && i.outstanding_amount > 0));
      const banks = (accRes?.data || []).filter((a) => ['Cash & Cash Equivalents', 'Bank Accounts'].includes(a.account_group));
      setBankAccounts(banks);
      if (custList[0] && !form.party_id) {
        setForm((p) => ({ ...p, party_id: custList[0].party_id, branch_id: defaultBranchId, account_id: banks[0]?.account_id || '' }));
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

  // Posts a direct customer receipt or advance, optionally allocating the amount to an open SalesInvoice.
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
        description: form.description || 'Customer receipt',
        allocations:
          form.transaction_type === 'receipt' && form.invoice_id
            ? [{ target_type: 'SalesInvoice', target_invoice_id: form.invoice_id, allocated_amount: Number(form.amount) }]
            : [],
      });
      showToast('Customer receipt posted & allocated');
      setOpen(false);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const payCols = [
    { key: 'payment_reference', header: 'Payment Ref', render: (r) => <span className="font-mono-num font-semibold">{r.payment_reference}</span> },
    { key: 'receipt_number', header: 'Receipt #', render: (r) => <span className="font-mono-num text-teal-700">{r.receipt_number || '-'}</span> },
    { key: 'party', header: 'Customer', render: (r) => r.party_id?.party_name || '-' },
    { key: 'booking', header: 'Booking / Invoice', render: (r) => `${r.booking_id?.booking_number || '-'} · ${r.invoice_id?.invoice_number || '-'}` },
    { key: 'payment_method', header: 'Method' },
    { key: 'amount', header: 'Amount', align: 'right', render: (r) => <span className="font-semibold">{formatINR(r.amount)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Receipt PDF / Print',
      render: (r) =>
        ['SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(r.status) ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => api.download(`/payments/${r.payment_id}/receipt-pdf`, `${r.receipt_number || r.payment_reference}.pdf`)}
              className="p-1.5 text-teal-700 hover:bg-teal-50 rounded cursor-pointer"
              title="Download Receipt PDF"
            >
              <FileDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => api.printPdf(`/payments/${r.payment_id}/receipt-pdf`).catch((err) => showToast(err.message, 'error'))}
              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
              title="Print Receipt"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          '-'
        ),
    },
  ];

  const txCols = [
    { key: 'transaction_number', header: 'Tx #', render: (r) => <span className="font-mono-num font-semibold">{r.transaction_number}</span> },
    { key: 'transaction_date', header: 'Date', render: (r) => <span className="font-mono-num">{formatDate(r.transaction_date)}</span> },
    { key: 'transaction_type', header: 'Type', render: (r) => <span className="capitalize">{r.transaction_type.replace('_', ' ')}</span> },
    { key: 'party', header: 'Customer', render: (r) => r.party_id?.party_name || '-' },
    { key: 'payment_mode', header: 'Mode' },
    { key: 'total_amount', header: 'Amount', align: 'right', render: (r) => <span className="font-semibold text-emerald-700">{formatINR(r.total_amount)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('demo_payments')}
            className={`px-3 py-1.5 rounded-md border ${tab === 'demo_payments' ? 'bg-teal-50 border-teal-200 text-teal-800' : 'bg-white border-slate-200 text-slate-600'}`}
          >
            Booking Payments ({payments.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('transactions')}
            className={`px-3 py-1.5 rounded-md border ${tab === 'transactions' ? 'bg-teal-50 border-teal-200 text-teal-800' : 'bg-white border-slate-200 text-slate-600'}`}
          >
            Financial Receipt &amp; Advance Ledger ({txRows.length})
          </button>
        </div>

        {canCreate && (
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
            <Plus className="w-3.5 h-3.5" /> Record Direct Receipt
          </button>
        )}
      </div>

      <ErrorState message={error} onRetry={loadData} />

      {tab === 'demo_payments' ? (
        <DataTable data={payments} columns={payCols} rowKey="payment_id" loading={loading} searchPlaceholder="Search payment ref, receipt #..." searchKeys={['payment_reference', 'receipt_number']} />
      ) : (
        <DataTable data={txRows} columns={txCols} rowKey="transaction_id" loading={loading} searchPlaceholder="Search transaction #..." searchKeys={['transaction_number', 'reference_number']} />
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Record Customer Receipt / Advance" size="md">
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Type</label>
              <select value={form.transaction_type} onChange={(e) => setForm({ ...form, transaction_type: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="receipt">Customer Receipt</option>
                <option value="advance_received">Customer Advance</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Customer *</label>
              <select required value={form.party_id} onChange={(e) => setForm({ ...form, party_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">Select Customer</option>
                {customers.map((c) => <option key={c.party_id} value={c.party_id}>{c.party_name}</option>)}
              </select>
            </div>
            {form.transaction_type === 'receipt' && (
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Allocate to Open Invoice (Optional)</label>
                <select
                  value={form.invoice_id}
                  onChange={(e) => {
                    const inv = invoices.find((i) => i.invoice_id === e.target.value);
                    setForm({ ...form, invoice_id: e.target.value, amount: inv ? inv.outstanding_amount : form.amount });
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  <option value="">Unallocated / On-Account</option>
                  {invoices.filter((i) => !form.party_id || (i.party_id?.party_id || i.party_id) === form.party_id).map((i) => (
                    <option key={i.invoice_id} value={i.invoice_id}>
                      {i.invoice_number} (O/S {formatINR(i.outstanding_amount)})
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
              <label className="block font-medium text-slate-700 mb-1">Deposit Account</label>
              <select value={form.account_id} onChange={(e) => setForm({ ...form, account_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">Default Bank/Cash</option>
                {bankAccounts.map((a) => <option key={a.account_id} value={a.account_id}>{a.account_code} - {a.account_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Reference #</label>
              <input value={form.reference_number} onChange={(e) => setForm({ ...form, reference_number: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">{saving ? 'Posting...' : 'Post Receipt'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
