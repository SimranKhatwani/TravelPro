/**
 * @fileoverview Travel Quotations page in the Travel Operations module.
 * Supports creating itemized quotes with live supplier-cost/margin/GST breakdowns,
 * editing drafts, issuing revisions, approving/rejecting, PDF export/printing,
 * and converting approved quotations into confirmed Bookings.
 */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Plus, Eye, Pencil, Trash2, Check, X, ArrowRightLeft, FileDown, Printer, RefreshCw } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { TRAVEL_SERVICE_TYPES, formatDate, formatINR, round2, toISODate } from '../../utils/formatters.js';

/**
 * Computes client-side quotation totals (cost, taxable value, GST, grand total,
 * agency margin, and service-category share breakdown) for live form and detail previews.
 */
function computeClientQuotationBreakdown(items = []) {
  const byCategory = new Map();
  let totalCost = 0;
  let sellingSubtotal = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  let grandTotal = 0;

  for (const raw of items) {
    const qty = Math.max(1, Number(raw.quantity || 1));
    const costUnit = Math.max(0, Number(raw.cost_price || 0));
    const sellUnit = Math.max(0, Number(raw.selling_price ?? raw.unit_price ?? 0));
    const discount = Math.max(0, Number(raw.discount || 0));
    const taxRate = Math.max(0, Number(raw.tax_rate || 0));

    const itemCost = round2(qty * costUnit);
    const itemGross = round2(qty * sellUnit);
    const itemTaxable = round2(Math.max(0, itemGross - discount));
    const itemTax =
      raw.tax_amount !== undefined && raw.tax_amount !== null && raw._edited !== true
        ? round2(raw.tax_amount)
        : round2((itemTaxable * taxRate) / 100);
    const itemTotal =
      raw.total_amount !== undefined && raw.total_amount !== null && raw._edited !== true
        ? round2(raw.total_amount)
        : round2(itemTaxable + itemTax);

    totalCost = round2(totalCost + itemCost);
    sellingSubtotal = round2(sellingSubtotal + itemGross);
    totalDiscount = round2(totalDiscount + discount);
    totalTax = round2(totalTax + itemTax);
    grandTotal = round2(grandTotal + itemTotal);

    const key = String(raw.service_type || 'Other');
    const prev = byCategory.get(key) || {
      service_type: key,
      item_count: 0,
      cost_amount: 0,
      taxable_amount: 0,
      tax_amount: 0,
      total_amount: 0,
    };
    prev.item_count += 1;
    prev.cost_amount = round2(prev.cost_amount + itemCost);
    prev.taxable_amount = round2(prev.taxable_amount + itemTaxable);
    prev.tax_amount = round2(prev.tax_amount + itemTax);
    prev.total_amount = round2(prev.total_amount + itemTotal);
    byCategory.set(key, prev);
  }

  const taxableAmount = round2(Math.max(0, sellingSubtotal - totalDiscount));
  const estimatedMargin = round2(taxableAmount - totalCost);
  const marginPercent = taxableAmount > 0 ? round2((estimatedMargin / taxableAmount) * 100) : 0;

  const categories = Array.from(byCategory.values())
    .map((c) => ({
      ...c,
      margin_amount: round2(c.taxable_amount - c.cost_amount),
      share_percent: grandTotal > 0 ? round2((c.total_amount / grandTotal) * 100) : 0,
    }))
    .sort((a, b) => b.total_amount - a.total_amount);

  return {
    categories,
    totals: {
      total_cost_price: totalCost,
      selling_subtotal: sellingSubtotal,
      total_discount: totalDiscount,
      taxable_amount: taxableAmount,
      total_tax: totalTax,
      grand_total: grandTotal,
      estimated_margin: estimatedMargin,
      margin_percent: marginPercent,
    },
  };
}

/**
 * Travel Quotations management page handling the Quotation -> Booking workflow,
 * revision tracking, live margin preview, and customer-facing PDF generation.
 */
