import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Plus,
  Eye,
  Pencil,
  FileCheck2,
  Receipt,
  ArrowDownLeft,
  ArrowUpRight,
  XCircle,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import {
  BOOKING_STATUSES,
  INDIAN_STATES,
  PAYMENT_MODES,
  SAC_CATALOG,
  TRAVEL_CATEGORIES,
  formatDate,
  formatINR,
  round2,
  toISODate,
} from '../../utils/formatters.js';

function createEmptyBooking(state) {
  return {
    bookingDate: toISODate(),
    customerId: state.customers[0]?.id || '',
    branchId: state.activeBranchId === 'ALL' ? 'BR-JAI' : state.activeBranchId,
    category: 'Holiday Package',
    destination: '',
    departureLocation: 'Jaipur',
    travelStartDate: toISODate(new Date(Date.now() + 7 * 86400000)),
    returnDate: toISODate(new Date(Date.now() + 12 * 86400000)),
    adults: 2,
    children: 0,
    passengers: [{ name: '', age: 30, passportNo: '' }],
    vendorId: state.vendors[0]?.id || '',
    vendorRef: '',
    status: 'Confirmed',
    sellingPrice: 0,
    vendorCost: 0,
    serviceCharges: 0,
    discount: 0,
    gstRate: 5,
    applyTcs: false,
    tcsRate: 0,
    services: [
      { category: 'Holiday Package', description: 'Tour Package Service', sac: '998554', qty: 1, rate: 0, vendorCost: 0, gstRate: 5 },
    ],
    assignedTo: state.employeesAgents[2]?.id || '',
    notes: '',
  };
}

