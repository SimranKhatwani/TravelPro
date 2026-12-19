/**
 * @fileoverview Travel Enquiries page in the Travel Operations module.
 * Captures customer travel leads, requirement items, pax counts, and optional budget
 * criteria (`TOTAL_TRIP` or `PER_PERSON`), manages status transitions, and converts
 * enquiries directly into formal Quotations.
 */
import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Plus, Eye, Pencil, Trash2, ArrowRightLeft } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { TRAVEL_SERVICE_TYPES, formatDate, toISODate } from '../../utils/formatters.js';

const BUDGET_TYPE_OPTIONS = [
  { value: 'TOTAL_TRIP', label: 'Total Trip' },
  { value: 'PER_PERSON', label: 'Per Person' },
];

/** Formats optional estimated budget and budget-type label for table/detail display. */
function formatBudgetDisplay(estimatedBudget, budgetType) {
  if (estimatedBudget === null || estimatedBudget === undefined || estimatedBudget === '') {
    return null;
  }
  const num = Number(estimatedBudget);
  if (!Number.isFinite(num) || num <= 0) return null;
  const formattedAmount = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num);
  const typeLabel =
    budgetType === 'PER_PERSON'
      ? 'Per Person'
      : budgetType === 'TOTAL_TRIP'
      ? 'Total Trip'
      : '';
  return typeLabel ? `${formattedAmount} · ${typeLabel}` : formattedAmount;
}

const EMPTY_BUDGET_FILTER = { budget_type: '', min_budget: '', max_budget: '' };

// Allowed enquiry lifecycle transitions enforced in the detail drawer
const STATUS_TRANSITIONS = {
  new: ['in_progress', 'quoted', 'lost', 'cancelled'],
  in_progress: ['quoted', 'converted', 'lost', 'cancelled'],
  quoted: ['converted', 'lost', 'cancelled', 'in_progress'],
  lost: ['in_progress'],
  converted: [],
  cancelled: [],
};

/**
 * Travel Enquiries management view with budget filters, create/edit modals,
 * requirement item management, and Enquiry -> Quotation conversion workflow.
 */
