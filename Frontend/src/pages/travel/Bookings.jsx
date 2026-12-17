import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Eye, CreditCard, FileDown, Trash2, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { PAYMENT_MODES, TRAVEL_SERVICE_TYPES, formatDate, formatINR, toISODate } from '../../utils/formatters.js';

const DEMO_PAYMENT_METHODS = ['UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Cash', 'Bank Transfer'];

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
  const [payForm, setPayForm] = useState({
    amount: 0,
    payment_method: 'UPI',
    simulate_failure: false,
    failure_reason: '',
  });
  const [processingPay, setProcessingPay] = useState(false);

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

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

  const handleDemoPayment = async (e) => {
    e.preventDefault();
    if (!demoPayBooking) return;
    setProcessingPay(true);
    try {
      const idempotencyKey = `web-${demoPayBooking.booking_id}-${Date.now()}`;
      const initRes = await api.post('/payments/initiate', {
        booking_id: demoPayBooking.booking_id,
        amount: Number(payForm.amount),
        payment_method: payForm.payment_method,
        idempotency_key: idempotencyKey,
      });
      const paymentId = initRes.data.payment.payment_id;

      const procRes = await api.post(`/payments/${paymentId}/process-demo`, {
        simulate_failure: payForm.simulate_failure,
        failure_reason: payForm.failure_reason || undefined,
      });

      const outcome = procRes.data;
      if (outcome.payment?.status === 'SUCCESS') {
        showToast(
          `Demo payment succeeded (${outcome.payment.receipt_number}); invoice & balanced journal posted.`
        );
      } else {
        showToast(
          `Demo payment simulated failure: ${outcome.payment?.failure_reason || 'Declined'}`,
          'error'
        );
      }
      setDemoPayBooking(null);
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
              onClick={() => {
                setDemoPayBooking(r);
                setPayForm({
                  amount: r.balance_amount,
                  payment_method: 'UPI',
                  simulate_failure: false,
                  failure_reason: '',
                });
              }}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-teal-50 text-teal-700 border border-teal-200 rounded hover:bg-teal-100"
              title="Collect Demo Payment"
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
        subtitle="Manage bookings, confirmed services, passengers, documents, and Demo Mode payments"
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
              <h4 className="font-semibold text-slate-800 mb-2">Demo Payment History ({bookingPayments.length})</h4>
              <div className="border border-slate-200 rounded divide-y divide-slate-100">
                {bookingPayments.length === 0 ? (
                  <div className="p-4 text-center text-slate-500">No payments attempted on this booking yet.</div>
                ) : (
                  bookingPayments.map((pm) => (
                    <div key={pm.payment_id} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono-num font-semibold">{pm.payment_reference}</span>
                        {pm.receipt_number && <span className="ml-2 font-mono-num text-teal-700">({pm.receipt_number})</span>}
                        <div className="text-[11px] text-slate-500">
                          {pm.payment_method} · {formatDate(pm.paid_at || pm.createdAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-semibold">{formatINR(pm.amount)}</span>
                        <StatusLabel status={pm.status} />
                        {['SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(pm.status) && (
                          <button
                            type="button"
                            onClick={() => api.download(`/payments/${pm.payment_id}/receipt-pdf`, `${pm.receipt_number || pm.payment_reference}.pdf`)}
                            className="p-1.5 text-teal-700 hover:bg-teal-50 rounded"
                            title="Download Receipt PDF"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                          </button>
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

      {/* Demo Payment Simulation Modal */}
      <Modal
        open={Boolean(demoPayBooking)}
        onClose={() => setDemoPayBooking(null)}
        title={`Demo Mode Payment — ${demoPayBooking?.booking_number || ''}`}
        subtitle="Simulated Demo Payment Flow (auto-generates single Sales Invoice, Receipt PDF & balanced Accounting Journals)"
        size="md"
      >
        {demoPayBooking && (
          <form onSubmit={handleDemoPayment} className="space-y-4 text-xs">
            <div className="bg-amber-50 border border-amber-200 rounded p-3 text-amber-900">
              <strong>Demo Payment Mode Active:</strong> No real gateway charges occur, and sensitive card/CVV/UPI PIN fields are strictly prohibited.
            </div>
            <div className="flex justify-between bg-slate-50 p-3 rounded border border-slate-200">
              <span>Booking Outstanding Balance:</span>
              <strong className="font-mono-num text-amber-700">{formatINR(demoPayBooking.balance_amount)}</strong>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Amount to Pay (Supports Partial Payment) *</label>
              <input
                type="number"
                required
                min={1}
                max={demoPayBooking.balance_amount}
                step="0.01"
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Demo Payment Method *</label>
              <select
                value={payForm.payment_method}
                onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                {DEMO_PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div className="pt-2 border-t border-slate-100">
              <label className="inline-flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={payForm.simulate_failure}
                  onChange={(e) => setPayForm({ ...payForm, simulate_failure: e.target.checked })}
                />
                Simulate Demo Gateway Failure (verifies FAILED status creates no accounting entries)
              </label>
            </div>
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
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button type="button" onClick={() => setDemoPayBooking(null)} className="px-3.5 py-2 border border-slate-300 rounded-md">
                Cancel
              </button>
              <button
                type="submit"
                disabled={processingPay}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700 disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {processingPay ? 'Processing...' : 'Initiate & Process Demo Payment'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
