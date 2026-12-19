/**
 * @fileoverview Purchase Bills page in the Sales & Purchases billing module.
 * Manages supplier/vendor bills with Input GST (ITC) eligibility, TDS deduction,
 * draft editing/deletion, journal posting, and PDF export/printing.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Eye, Pencil, FileDown, Printer, CheckCircle2, Trash2 } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { TRAVEL_SERVICE_TYPES, formatDate, formatINR, toISODate } from '../../utils/formatters.js';

/**
 * Purchase Bills management view with server pagination, draft lifecycle actions,
 * linked booking/vendor selectors, and PDF download/print actions.
 */
export default function PurchaseBills() {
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

  const [vendors, setVendors] = useState([]);
  const [bookings, setBookings] = useState([]);

  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    party_id: '',
    vendor_bill_reference: '',
    booking_id: '',
    branch_id: '',
    due_date: '',
    tds_rate: 0,
    status: 'posted',
    notes: '',
    items: [{ service_type: 'Flight', description: 'Supplier Service Cost', quantity: 1, unit_price: 0, discount: 0, tax_rate: 5, itc_eligible: true }],
  });
  const [viewBill, setViewBill] = useState(null);
  const [deleteDraftTarget, setDeleteDraftTarget] = useState(null);

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

  /** Loads paginated purchase bills, vendor/supplier parties, and linkable bookings. */
  const loadData = async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const [bRes, pRes, bkRes] = await Promise.all([
        api.get('/purchase-bills', scopeQuery({ page: targetPage, limit: 10 })),
        api.get('/parties', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/bookings', { limit: 100 }).catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(bRes?.data) ? bRes.data : []);
      setPagination(bRes?.pagination || null);
      setVendors(
        (pRes?.data || []).filter((p) => ['vendor', 'supplier', 'agent'].includes(p.party_type))
      );
      setBookings(Array.isArray(bkRes?.data) ? bkRes.data : []);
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

  /** Resets form state with default 15-day due date and opens the creation modal. */
  const openCreateModal = () => {
    setForm({
      party_id: vendors[0]?.party_id || '',
      vendor_bill_reference: '',
      booking_id: '',
      branch_id: defaultBranchId,
      due_date: toISODate(new Date(Date.now() + 15 * 86400000)),
      tds_rate: 0,
      status: 'posted',
      notes: '',
      items: [{ service_type: 'Flight', description: 'Supplier Service Cost', quantity: 1, unit_price: 0, discount: 0, tax_rate: 5, itc_eligible: true }],
    });
    setFormOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('new') === '1' && canCreate) {
      openCreateModal();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams]);

  /** Fetches a draft purchase bill by ID and populates the edit modal. */
  const openEditDraft = async (row) => {
    try {
      const res = await api.get(`/purchase-bills/${row.bill_id}`);
      const full = res.data;
      setForm({
        bill_id: full.bill_id,
        party_id: full.party_id?.party_id || full.party_id || '',
        vendor_bill_reference: full.vendor_bill_reference || '',
        booking_id: full.booking_id?.booking_id || '',
        branch_id: full.branch_id || defaultBranchId,
        due_date: full.due_date ? String(full.due_date).slice(0, 10) : '',
        tds_rate: full.tds_rate || 0,
        status: full.status,
        notes: full.notes || '',
        items: (full.items || []).map((i) => ({
          service_type: i.service_type,
          description: i.description,
          quantity: i.quantity,
          unit_price: i.unit_price,
          discount: i.discount,
          tax_rate: i.tax_rate,
          itc_eligible: i.itc_eligible !== false,
        })),
      });
      setFormOpen(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Fetches full purchase bill breakdown for the read-only detail modal. */
  const openDetails = async (id) => {
    try {
      const res = await api.get(`/purchase-bills/${id}`);
      setViewBill(res.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Creates a new purchase bill (posted or draft) or updates an existing draft. */
  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        party_id: form.party_id,
        vendor_bill_reference: form.vendor_bill_reference,
        booking_id: form.booking_id || null,
        branch_id: form.branch_id || null,
        due_date: form.due_date || null,
        tds_rate: Number(form.tds_rate || 0),
        status: form.status,
        notes: form.notes,
        items: form.items.map((i) => ({
          ...i,
          quantity: Number(i.quantity || 1),
          unit_price: Number(i.unit_price || 0),
          discount: Number(i.discount || 0),
          tax_rate: Number(i.tax_rate || 0),
        })),
      };
      if (form.bill_id) {
        await api.put(`/purchase-bills/${form.bill_id}`, payload);
        showToast('Draft purchase bill updated');
      } else {
        await api.post('/purchase-bills', payload);
        showToast('Purchase bill saved');
      }
      setFormOpen(false);
      await loadData(page);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  /** Issues a draft purchase bill, locking it and posting AP/Expense/ITC/TDS journals. */
  const handleIssueDraft = async (bill) => {
    try {
      await api.post(`/purchase-bills/${bill.bill_id}/issue`, {});
      showToast(`Issued & posted ${bill.bill_number}`);
      await loadData(page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const columns = [
    {
      key: 'bill_number',
      header: 'Bill #',
      sortable: true,
      render: (r) => <span className="font-mono-num font-semibold text-slate-900">{r.bill_number}</span>,
    },
    {
      key: 'bill_date',
      header: 'Date / Due',
      sortable: true,
      render: (r) => (
        <div className="font-mono-num text-[11px]">
          <div>{formatDate(r.bill_date)}</div>
          <div className="text-slate-500">Due: {r.due_date ? formatDate(r.due_date) : '-'}</div>
        </div>
      ),
    },
    {
      key: 'supplier',
      header: 'Supplier / Vendor',
      render: (r) => (
        <div>
          <div className="font-medium">{r.party_id?.party_name || '-'}</div>
          {r.vendor_bill_reference && (
            <div className="text-[11px] font-mono-num text-slate-500">Ref: {r.vendor_bill_reference}</div>
          )}
        </div>
      ),
    },
    {
      key: 'net_payable_amount',
      header: 'Net Payable',
      align: 'right',
      sortable: true,
      render: (r) => <span className="font-semibold">{formatINR(r.net_payable_amount)}</span>,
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
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => openDetails(r.bill_id)} className="p-1.5 rounded text-slate-500 hover:bg-slate-100" title="View Bill">
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => api.download(`/purchase-bills/${r.bill_id}/pdf`, `${r.bill_number}.pdf`)}
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
            title="Download Bill PDF"
          >
            <FileDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => api.printPdf(`/purchase-bills/${r.bill_id}/pdf`).catch((err) => showToast(err.message, 'error'))}
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
            title="Print Bill"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
          {canEdit && r.status === 'draft' && (
            <button type="button" onClick={() => openEditDraft(r)} className="p-1.5 rounded text-slate-600 hover:bg-slate-100" title="Edit Draft">
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && r.status === 'draft' && Number(r.amount_paid || 0) === 0 && (
            <button type="button" onClick={() => setDeleteDraftTarget(r)} className="p-1.5 rounded text-rose-600 hover:bg-rose-50" title="Delete Draft Bill">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {canApprove && r.status === 'draft' && (
            <button type="button" onClick={() => handleIssueDraft(r)} className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50" title="Issue & Post Journal">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Purchase Bills"
        subtitle="Record supplier/vendor bills with Input GST (ITC), TDS deduction, draft editing, posting, and PDF export"
        actions={
          canCreate && (
            <button type="button" onClick={openCreateModal} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
              <Plus className="w-3.5 h-3.5" /> New Purchase Bill
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={() => loadData(page)} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="bill_id"
        loading={loading}
        searchPlaceholder="Search bill #..."
        searchKeys={['bill_number', 'vendor_bill_reference']}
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

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={form.bill_id ? 'Edit Draft Purchase Bill' : 'New Purchase Bill'} size="xl">
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Supplier / Vendor *</label>
              <select required value={form.party_id} onChange={(e) => setForm({ ...form, party_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">Select Supplier</option>
                {vendors.map((v) => <option key={v.party_id} value={v.party_id}>{v.party_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Vendor Invoice Ref</label>
              <input value={form.vendor_bill_reference} onChange={(e) => setForm({ ...form, vendor_bill_reference: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Linked Booking (Optional)</label>
              <select value={form.booking_id} onChange={(e) => setForm({ ...form, booking_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">None</option>
                {bookings.map((b) => <option key={b.booking_id} value={b.booking_id}>{b.booking_number}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Branch</label>
              <select value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">Default Branch</option>
                {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">TDS Rate %</label>
              <input type="number" min={0} max={30} step="0.1" value={form.tds_rate} onChange={(e) => setForm({ ...form, tds_rate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
            {!form.bill_id && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Save Mode</label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                  <option value="posted">Post Immediately (Post Journal)</option>
                  <option value="draft">Save as Draft</option>
                </select>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-800">Purchased Service Items</span>
              <button type="button" onClick={() => setForm((p) => ({ ...p, items: [...p.items, { service_type: 'Hotel', description: '', quantity: 1, unit_price: 0, discount: 0, tax_rate: 12, itc_eligible: true }] }))} className="text-teal-700 hover:underline font-medium">
                + Add Item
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
                <div className="col-span-2 sm:col-span-5">
                  <label className="text-[10px] text-slate-500">Description (Optional)</label>
                  <input placeholder="Optional details" value={item.description} onChange={(e) => { const arr = [...form.items]; arr[idx].description = e.target.value; setForm({ ...form, items: arr }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white" />
                </div>
                <div className="col-span-1 sm:col-span-1">
                  <label className="text-[10px] text-slate-500">Qty</label>
                  <input type="number" min={1} value={item.quantity} onChange={(e) => { const arr = [...form.items]; arr[idx].quantity = e.target.value; setForm({ ...form, items: arr }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Cost Rate *</label>
                  <input type="number" required min={0} value={item.unit_price} onChange={(e) => { const arr = [...form.items]; arr[idx].unit_price = e.target.value; setForm({ ...form, items: arr }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">GST % (ITC)</label>
                  <input type="number" min={0} value={item.tax_rate} onChange={(e) => { const arr = [...form.items]; arr[idx].tax_rate = e.target.value; setForm({ ...form, items: arr }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <div>
              {form.bill_id && form.status === 'draft' && canDelete && (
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
                {saving ? 'Saving...' : 'Save Purchase Bill'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(viewBill)} onClose={() => setViewBill(null)} title={`Purchase Bill ${viewBill?.bill_number || ''}`} size="lg">
        {viewBill && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap justify-between items-center gap-2 bg-slate-50 p-3 rounded border border-slate-200">
              <div className="min-w-0 space-y-0.5">
                <div className="break-words">
                  Supplier: <strong>{viewBill.party_id?.party_name}</strong>{' '}
                  <span className="font-mono-num text-slate-600">
                    ({viewBill.party_id?.GSTIN || 'No GSTIN'}{viewBill.party_id?.PAN ? ` · PAN: ${viewBill.party_id.PAN}` : ''})
                  </span>
                </div>
                <div className="text-slate-500">Place of Supply: {viewBill.place_of_supply}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => api.download(`/purchase-bills/${viewBill.bill_id}/pdf`, `${viewBill.bill_number}.pdf`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded shrink-0 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => api.printPdf(`/purchase-bills/${viewBill.bill_id}/pdf`).catch((err) => showToast(err.message, 'error'))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-800 rounded hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded border border-slate-200">
              <div>Taxable: <strong className="font-mono-num">{formatINR(viewBill.taxable_amount)}</strong></div>
              <div>Input GST: <strong className="font-mono-num">{formatINR(viewBill.total_tax)}</strong></div>
              <div>Less TDS: <strong className="font-mono-num">{formatINR(viewBill.tds_amount)}</strong></div>
              <div className="text-teal-700 font-bold">Net Payable: {formatINR(viewBill.net_payable_amount)}</div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteDraftTarget)}
        onClose={() => setDeleteDraftTarget(null)}
        title="Delete Draft Purchase Bill"
        message={`Permanently delete draft purchase bill ${deleteDraftTarget?.bill_number || ''}? Only unposted drafts can be deleted.`}
        confirmLabel="Delete Draft"
        onConfirm={async () => {
          try {
            await api.delete(`/purchase-bills/${deleteDraftTarget.bill_id}`);
            showToast('Draft purchase bill deleted');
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