export default function Bookings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    state,
    enriched,
    saveCustomer,
    saveBooking,
    cancelBooking,
    generateInvoiceFromBooking,
    generateBillFromBooking,
    recordCustomerReceipt,
    recordVendorPayment,
    saveRefund,
    showToast,
  } = useERP();

  const emptyManualCustomer = {
    type: 'Individual',
    name: '',
    companyName: '',
    mobile: '',
    email: '',
    address: '',
    stateCode: state.company.stateCode || '08',
    gstin: '',
  };

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(() => createEmptyBooking(state));
  const [customerMode, setCustomerMode] = useState('existing');
  const [manualCustomer, setManualCustomer] = useState(emptyManualCustomer);
  const [viewBooking, setViewBooking] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [receiptModal, setReceiptModal] = useState(null);
  const [paymentModal, setPaymentModal] = useState(null);
  const [refundModal, setRefundModal] = useState(null);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setForm(createEmptyBooking(state));
      setCustomerMode('existing');
      setManualCustomer(emptyManualCustomer);
      setFormOpen(true);
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const recalcFromServices = (services, discount = form.discount, serviceCharges = form.serviceCharges) => {
    const svcSelling = round2(services.reduce((s, item) => s + Number(item.qty || 1) * Number(item.rate || 0), 0));
    const svcCost = round2(services.reduce((s, item) => s + Number(item.vendorCost || 0), 0));
    return {
      sellingPrice: round2(svcSelling + Number(serviceCharges || 0)),
      vendorCost: svcCost,
    };
  };

  const updateServiceRow = (idx, patch) => {
    const next = form.services.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    const totals = recalcFromServices(next);
    setForm((prev) => ({ ...prev, services: next, ...totals }));
  };

  const handleCategoryChange = (cat) => {
    const rule = state.gstConfig.categoryRates[cat];
    const nextServices = form.services.map((s, idx) =>
      idx === 0 ? { ...s, category: cat, sac: rule?.sac || s.sac, gstRate: rule?.gstRate ?? s.gstRate } : s
    );
    setForm((prev) => ({
      ...prev,
      category: cat,
      gstRate: rule?.gstRate ?? prev.gstRate,
      services: nextServices,
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    let targetCustomerId = form.customerId;

    if (customerMode === 'manual') {
      if (!manualCustomer.name.trim() || !manualCustomer.mobile.trim()) {
        showToast('Customer Name and Mobile are required for manual customer entry.', 'error');
        return;
      }
      const st = INDIAN_STATES.find((s) => s.code === manualCustomer.stateCode);
      const createdCustomer = saveCustomer(
        {
          type: manualCustomer.type || 'Individual',
          name: manualCustomer.name.trim(),
          companyName: manualCustomer.companyName.trim(),
          mobile: manualCustomer.mobile.trim(),
          email: manualCustomer.email.trim(),
          address: manualCustomer.address.trim(),
          stateCode: manualCustomer.stateCode || '08',
          state: st?.name || 'Rajasthan',
          gstin: manualCustomer.gstin.trim().toUpperCase(),
          pan: '',
          creditLimit: 200000,
          openingBalance: 0,
          paymentTerms: 'Immediate',
          status: 'Active',
        },
        { silent: true }
      );
      targetCustomerId = createdCustomer.id;
    }

    if (!targetCustomerId || !form.destination.trim()) {
      showToast('Customer and Destination are required.', 'error');
      return;
    }
    saveBooking({
      ...form,
      customerId: targetCustomerId,
      adults: Number(form.adults || 1),
      children: Number(form.children || 0),
      sellingPrice: Number(form.sellingPrice || 0),
      vendorCost: Number(form.vendorCost || 0),
      serviceCharges: Number(form.serviceCharges || 0),
      discount: Number(form.discount || 0),
      gstRate: Number(form.gstRate || 0),
      tcsRate: form.applyTcs ? Number(form.tcsRate || 5) : 0,
    });
    setFormOpen(false);
  };

  const columns = [
    {
      key: 'bookingNumber',
      header: 'Booking #',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-mono-num font-semibold text-slate-900">{r.bookingNumber}</div>
          <div className="text-[11px] text-slate-500">{formatDate(r.bookingDate)}</div>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer & Route',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.customerName}</div>
          <div className="text-[11px] text-slate-500">
            {r.category} · {r.departureLocation} → {r.destination}
          </div>
        </div>
      ),
    },
    {
      key: 'travelStartDate',
      header: 'Travel Dates',
      sortable: true,
      render: (r) => (
        <div className="text-[11px] font-mono-num whitespace-nowrap">
          <div>{formatDate(r.travelStartDate)}</div>
          <div className="text-slate-500">to {formatDate(r.returnDate)}</div>
        </div>
      ),
    },
    {
      key: 'sellingPrice',
      header: 'Selling',
      align: 'right',
      sortable: true,
      render: (r) => formatINR(r.sellingPrice - (r.discount || 0)),
    },
    {
      key: 'amountReceived',
      header: 'Received',
      align: 'right',
      render: (r) => <span className="text-emerald-700">{formatINR(r.amountReceived)}</span>,
    },
    {
      key: 'expectedProfit',
      header: 'Exp. Margin',
      align: 'right',
      sortable: true,
      render: (r) => (
        <span className={r.expectedProfit >= 0 ? 'font-semibold text-teal-700' : 'text-red-700'}>
          {formatINR(r.expectedProfit)}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewBooking(r)}
            className="p-1.5 rounded text-slate-500 hover:text-teal-700 hover:bg-slate-100"
            title="View Booking Details"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setForm({
                ...createEmptyBooking(state),
                ...r,
                passengers: r.passengers?.length ? r.passengers : [{ name: '', age: 30, passportNo: '' }],
                services: r.services?.length ? r.services : [{ category: r.category, description: r.destination, sac: '998554', qty: 1, rate: r.sellingPrice, vendorCost: r.vendorCost, gstRate: r.gstRate }],
              });
              setCustomerMode('existing');
              setFormOpen(true);
            }}
            className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            title="Edit Booking"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          {!r.hasInvoice && r.status !== 'Cancelled' && (
            <button
              type="button"
              onClick={() => generateInvoiceFromBooking(r.id)}
              className="p-1.5 rounded text-slate-500 hover:text-blue-700 hover:bg-slate-100"
              title="Generate Sales Invoice"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
            </button>
          )}
          {!r.hasBill && r.status !== 'Cancelled' && (
            <button
              type="button"
              onClick={() => generateBillFromBooking(r.id)}
              className="p-1.5 rounded text-slate-500 hover:text-amber-700 hover:bg-slate-100"
              title="Generate Purchase Bill"
            >
              <Receipt className="w-3.5 h-3.5" />
            </button>
          )}
          {r.status !== 'Cancelled' && (
            <button
              type="button"
              onClick={() => setCancelTarget(r)}
              className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-slate-100"
              title="Cancel Booking"
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const liveBooking = viewBooking
    ? enriched.bookings.find((b) => b.id === viewBooking.id) || viewBooking
    : null;

  return (
    <div>
      <PageHeader
        title="Travel Bookings"
        subtitle="Manage multi-service bookings, passengers, vendor costs, customer receipts, and profit margins"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(createEmptyBooking(state));
              setCustomerMode('existing');
              setManualCustomer(emptyManualCustomer);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
          >
            <Plus className="w-3.5 h-3.5" /> New Booking
          </button>
        }
      />

      <DataTable
        data={enriched.bookings}
        columns={columns}
        searchPlaceholder="Search booking #, customer, destination..."
        searchKeys={['bookingNumber', 'customerName', 'destination', 'category', 'vendorRef']}
        filters={[
          { key: 'category', label: 'Categories', options: TRAVEL_CATEGORIES },
          { key: 'status', label: 'Statuses', options: BOOKING_STATUSES },
        ]}
      />

      {/* Create / Edit Booking Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? `Edit Booking ${form.bookingNumber}` : 'Create Travel Booking'}
        size="xl"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" form="booking-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700">
              {form.id ? 'Update Booking' : 'Save Booking'}
            </button>
          </>
        }
      >
        <form id="booking-form" onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Booking Date</label>
              <input type="date" value={form.bookingDate} onChange={(e) => setForm({ ...form, bookingDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">Customer *</label>
                {!form.id && (
                  <div className="inline-flex rounded border border-slate-200 overflow-hidden text-[11px]">
                    <button
                      type="button"
                      onClick={() => setCustomerMode('existing')}
                      className={`px-2 py-0.5 font-medium transition-colors ${
                        customerMode === 'existing'
                          ? 'bg-teal-600 text-white'
                          : 'bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Select Existing
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomerMode('manual')}
                      className={`px-2 py-0.5 font-medium transition-colors ${
                        customerMode === 'manual'
                          ? 'bg-teal-600 text-white'
                          : 'bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Manual Entry
                    </button>
                  </div>
                )}
              </div>
              {customerMode === 'existing' ? (
                <select required value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                  {state.customers.filter((c) => c.status === 'Active' || c.id === form.customerId).map((c) => (
                    <option key={c.id} value={c.id}>{c.companyName || c.name}</option>
                  ))}
                </select>
              ) : (
                <div className="px-3 py-2 text-xs bg-teal-50 border border-teal-200 text-teal-800 rounded-md">
                  Entering new customer details below
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Primary Category</label>
              <select value={form.category} onChange={(e) => handleCategoryChange(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                {TRAVEL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Departure Location</label>
              <input value={form.departureLocation} onChange={(e) => setForm({ ...form, departureLocation: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Destination *</label>
              <input required value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} placeholder="e.g. Dubai, UAE" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Booking Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                {BOOKING_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Travel Start Date</label>
              <input type="date" value={form.travelStartDate} onChange={(e) => setForm({ ...form, travelStartDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Return Date</label>
              <input type="date" value={form.returnDate} onChange={(e) => setForm({ ...form, returnDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Adults</label>
                <input type="number" min="1" value={form.adults} onChange={(e) => setForm({ ...form, adults: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Children</label>
                <input type="number" min="0" value={form.children} onChange={(e) => setForm({ ...form, children: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Primary Vendor</label>
              <select value={form.vendorId} onChange={(e) => setForm({ ...form, vendorId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                {state.vendors.map((v) => (
                  <option key={v.id} value={v.id}>{v.name} ({v.type})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vendor PNR / Reference</label>
              <input value={form.vendorRef} onChange={(e) => setForm({ ...form, vendorRef: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Branch</label>
              <select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                {state.branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          </div>

          {customerMode === 'manual' && !form.id && (
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-800">Manual Customer Details</h4>
                <span className="text-[11px] text-slate-500">
                  Saved automatically to Customer Master for GST invoicing & ledger tracking
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer Type</label>
                  <select
                    value={manualCustomer.type}
                    onChange={(e) => setManualCustomer({ ...manualCustomer, type: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                  >
                    <option value="Individual">Individual</option>
                    <option value="Business">Business</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer Name *</label>
                  <input
                    required
                    placeholder="Full name"
                    value={manualCustomer.name}
                    onChange={(e) => setManualCustomer({ ...manualCustomer, name: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Mobile *</label>
                  <input
                    required
                    placeholder="10-digit mobile"
                    value={manualCustomer.mobile}
                    onChange={(e) => setManualCustomer({ ...manualCustomer, mobile: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    placeholder="customer@email.com"
                    value={manualCustomer.email}
                    onChange={(e) => setManualCustomer({ ...manualCustomer, email: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Company Name</label>
                  <input
                    placeholder="Optional for individual"
                    value={manualCustomer.companyName}
                    onChange={(e) => setManualCustomer({ ...manualCustomer, companyName: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">State (Place of Supply)</label>
                  <select
                    value={manualCustomer.stateCode}
                    onChange={(e) => setManualCustomer({ ...manualCustomer, stateCode: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>{s.code} - {s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">GSTIN (Optional)</label>
                  <input
                    placeholder="Unregistered if blank"
                    value={manualCustomer.gstin}
                    onChange={(e) => setManualCustomer({ ...manualCustomer, gstin: e.target.value.toUpperCase() })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Address / City</label>
                  <input
                    placeholder="Billing address"
                    value={manualCustomer.address}
                    onChange={(e) => setManualCustomer({ ...manualCustomer, address: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Multi-Service Line Items */}
          <div className="border-t border-slate-200 pt-4">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-slate-800">Travel Services in Booking</h4>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    services: [...prev.services, { category: prev.category, description: '', sac: '998554', qty: 1, rate: 0, vendorCost: 0, gstRate: 5 }],
                  }))
                }
                className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Service
              </button>
            </div>
            <div className="space-y-2">
              {form.services.map((svc, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded border border-slate-200">
                  <select
                    value={svc.category}
                    onChange={(e) => updateServiceRow(idx, { category: e.target.value })}
                    className="col-span-12 sm:col-span-3 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded"
                  >
                    {TRAVEL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <input
                    placeholder="Service description"
                    value={svc.description}
                    onChange={(e) => updateServiceRow(idx, { description: e.target.value })}
                    className="col-span-12 sm:col-span-3 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded"
                  />
                  <select
                    value={svc.sac}
                    onChange={(e) => updateServiceRow(idx, { sac: e.target.value })}
                    className="col-span-4 sm:col-span-1 px-1.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                  >
                    {SAC_CATALOG.map((sc) => <option key={sc.code} value={sc.code}>{sc.code}</option>)}
                  </select>
                  <input
                    type="number"
                    min="1"
                    placeholder="Qty"
                    value={svc.qty}
                    onChange={(e) => updateServiceRow(idx, { qty: Number(e.target.value) })}
                    className="col-span-3 sm:col-span-1 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder="Rate"
                    value={svc.rate}
                    onChange={(e) => updateServiceRow(idx, { rate: Number(e.target.value) })}
                    className="col-span-5 sm:col-span-2 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder="Vendor Cost"
                    value={svc.vendorCost}
                    onChange={(e) => updateServiceRow(idx, { vendorCost: Number(e.target.value) })}
                    className="col-span-10 sm:col-span-1 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded font-mono-num"
                  />
                  {form.services.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = form.services.filter((_, i) => i !== idx);
                        const totals = recalcFromServices(next);
                        setForm((prev) => ({ ...prev, services: next, ...totals }));
                      }}
                      className="col-span-2 sm:col-span-1 p-1 text-red-600 hover:bg-red-50 rounded flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Passengers */}
          <div className="border-t border-slate-200 pt-4">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-slate-800">Passenger Manifest</h4>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, passengers: [...p.passengers, { name: '', age: 30, passportNo: '' }] }))}
                className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Passenger
              </button>
            </div>
            <div className="space-y-2">
              {form.passengers.map((pax, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    placeholder="Passenger full name"
                    value={pax.name}
                    onChange={(e) => {
                      const next = form.passengers.map((p, i) => (i === idx ? { ...p, name: e.target.value } : p));
                      setForm({ ...form, passengers: next });
                    }}
                    className="col-span-6 px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                  />
                  <input
                    type="number"
                    placeholder="Age"
                    value={pax.age}
                    onChange={(e) => {
                      const next = form.passengers.map((p, i) => (i === idx ? { ...p, age: e.target.value } : p));
                      setForm({ ...form, passengers: next });
                    }}
                    className="col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono-num"
                  />
                  <input
                    placeholder="Passport / ID No."
                    value={pax.passportNo}
                    onChange={(e) => {
                      const next = form.passengers.map((p, i) => (i === idx ? { ...p, passportNo: e.target.value.toUpperCase() } : p));
                      setForm({ ...form, passengers: next });
                    }}
                    className="col-span-3 px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono-num"
                  />
                  {form.passengers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, passengers: form.passengers.filter((_, i) => i !== idx) })}
                      className="col-span-1 p-1 text-red-600 hover:bg-red-50 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Pricing & Taxes */}
          <div className="border-t border-slate-200 pt-4 grid grid-cols-2 sm:grid-cols-6 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Selling Price</label>
              <input type="number" min="0" value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vendor Cost</label>
              <input type="number" min="0" value={form.vendorCost} onChange={(e) => setForm({ ...form, vendorCost: e.target.value })} className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Service Fee</label>
              <input type="number" min="0" value={form.serviceCharges} onChange={(e) => setForm({ ...form, serviceCharges: e.target.value })} className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Discount</label>
              <input type="number" min="0" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">GST Rate %</label>
              <select value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })} className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono-num">
                {[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Exp. Margin</label>
              <div className="px-2.5 py-1.5 text-sm bg-slate-100 border border-slate-200 rounded-md font-mono-num font-semibold text-teal-700">
                {formatINR(Number(form.sellingPrice || 0) - Number(form.discount || 0) - Number(form.vendorCost || 0))}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-6 flex items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input type="checkbox" checked={form.applyTcs} onChange={(e) => setForm({ ...form, applyTcs: e.target.checked, tcsRate: e.target.checked ? 5 : 0 })} />
                Apply Outbound TCS (Sec 206C(1G) Illustrative)
              </label>
              {form.applyTcs && (
                <select value={form.tcsRate} onChange={(e) => setForm({ ...form, tcsRate: Number(e.target.value) })} className="px-2.5 py-1 text-xs border border-slate-300 rounded">
                  <option value={5}>5% (Up to ₹7L)</option>
                  <option value={20}>20% (Above ₹7L)</option>
                </select>
              )}
            </div>
          </div>
        </form>
      </Modal>

      {/* View Booking Details & Integrated Actions */}
      <Modal
        open={Boolean(liveBooking)}
        onClose={() => setViewBooking(null)}
        title={liveBooking ? `Booking ${liveBooking.bookingNumber} · ${liveBooking.destination}` : ''}
        subtitle={liveBooking ? `${liveBooking.customerName} · ${liveBooking.category} · ${liveBooking.vendorName}` : ''}
        size="xl"
      >
        {liveBooking && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <div className="text-slate-500">Net Selling Price</div>
                <div className="font-mono-num font-semibold text-slate-900 mt-1">{formatINR(liveBooking.sellingPrice - (liveBooking.discount || 0))}</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <div className="text-slate-500">Amount Received</div>
                <div className="font-mono-num font-semibold text-emerald-700 mt-1">{formatINR(liveBooking.amountReceived)}</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <div className="text-slate-500">Customer Balance</div>
                <div className="font-mono-num font-semibold text-amber-700 mt-1">{formatINR(liveBooking.balanceAmount)}</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <div className="text-slate-500">Expected Gross Margin</div>
                <div className="font-mono-num font-semibold text-teal-700 mt-1">{formatINR(liveBooking.expectedProfit)}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 py-2 border-y border-slate-200">
              {!liveBooking.hasInvoice && liveBooking.status !== 'Cancelled' ? (
                <button
                  type="button"
                  onClick={() => generateInvoiceFromBooking(liveBooking.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-600 text-white rounded hover:bg-teal-700"
                >
                  <FileCheck2 className="w-3.5 h-3.5" /> Generate Sales Invoice
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/invoices')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded hover:bg-slate-200"
                >
                  <FileCheck2 className="w-3.5 h-3.5" /> View Sales Invoice
                </button>
              )}

              {!liveBooking.hasBill && liveBooking.status !== 'Cancelled' ? (
                <button
                  type="button"
                  onClick={() => generateBillFromBooking(liveBooking.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700"
                >
                  <Receipt className="w-3.5 h-3.5" /> Generate Purchase Bill
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/bills')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded hover:bg-slate-200"
                >
                  <Receipt className="w-3.5 h-3.5" /> View Purchase Bill
                </button>
              )}

              {liveBooking.status !== 'Cancelled' && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setReceiptModal({
                        bookingId: liveBooking.id,
                        customerId: liveBooking.customerId,
                        invoiceId: enriched.invoices.find((i) => i.bookingId === liveBooking.id && i.status !== 'Cancelled')?.id || '',
                        date: toISODate(),
                        amount: liveBooking.balanceAmount || 0,
                        paymentMode: 'Bank Transfer',
                        accountId: '1002',
                        referenceNumber: '',
                        branchId: liveBooking.branchId,
                        notes: `Receipt for ${liveBooking.bookingNumber}`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" /> Record Customer Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentModal({
                        bookingId: liveBooking.id,
                        vendorId: liveBooking.vendorId,
                        billId: enriched.bills.find((b) => b.bookingId === liveBooking.id && b.status !== 'Cancelled')?.id || '',
                        date: toISODate(),
                        amount: liveBooking.vendorCost || 0,
                        paymentMode: 'Bank Transfer',
                        accountId: '1002',
                        referenceNumber: '',
                        branchId: liveBooking.branchId,
                        notes: `Vendor payment for ${liveBooking.bookingNumber}`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded hover:bg-slate-50"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" /> Record Vendor Payment
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() =>
                  setRefundModal({
                    date: toISODate(),
                    refundType: 'Customer Refund',
                    refundScope: 'Partial Refund',
                    partyId: liveBooking.customerId,
                    partyName: liveBooking.customerName,
                    bookingId: liveBooking.id,
                    referenceDoc: liveBooking.bookingNumber,
                    grossAmount: liveBooking.amountReceived || 0,
                    cancellationCharges: 2500,
                    paymentMode: 'Bank Transfer',
                    accountId: '1002',
                    status: 'Processed',
                    branchId: liveBooking.branchId,
                    notes: `Refund processed for ${liveBooking.bookingNumber}`,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-amber-300 text-amber-800 rounded hover:bg-amber-50"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Process Refund
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <h4 className="font-semibold text-slate-800 mb-2">Services & Cost Breakdown</h4>
                <div className="border border-slate-200 rounded overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-1.5">Description</th>
                        <th className="px-3 py-1.5 text-right">Sell</th>
                        <th className="px-3 py-1.5 text-right">Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(liveBooking.services || []).map((s, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-1.5">{s.description} (SAC {s.sac})</td>
                          <td className="px-3 py-1.5 text-right font-mono-num">{formatINR(s.qty * s.rate)}</td>
                          <td className="px-3 py-1.5 text-right font-mono-num">{formatINR(s.vendorCost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div>
                <h4 className="font-semibold text-slate-800 mb-2">Travelers ({liveBooking.adults} Adults, {liveBooking.children} Children)</h4>
                <div className="border border-slate-200 rounded p-3 space-y-1.5 bg-slate-50">
                  {(liveBooking.passengers || []).length > 0 ? (
                    liveBooking.passengers.map((p, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>{p.name || `Passenger ${idx + 1}`} (Age {p.age})</span>
                        <span className="font-mono-num text-slate-500">{p.passportNo || 'Domestic ID'}</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-slate-500">No passenger manifest entries recorded.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Quick Receipt Modal */}
      <Modal
        open={Boolean(receiptModal)}
        onClose={() => setReceiptModal(null)}
        title="Record Customer Receipt"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setReceiptModal(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">Cancel</button>
            <button
              type="button"
              onClick={() => {
                const res = recordCustomerReceipt(receiptModal);
                if (res) setReceiptModal(null);
              }}
              className="px-3.5 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded"
            >
              Post Receipt
            </button>
          </>
        }
      >
        {receiptModal && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Amount (INR)</label>
              <input type="number" value={receiptModal.amount} onChange={(e) => setReceiptModal({ ...receiptModal, amount: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" />
            </div>
            <div>
              <label className="block font-medium mb-1">Payment Mode</label>
              <select value={receiptModal.paymentMode} onChange={(e) => setReceiptModal({ ...receiptModal, paymentMode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded">
                {PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Deposit To Account</label>
              <select value={receiptModal.accountId} onChange={(e) => setReceiptModal({ ...receiptModal, accountId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded">
                {state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Reference / UTR Number</label>
              <input value={receiptModal.referenceNumber} onChange={(e) => setReceiptModal({ ...receiptModal, referenceNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" />
            </div>
          </div>
        )}
      </Modal>

      {/* Quick Vendor Payment Modal */}
      <Modal
        open={Boolean(paymentModal)}
        onClose={() => setPaymentModal(null)}
        title="Record Vendor Payment"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setPaymentModal(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">Cancel</button>
            <button
              type="button"
              onClick={() => {
                const res = recordVendorPayment(paymentModal);
                if (res) setPaymentModal(null);
              }}
              className="px-3.5 py-1.5 text-xs font-medium bg-teal-600 text-white rounded"
            >
              Post Payment
            </button>
          </>
        }
      >
        {paymentModal && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Amount (INR)</label>
              <input type="number" value={paymentModal.amount} onChange={(e) => setPaymentModal({ ...paymentModal, amount: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" />
            </div>
            <div>
              <label className="block font-medium mb-1">Payment Mode</label>
              <select value={paymentModal.paymentMode} onChange={(e) => setPaymentModal({ ...paymentModal, paymentMode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded">
                {PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Paid From Account</label>
              <select value={paymentModal.accountId} onChange={(e) => setPaymentModal({ ...paymentModal, accountId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded">
                {state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Reference / UTR</label>
              <input value={paymentModal.referenceNumber} onChange={(e) => setPaymentModal({ ...paymentModal, referenceNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" />
            </div>
          </div>
        )}
      </Modal>

      {/* Refund Modal */}
      <Modal
        open={Boolean(refundModal)}
        onClose={() => setRefundModal(null)}
        title="Process Booking Refund"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setRefundModal(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">Cancel</button>
            <button
              type="button"
              onClick={() => {
                saveRefund(refundModal);
                setRefundModal(null);
              }}
              className="px-3.5 py-1.5 text-xs font-medium bg-amber-600 text-white rounded"
            >
              Confirm Refund
            </button>
          </>
        }
      >
        {refundModal && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Gross Amount (INR)</label>
              <input type="number" value={refundModal.grossAmount} onChange={(e) => setRefundModal({ ...refundModal, grossAmount: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" />
            </div>
            <div>
              <label className="block font-medium mb-1">Cancellation Charges (INR)</label>
              <input type="number" value={refundModal.cancellationCharges} onChange={(e) => setRefundModal({ ...refundModal, cancellationCharges: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" />
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded flex justify-between font-semibold">
              <span>Net Refund Payable:</span>
              <span className="font-mono-num">{formatINR(Math.max(0, refundModal.grossAmount - refundModal.cancellationCharges))}</span>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={(reason) => cancelBooking(cancelTarget.id, reason)}
        title="Cancel Travel Booking"
        message={`Cancel booking ${cancelTarget?.bookingNumber} for ${cancelTarget?.customerName}?`}
        confirmLabel="Cancel Booking"
        requireReason
        reasonLabel="Cancellation Reason"
      />
    </div>
  );
}
