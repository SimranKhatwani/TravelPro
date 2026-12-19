/**
 * @fileoverview Travel Bookings page in the Travel Operations module.
 * Manages direct booking creation, booked services & passengers, status transitions,
 * and the multi-step Demo Payment workflow (initiate pending payment, edit/save details,
 * review, simulate success/failure, auto-post invoice & journal, and print/download PDF receipts).
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Eye, Pencil, CreditCard, FileDown, Printer, Trash2, CheckCircle2, ArrowLeft } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { TRAVEL_SERVICE_TYPES, formatDate, formatINR, toISODate } from '../../utils/formatters.js';

const DEMO_PAYMENT_METHODS = ['UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Cash', 'Bank Transfer'];

const EMPTY_PAY_FORM = {
  payment_id: '',
  status: 'PENDING',
  amount: 0,
  payment_method: 'UPI',
  payer_name: '',
  upi_id: '',
  card_network: 'Visa',
  card_last4: '',
  bank_name: '',
  reference_number: '',
  notes: '',
  simulate_failure: false,
  failure_reason: '',
};

/** Maps an existing payment record (or null for new) into the Demo Payment modal state. */
function buildPayFormFromPayment(pm, booking) {
  const details = pm?.payment_details || {};
  return {
    ...EMPTY_PAY_FORM,
    payment_id: pm?.payment_id || '',
    status: pm?.status || 'PENDING',
    amount: pm?.amount ?? booking?.balance_amount ?? 0,
    payment_method: pm?.payment_method || 'UPI',
    payer_name: details.payer_name || booking?.party_id?.party_name || '',
    upi_id: details.upi_id || '',
    card_network: details.card_network || 'Visa',
    card_last4: details.card_last4 || '',
    bank_name: details.bank_name || '',
    reference_number: details.reference_number || '',
    notes: details.notes || '',
  };
}

/**
 * Travel Bookings management view with direct booking creation, detail drawer
 * (services, passengers, payment history with receipt PDFs), and Demo Payment modal.
 */