export default function Quotations() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { hasPermission, branches, activeBranchId, scopeQuery, showToast } = useERP();

  const canCreate = hasPermission('travel_operations.create');
  const canEdit = hasPermission('travel_operations.edit');
  const canApprove = hasPermission('travel_operations.approve');
  const canDelete = hasPermission('travel_operations.delete');

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [customers, setCustomers] = useState([]);
  const [enquiries, setEnquiries] = useState([]);

  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    party_id: '',
    enquiry_id: '',
    branch_id: '',
    validity_date: '',
    quotation_status: 'draft',
    terms_and_conditions: '',
    items: [{ service_type: 'Holiday Package', description: '', quantity: 1, cost_price: 0, selling_price: 0, discount: 0, tax_rate: 5 }],
  });

  const [editMode, setEditMode] = useState(null); // null | 'edit' | 'revise'
  const [targetQuote, setTargetQuote] = useState(null);
  const [viewQtn, setViewQtn] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Live memoized breakdown of supplier costs, agency margin, and GST across line items
  const liveBreakdown = useMemo(() => computeClientQuotationBreakdown(form.items), [form.items]);

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

  /** Loads paginated quotations, customer parties, and linkable enquiries. */
  const loadData = async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const [qRes, pRes, eRes] = await Promise.all([
        api.get('/quotations', scopeQuery({ page: targetPage, limit: 10 })),
        api.get('/parties', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/enquiries', { limit: 50 }).catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(qRes?.data) ? qRes.data : []);
      setPagination(qRes?.pagination || null);
      setCustomers(
        (pRes?.data || []).filter((p) => ['customer', 'corporate', 'agent'].includes(p.party_type))
      );
      setEnquiries(Array.isArray(eRes?.data) ? eRes.data : []);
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

  /** Opens the quotation creation modal with default 14-day validity and terms. */
  const openCreateModal = () => {
    setEditMode(null);
    setTargetQuote(null);
    setForm({
      party_id: customers[0]?.party_id || '',
      enquiry_id: '',
      branch_id: defaultBranchId,
      validity_date: toISODate(new Date(Date.now() + 14 * 86400000)),
      quotation_status: 'draft',
      terms_and_conditions: '50% advance on confirmation; balance 7 days before departure.',
      items: [
        {
          service_type: 'Holiday Package',
          description: '',
          quantity: 1,
          cost_price: 0,
          selling_price: 0,
          discount: 0,
          tax_rate: 5,
          _edited: true,
        },
      ],
    });
    setFormOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('new') === '1' && canCreate) {
      openCreateModal();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams]);

  /** Fetches full quotation line items and breakdown for the read-only detail modal. */
  const openDetails = async (id) => {
    try {
      const res = await api.get(`/quotations/${id}`);
      setViewQtn(res.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /**
   * Loads an existing quotation by ID for either in-place draft editing (`edit`)
   * or creating a new numbered revision (`revise`).
   */
  const openEditOrRevise = async (row, mode = 'revise') => {
    try {
      const res = await api.get(`/quotations/${row.quotation_id}`);
      const full = res.data;
      setEditMode(mode);
      setTargetQuote(full);
      setForm({
        party_id: full.party_id?.party_id || full.party_id || '',
        enquiry_id: full.enquiry_id?.enquiry_id || full.enquiry_id || '',
        branch_id: full.branch_id || defaultBranchId,
        validity_date: full.validity_date ? String(full.validity_date).slice(0, 10) : '',
        quotation_status: full.quotation_status || 'draft',
        terms_and_conditions: full.terms_and_conditions || '',
        items: (full.items || []).map((i) => ({
          enquiry_item_id: i.enquiry_item_id || null,
          service_type: i.service_type,
          description: i.description,
          quantity: i.quantity,
          cost_price: i.cost_price,
          selling_price: i.selling_price,
          discount: i.discount,
          tax_rate: i.tax_rate,
          tax_amount: i.tax_amount,
          total_amount: i.total_amount,
          _edited: false,
        })),
      });
      setFormOpen(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Submits quotation create, draft update, or revision creation payload to `/quotations`. */
  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payloadItems = form.items.map((it) => ({
        enquiry_item_id: it.enquiry_item_id || null,
        service_type: it.service_type,
        description: it.description,
        quantity: Number(it.quantity || 1),
        cost_price: Number(it.cost_price || 0),
        selling_price: Number(it.selling_price || 0),
        discount: Number(it.discount || 0),
        tax_rate: Number(it.tax_rate || 0),
      }));

      if (editMode === 'edit' && targetQuote) {
        await api.put(`/quotations/${targetQuote.quotation_id}`, {
          party_id: form.party_id || undefined,
          validity_date: form.validity_date || null,
          quotation_status: form.quotation_status,
          terms_and_conditions: form.terms_and_conditions,
          items: payloadItems,
        });
        showToast(`Updated ${targetQuote.quotation_number}`);
      } else if (editMode === 'revise' && targetQuote) {
        await api.post(`/quotations/${targetQuote.quotation_id}/revise`, {
          validity_date: form.validity_date || null,
          terms_and_conditions: form.terms_and_conditions,
          items: payloadItems,
        });
        showToast(`Revised ${targetQuote.quotation_number}`);
      } else {
        await api.post('/quotations', {
          party_id: form.party_id,
          enquiry_id: form.enquiry_id || null,
          branch_id: form.branch_id || null,
          validity_date: form.validity_date || null,
          quotation_status: form.quotation_status,
          terms_and_conditions: form.terms_and_conditions,
          items: payloadItems,
        });
        showToast('Quotation created');
      }
      setFormOpen(false);
      await loadData(page);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  /** Updates quotation lifecycle status (e.g. `approved`, `rejected`). */
  const handleStatusChange = async (id, status) => {
    try {
      await api.patch(`/quotations/${id}/status`, { status });
      showToast(`Quotation marked as ${status}`);
      await loadData(page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Converts an approved quotation into a confirmed Booking and navigates to `/bookings`. */
  const handleConvertToBooking = async (row) => {
    try {
      const res = await api.post(`/quotations/${row.quotation_id}/convert-to-booking`, {});
      showToast(`Converted to Booking ${res.data?.booking?.booking_number || ''}`);
      navigate('/bookings');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Downloads the customer-facing quotation PDF. */
  const handleDownloadPdf = async (row) => {
    try {
      await api.download(`/quotations/${row.quotation_id}/pdf`, `${row.quotation_number}.pdf`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Opens the quotation PDF in the browser print dialog. */
  const handlePrintPdf = async (row) => {
    try {
      await api.printPdf(`/quotations/${row.quotation_id}/pdf`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const columns = [
    {
      key: 'quotation_number',
      header: 'Quotation #',
      sortable: true,
      render: (r) => (
        <div>
          <span className="font-mono-num font-semibold text-slate-900">{r.quotation_number}</span>
          <span className="ml-1.5 text-[10px] text-slate-500 font-mono-num">Rev {r.revision_number || 1}</span>
        </div>
      ),
    },
    {
      key: 'quotation_date',
      header: 'Date / Valid Until',
      sortable: true,
      render: (r) => (
        <div className="font-mono-num text-[11px]">
          <div>{formatDate(r.quotation_date)}</div>
          <div className="text-slate-500">Valid: {formatDate(r.validity_date)}</div>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => r.party_id?.party_name || '-',
    },
    {
      key: 'enquiry',
      header: 'Enquiry Ref',
      render: (r) => (
        <span className="font-mono-num text-[11px] text-slate-600">
          {r.enquiry_id?.enquiry_number || 'Direct'}
        </span>
      ),
    },
    {
      key: 'total_amount',
      header: 'Total Quote',
      align: 'right',
      sortable: true,
      render: (r) => <span className="font-semibold text-slate-900">{formatINR(r.total_amount)}</span>,
    },
    {
      key: 'quotation_status',
      header: 'Status',
      render: (r) => <StatusLabel status={r.quotation_status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => openDetails(r.quotation_id)} className="p-1.5 rounded text-slate-500 hover:bg-slate-100" title="View Details">
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => handleDownloadPdf(r)} className="p-1.5 rounded text-slate-600 hover:bg-slate-100" title="Download PDF">
            <FileDown className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => handlePrintPdf(r)} className="p-1.5 rounded text-slate-600 hover:bg-slate-100" title="Print Quotation">
            <Printer className="w-3.5 h-3.5" />
          </button>
          {canEdit && r.quotation_status === 'draft' && (
            <button
              type="button"
              onClick={() => openEditOrRevise(r, 'edit')}
              className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
              title="Edit Draft Quotation"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canEdit && ['sent', 'revised', 'rejected', 'expired'].includes(r.quotation_status) && (
            <button
              type="button"
              onClick={() => openEditOrRevise(r, 'revise')}
              className="p-1.5 rounded text-blue-600 hover:bg-blue-50"
              title="Revise Quotation"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
          {canApprove && ['draft', 'sent', 'revised'].includes(r.quotation_status) && (
            <>
              <button type="button" onClick={() => handleStatusChange(r.quotation_id, 'approved')} className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50" title="Approve">
                <Check className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => handleStatusChange(r.quotation_id, 'rejected')} className="p-1.5 rounded text-red-600 hover:bg-red-50" title="Reject">
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {canCreate && r.quotation_status === 'approved' && (
            <button type="button" onClick={() => handleConvertToBooking(r)} className="p-1.5 rounded text-teal-700 hover:bg-teal-50" title="Convert to Booking">
              <ArrowRightLeft className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && r.quotation_status === 'draft' && (
            <button type="button" onClick={() => setDeleteTarget(r)} className="p-1.5 rounded text-red-600 hover:bg-red-50" title="Delete Draft">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Travel Quotations"
        subtitle="Create itemized quotes with GST calculation, revise, approve, download PDF, and convert to Booking"
        actions={
          canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> New Quotation
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={() => loadData(page)} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="quotation_id"
        loading={loading}
        searchPlaceholder="Search quotation #..."
        searchKeys={['quotation_number']}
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

      {/* Create / Edit / Revise Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editMode === 'edit' && targetQuote
            ? `Edit ${targetQuote.quotation_number}`
            : editMode === 'revise' && targetQuote
            ? `Revise ${targetQuote.quotation_number}`
            : 'Create Travel Quotation'
        }
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {editMode !== 'revise' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Customer *</label>
                <select
                  required
                  value={form.party_id}
                  onChange={(e) => setForm({ ...form, party_id: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  <option value="">Select Customer</option>
                  {customers.map((c) => (
                    <option key={c.party_id} value={c.party_id}>{c.party_name}</option>
                  ))}
                </select>
              </div>
              {editMode !== 'edit' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Linked Enquiry (Optional)</label>
                  <select
                    value={form.enquiry_id}
                    onChange={(e) => setForm({ ...form, enquiry_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="">Direct Quotation</option>
                    {enquiries.map((enq) => (
                      <option key={enq.enquiry_id} value={enq.enquiry_id}>
                        {enq.enquiry_number} ({enq.destination})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {editMode !== 'edit' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Branch</label>
                  <select
                    value={form.branch_id}
                    onChange={(e) => setForm({ ...form, branch_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    <option value="">Default Branch</option>
                    {branches.map((b) => (
                      <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Valid Until Date</label>
              <input
                type="date"
                value={form.validity_date}
                onChange={(e) => setForm({ ...form, validity_date: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            {editMode !== 'revise' && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={form.quotation_status}
                  onChange={(e) => setForm({ ...form, quotation_status: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  <option value="draft">Draft</option>
                  <option value="sent">Sent</option>
                </select>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">Quoted Service Line Items</span>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    items: [
                      ...p.items,
                      {
                        service_type: 'Flight',
                        description: '',
                        quantity: 1,
                        cost_price: 0,
                        selling_price: 0,
                        discount: 0,
                        tax_rate: 5,
                        _edited: true,
                      },
                    ],
                  }))
                }
                className="text-teal-700 hover:underline font-medium"
              >
                + Add Service Component
              </button>
            </div>
            {form.items.map((item, idx) => {
              const rowQty = Math.max(1, Number(item.quantity || 1));
              const rowCost = round2(rowQty * Number(item.cost_price || 0));
              const rowTaxable = round2(
                Math.max(0, rowQty * Number(item.selling_price || 0) - Number(item.discount || 0))
              );
              const rowTax = round2((rowTaxable * Number(item.tax_rate || 0)) / 100);
              const rowTotal = round2(rowTaxable + rowTax);
              const rowMargin = round2(rowTaxable - rowCost);

              return (
                <div key={idx} className="bg-slate-50 p-2.5 rounded border border-slate-200 space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                    <div className="col-span-2 sm:col-span-2">
                      <label className="text-[10px] text-slate-500">Service</label>
                      <select
                        value={item.service_type}
                        onChange={(e) => {
                          const items = [...form.items];
                          items[idx] = { ...items[idx], service_type: e.target.value, _edited: true };
                          setForm({ ...form, items });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        {TRAVEL_SERVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div className="col-span-2 sm:col-span-3">
                      <label className="text-[10px] text-slate-500">Description (Optional)</label>
                      <input
                        placeholder="Optional details"
                        value={item.description}
                        onChange={(e) => {
                          const items = [...form.items];
                          items[idx] = { ...items[idx], description: e.target.value, _edited: true };
                          setForm({ ...form, items });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div className="col-span-1 sm:col-span-1">
                      <label className="text-[10px] text-slate-500">Qty</label>
                      <input
                        type="number"
                        min={1}
                        value={item.quantity}
                        onChange={(e) => {
                          const items = [...form.items];
                          items[idx] = { ...items[idx], quantity: e.target.value, _edited: true };
                          setForm({ ...form, items });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num"
                      />
                    </div>
                    <div className="col-span-1 sm:col-span-2">
                      <label className="text-[10px] text-slate-500">Supplier Cost</label>
                      <input
                        type="number"
                        min={0}
                        value={item.cost_price}
                        onChange={(e) => {
                          const items = [...form.items];
                          items[idx] = { ...items[idx], cost_price: e.target.value, _edited: true };
                          setForm({ ...form, items });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num"
                      />
                    </div>
                    <div className="col-span-1 sm:col-span-2">
                      <label className="text-[10px] text-slate-500">Selling Rate *</label>
                      <input
                        type="number"
                        required
                        min={1}
                        value={item.selling_price}
                        onChange={(e) => {
                          const items = [...form.items];
                          items[idx] = { ...items[idx], selling_price: e.target.value, _edited: true };
                          setForm({ ...form, items });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num"
                      />
                    </div>
                    <div className="col-span-1 sm:col-span-1">
                      <label className="text-[10px] text-slate-500">Disc ₹</label>
                      <input
                        type="number"
                        min={0}
                        value={item.discount}
                        onChange={(e) => {
                          const items = [...form.items];
                          items[idx] = { ...items[idx], discount: e.target.value, _edited: true };
                          setForm({ ...form, items });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num"
                      />
                    </div>
                    <div className="col-span-1 sm:col-span-1">
                      <label className="text-[10px] text-slate-500">GST %</label>
                      <input
                        type="number"
                        min={0}
                        value={item.tax_rate}
                        onChange={(e) => {
                          const items = [...form.items];
                          items[idx] = { ...items[idx], tax_rate: e.target.value, _edited: true };
                          setForm({ ...form, items });
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-1 border-t border-slate-200/70">
                    <div className="flex flex-wrap items-center gap-3 font-mono-num">
                      <span>Direct Cost: <strong>{formatINR(rowCost)}</strong></span>
                      <span>
                        Margin:{' '}
                        <strong className={rowMargin >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                          {formatINR(rowMargin)}
                        </strong>
                      </span>
                      <span>GST: <strong>{formatINR(rowTax)}</strong></span>
                      <span>Line Total: <strong className="text-slate-900">{formatINR(rowTotal)}</strong></span>
                    </div>
                    {form.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            items: prev.items.filter((_, itemIdx) => itemIdx !== idx),
                          }))
                        }
                        className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-700"
                      >
                        <Trash2 className="w-3 h-3" /> Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live Quotation Money Breakdown Panel */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">Quotation Money Breakdown (Where Money Goes)</span>
              <span className="text-[11px] text-slate-500">
                Customer PDF displays service breakdown &amp; taxes (internal cost/margin stays private)
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-white p-2.5 rounded border border-slate-200">
                <div className="text-[10.5px] text-slate-500 uppercase">Supplier / Direct Cost</div>
                <div className="text-sm font-bold font-mono-num text-slate-900 mt-0.5">
                  {formatINR(liveBreakdown.totals.total_cost_price)}
                </div>
              </div>
              <div className="bg-white p-2.5 rounded border border-slate-200">
                <div className="text-[10.5px] text-slate-500 uppercase">Agency Margin</div>
                <div
                  className={`text-sm font-bold font-mono-num mt-0.5 ${
                    liveBreakdown.totals.estimated_margin >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {formatINR(liveBreakdown.totals.estimated_margin)} ({liveBreakdown.totals.margin_percent}%)
                </div>
              </div>
              <div className="bg-white p-2.5 rounded border border-slate-200">
                <div className="text-[10.5px] text-slate-500 uppercase">GST Payable</div>
                <div className="text-sm font-bold font-mono-num text-slate-900 mt-0.5">
                  {formatINR(liveBreakdown.totals.total_tax)}
                </div>
              </div>
              <div className="bg-teal-50 p-2.5 rounded border border-teal-200">
                <div className="text-[10.5px] text-teal-700 uppercase font-semibold">Total Customer Quote</div>
                <div className="text-sm font-bold font-mono-num text-teal-800 mt-0.5">
                  {formatINR(liveBreakdown.totals.grand_total)}
                </div>
              </div>
            </div>

            {liveBreakdown.categories.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {liveBreakdown.categories.map((cat) => (
                  <div key={cat.service_type} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-800">
                        {cat.service_type} ({cat.item_count} {cat.item_count === 1 ? 'item' : 'items'})
                      </span>
                      <span className="font-mono-num text-slate-700">
                        Cost: {formatINR(cat.cost_amount)} · Margin: {formatINR(cat.margin_amount)} · Quote:{' '}
                        <strong className="text-slate-900">{formatINR(cat.total_amount)}</strong> ({cat.share_percent}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-600 rounded-full transition-all"
                        style={{ width: `${Math.min(100, Math.max(2, cat.share_percent))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Terms &amp; Conditions</label>
            <textarea
              rows={2}
              value={form.terms_and_conditions}
              onChange={(e) => setForm({ ...form, terms_and_conditions: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700 disabled:opacity-60">
              {saving
                ? 'Saving...'
                : editMode === 'edit'
                ? 'Save Quotation Changes'
                : editMode === 'revise'
                ? 'Save Revision'
                : 'Create Quotation'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal
        open={Boolean(viewQtn)}
        onClose={() => setViewQtn(null)}
        title={`Quotation ${viewQtn?.quotation_number || ''}`}
        subtitle={`Customer: ${viewQtn?.party_id?.party_name || '-'} · Revision ${viewQtn?.revision_number || 1}`}
        size="lg"
      >
        {viewQtn && (() => {
          const detailBreakdown =
            viewQtn.breakdown || computeClientQuotationBreakdown(viewQtn.items || []);
          return (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded border border-slate-200">
                <div className="flex items-center gap-2">
                  <span>Status:</span> <StatusLabel status={viewQtn.quotation_status} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canEdit && viewQtn.quotation_status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewQtn;
                        setViewQtn(null);
                        openEditOrRevise(target, 'edit');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-700 rounded hover:bg-slate-100 shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit Quotation
                    </button>
                  )}
                  {canEdit &&
                    ['sent', 'revised', 'rejected', 'expired'].includes(viewQtn.quotation_status) && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = viewQtn;
                          setViewQtn(null);
                          openEditOrRevise(target, 'revise');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-blue-200 bg-blue-50 text-blue-700 rounded hover:bg-blue-100 shrink-0"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Revise
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(viewQtn)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded shrink-0 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" /> Download PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrintPdf(viewQtn)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-800 rounded hover:bg-slate-50 shrink-0 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print
                  </button>
                </div>
              </div>

              {/* Money Breakdown in Details Modal */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
                <div className="font-semibold text-slate-900">Quotation Money Breakdown (Where Money Goes)</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="bg-white p-2.5 rounded border border-slate-200">
                    <div className="text-[10.5px] text-slate-500 uppercase">Supplier / Direct Cost</div>
                    <div className="text-sm font-bold font-mono-num text-slate-900 mt-0.5">
                      {formatINR(detailBreakdown.totals.total_cost_price)}
                    </div>
                  </div>
                  <div className="bg-white p-2.5 rounded border border-slate-200">
                    <div className="text-[10.5px] text-slate-500 uppercase">Agency Margin</div>
                    <div
                      className={`text-sm font-bold font-mono-num mt-0.5 ${
                        detailBreakdown.totals.estimated_margin >= 0 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {formatINR(detailBreakdown.totals.estimated_margin)} ({detailBreakdown.totals.margin_percent}%)
                    </div>
                  </div>
                  <div className="bg-white p-2.5 rounded border border-slate-200">
                    <div className="text-[10.5px] text-slate-500 uppercase">GST Payable</div>
                    <div className="text-sm font-bold font-mono-num text-slate-900 mt-0.5">
                      {formatINR(viewQtn.total_tax)}
                    </div>
                  </div>
                  <div className="bg-teal-50 p-2.5 rounded border border-teal-200">
                    <div className="text-[10.5px] text-teal-700 uppercase font-semibold">Total Quote</div>
                    <div className="text-sm font-bold font-mono-num text-teal-800 mt-0.5">
                      {formatINR(viewQtn.total_amount)}
                    </div>
                  </div>
                </div>
                {detailBreakdown.categories.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {detailBreakdown.categories.map((cat) => (
                      <div key={cat.service_type} className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-medium text-slate-800">
                            {cat.service_type} ({cat.item_count} {cat.item_count === 1 ? 'item' : 'items'})
                          </span>
                          <span className="font-mono-num text-slate-700">
                            Cost: {formatINR(cat.cost_amount)} · Margin: {formatINR(cat.margin_amount)} · Total:{' '}
                            <strong className="text-slate-900">{formatINR(cat.total_amount)}</strong> ({cat.share_percent}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-teal-600 rounded-full"
                            style={{ width: `${Math.min(100, Math.max(2, cat.share_percent))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="md:hidden border border-slate-200 rounded divide-y divide-slate-100">
                {(viewQtn.items || []).map((i) => (
                  <div key={i.quotation_item_id} className="p-2.5 space-y-1">
                    <div className="font-semibold text-slate-900">{i.service_type}</div>
                    {i.description && <div className="text-slate-600 break-words">{i.description}</div>}
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-num text-slate-600 pt-1">
                      <span>Qty: {i.quantity} · Cost: {formatINR(i.cost_price)}</span>
                      <span className="text-right">Sell: {formatINR(i.selling_price)}</span>
                      <span>Tax ({i.tax_rate}%): {formatINR(i.tax_amount)}</span>
                      <span className="text-right font-semibold text-slate-900">Total: {formatINR(i.total_amount)}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block border border-slate-200 rounded overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-3 py-2">Service</th>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Cost</th>
                      <th className="px-3 py-2 text-right">Selling</th>
                      <th className="px-3 py-2 text-right">Tax</th>
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(viewQtn.items || []).map((i) => (
                      <tr key={i.quotation_item_id}>
                        <td className="px-3 py-2 font-medium">{i.service_type}</td>
                        <td className="px-3 py-2 text-slate-600">{i.description || '-'}</td>
                        <td className="px-3 py-2 text-right font-mono-num">{i.quantity}</td>
                        <td className="px-3 py-2 text-right font-mono-num text-slate-500">{formatINR(i.cost_price)}</td>
                        <td className="px-3 py-2 text-right font-mono-num">{formatINR(i.selling_price)}</td>
                        <td className="px-3 py-2 text-right font-mono-num">{formatINR(i.tax_amount)} ({i.tax_rate}%)</td>
                        <td className="px-3 py-2 text-right font-mono-num font-semibold">{formatINR(i.total_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end text-right space-y-1">
                <div>
                  <div>Subtotal: <strong className="font-mono-num">{formatINR(viewQtn.subtotal)}</strong></div>
                  {Number(viewQtn.discount || 0) > 0 && (
                    <div>Discount: <strong className="font-mono-num">-{formatINR(viewQtn.discount)}</strong></div>
                  )}
                  <div>GST Total: <strong className="font-mono-num">{formatINR(viewQtn.total_tax)}</strong></div>
                  <div className="text-sm text-teal-700 font-bold">Grand Total: {formatINR(viewQtn.total_amount)}</div>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Draft Quotation"
        message={`Delete draft quotation ${deleteTarget?.quotation_number}?`}
        confirmLabel="Delete Draft"
        onConfirm={async () => {
          try {
            await api.delete(`/quotations/${deleteTarget.quotation_id}`);
            showToast('Draft quotation deleted');
            await loadData(page);
          } catch (err) {
            showToast(err.message, 'error');
          }
        }}
      />
    </div>
  );
}