export default function Enquiries() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { hasPermission, branches, activeBranchId, scopeQuery, showToast } = useERP();

  const canCreate = hasPermission('travel_operations.create');
  const canEdit = hasPermission('travel_operations.edit');
  const canDelete = hasPermission('travel_operations.delete');

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [customers, setCustomers] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [budgetError, setBudgetError] = useState('');
  const [budgetFilter, setBudgetFilter] = useState(EMPTY_BUDGET_FILTER);
  const [form, setForm] = useState({
    party_id: '',
    branch_id: '',
    assigned_employee_id: '',
    destination: '',
    travel_start_date: '',
    travel_end_date: '',
    adult_count: 2,
    child_count: 0,
    infant_count: 0,
    estimatedBudget: '',
    budgetType: '',
    notes: '',
    items: [{ service_type: 'Flight', description: '', origin: '', destination: '', quantity: 1 }],
  });

  const [viewEnq, setViewEnq] = useState(null);
  const [newItemForm, setNewItemForm] = useState({
    service_type: 'Hotel',
    description: '',
    origin: '',
    destination: '',
    quantity: 1,
  });
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Convert to Quotation modal state
  const [convertEnq, setConvertEnq] = useState(null);
  const [quoteItems, setQuoteItems] = useState([]);

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

  /** Fetches paginated enquiries (with branch and budget filters), customers, and staff. */
  const loadEnquiries = async (targetPage = page, activeFilter = budgetFilter) => {
    setLoading(true);
    setError('');
    try {
      const enqQuery = scopeQuery({
        page: targetPage,
        limit: 10,
        ...(activeFilter.budget_type ? { budget_type: activeFilter.budget_type } : {}),
        ...(activeFilter.min_budget !== '' ? { min_budget: activeFilter.min_budget } : {}),
        ...(activeFilter.max_budget !== '' ? { max_budget: activeFilter.max_budget } : {}),
      });
      const [enqRes, partyRes, empRes] = await Promise.all([
        api.get('/enquiries', enqQuery),
        api.get('/parties', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/staff/employees', { limit: 100, include_staff: 'true' }).catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(enqRes?.data) ? enqRes.data : []);
      setPagination(enqRes?.pagination || null);
      const custList = (partyRes?.data || []).filter((p) =>
        ['customer', 'corporate', 'agent'].includes(p.party_type)
      );
      setCustomers(custList);
      setEmployees(Array.isArray(empRes?.data) ? empRes.data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEnquiries(1);
    setPage(1);
  }, [activeBranchId]);

  /** Opens the enquiry creation modal with default travel dates and starter item. */
  const openCreateModal = () => {
    setBudgetError('');
    setForm({
      party_id: customers[0]?.party_id || '',
      branch_id: defaultBranchId,
      assigned_employee_id: employees[0]?.employee_id || '',
      destination: '',
      travel_start_date: toISODate(new Date(Date.now() + 10 * 86400000)),
      travel_end_date: toISODate(new Date(Date.now() + 15 * 86400000)),
      adult_count: 2,
      child_count: 0,
      infant_count: 0,
      estimatedBudget: '',
      budgetType: '',
      notes: '',
      items: [{ service_type: 'Holiday Package', description: '', origin: '', destination: '', quantity: 1 }],
    });
    setFormOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('new') === '1' && canCreate) {
      openCreateModal();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams]);

  /** Loads full enquiry details and requirement line items into the detail drawer. */
  const openDetails = async (enquiryId) => {
    try {
      const res = await api.get(`/enquiries/${enquiryId}`);
      setViewEnq(res.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /**
   * Validates optional estimated budget (> 0) and required budget type pairing,
   * then creates a new enquiry or updates an existing open enquiry.
   */
  const handleSaveEnquiry = async (e) => {
    e.preventDefault();
    const rawBudget = String(form.estimatedBudget ?? '').trim();
    let normalizedBudget = null;
    let normalizedBudgetType = null;

    if (rawBudget !== '') {
      const amount = Number(rawBudget);
      if (!Number.isFinite(amount) || amount <= 0) {
        const msg = 'Estimated budget must be a positive amount greater than ₹0';
        setBudgetError(msg);
        showToast(msg, 'error');
        return;
      }
      if (!['TOTAL_TRIP', 'PER_PERSON'].includes(form.budgetType)) {
        const msg = 'Please select a Budget Type (Total Trip or Per Person)';
        setBudgetError(msg);
        showToast(msg, 'error');
        return;
      }
      normalizedBudget = amount;
      normalizedBudgetType = form.budgetType;
    }

    setBudgetError('');
    setSaving(true);
    try {
      if (form.enquiry_id) {
        await api.put(`/enquiries/${form.enquiry_id}`, {
          assigned_employee_id: form.assigned_employee_id || null,
          destination: form.destination,
          travel_start_date: form.travel_start_date || null,
          travel_end_date: form.travel_end_date || null,
          adult_count: Number(form.adult_count || 1),
          child_count: Number(form.child_count || 0),
          infant_count: Number(form.infant_count || 0),
          estimatedBudget: normalizedBudget,
          budgetType: normalizedBudgetType,
          notes: form.notes,
        });
        showToast('Enquiry updated');
      } else {
        await api.post('/enquiries', {
          party_id: form.party_id,
          branch_id: form.branch_id || null,
          assigned_employee_id: form.assigned_employee_id || null,
          destination: form.destination,
          travel_start_date: form.travel_start_date || null,
          travel_end_date: form.travel_end_date || null,
          adult_count: Number(form.adult_count || 1),
          child_count: Number(form.child_count || 0),
          infant_count: Number(form.infant_count || 0),
          estimatedBudget: normalizedBudget,
          budgetType: normalizedBudgetType,
          notes: form.notes,
          items: form.items.filter((i) => i.description?.trim() || i.service_type),
        });
        showToast('Travel enquiry created');
      }
      setFormOpen(false);
      await loadEnquiries(page);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  /** Applies an allowed enquiry status transition (`in_progress`, `quoted`, `lost`, etc.). */
  const handleStatusChange = async (enquiryId, status) => {
    try {
      await api.patch(`/enquiries/${enquiryId}/status`, { status });
      showToast(`Enquiry status updated to ${status}`);
      await loadEnquiries(page);
      if (viewEnq?.enquiry_id === enquiryId) await openDetails(enquiryId);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Appends a service requirement line item to an open enquiry. */
  const handleAddItem = async (e) => {
    e.preventDefault();
    if (!viewEnq) return;
    try {
      await api.post(`/enquiries/${viewEnq.enquiry_id}/items`, {
        ...newItemForm,
        quantity: Number(newItemForm.quantity || 1),
      });
      setNewItemForm({ service_type: 'Hotel', description: '', origin: '', destination: '', quantity: 1 });
      await openDetails(viewEnq.enquiry_id);
      showToast('Requirement item added');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Deletes a service requirement line item from an open enquiry. */
  const handleDeleteItem = async (itemId) => {
    if (!viewEnq) return;
    try {
      await api.delete(`/enquiries/${viewEnq.enquiry_id}/items/${itemId}`);
      await openDetails(viewEnq.enquiry_id);
      showToast('Requirement item removed');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /**
   * Fetches full enquiry items and seeds pricing rows (`cost_price`, `selling_price`, `tax_rate`)
   * to initiate the Enquiry -> Quotation conversion modal.
   */
  const openConvertToQuotation = async (row) => {
    try {
      const res = await api.get(`/enquiries/${row.enquiry_id}`);
      const full = res.data;
      const items = (full.items && full.items.length > 0
        ? full.items
        : [{ service_type: 'Holiday Package', description: full.destination || 'Travel Package', quantity: 1 }]
      ).map((it) => ({
        enquiry_item_id: it.enquiry_item_id || null,
        service_type: it.service_type,
        description: it.description,
        quantity: it.quantity || 1,
        cost_price: 0,
        selling_price: 0,
        discount: 0,
        tax_rate: 5,
      }));
      setQuoteItems(items);
      setConvertEnq(full);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Posts a new Quotation linked to the source enquiry and navigates to `/quotations`. */
  const handleCreateQuotationFromEnquiry = async (e) => {
    e.preventDefault();
    if (!convertEnq) return;
    try {
      await api.post('/quotations', {
        enquiry_id: convertEnq.enquiry_id,
        party_id: convertEnq.party_id?.party_id || convertEnq.party_id,
        branch_id: convertEnq.branch_id?.branch_id || convertEnq.branch_id || null,
        items: quoteItems.map((it) => ({
          ...it,
          quantity: Number(it.quantity || 1),
          cost_price: Number(it.cost_price || 0),
          selling_price: Number(it.selling_price || 0),
          discount: Number(it.discount || 0),
          tax_rate: Number(it.tax_rate || 0),
        })),
      });
      showToast(`Quotation created from enquiry ${convertEnq.enquiry_number}`);
      setConvertEnq(null);
      navigate('/quotations');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const columns = [
    {
      key: 'enquiry_number',
      header: 'Enquiry #',
      sortable: true,
      render: (r) => <span className="font-mono-num font-semibold text-slate-900">{r.enquiry_number}</span>,
    },
    {
      key: 'enquiry_date',
      header: 'Date',
      sortable: true,
      render: (r) => <span className="font-mono-num">{formatDate(r.enquiry_date)}</span>,
    },
    {
      key: 'customer',
      header: 'Customer / Contact',
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.party_id?.party_name || '-'}</div>
          <div className="text-[11px] text-slate-500">{r.party_id?.phone || r.party_id?.email || ''}</div>
        </div>
      ),
    },
    {
      key: 'destination',
      header: 'Destination & Travel Dates',
      render: (r) => (
        <div>
          <div className="font-medium">{r.destination || '-'}</div>
          <div className="text-[11px] text-slate-500 font-mono-num">
            {r.travel_start_date ? `${formatDate(r.travel_start_date)} → ${formatDate(r.travel_end_date)}` : '-'}
          </div>
        </div>
      ),
    },
    {
      key: 'pax',
      header: 'Pax',
      render: (r) => `${r.adult_count || 0}A · ${r.child_count || 0}C · ${r.infant_count || 0}I`,
    },
    {
      key: 'estimatedBudget',
      header: 'Estimated Budget',
      sortable: true,
      render: (r) => {
        const formatted = formatBudgetDisplay(r.estimatedBudget, r.budgetType);
        return formatted ? (
          <span className="font-mono-num font-medium text-slate-900 whitespace-nowrap">{formatted}</span>
        ) : (
          <span className="text-slate-400">Not specified</span>
        );
      },
    },
    {
      key: 'enquiry_status',
      header: 'Status',
      render: (r) => <StatusLabel status={r.enquiry_status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openDetails(r.enquiry_id)}
            className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
            title="View & Manage Items"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canEdit && !['converted', 'cancelled'].includes(r.enquiry_status) && (
            <button
              type="button"
              onClick={() => {
                setBudgetError('');
                setForm({
                  enquiry_id: r.enquiry_id,
                  enquiry_number: r.enquiry_number,
                  enquiry_status: r.enquiry_status,
                  party_id: r.party_id?.party_id || r.party_id || '',
                  branch_id: r.branch_id?.branch_id || r.branch_id || '',
                  assigned_employee_id: r.assigned_employee_id?.employee_id || '',
                  destination: r.destination || '',
                  travel_start_date: r.travel_start_date ? String(r.travel_start_date).slice(0, 10) : '',
                  travel_end_date: r.travel_end_date ? String(r.travel_end_date).slice(0, 10) : '',
                  adult_count: r.adult_count ?? 2,
                  child_count: r.child_count ?? 0,
                  infant_count: r.infant_count ?? 0,
                  estimatedBudget:
                    r.estimatedBudget !== null && r.estimatedBudget !== undefined
                      ? String(r.estimatedBudget)
                      : '',
                  budgetType: r.budgetType || '',
                  notes: r.notes || '',
                  items: [],
                });
                setFormOpen(true);
              }}
              className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
              title="Edit Enquiry"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canCreate && ['new', 'in_progress', 'quoted'].includes(r.enquiry_status) && (
            <button
              type="button"
              onClick={() => openConvertToQuotation(r)}
              className="p-1.5 rounded text-teal-700 hover:bg-teal-50"
              title="Convert to Quotation"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && ['new', 'in_progress'].includes(r.enquiry_status) && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              className="p-1.5 rounded text-red-600 hover:bg-red-50"
              title="Delete Draft Enquiry"
            >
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
        title="Travel Enquiries"
        subtitle="Capture customer inquiries, manage travel service requirements, and convert to Quotations"
        actions={
          canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> New Enquiry
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={() => loadEnquiries(page)} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="enquiry_id"
        loading={loading}
        searchPlaceholder="Search enquiry #, destination..."
        searchKeys={['enquiry_number', 'destination', 'notes']}
        toolbarExtra={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by budget type"
              value={budgetFilter.budget_type}
              onChange={(e) => {
                const next = {
                  ...budgetFilter,
                  budget_type: e.target.value,
                  ...(e.target.value === 'UNSPECIFIED' ? { min_budget: '', max_budget: '' } : {}),
                };
                setBudgetFilter(next);
                setPage(1);
                loadEnquiries(1, next);
              }}
              className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="">All Budgets</option>
              <option value="TOTAL_TRIP">Total Trip</option>
              <option value="PER_PERSON">Per Person</option>
              <option value="UNSPECIFIED">Not Specified</option>
            </select>
            <input
              type="number"
              min="0"
              placeholder="Min ₹"
              value={budgetFilter.min_budget}
              onKeyDown={(e) => {
                if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  setPage(1);
                  loadEnquiries(1, budgetFilter);
                }
              }}
              onChange={(e) => {
                const next = { ...budgetFilter, min_budget: e.target.value.replace(/[-+eE]/g, '') };
                setBudgetFilter(next);
              }}
              onBlur={() => {
                setPage(1);
                loadEnquiries(1, budgetFilter);
              }}
              className="w-24 px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-num"
            />
            <input
              type="number"
              min="0"
              placeholder="Max ₹"
              value={budgetFilter.max_budget}
              onKeyDown={(e) => {
                if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  setPage(1);
                  loadEnquiries(1, budgetFilter);
                }
              }}
              onChange={(e) => {
                const next = { ...budgetFilter, max_budget: e.target.value.replace(/[-+eE]/g, '') };
                setBudgetFilter(next);
              }}
              onBlur={() => {
                setPage(1);
                loadEnquiries(1, budgetFilter);
              }}
              className="w-24 px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-num"
            />
            {(budgetFilter.budget_type || budgetFilter.min_budget || budgetFilter.max_budget) && (
              <button
                type="button"
                onClick={() => {
                  setBudgetFilter(EMPTY_BUDGET_FILTER);
                  setPage(1);
                  loadEnquiries(1, EMPTY_BUDGET_FILTER);
                }}
                className="px-2.5 py-2 text-xs text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg bg-white"
              >
                Clear
              </button>
            )}
          </div>
        }
        serverPagination={
          pagination
            ? {
                ...pagination,
                onPageChange: (nextPage) => {
                  setPage(nextPage);
                  loadEnquiries(nextPage);
                },
              }
            : null
        }
      />

      {/* Create / Edit Enquiry */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.enquiry_id ? 'Edit Enquiry' : 'New Travel Enquiry'}
        size="lg"
      >
        <form onSubmit={handleSaveEnquiry} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {!form.enquiry_id && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Customer *</label>
                <select
                  required
                  value={form.party_id}
                  onChange={(e) => setForm({ ...form, party_id: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  <option value="">Select Customer</option>
                  {customers.map((c) => (
                    <option key={c.party_id} value={c.party_id}>
                      {c.party_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {!form.enquiry_id && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Branch</label>
                <select
                  value={form.branch_id}
                  onChange={(e) => setForm({ ...form, branch_id: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  <option value="">Default Branch</option>
                  {branches.map((b) => (
                    <option key={b.branch_id} value={b.branch_id}>
                      {b.branch_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Staff</label>
              <select
                value={form.assigned_employee_id}
                onChange={(e) => setForm({ ...form, assigned_employee_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                <option value="">Unassigned</option>
                {employees.map((emp) => (
                  <option key={emp.employee_id} value={emp.employee_id}>
                    {emp.employee_name}
                    {emp.role_name ? ` (${emp.role_name})` : emp.designation ? ` (${emp.designation})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Destination *</label>
              <input
                required
                value={form.destination}
                onChange={(e) => setForm({ ...form, destination: e.target.value })}
                placeholder="e.g. Dubai / Kerala"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Travel Start Date</label>
              <input
                type="date"
                value={form.travel_start_date}
                onChange={(e) => setForm({ ...form, travel_start_date: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Travel End Date</label>
              <input
                type="date"
                value={form.travel_end_date}
                onChange={(e) => setForm({ ...form, travel_end_date: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Adults</label>
              <input
                type="number"
                min={1}
                value={form.adult_count}
                onChange={(e) => setForm({ ...form, adult_count: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Children</label>
              <input
                type="number"
                min={0}
                value={form.child_count}
                onChange={(e) => setForm({ ...form, child_count: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Infants</label>
              <input
                type="number"
                min={0}
                value={form.infant_count}
                onChange={(e) => setForm({ ...form, infant_count: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
            <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Estimated Budget (₹ INR) <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-sm font-medium text-slate-500">
                    ₹
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    inputMode="decimal"
                    placeholder="Enter estimated budget"
                    value={form.estimatedBudget}
                    onKeyDown={(e) => {
                      if (['-', '+', 'e', 'E'].includes(e.key)) {
                        e.preventDefault();
                      }
                    }}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/[-+eE]/g, '');
                      setBudgetError('');
                      setForm((prev) => ({
                        ...prev,
                        estimatedBudget: cleaned,
                        ...(cleaned === '' ? { budgetType: '' } : {}),
                      }));
                    }}
                    className={`w-full pl-7 pr-3 py-2 text-sm border rounded-md font-mono-num ${
                      budgetError ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Budget Type{' '}
                  <span className="text-slate-400 font-normal">
                    {String(form.estimatedBudget || '').trim() ? '*' : '(Optional)'}
                  </span>
                </label>
                <select
                  required={Boolean(String(form.estimatedBudget || '').trim())}
                  value={form.budgetType}
                  onChange={(e) => {
                    setBudgetError('');
                    setForm({ ...form, budgetType: e.target.value });
                  }}
                  className={`w-full px-3 py-2 text-sm border rounded-md bg-white ${
                    budgetError ? 'border-rose-400' : 'border-slate-300'
                  }`}
                >
                  <option value="">Select budget type</option>
                  {BUDGET_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              {budgetError && (
                <p className="sm:col-span-2 text-xs text-rose-600">{budgetError}</p>
              )}
            </div>
          </div>

          {!form.enquiry_id && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Initial Service Requirements</span>
                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      items: [
                        ...p.items,
                        { service_type: 'Hotel', description: '', origin: '', destination: p.destination, quantity: 1 },
                      ],
                    }))
                  }
                  className="text-xs text-teal-700 hover:underline font-medium"
                >
                  + Add Service Requirement
                </button>
              </div>
              {form.items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded">
                  <select
                    value={item.service_type}
                    onChange={(e) => {
                      const items = [...form.items];
                      items[idx].service_type = e.target.value;
                      setForm({ ...form, items });
                    }}
                    className="sm:col-span-3 px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  >
                    {TRAVEL_SERVICE_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <input
                    placeholder="Requirement description (optional)"
                    value={item.description}
                    onChange={(e) => {
                      const items = [...form.items];
                      items[idx].description = e.target.value;
                      setForm({ ...form, items });
                    }}
                    className="sm:col-span-7 px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) => {
                      const items = [...form.items];
                      items[idx].quantity = Number(e.target.value || 1);
                      setForm({ ...form, items });
                    }}
                    className="sm:col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded bg-white font-mono-num"
                  />
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <div>
              {form.enquiry_id && canDelete && ['new', 'in_progress'].includes(form.enquiry_status) && (
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setDeleteTarget(form);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Enquiry
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Enquiry'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Enquiry Detail & Items Drawer */}
      <Modal
        open={Boolean(viewEnq)}
        onClose={() => setViewEnq(null)}
        title={`Enquiry ${viewEnq?.enquiry_number || ''}`}
        subtitle={`${viewEnq?.party_id?.party_name || ''} · ${viewEnq?.destination || ''}`}
        size="lg"
      >
        {viewEnq && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded border border-slate-200">
              <div className="flex items-center gap-2">
                <span>Status:</span>
                <StatusLabel status={viewEnq.enquiry_status} />
              </div>
              {canEdit && (STATUS_TRANSITIONS[viewEnq.enquiry_status] || []).length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-500">Transition to:</span>
                  {STATUS_TRANSITIONS[viewEnq.enquiry_status].map((nextStatus) => (
                    <button
                      key={nextStatus}
                      type="button"
                      onClick={() => handleStatusChange(viewEnq.enquiry_id, nextStatus)}
                      className="px-2.5 py-1 border border-slate-300 bg-white rounded hover:bg-slate-100 capitalize"
                    >
                      {nextStatus.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded border border-slate-200">
              <div>
                <div className="text-slate-500">Estimated Budget</div>
                <div className="font-semibold font-mono-num text-slate-900 mt-0.5">
                  {formatBudgetDisplay(viewEnq.estimatedBudget, viewEnq.budgetType) || 'Not specified'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Travel Dates</div>
                <div className="font-medium text-slate-900 font-mono-num mt-0.5">
                  {viewEnq.travel_start_date
                    ? `${formatDate(viewEnq.travel_start_date)} → ${formatDate(viewEnq.travel_end_date)}`
                    : '-'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Passengers</div>
                <div className="font-medium text-slate-900 mt-0.5">
                  {viewEnq.adult_count || 0}A · {viewEnq.child_count || 0}C · {viewEnq.infant_count || 0}I
                </div>
              </div>
              <div>
                <div className="text-slate-500">Assigned Staff</div>
                <div className="font-medium text-slate-900 mt-0.5">
                  {viewEnq.assigned_employee_id?.employee_name || 'Unassigned'}
                </div>
              </div>
              {viewEnq.notes && (
                <div className="col-span-2 sm:col-span-4 pt-2 border-t border-slate-200 text-slate-700">
                  <span className="text-slate-500">Notes:</span> {viewEnq.notes}
                </div>
              )}
            </div>

            <div>
              <h4 className="font-semibold text-slate-800 mb-2">Enquiry Requirement Items ({viewEnq.items?.length || 0})</h4>
              <div className="border border-slate-200 rounded divide-y divide-slate-100">
                {(viewEnq.items || []).map((item) => (
                  <div key={item.enquiry_item_id} className="p-2.5 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-semibold text-slate-900">{item.service_type}</span>
                      {item.description ? ` — ${item.description}` : ''}
                      <div className="text-[11px] text-slate-500">Qty: {item.quantity} {item.destination ? `· ${item.destination}` : ''}</div>
                    </div>
                    {canDelete && !['converted', 'cancelled'].includes(viewEnq.enquiry_status) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.enquiry_item_id)}
                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                        title="Remove Item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {canEdit && !['converted', 'cancelled'].includes(viewEnq.enquiry_status) && (
                <form onSubmit={handleAddItem} className="mt-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <select
                    value={newItemForm.service_type}
                    onChange={(e) => setNewItemForm({ ...newItemForm, service_type: e.target.value })}
                    className="sm:col-span-3 px-2 py-1.5 border border-slate-300 rounded"
                  >
                    {TRAVEL_SERVICE_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <input
                    placeholder="Add service requirement (optional)..."
                    value={newItemForm.description}
                    onChange={(e) => setNewItemForm({ ...newItemForm, description: e.target.value })}
                    className="sm:col-span-6 px-2 py-1.5 border border-slate-300 rounded"
                  />
                  <input
                    type="number"
                    min={1}
                    value={newItemForm.quantity}
                    onChange={(e) => setNewItemForm({ ...newItemForm, quantity: e.target.value })}
                    className="sm:col-span-1 px-2 py-1.5 border border-slate-300 rounded font-mono-num"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 px-3 py-1.5 bg-teal-600 text-white rounded font-medium hover:bg-teal-700"
                  >
                    Add Item
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Convert Enquiry -> Quotation */}
      <Modal
        open={Boolean(convertEnq)}
        onClose={() => setConvertEnq(null)}
        title={`Convert Enquiry ${convertEnq?.enquiry_number || ''} to Quotation`}
        size="lg"
      >
        <form onSubmit={handleCreateQuotationFromEnquiry} className="space-y-3 text-xs">
          <p className="text-slate-600">
            Specify selling prices, supplier cost prices, and GST % for each service item before generating the formal Quotation.
          </p>
          <div className="space-y-2">
            {quoteItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                <div className="col-span-2 sm:col-span-4">
                  <div className="font-semibold text-slate-900">{it.service_type}</div>
                  <input
                    required
                    value={it.description}
                    onChange={(e) => {
                      const arr = [...quoteItems];
                      arr[idx].description = e.target.value;
                      setQuoteItems(arr);
                    }}
                    className="w-full mt-1 px-2 py-1 border border-slate-300 rounded bg-white"
                  />
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Qty</label>
                  <input
                    type="number"
                    min={1}
                    value={it.quantity}
                    onChange={(e) => {
                      const arr = [...quoteItems];
                      arr[idx].quantity = e.target.value;
                      setQuoteItems(arr);
                    }}
                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono-num"
                  />
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Cost</label>
                  <input
                    type="number"
                    min={0}
                    value={it.cost_price}
                    onChange={(e) => {
                      const arr = [...quoteItems];
                      arr[idx].cost_price = e.target.value;
                      setQuoteItems(arr);
                    }}
                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono-num"
                  />
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Selling *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={it.selling_price}
                    onChange={(e) => {
                      const arr = [...quoteItems];
                      arr[idx].selling_price = e.target.value;
                      setQuoteItems(arr);
                    }}
                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono-num"
                  />
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">GST %</label>
                  <input
                    type="number"
                    min={0}
                    value={it.tax_rate}
                    onChange={(e) => {
                      const arr = [...quoteItems];
                      arr[idx].tax_rate = e.target.value;
                      setQuoteItems(arr);
                    }}
                    className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono-num"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setConvertEnq(null)} className="px-3.5 py-2 border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700">
              Create Quotation
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Draft Enquiry"
        message={`Delete enquiry ${deleteTarget?.enquiry_number}? Only open enquiries with no linked quotations or bookings can be removed.`}
        confirmLabel="Delete Enquiry"
        onConfirm={async () => {
          try {
            await api.delete(`/enquiries/${deleteTarget.enquiry_id}`);
            showToast('Draft enquiry deleted');
            await loadEnquiries(page);
          } catch (err) {
            showToast(err.message, 'error');
          }
        }}
      />
    </div>
  );
}