export default function Bookings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasPermission, branches, activeBranchId, scopeQuery, showToast } = useERP();

  const canCreate = hasPermission('travel_operations.create');
  const canEdit = hasPermission('travel_operations.edit');
  const canApprove = hasPermission('travel_operations.approve');
  const canPay = hasPermission('financial_management.create');

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    party_id: '',
    branch_id: '',
    assigned_employee_id: '',
    destination: '',
    travel_start_date: '',
    travel_end_date: '',
    notes: '',
    services: [{ service_type: 'Flight', description: '', supplier_party_id: '', quantity: 1, cost_price: 0, selling_price: 0, discount: 0, tax_rate: 5 }],
    passengers: [{ passenger_name: '', passenger_type: 'adult', passport_number: '' }],
  });

  const [viewBooking, setViewBooking] = useState(null);
  const [bookingPayments, setBookingPayments] = useState([]);
  const [newPax, setNewPax] = useState({ passenger_name: '', passenger_type: 'adult', passport_number: '' });
  const [newSvc, setNewSvc] = useState({ service_type: 'Hotel', description: '', quantity: 1, cost_price: 0, selling_price: 0, tax_rate: 12 });

  // Demo payment workflow modal
  const [demoPayBooking, setDemoPayBooking] = useState(null);
  const [payModalPayments, setPayModalPayments] = useState([]);
  const [payStep, setPayStep] = useState('form'); // 'form' | 'review'
  const [activePendingPayment, setActivePendingPayment] = useState(null);
  const [payForm, setPayForm] = useState(EMPTY_PAY_FORM);
  const [processingPay, setProcessingPay] = useState(false);

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

  /** Fetches paginated bookings, customer/supplier parties, and staff employees. */
  const loadData = async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const [bRes, pRes, eRes] = await Promise.all([
        api.get('/bookings', scopeQuery({ page: targetPage, limit: 10 })),
        api.get('/parties', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/staff/employees', { limit: 100, include_staff: 'true' }).catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(bRes?.data) ? bRes.data : []);
      setPagination(bRes?.pagination || null);
      const allParties = pRes?.data || [];
      setCustomers(allParties.filter((p) => ['customer', 'corporate', 'agent'].includes(p.party_type)));
      setSuppliers(allParties.filter((p) => ['vendor', 'supplier', 'agent'].includes(p.party_type)));
      setEmployees(Array.isArray(eRes?.data) ? eRes.data : []);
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

  /** Opens the direct booking creation modal with default 7-to-12 day travel window. */
  const openCreateModal = () => {
    setForm({
      party_id: customers[0]?.party_id || '',
      branch_id: defaultBranchId,
      assigned_employee_id: employees[0]?.employee_id || '',
      destination: '',
      travel_start_date: toISODate(new Date(Date.now() + 7 * 86400000)),
      travel_end_date: toISODate(new Date(Date.now() + 12 * 86400000)),
      notes: '',
      services: [{ service_type: 'Flight', description: '', supplier_party_id: '', quantity: 1, cost_price: 0, selling_price: 0, discount: 0, tax_rate: 5 }],
      passengers: [{ passenger_name: '', passenger_type: 'adult', passport_number: '' }],
    });
    setFormOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('new') === '1' && canCreate) {
      openCreateModal();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams]);

  /** Loads full booking record (services, passengers) and associated payments in parallel. */
  const openDetails = async (bookingId) => {
    try {
      const [bRes, payRes] = await Promise.all([
        api.get(`/bookings/${bookingId}`),
        api.get(`/bookings/${bookingId}/payments`).catch(() => ({ data: { payments: [] } })),
      ]);
      setViewBooking(bRes.data);
      setBookingPayments(payRes?.data?.payments || []);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Creates a new confirmed direct booking with itemized services and non-empty passengers. */
  const handleCreateBooking = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/bookings', {
        party_id: form.party_id,
        branch_id: form.branch_id || null,
        assigned_employee_id: form.assigned_employee_id || null,
        destination: form.destination,
        travel_start_date: form.travel_start_date || null,
        travel_end_date: form.travel_end_date || null,
        notes: form.notes,
        services: form.services.map((s) => ({
          ...s,
          supplier_party_id: s.supplier_party_id || null,
          quantity: Number(s.quantity || 1),
          cost_price: Number(s.cost_price || 0),
          selling_price: Number(s.selling_price || 0),
          discount: Number(s.discount || 0),
          tax_rate: Number(s.tax_rate || 0),
        })),
        passengers: form.passengers.filter((p) => p.passenger_name?.trim()),
      });
      showToast('Travel booking confirmed');
      setFormOpen(false);
      await loadData(page);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  /** Transitions booking status (e.g. `completed` or `cancelled`) and refreshes details. */
  const handleStatusChange = async (bookingId, status) => {
    try {
      await api.patch(`/bookings/${bookingId}/status`, { status });
      showToast(`Booking status changed to ${status}`);
      await loadData(page);
      if (viewBooking?.booking_id === bookingId) await openDetails(bookingId);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Appends an additional travel service line item to an active booking. */
  const handleAddService = async (e) => {
    e.preventDefault();
    if (!viewBooking) return;
    try {
      await api.post(`/bookings/${viewBooking.booking_id}/services`, {
        ...newSvc,
        quantity: Number(newSvc.quantity || 1),
        cost_price: Number(newSvc.cost_price || 0),
        selling_price: Number(newSvc.selling_price || 0),
        tax_rate: Number(newSvc.tax_rate || 0),
      });
      setNewSvc({ service_type: 'Hotel', description: '', quantity: 1, cost_price: 0, selling_price: 0, tax_rate: 12 });
      await openDetails(viewBooking.booking_id);
      await loadData(page);
      showToast('Booking service added');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Adds a passenger record to the viewed booking. */
  const handleAddPassenger = async (e) => {
    e.preventDefault();
    if (!viewBooking) return;
    try {
      await api.post(`/bookings/${viewBooking.booking_id}/passengers`, newPax);
      setNewPax({ passenger_name: '', passenger_type: 'adult', passport_number: '' });
      await openDetails(viewBooking.booking_id);
      showToast('Passenger added');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Removes a passenger record from the viewed booking. */
  const handleDeletePassenger = async (paxId) => {
    if (!viewBooking) return;
    try {
      await api.delete(`/bookings/${viewBooking.booking_id}/passengers/${paxId}`);
      await openDetails(viewBooking.booking_id);
      showToast('Passenger removed');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Opens the Demo Payment modal for a booking, optionally preloading a pending/finalized payment. */
  const openPayModal = async (booking, selectedPayment = null, initialStep = 'form') => {
    setDemoPayBooking(booking);
    setActivePendingPayment(selectedPayment?.status === 'PENDING' ? selectedPayment : null);
    setPayStep(initialStep);
    setPayForm(buildPayFormFromPayment(selectedPayment, booking));
    try {
      const payRes = await api.get(`/bookings/${booking.booking_id}/payments`);
      setPayModalPayments(payRes?.data?.payments || []);
    } catch {
      setPayModalPayments([]);
    }
  };

  /** Builds sanitized mode-specific payment metadata (UPI, masked card last4, bank, UTR). */
  const buildSafeDetailsPayload = () => ({
    payer_name: payForm.payer_name,
    upi_id: payForm.payment_method === 'UPI' ? payForm.upi_id : '',
    card_network: ['Credit Card', 'Debit Card'].includes(payForm.payment_method)
      ? payForm.card_network
      : '',
    card_last4: ['Credit Card', 'Debit Card'].includes(payForm.payment_method)
      ? payForm.card_last4
      : '',
    bank_name: ['Net Banking', 'Bank Transfer'].includes(payForm.payment_method)
      ? payForm.bank_name
      : '',
    reference_number: payForm.reference_number,
    notes: payForm.notes,
  });

  /**
   * Validates card last-4 digits, then either initiates a new idempotent PENDING payment
   * (`POST /payments/initiate`) or updates an existing payment (`PUT /payments/:id`),
   * optionally advancing to the `'review'` confirmation step.
   */
  const handleSaveOrAdvancePayment = async (goToReview = false) => {
    if (!demoPayBooking) return;
    if (['Credit Card', 'Debit Card'].includes(payForm.payment_method) && payForm.card_last4) {
      if (!/^\d{4}$/.test(payForm.card_last4.trim())) {
        showToast('Card Last 4 Digits must be exactly 4 digits', 'error');
        return;
      }
    }

    setProcessingPay(true);
    try {
      const paymentDetails = buildSafeDetailsPayload();
      let savedPayment = null;

      if (payForm.payment_id) {
        const res = await api.put(`/payments/${payForm.payment_id}`, {
          ...(payForm.status === 'PENDING'
            ? {
              amount: Number(payForm.amount),
              payment_method: payForm.payment_method,
            }
            : {}),
          payment_details: paymentDetails,
        });
        savedPayment = res.data.payment;
        showToast(
          payForm.status === 'PENDING'
            ? `Updated pending payment (${savedPayment.payment_reference})`
            : `Updated payment reference details (${savedPayment.payment_reference})`
        );
      } else {
        const idempotencyKey = `web-${demoPayBooking.booking_id}-${Date.now()}`;
        const initRes = await api.post('/payments/initiate', {
          booking_id: demoPayBooking.booking_id,
          amount: Number(payForm.amount),
          payment_method: payForm.payment_method,
          payment_details: paymentDetails,
          idempotency_key: idempotencyKey,
        });
        savedPayment = initRes.data.payment;
        if (!goToReview) {
          showToast(`Saved as Pending (${savedPayment.payment_reference}). Review or edit anytime before processing.`);
        }
      }

      if (savedPayment) {
        setPayForm((prev) => ({ ...prev, payment_id: savedPayment.payment_id, status: savedPayment.status }));
        if (savedPayment.status === 'PENDING') {
          setActivePendingPayment(savedPayment);
        }
      }

      const listRes = await api.get(`/bookings/${demoPayBooking.booking_id}/payments`).catch(() => null);
      if (listRes?.data?.payments) {
        setPayModalPayments(listRes.data.payments);
      }
      if (viewBooking?.booking_id === demoPayBooking.booking_id) {
        await openDetails(demoPayBooking.booking_id);
      }

      if (goToReview && savedPayment?.status === 'PENDING') {
        setPayStep('review');
      } else if (payForm.payment_id && payForm.status !== 'PENDING') {
        setDemoPayBooking(null);
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setProcessingPay(false);
    }
  };

  /**
   * Finalizes a pending payment via `/payments/:id/process-demo` (supporting simulated failure
   * verification where FAILED creates no accounting entries, or SUCCESS which posts receipt & journal).
   */
  const handleConfirmProcessPayment = async (e) => {
    e.preventDefault();
    if (!demoPayBooking || !payForm.payment_id) return;
    setProcessingPay(true);
    try {
      const procRes = await api.post(`/payments/${payForm.payment_id}/process-demo`, {
        simulate_failure: payForm.simulate_failure,
        failure_reason: payForm.failure_reason || undefined,
      });

      const outcome = procRes.data;
      if (outcome.payment?.status === 'SUCCESS') {
        showToast(
          `Payment succeeded (${outcome.payment.receipt_number}); invoice & balanced journal posted.`
        );
      } else {
        showToast(
          `Payment failed: ${outcome.payment?.failure_reason || 'Declined'}`,
          'error'
        );
      }
      setDemoPayBooking(null);
      setActivePendingPayment(null);
      setPayStep('form');
      await loadData(page);
      if (viewBooking?.booking_id === demoPayBooking.booking_id) {
        await openDetails(demoPayBooking.booking_id);
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setProcessingPay(false);
    }
  };

  const columns = [
    {
      key: 'booking_number',
      header: 'Booking #',
      sortable: true,
      render: (r) => <span className="font-mono-num font-semibold text-slate-900">{r.booking_number}</span>,
    },
    {
      key: 'booking_date',
      header: 'Booking / Travel',
      render: (r) => (
        <div className="font-mono-num text-[11px]">
          <div>{formatDate(r.booking_date)}</div>
          <div className="text-slate-500">{r.destination || '-'}</div>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => r.party_id?.party_name || '-',
    },
    {
      key: 'total_amount',
      header: 'Total',
      align: 'right',
      sortable: true,
      render: (r) => <span className="font-semibold">{formatINR(r.total_amount)}</span>,
    },
    {
      key: 'amount_paid',
      header: 'Paid',
      align: 'right',
      render: (r) => <span className="text-emerald-700">{formatINR(r.amount_paid)}</span>,
    },
    {
      key: 'balance_amount',
      header: 'Balance',
      align: 'right',
      render: (r) => (
        <span className={r.balance_amount > 0 ? 'font-semibold text-amber-700' : 'text-slate-500'}>
          {formatINR(r.balance_amount)}
        </span>
      ),
    },
    {
      key: 'booking_status',
      header: 'Status',
      render: (r) => <StatusLabel status={r.booking_status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openDetails(r.booking_id)}
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
            title="View Booking, Services, Passengers & Payments"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canPay && r.booking_status !== 'cancelled' && r.balance_amount > 0 && (
            <button
              type="button"
              onClick={() => openPayModal(r)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-teal-50 text-teal-700 border border-teal-200 rounded hover:bg-teal-100 cursor-pointer"
              title="Open Payment Mode, Details & Edit Options"
            >
              <CreditCard className="w-3 h-3" /> Pay
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Travel Bookings"
        subtitle="Manage bookings, confirmed services, passengers, documents, and payments"
        actions={
          canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> New Booking
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={() => loadData(page)} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="booking_id"
        loading={loading}
        searchPlaceholder="Search booking #, destination..."
        searchKeys={['booking_number', 'destination']}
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

      {/* Create Booking Modal */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Create Direct Booking" size="xl">
        <form onSubmit={handleCreateBooking} className="space-y-4 text-xs">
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
                {customers.map((c) => <option key={c.party_id} value={c.party_id}>{c.party_name}</option>)}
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
              <label className="block font-medium text-slate-700 mb-1">Destination *</label>
              <input
                required
                value={form.destination}
                onChange={(e) => setForm({ ...form, destination: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Travel Start Date</label>
              <input type="date" value={form.travel_start_date} onChange={(e) => setForm({ ...form, travel_start_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Travel End Date</label>
              <input type="date" value={form.travel_end_date} onChange={(e) => setForm({ ...form, travel_end_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Assigned Staff</label>
              <select value={form.assigned_employee_id} onChange={(e) => setForm({ ...form, assigned_employee_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">Unassigned</option>
                {employees.map((e) => (
                  <option key={e.employee_id} value={e.employee_id}>
                    {e.employee_name}
                    {e.role_name ? ` (${e.role_name})` : e.designation ? ` (${e.designation})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-800">Confirmed Services</span>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    services: [...p.services, { service_type: 'Hotel', description: '', supplier_party_id: '', quantity: 1, cost_price: 0, selling_price: 0, discount: 0, tax_rate: 12 }],
                  }))
                }
                className="text-teal-700 hover:underline font-medium"
              >
                + Add Service
              </button>
            </div>
            {form.services.map((svc, idx) => (
              <div key={idx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end bg-slate-50 p-2 rounded border border-slate-200">
                <div className="col-span-2 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Type</label>
                  <select value={svc.service_type} onChange={(e) => { const s = [...form.services]; s[idx].service_type = e.target.value; setForm({ ...form, services: s }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white">
                    {TRAVEL_SERVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <label className="text-[10px] text-slate-500">Description (Optional)</label>
                  <input placeholder="Optional details" value={svc.description} onChange={(e) => { const s = [...form.services]; s[idx].description = e.target.value; setForm({ ...form, services: s }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white" />
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Supplier</label>
                  <select value={svc.supplier_party_id} onChange={(e) => { const s = [...form.services]; s[idx].supplier_party_id = e.target.value; setForm({ ...form, services: s }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white">
                    <option value="">None</option>
                    {suppliers.map((sp) => <option key={sp.party_id} value={sp.party_id}>{sp.party_name}</option>)}
                  </select>
                </div>
                <div className="col-span-1 sm:col-span-1">
                  <label className="text-[10px] text-slate-500">Qty</label>
                  <input type="number" min={1} value={svc.quantity} onChange={(e) => { const s = [...form.services]; s[idx].quantity = e.target.value; setForm({ ...form, services: s }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                </div>
                <div className="col-span-1 sm:col-span-1">
                  <label className="text-[10px] text-slate-500">Cost</label>
                  <input type="number" min={0} value={svc.cost_price} onChange={(e) => { const s = [...form.services]; s[idx].cost_price = e.target.value; setForm({ ...form, services: s }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="text-[10px] text-slate-500">Selling *</label>
                  <input type="number" required min={1} value={svc.selling_price} onChange={(e) => { const s = [...form.services]; s[idx].selling_price = e.target.value; setForm({ ...form, services: s }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                </div>
                <div className="col-span-1 sm:col-span-1">
                  <label className="text-[10px] text-slate-500">GST%</label>
                  <input type="number" min={0} value={svc.tax_rate} onChange={(e) => { const s = [...form.services]; s[idx].tax_rate = e.target.value; setForm({ ...form, services: s }); }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-mono-num" />
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-800">Passengers</span>
              <button type="button" onClick={() => setForm((p) => ({ ...p, passengers: [...p.passengers, { passenger_name: '', passenger_type: 'adult', passport_number: '' }] }))} className="text-teal-700 hover:underline font-medium">
                + Add Passenger
              </button>
            </div>
            {form.passengers.map((p, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input placeholder="Passenger Full Name" value={p.passenger_name} onChange={(e) => { const arr = [...form.passengers]; arr[idx].passenger_name = e.target.value; setForm({ ...form, passengers: arr }); }} className="px-2.5 py-1.5 border border-slate-300 rounded" />
                <select value={p.passenger_type} onChange={(e) => { const arr = [...form.passengers]; arr[idx].passenger_type = e.target.value; setForm({ ...form, passengers: arr }); }} className="px-2.5 py-1.5 border border-slate-300 rounded">
                  <option value="adult">Adult</option>
                  <option value="child">Child</option>
                  <option value="infant">Infant</option>
                </select>
                <input placeholder="Passport Number (optional)" value={p.passport_number} onChange={(e) => { const arr = [...form.passengers]; arr[idx].passport_number = e.target.value.toUpperCase(); setForm({ ...form, passengers: arr }); }} className="px-2.5 py-1.5 border border-slate-300 rounded font-mono-num" />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700 disabled:opacity-60">
              {saving ? 'Confirming...' : 'Confirm Booking'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Booking Detail Modal */}
      <Modal
        open={Boolean(viewBooking)}
        onClose={() => setViewBooking(null)}
        title={`Booking ${viewBooking?.booking_number || ''}`}
        subtitle={`${viewBooking?.party_id?.party_name || '-'} · ${viewBooking?.destination || ''}`}
        size="xl"
      >
        {viewBooking && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded border border-slate-200">
              <div className="flex items-center gap-3">
                <StatusLabel status={viewBooking.booking_status} />
                <span>Total: <strong className="font-mono-num">{formatINR(viewBooking.total_amount)}</strong></span>
                <span className="text-emerald-700">Paid: <strong className="font-mono-num">{formatINR(viewBooking.amount_paid)}</strong></span>
                <span className="text-amber-700">Balance: <strong className="font-mono-num">{formatINR(viewBooking.balance_amount)}</strong></span>
              </div>
              {canApprove && viewBooking.booking_status !== 'cancelled' && (
                <div className="flex gap-1.5">
                  {viewBooking.booking_status !== 'completed' && (
                    <button type="button" onClick={() => handleStatusChange(viewBooking.booking_id, 'completed')} className="px-2.5 py-1 bg-emerald-600 text-white rounded">
                      Mark Completed
                    </button>
                  )}
                  <button type="button" onClick={() => handleStatusChange(viewBooking.booking_id, 'cancelled')} className="px-2.5 py-1 bg-red-600 text-white rounded">
                    Cancel Booking
                  </button>
                </div>
              )}
            </div>

            {/* Services */}
            <div>
              <h4 className="font-semibold text-slate-800 mb-2">Booked Services ({viewBooking.services?.length || 0})</h4>
              <div className="border border-slate-200 rounded divide-y divide-slate-100">
                {(viewBooking.services || []).map((svc) => (
                  <div key={svc.booking_service_id} className="p-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-semibold">{svc.service_type}</span>{svc.description ? ` — ${svc.description}` : ''}
                      <div className="text-[11px] text-slate-500 font-mono-num">Qty {svc.quantity} · Selling {formatINR(svc.selling_price)} · Total {formatINR(svc.total_amount)}</div>
                    </div>
                    <StatusLabel status={svc.service_status} />
                  </div>
                ))}
              </div>
              {canEdit && viewBooking.booking_status !== 'cancelled' && (
                <form onSubmit={handleAddService} className="mt-2 grid grid-cols-1 sm:grid-cols-6 gap-2">
                  <select value={newSvc.service_type} onChange={(e) => setNewSvc({ ...newSvc, service_type: e.target.value })} className="px-2 py-1.5 border border-slate-300 rounded">
                    {TRAVEL_SERVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <input placeholder="Service description (optional)" value={newSvc.description} onChange={(e) => setNewSvc({ ...newSvc, description: e.target.value })} className="sm:col-span-2 px-2 py-1.5 border border-slate-300 rounded" />
                  <input type="number" required min={1} placeholder="Selling Price" value={newSvc.selling_price} onChange={(e) => setNewSvc({ ...newSvc, selling_price: e.target.value })} className="px-2 py-1.5 border border-slate-300 rounded font-mono-num" />
                  <input type="number" min={0} placeholder="GST %" value={newSvc.tax_rate} onChange={(e) => setNewSvc({ ...newSvc, tax_rate: e.target.value })} className="px-2 py-1.5 border border-slate-300 rounded font-mono-num" />
                  <button type="submit" className="px-3 py-1.5 bg-teal-600 text-white rounded font-medium">+ Add Service</button>
                </form>
              )}
            </div>

            {/* Passengers */}
            <div>
              <h4 className="font-semibold text-slate-800 mb-2">Passengers ({viewBooking.passengers?.length || 0})</h4>
              <div className="border border-slate-200 rounded divide-y divide-slate-100">
                {(viewBooking.passengers || []).map((p) => (
                  <div key={p.passenger_id} className="p-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-semibold">{p.passenger_name}</span>{' '}
                      <span className="text-slate-500 capitalize">({p.passenger_type})</span>
                      {p.passport_number && <span className="ml-2 font-mono-num text-slate-600">Passport: {p.passport_number}</span>}
                    </div>
                    {canEdit && (
                      <button type="button" onClick={() => handleDeletePassenger(p.passenger_id)} className="p-1 text-red-600 hover:bg-red-50 rounded">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {canEdit && (
                <form onSubmit={handleAddPassenger} className="mt-2 grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input required placeholder="Passenger Name *" value={newPax.passenger_name} onChange={(e) => setNewPax({ ...newPax, passenger_name: e.target.value })} className="px-2 py-1.5 border border-slate-300 rounded" />
                  <select value={newPax.passenger_type} onChange={(e) => setNewPax({ ...newPax, passenger_type: e.target.value })} className="px-2 py-1.5 border border-slate-300 rounded">
                    <option value="adult">Adult</option>
                    <option value="child">Child</option>
                    <option value="infant">Infant</option>
                  </select>
                  <input placeholder="Passport Number" value={newPax.passport_number} onChange={(e) => setNewPax({ ...newPax, passport_number: e.target.value.toUpperCase() })} className="px-2 py-1.5 border border-slate-300 rounded font-mono-num" />
                  <button type="submit" className="px-3 py-1.5 bg-slate-900 text-white rounded font-medium">+ Add Passenger</button>
                </form>
              )}
            </div>

            {/* Payments History & Receipt PDFs */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-semibold text-slate-800">Payment History ({bookingPayments.length})</h4>
                {canPay && viewBooking.booking_status !== 'cancelled' && viewBooking.balance_amount > 0 && (
                  <button
                    type="button"
                    onClick={() => openPayModal(viewBooking)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-teal-50 text-teal-700 border border-teal-200 rounded hover:bg-teal-100 cursor-pointer"
                  >
                    <CreditCard className="w-3 h-3" /> Collect / Edit Payment
                  </button>
                )}
              </div>
              <div className="border border-slate-200 rounded divide-y divide-slate-100">
                {bookingPayments.length === 0 ? (
                  <div className="p-4 text-center text-slate-500">No payments attempted on this booking yet.</div>
                ) : (
                  bookingPayments.map((pm) => (
                    <div key={pm.payment_id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div>
                          <span className="font-mono-num font-semibold">{pm.payment_reference}</span>
                          {pm.receipt_number && <span className="ml-2 font-mono-num text-teal-700">({pm.receipt_number})</span>}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          <strong>{pm.payment_method}</strong>
                          {pm.payment_method_hint && pm.payment_method_hint !== pm.payment_method
                            ? ` · ${pm.payment_method_hint}`
                            : ''}
                          {' · '}
                          {formatDate(pm.paid_at || pm.createdAt)}
                        </div>
                        {(pm.payment_details?.payer_name || pm.payment_details?.notes) && (
                          <div className="text-[11px] text-slate-500 break-words">
                            {pm.payment_details?.payer_name ? `Payer: ${pm.payment_details.payer_name}` : ''}
                            {pm.payment_details?.payer_name && pm.payment_details?.notes ? ' · ' : ''}
                            {pm.payment_details?.notes || ''}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num font-semibold">{formatINR(pm.amount)}</span>
                        <StatusLabel status={pm.status} />
                        {canPay && (
                          <button
                            type="button"
                            onClick={() => openPayModal(viewBooking, pm, 'form')}
                            className="p-1.5 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                            title={pm.status === 'PENDING' ? 'Edit Pending Payment Mode & Details' : 'Edit Payment Reference Details'}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canPay && pm.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => openPayModal(viewBooking, pm, 'review')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-teal-600 text-white rounded hover:bg-teal-700 cursor-pointer"
                            title="Review & Complete Pending Payment"
                          >
                            Process
                          </button>
                        )}
                        {['SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(pm.status) && (
                          <>
                            <button
                              type="button"
                              onClick={() => api.download(`/payments/${pm.payment_id}/receipt-pdf`, `${pm.receipt_number || pm.payment_reference}.pdf`)}
                              className="p-1.5 text-teal-700 hover:bg-teal-50 rounded cursor-pointer"
                              title="Download Receipt PDF"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => api.printPdf(`/payments/${pm.payment_id}/receipt-pdf`).catch((err) => showToast(err.message, 'error'))}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                              title="Print Receipt"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Demo Payment Mode, Details, Edit & Review Modal */}
      <Modal
        open={Boolean(demoPayBooking)}
        onClose={() => {
          setDemoPayBooking(null);
          setActivePendingPayment(null);
          setPayStep('form');
        }}
        title={
          payForm.payment_id
            ? `Payment ${activePendingPayment?.payment_reference || ''} — ${demoPayBooking?.booking_number || ''}`
            : `Collect Payment — ${demoPayBooking?.booking_number || ''}`
        }
        subtitle="Select payment mode, enter or edit payment details, save as pending, and review before confirming"
        size="lg"
      >
        {demoPayBooking && (() => {
          const pendingList = payModalPayments.filter((p) => p.status === 'PENDING');
          const isEditingFinalized = Boolean(payForm.payment_id && payForm.status !== 'PENDING');

          return (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded border border-slate-200">
                <div>
                  <div className="text-slate-500">Customer</div>
                  <div className="font-semibold text-slate-900">{demoPayBooking.party_id?.party_name || '-'}</div>
                </div>
                <div>
                  <div className="text-slate-500">Total / Paid</div>
                  <div className="font-mono-num text-slate-800">
                    {formatINR(demoPayBooking.total_amount)} / <span className="text-emerald-700">{formatINR(demoPayBooking.amount_paid)}</span>
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Outstanding Balance</div>
                  <div className="font-mono-num font-bold text-amber-700">{formatINR(demoPayBooking.balance_amount)}</div>
                </div>
              </div>

              {/* Existing Pending Payments selector (edit or resume before completing) */}
              {pendingList.length > 0 && !payForm.payment_id && payStep === 'form' && (
                <div className="border border-amber-200 bg-amber-50/70 rounded p-3 space-y-2">
                  <div className="font-semibold text-amber-900">
                    Pending Payments Ready for Edit or Confirmation ({pendingList.length})
                  </div>
                  <div className="space-y-1.5">
                    {pendingList.map((pm) => (
                      <div key={pm.payment_id} className="bg-white border border-amber-200 rounded p-2 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono-num font-semibold text-slate-900">{pm.payment_reference}</span>
                          <span className="ml-2 font-mono-num font-semibold text-teal-700">{formatINR(pm.amount)}</span>
                          <div className="text-[11px] text-slate-600">
                            {pm.payment_method}{' '}
                            {pm.payment_method_hint && pm.payment_method_hint !== pm.payment_method
                              ? `· ${pm.payment_method_hint}`
                              : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setActivePendingPayment(pm);
                              setPayForm(buildPayFormFromPayment(pm, demoPayBooking));
                              setPayStep('form');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActivePendingPayment(pm);
                              setPayForm(buildPayFormFromPayment(pm, demoPayBooking));
                              setPayStep('review');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-teal-600 text-white rounded hover:bg-teal-700 cursor-pointer"
                          >
                            Review &amp; Confirm
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {payStep === 'form' ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveOrAdvancePayment(!isEditingFinalized);
                  }}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-medium text-slate-700">
                          Amount to Pay (₹) *
                        </label>
                        {!isEditingFinalized && (
                          <div className="flex items-center gap-1">
                            {[
                              ['Full', 1],
                              ['50%', 0.5],
                              ['25%', 0.25],
                            ].map(([lbl, ratio]) => (
                              <button
                                key={lbl}
                                type="button"
                                onClick={() =>
                                  setPayForm((p) => ({
                                    ...p,
                                    amount: Math.max(1, Math.round(Number(demoPayBooking.balance_amount) * ratio * 100) / 100),
                                  }))
                                }
                                className="px-1.5 py-0.5 text-[10px] border border-slate-200 rounded bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <input
                        type="number"
                        required
                        disabled={isEditingFinalized}
                        min={1}
                        max={demoPayBooking.balance_amount}
                        step="0.01"
                        value={payForm.amount}
                        onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Payer Name</label>
                      <input
                        value={payForm.payer_name}
                        onChange={(e) => setPayForm({ ...payForm, payer_name: e.target.value })}
                        placeholder="Customer / Payer name"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>

                  {/* Payment Mode Selection */}
                  <div>
                    <label className="block font-medium text-slate-700 mb-1.5">
                      Payment Mode * {isEditingFinalized && <span className="text-slate-400 font-normal">(Locked after confirmation)</span>}
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {DEMO_PAYMENT_METHODS.map((mode) => {
                        const selected = payForm.payment_method === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            disabled={isEditingFinalized}
                            onClick={() => setPayForm({ ...payForm, payment_method: mode })}
                            className={`px-3 py-2 rounded-md border text-left font-medium transition-colors ${selected
                                ? 'bg-teal-50 border-teal-500 text-teal-800'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                              } ${isEditingFinalized ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                          >
                            {mode}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mode-Specific Safe Demo Payment Details */}
                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">{payForm.payment_method} Details</span>

                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {payForm.payment_method === 'UPI' && (
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">UPI ID / Handle</label>
                          <input
                            value={payForm.upi_id}
                            onChange={(e) => setPayForm({ ...payForm, upi_id: e.target.value })}
                            placeholder="e.g. rahul@okicici"
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                          />
                        </div>
                      )}

                      {['Credit Card', 'Debit Card'].includes(payForm.payment_method) && (
                        <>
                          <div>
                            <label className="block font-medium text-slate-700 mb-1">Card Network</label>
                            <select
                              value={payForm.card_network}
                              onChange={(e) => setPayForm({ ...payForm, card_network: e.target.value })}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                            >
                              {['Visa', 'Mastercard', 'RuPay', 'Amex'].map((n) => (
                                <option key={n} value={n}>{n}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block font-medium text-slate-700 mb-1">Last 4 Digits</label>
                            <input
                              maxLength={4}
                              inputMode="numeric"
                              value={payForm.card_last4}
                              onChange={(e) =>
                                setPayForm({ ...payForm, card_last4: e.target.value.replace(/\D/g, '').slice(0, 4) })
                              }
                              placeholder="e.g. 4242"
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white font-mono-num"
                            />
                          </div>
                        </>
                      )}

                      {['Net Banking', 'Bank Transfer'].includes(payForm.payment_method) && (
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Bank Name</label>
                          <input
                            value={payForm.bank_name}
                            onChange={(e) => setPayForm({ ...payForm, bank_name: e.target.value })}
                            placeholder="e.g. ICICI Bank / HDFC Bank"
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          {payForm.payment_method === 'Cash' ? 'Counter / Voucher Ref' : 'Transaction / UTR Reference'}
                        </label>
                        <input
                          value={payForm.reference_number}
                          onChange={(e) => setPayForm({ ...payForm, reference_number: e.target.value })}
                          placeholder={payForm.payment_method === 'Cash' ? 'e.g. Jaipur Desk Cash #12' : 'e.g. UTR98200123'}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-medium text-slate-700 mb-1">Payment Notes / Remarks</label>
                        <input
                          value={payForm.notes}
                          onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                          placeholder="Optional remarks or instalment note"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <div>
                      {payForm.payment_id && (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePendingPayment(null);
                            setPayForm(buildPayFormFromPayment(null, demoPayBooking));
                          }}
                          className="px-3 py-2 text-xs text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md cursor-pointer"
                        >
                          + Start New Payment
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDemoPayBooking(null)}
                        className="px-3.5 py-2 border border-slate-300 rounded-md cursor-pointer"
                      >
                        Cancel
                      </button>
                      {!isEditingFinalized && (
                        <button
                          type="button"
                          disabled={processingPay}
                          onClick={() => handleSaveOrAdvancePayment(false)}
                          className="px-3.5 py-2 border border-teal-300 bg-teal-50 text-teal-800 font-medium rounded-md hover:bg-teal-100 disabled:opacity-60 cursor-pointer"
                        >
                          {payForm.payment_id ? 'Update Pending' : 'Save as Pending'}
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={processingPay}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700 disabled:opacity-60 cursor-pointer"
                      >
                        {processingPay
                          ? 'Saving...'
                          : isEditingFinalized
                            ? 'Save Payment Details'
                            : 'Review Payment →'}
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleConfirmProcessPayment} className="space-y-4">
                  <div className="border border-slate-200 rounded-md p-3.5 bg-white space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div>
                        <div className="text-[11px] text-slate-500">Review Pending Payment Before Confirming</div>
                        <div className="font-mono-num font-bold text-slate-900 text-sm">
                          {activePendingPayment?.payment_reference || 'Pending Payment'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPayStep('form')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Edit Mode / Details
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <div className="text-slate-500">Amount</div>
                        <div className="font-mono-num font-bold text-teal-700 text-sm">{formatINR(payForm.amount)}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Payment Mode</div>
                        <div className="font-semibold text-slate-900">{payForm.payment_method}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Payer Name</div>
                        <div className="font-medium text-slate-900">{payForm.payer_name || '-'}</div>
                      </div>
                      {payForm.upi_id && (
                        <div>
                          <div className="text-slate-500">UPI ID</div>
                          <div className="font-mono-num text-slate-800">{payForm.upi_id}</div>
                        </div>
                      )}
                      {payForm.card_last4 && (
                        <div>
                          <div className="text-slate-500">Card Ref</div>
                          <div className="font-mono-num text-slate-800">{payForm.card_network} •••• {payForm.card_last4}</div>
                        </div>
                      )}
                      {payForm.bank_name && (
                        <div>
                          <div className="text-slate-500">Bank</div>
                          <div className="text-slate-800">{payForm.bank_name}</div>
                        </div>
                      )}
                      {payForm.reference_number && (
                        <div>
                          <div className="text-slate-500">Reference / UTR</div>
                          <div className="font-mono-num text-slate-800">{payForm.reference_number}</div>
                        </div>
                      )}
                      {payForm.notes && (
                        <div className="col-span-2 sm:col-span-3">
                          <div className="text-slate-500">Notes</div>
                          <div className="text-slate-800">{payForm.notes}</div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={payForm.simulate_failure}
                        onChange={(e) => setPayForm({ ...payForm, simulate_failure: e.target.checked })}
                      />
                      Simulate Payment Failure (verifies FAILED status creates no accounting entries)
                    </label>
                    {payForm.simulate_failure && (
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Simulated Failure Reason</label>
                        <input
                          value={payForm.failure_reason}
                          onChange={(e) => setPayForm({ ...payForm, failure_reason: e.target.value })}
                          placeholder="Simulated insufficient balance"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setPayStep('form')}
                      className="inline-flex items-center gap-1 px-3.5 py-2 border border-slate-300 rounded-md cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Back to Edit
                    </button>
                    <button
                      type="submit"
                      disabled={processingPay}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700 disabled:opacity-60 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {processingPay ? 'Processing...' : 'Confirm & Complete Payment'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
