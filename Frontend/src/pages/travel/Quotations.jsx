import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Plus, Eye, Trash2, Check, X, ArrowRightLeft, FileDown, RefreshCw } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { TRAVEL_SERVICE_TYPES, formatDate, formatINR, toISODate } from '../../utils/formatters.js';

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

  const [reviseTarget, setReviseTarget] = useState(null);
  const [viewQtn, setViewQtn] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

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

  const openCreateModal = () => {
    setReviseTarget(null);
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

  const openDetails = async (id) => {
    try {
      const res = await api.get(`/quotations/${id}`);
      setViewQtn(res.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const openRevise = async (row) => {
    try {
      const res = await api.get(`/quotations/${row.quotation_id}`);
      const full = res.data;
      setReviseTarget(full);
      setForm({
        party_id: full.party_id?.party_id || full.party_id || '',
        enquiry_id: full.enquiry_id?.enquiry_id || full.enquiry_id || '',
        branch_id: full.branch_id || defaultBranchId,
        validity_date: full.validity_date ? String(full.validity_date).slice(0, 10) : '',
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
        })),
      });
      setFormOpen(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payloadItems = form.items.map((it) => ({
        ...it,
        quantity: Number(it.quantity || 1),
        cost_price: Number(it.cost_price || 0),
        selling_price: Number(it.selling_price || 0),
        discount: Number(it.discount || 0),
        tax_rate: Number(it.tax_rate || 0),
      }));

      if (reviseTarget) {
        await api.post(`/quotations/${reviseTarget.quotation_id}/revise`, {
          validity_date: form.validity_date || null,
          terms_and_conditions: form.terms_and_conditions,
          items: payloadItems,
        });
        showToast(`Revised ${reviseTarget.quotation_number}`);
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

  const handleStatusChange = async (id, status) => {
    try {
      await api.patch(`/quotations/${id}/status`, { status });
      showToast(`Quotation marked as ${status}`);
      await loadData(page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleConvertToBooking = async (row) => {
    try {
      const res = await api.post(`/quotations/${row.quotation_id}/convert-to-booking`, {});
      showToast(`Converted to Booking ${res.data?.booking?.booking_number || ''}`);
      navigate('/bookings');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDownloadPdf = async (row) => {
    try {
      await api.download(`/quotations/${row.quotation_id}/pdf`, `${row.quotation_number}.pdf`);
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
          {canEdit && ['draft', 'sent', 'revised', 'rejected', 'expired'].includes(r.quotation_status) && (
            <button type="button" onClick={() => openRevise(r)} className="p-1.5 rounded text-blue-600 hover:bg-blue-50" title="Revise Quotation">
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

      {/* Create / Revise Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={reviseTarget ? `Revise ${reviseTarget.quotation_number}` : 'Create Travel Quotation'}
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {!reviseTarget && (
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
            {!reviseTarget && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Initial Status</label>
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
                      { service_type: 'Flight', description: '', quantity: 1, cost_price: 0, selling_price: 0, discount: 0, tax_rate: 5 },
                    ],
                  }))
                }
                className="text-teal-700 hover:underline font-medium"
              >
                + Add Item
              </button>
            </div>
            {form.items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end bg-slate-50 p-2.5 rounded border border-slate-200">
                <div className="col-span-2 sm:col-span-3">
                  <label className="text-[10px] text-slate-500">Service</label>
                  <select
                    value={item.service_type}
                    onChange={(e) => {
                      const items = [...form.items];
                      items[idx].service_type = e.target.value;
                      setForm({ ...form, items });
                    }}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {TRAVEL_SERVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <label className="text-[10px] text-slate-500">Description *</label>
                  <input
                    required
                    value={item.description}
                    onChange={(e) => {
                      const items = [...form.items];
                      items[idx].description = e.target.value;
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
                      items[idx].quantity = e.target.value;
                      setForm({ ...form, items });
                    }}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num"
                  />
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Cost</label>
                  <input
                    type="number"
                    min={0}
                    value={item.cost_price}
                    onChange={(e) => {
                      const items = [...form.items];
                      items[idx].cost_price = e.target.value;
                      setForm({ ...form, items });
                    }}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num"
                  />
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Selling *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={item.selling_price}
                    onChange={(e) => {
                      const items = [...form.items];
                      items[idx].selling_price = e.target.value;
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
                      items[idx].tax_rate = e.target.value;
                      setForm({ ...form, items });
                    }}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num"
                  />
                </div>
              </div>
            ))}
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
              {saving ? 'Saving...' : reviseTarget ? 'Save Revision' : 'Create Quotation'}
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
        {viewQtn && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded border border-slate-200">
              <div className="flex items-center gap-2">
                <span>Status:</span> <StatusLabel status={viewQtn.quotation_status} />
              </div>
              <button
                type="button"
                onClick={() => handleDownloadPdf(viewQtn)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" /> Download PDF
              </button>
            </div>
            <div className="md:hidden border border-slate-200 rounded divide-y divide-slate-100">
              {(viewQtn.items || []).map((i) => (
                <div key={i.quotation_item_id} className="p-2.5 space-y-1">
                  <div className="font-semibold text-slate-900">{i.service_type}</div>
                  <div className="text-slate-600 break-words">{i.description}</div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-num text-slate-600 pt-1">
                    <span>Qty: {i.quantity} · Price: {formatINR(i.selling_price)}</span>
                    <span className="text-right">Tax ({i.tax_rate}%): {formatINR(i.tax_amount)}</span>
                  </div>
                  <div className="text-right font-mono-num font-semibold text-slate-900">Total: {formatINR(i.total_amount)}</div>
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
                    <th className="px-3 py-2 text-right">Price</th>
                    <th className="px-3 py-2 text-right">Tax</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(viewQtn.items || []).map((i) => (
                    <tr key={i.quotation_item_id}>
                      <td className="px-3 py-2 font-medium">{i.service_type}</td>
                      <td className="px-3 py-2">{i.description}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{i.quantity}</td>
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
                <div>GST Total: <strong className="font-mono-num">{formatINR(viewQtn.total_tax)}</strong></div>
                <div className="text-sm text-teal-700 font-bold">Grand Total: {formatINR(viewQtn.total_amount)}</div>
              </div>
            </div>
          </div>
        )}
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
