/**
 * @fileoverview Sales Invoices page in the Sales & Purchases billing module.
 * Handles draft creation, editing/deletion, issuing GST & Outbound Tour TCS (206C(1G))
 * Tax Invoices, inline Credit Note issuance, invoice cancellation with journal reversal,
 * and PDF download/printing.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Eye, Pencil, FileDown, Printer, CheckCircle2, XCircle, FileMinus2, Trash2 } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { INDIAN_STATES, TRAVEL_SERVICE_TYPES, formatDate, formatINR, toISODate } from '../../utils/formatters.js';

/**
 * Sales Invoices management view supporting Place-of-Supply GST split (CGST+SGST vs IGST),
 * optional TCS calculation, draft-to-issued posting, and credit note adjustments.
 */
export default function SalesInvoices() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasPermission, branches, activeBranchId, scopeQuery, showToast } = useERP();

  const canCreate = hasPermission('sales_purchases.create');
  const canEdit = hasPermission('sales_purchases.edit');
  const canDelete = hasPermission('sales_purchases.delete');
  const canApprove = hasPermission('sales_purchases.approve');

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [customers, setCustomers] = useState([]);
  const [bookings, setBookings] = useState([]);

  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    party_id: '',
    booking_id: '',
    branch_id: '',
    due_date: '',
    place_of_supply: 'Rajasthan',
    apply_tcs: false,
    tcs_rate: 0,
    invoice_status: 'issued',
    notes: '',
    items: [{ service_type: 'Holiday Package', description: '', quantity: 1, unit_price: 0, discount: 0, tax_rate: 5 }],
  });

  const [viewInv, setViewInv] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [deleteDraftTarget, setDeleteDraftTarget] = useState(null);
  const [cnModal, setCnModal] = useState(null);
  const [cnForm, setCnForm] = useState({ subtotal: 0, tax_rate: 5, reason: '' });

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

  /** Loads paginated sales invoices, customer parties, and bookings for linking. */
  const loadData = async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const [invRes, pRes, bRes] = await Promise.all([
        api.get('/sales-invoices', scopeQuery({ page: targetPage, limit: 10 })),
        api.get('/parties', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/bookings', { limit: 100 }).catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(invRes?.data) ? invRes.data : []);
      setPagination(invRes?.pagination || null);
      setCustomers(
        (pRes?.data || []).filter((p) => ['customer', 'corporate', 'agent'].includes(p.party_type))
      );
      setBookings(Array.isArray(bRes?.data) ? bRes.data : []);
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

  /** Initializes a new invoice draft using the first customer's state as Place of Supply. */
  const openCreateModal = () => {
    const firstCust = customers[0];
    setForm({
      party_id: firstCust?.party_id || '',
      booking_id: '',
      branch_id: defaultBranchId,
      due_date: toISODate(new Date(Date.now() + 15 * 86400000)),
      place_of_supply: firstCust?.state || 'Rajasthan',
      apply_tcs: false,
      tcs_rate: 0,
      invoice_status: 'issued',
      notes: '',
      items: [{ service_type: 'Holiday Package', description: 'Tour Package Service', quantity: 1, unit_price: 0, discount: 0, tax_rate: 5 }],
    });
    setFormOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('new') === '1' && canCreate) {
      openCreateModal();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams]);

  /** Fetches a draft invoice by ID and hydrates the form modal for editing. */
  const openEditDraft = async (row) => {
    try {
      const res = await api.get(`/sales-invoices/${row.invoice_id}`);
      const full = res.data;
      setForm({
        invoice_id: full.invoice_id,
        party_id: full.party_id?.party_id || full.party_id || '',
        booking_id: full.booking_id?.booking_id || '',
        branch_id: full.branch_id || defaultBranchId,
        due_date: full.due_date ? String(full.due_date).slice(0, 10) : '',
        place_of_supply: full.place_of_supply || 'Rajasthan',
        apply_tcs: Number(full.tcs_rate || 0) > 0,
        tcs_rate: full.tcs_rate || 0,
        invoice_status: full.invoice_status,
        notes: full.notes || '',
        items: (full.items || []).map((i) => ({
          service_type: i.service_type,
          description: i.description,
          quantity: i.quantity,
          unit_price: i.unit_price,
          discount: i.discount,
          tax_rate: i.tax_rate,
        })),
      });
      setFormOpen(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Fetches full itemized invoice totals and tax split for the detail modal. */
  const openDetails = async (id) => {
    try {
      const res = await api.get(`/sales-invoices/${id}`);
      setViewInv(res.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Saves a new sales invoice (issued or draft) or updates an existing draft. */
  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        party_id: form.party_id || null,
        booking_id: form.booking_id || null,
        branch_id: form.branch_id || null,
        due_date: form.due_date || null,
        place_of_supply: form.place_of_supply,
        apply_tcs: Boolean(form.apply_tcs),
        tcs_rate: form.apply_tcs ? Number(form.tcs_rate || 5) : 0,
        invoice_status: form.invoice_status,
        notes: form.notes,
        items: form.items.map((i) => ({
          ...i,
          quantity: Number(i.quantity || 1),
          unit_price: Number(i.unit_price || 0),
          discount: Number(i.discount || 0),
          tax_rate: Number(i.tax_rate || 0),
        })),
      };

      if (form.invoice_id) {
        await api.put(`/sales-invoices/${form.invoice_id}`, payload);
        showToast('Draft sales invoice updated');
      } else {
        await api.post('/sales-invoices', payload);
        showToast('Sales invoice saved');
      }
      setFormOpen(false);
      await loadData(page);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  /** Issues a draft sales invoice and posts balanced Revenue, GST/TCS, and AR journals. */
  const handleIssueDraft = async (inv) => {
    try {
      await api.post(`/sales-invoices/${inv.invoice_id}/issue`, {});
      showToast(`Issued ${inv.invoice_number} and posted balanced Sales journal`);
      await loadData(page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Posts an inline Credit Note against an open issued/partially-paid invoice. */
  const handleIssueCreditNote = async (e) => {
    e.preventDefault();
    if (!cnModal) return;
    try {
      await api.post('/adjustment-notes', {
        note_type: 'credit_note',
        target_invoice_id: cnModal.invoice_id,
        subtotal: Number(cnForm.subtotal),
        tax_rate: Number(cnForm.tax_rate || 0),
        reason: cnForm.reason,
      });
      showToast('Credit note issued and sales journal adjusted');
      setCnModal(null);
      await loadData(page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const columns = [
    {
      key: 'invoice_number',
      header: 'Invoice #',
      sortable: true,
      render: (r) => <span className="font-mono-num font-semibold text-slate-900">{r.invoice_number}</span>,
    },
    {
      key: 'invoice_date',
      header: 'Date / Due',
      sortable: true,
      render: (r) => (
        <div className="font-mono-num text-[11px]">
          <div>{formatDate(r.invoice_date)}</div>
          <div className="text-slate-500">Due: {r.due_date ? formatDate(r.due_date) : '-'}</div>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <div>
          <div className="font-medium">{r.party_id?.party_name || '-'}</div>
          {r.booking_id?.booking_number && (
            <div className="text-[11px] font-mono-num text-slate-500">Bkg: {r.booking_id.booking_number}</div>
          )}
        </div>
      ),
    },
    {
      key: 'grand_total',
      header: 'Grand Total',
      align: 'right',
      sortable: true,
      render: (r) => <span className="font-semibold">{formatINR(r.grand_total)}</span>,
    },
    {
      key: 'outstanding_amount',
      header: 'Outstanding',
      align: 'right',
      render: (r) => (
        <span className={r.outstanding_amount > 0 ? 'font-semibold text-amber-700' : 'text-slate-500'}>
          {formatINR(r.outstanding_amount)}
        </span>
      ),
    },
    { key: 'invoice_status', header: 'Status', render: (r) => <StatusLabel status={r.invoice_status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => openDetails(r.invoice_id)} className="p-1.5 rounded text-slate-500 hover:bg-slate-100" title="View Invoice">
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => api.download(`/sales-invoices/${r.invoice_id}/pdf`, `${r.invoice_number}.pdf`)}
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
            title="Download PDF"
          >
            <FileDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => api.printPdf(`/sales-invoices/${r.invoice_id}/pdf`).catch((err) => showToast(err.message, 'error'))}
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
            title="Print Invoice"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
          {canEdit && r.invoice_status === 'draft' && (
            <button type="button" onClick={() => openEditDraft(r)} className="p-1.5 rounded text-slate-600 hover:bg-slate-100" title="Edit Draft">
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && r.invoice_status === 'draft' && Number(r.amount_paid || 0) === 0 && (
            <button type="button" onClick={() => setDeleteDraftTarget(r)} className="p-1.5 rounded text-rose-600 hover:bg-rose-50" title="Delete Draft Invoice">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {canApprove && r.invoice_status === 'draft' && (
            <button type="button" onClick={() => handleIssueDraft(r)} className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50" title="Issue & Post Journal">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </button>
          )}
          {canCreate && ['issued', 'partially_paid', 'overdue'].includes(r.invoice_status) && r.outstanding_amount > 0 && (
            <button
              type="button"
              onClick={() => {
                setCnModal(r);
                setCnForm({ subtotal: r.outstanding_amount, tax_rate: 0, reason: '' });
              }}
              className="p-1.5 rounded text-blue-600 hover:bg-blue-50"
              title="Issue Credit Note"
            >
              <FileMinus2 className="w-3.5 h-3.5" />
            </button>
          )}
          {canApprove && ['draft', 'issued', 'overdue'].includes(r.invoice_status) && Number(r.amount_paid || 0) === 0 && (
            <button type="button" onClick={() => setCancelTarget(r)} className="p-1.5 rounded text-red-600 hover:bg-red-50" title="Cancel Invoice">
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Sales Invoices"
        subtitle="Create drafts or issue GST/TCS Tax Invoices with automatic balanced Revenue & AR journals and PDF exports"
        actions={
          canCreate && (
            <button type="button" onClick={openCreateModal} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
              <Plus className="w-3.5 h-3.5" /> New Sales Invoice
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={() => loadData(page)} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="invoice_id"
        loading={loading}
        searchPlaceholder="Search invoice #..."
        searchKeys={['invoice_number']}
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

      {/* Create / Edit Draft Invoice Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.invoice_id ? 'Edit Draft Sales Invoice' : 'New Sales Invoice'}
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Customer *</label>
              <select
                required={!form.booking_id}
                value={form.party_id}
                onChange={(e) => {
                  const cust = customers.find((c) => c.party_id === e.target.value);
                  setForm({
                    ...form,
                    party_id: e.target.value,
                    place_of_supply: cust?.state || form.place_of_supply,
                  });
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                <option value="">Select Customer</option>
                {customers.map((c) => <option key={c.party_id} value={c.party_id}>{c.party_name}</option>)}
              </select>
            </div>
            {!form.invoice_id && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Linked Booking (Optional)</label>
                <select
                  value={form.booking_id}
                  onChange={(e) => setForm({ ...form, booking_id: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  <option value="">Standalone Invoice</option>
                  {bookings.map((b) => (
                    <option key={b.booking_id} value={b.booking_id}>
                      {b.booking_number} · {formatINR(b.total_amount)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block font-medium text-slate-700 mb-1">Place of Supply (GST)</label>
              <select
                value={form.place_of_supply}
                onChange={(e) => setForm({ ...form, place_of_supply: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.name}>{s.code} - {s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Branch</label>
              <select
                value={form.branch_id}
                onChange={(e) => setForm({ ...form, branch_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                <option value="">Default Branch</option>
                {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Due Date</label>
              <input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            {!form.invoice_id && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Save Mode</label>
                <select value={form.invoice_status} onChange={(e) => setForm({ ...form, invoice_status: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                  <option value="issued">Issue Immediately (Post Journal)</option>
                  <option value="draft">Save as Draft</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center gap-4 bg-slate-50 p-2.5 rounded border border-slate-200">
            <label className="inline-flex items-center gap-2 font-medium text-slate-700">
              <input type="checkbox" checked={form.apply_tcs} onChange={(e) => setForm({ ...form, apply_tcs: e.target.checked, tcs_rate: e.target.checked ? 5 : 0 })} />
              Apply Outbound Tour TCS (206C(1G))
            </label>
            {form.apply_tcs && (
              <div className="flex items-center gap-1.5">
                <span>Rate %:</span>
                <input type="number" min={0} max={20} step="0.1" value={form.tcs_rate} onChange={(e) => setForm({ ...form, tcs_rate: e.target.value })} className="w-20 px-2 py-1 border border-slate-300 rounded font-mono-num" />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-800">Line Items</span>
              <button type="button" onClick={() => setForm((p) => ({ ...p, items: [...p.items, { service_type: 'Flight', description: '', quantity: 1, unit_price: 0, discount: 0, tax_rate: 5 }] }))} className="text-teal-700 hover:underline font-medium">
                + Add Line Item
              </button>
            </div>
            {form.items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end bg-slate-50 p-2 rounded border border-slate-200">
                <div className="col-span-2 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Service</label>
                  <select value={item.service_type} onChange={(e) => { const arr = [...form.items]; arr[idx].service_type = e.target.value; setForm({ ...form, items: arr }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white">
                    {TRAVEL_SERVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-4">
                  <label className="text-[10px] text-slate-500">Description (Optional)</label>
                  <input placeholder="Optional details" value={item.description} onChange={(e) => { const arr = [...form.items]; arr[idx].description = e.target.value; setForm({ ...form, items: arr }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white" />
                </div>
                <div className="col-span-1 sm:col-span-1">
                  <label className="text-[10px] text-slate-500">Qty</label>
                  <input type="number" min={1} value={item.quantity} onChange={(e) => { const arr = [...form.items]; arr[idx].quantity = e.target.value; setForm({ ...form, items: arr }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Rate *</label>
                  <input type="number" required min={0} value={item.unit_price} onChange={(e) => { const arr = [...form.items]; arr[idx].unit_price = e.target.value; setForm({ ...form, items: arr }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Discount</label>
                  <input type="number" min={0} value={item.discount} onChange={(e) => { const arr = [...form.items]; arr[idx].discount = e.target.value; setForm({ ...form, items: arr }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                </div>
                <div className="col-span-1 sm:col-span-1">
                  <label className="text-[10px] text-slate-500">GST%</label>
                  <input type="number" min={0} value={item.tax_rate} onChange={(e) => { const arr = [...form.items]; arr[idx].tax_rate = e.target.value; setForm({ ...form, items: arr }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <div>
              {form.invoice_id && form.invoice_status === 'draft' && canDelete && (
                <button
                  type="button"
                  onClick={() => setDeleteDraftTarget(form)}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Draft
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700 disabled:opacity-60">
                {saving ? 'Saving...' : 'Save Sales Invoice'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal open={Boolean(viewInv)} onClose={() => setViewInv(null)} title={`Tax Invoice ${viewInv?.invoice_number || ''}`} size="lg">
        {viewInv && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap justify-between items-center gap-2 bg-slate-50 p-3 rounded border border-slate-200">
              <div className="min-w-0 space-y-0.5">
                <div className="break-words">
                  Customer: <strong>{viewInv.party_id?.party_name}</strong>{' '}
                  <span className="font-mono-num text-slate-600">
                    ({viewInv.party_id?.GSTIN || 'No GSTIN'}{viewInv.party_id?.PAN ? ` · PAN: ${viewInv.party_id.PAN}` : ''})
                  </span>
                </div>
                <div className="text-slate-500">Place of Supply: {viewInv.place_of_supply} · {viewInv.is_intra_state ? 'CGST + SGST' : 'IGST'}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => api.download(`/sales-invoices/${viewInv.invoice_id}/pdf`, `${viewInv.invoice_number}.pdf`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded shrink-0 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => api.printPdf(`/sales-invoices/${viewInv.invoice_id}/pdf`).catch((err) => showToast(err.message, 'error'))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-800 rounded hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
              </div>
            </div>
            <div className="md:hidden border border-slate-200 rounded divide-y divide-slate-100">
              {(viewInv.items || []).map((it) => (
                <div key={it.invoice_item_id} className="p-2.5 space-y-1">
                  <div className="font-medium text-slate-900 break-words">{it.description} <span className="text-slate-400">(SAC {it.sac_code})</span></div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-num text-slate-600 pt-1">
                    <span>Qty: {it.quantity} · Taxable: {formatINR(it.taxable_amount)}</span>
                    <span className="text-right">GST ({it.tax_rate}%): {formatINR(it.tax_amount)}</span>
                  </div>
                  <div className="text-right font-mono-num font-semibold text-slate-900">Total: {formatINR(it.line_total)}</div>
                </div>
              ))}
            </div>
            <div className="hidden md:block border border-slate-200 rounded overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-3 py-2">Description / SAC</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Taxable</th>
                    <th className="px-3 py-2 text-right">GST</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(viewInv.items || []).map((it) => (
                    <tr key={it.invoice_item_id}>
                      <td className="px-3 py-2">{it.description} <span className="text-slate-400">(SAC {it.sac_code})</span></td>
                      <td className="px-3 py-2 text-right font-mono-num">{it.quantity}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{formatINR(it.taxable_amount)}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{formatINR(it.tax_amount)} ({it.tax_rate}%)</td>
                      <td className="px-3 py-2 text-right font-mono-num font-semibold">{formatINR(it.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded border border-slate-200">
              <div>Taxable: <strong className="font-mono-num">{formatINR(viewInv.taxable_amount)}</strong></div>
              <div>GST: <strong className="font-mono-num">{formatINR(viewInv.total_tax)}</strong></div>
              <div>TCS: <strong className="font-mono-num">{formatINR(viewInv.tcs_amount)}</strong></div>
              <div className="text-teal-700 font-bold">Grand Total: {formatINR(viewInv.grand_total)}</div>
            </div>
          </div>
        )}
      </Modal>

      {/* Inline Credit Note Modal */}
      <Modal open={Boolean(cnModal)} onClose={() => setCnModal(null)} title={`Issue Credit Note — ${cnModal?.invoice_number || ''}`} size="sm">
        <form onSubmit={handleIssueCreditNote} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Taxable Credit Amount *</label>
            <input type="number" required min={1} step="0.01" value={cnForm.subtotal} onChange={(e) => setCnForm({ ...cnForm, subtotal: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">GST Rate %</label>
            <input type="number" min={0} value={cnForm.tax_rate} onChange={(e) => setCnForm({ ...cnForm, tax_rate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Reason *</label>
            <input required value={cnForm.reason} onChange={(e) => setCnForm({ ...cnForm, reason: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCnModal(null)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">Issue Credit Note</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Cancel Sales Invoice"
        message={`Cancel ${cancelTarget?.invoice_number}? Any posted Sales journal will be safely reversed via an immutable reversal journal.`}
        confirmLabel="Cancel Invoice"
        requireReason
        onConfirm={async (reason) => {
          try {
            await api.patch(`/sales-invoices/${cancelTarget.invoice_id}/cancel`, { reason });
            showToast('Sales invoice cancelled and journal reversed');
            await loadData(page);
          } catch (err) {
            showToast(err.message, 'error');
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteDraftTarget)}
        onClose={() => setDeleteDraftTarget(null)}
        title="Delete Draft Sales Invoice"
        message={`Permanently delete draft invoice ${deleteDraftTarget?.invoice_number || ''}? Only unposted drafts can be deleted.`}
        confirmLabel="Delete Draft"
        onConfirm={async () => {
          try {
            await api.delete(`/sales-invoices/${deleteDraftTarget.invoice_id}`);
            showToast('Draft sales invoice deleted');
            setDeleteDraftTarget(null);
            setFormOpen(false);
            await loadData(page);
          } catch (err) {
            showToast(err.message, 'error');
          }
        }}
      />
    </div>
  );
}
