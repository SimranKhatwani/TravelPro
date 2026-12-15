import { useState } from 'react';
import { Plus, Eye, Pencil, Trash2, BookOpen, ArrowUpRight } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { INDIAN_STATES, PAYMENT_MODES, VENDOR_TYPES, formatDate, formatINR, toISODate } from '../../utils/formatters.js';

const EMPTY_VENDOR = {
  type: 'Hotel',
  name: '',
  contactPerson: '',
  mobile: '',
  email: '',
  address: '',
  stateCode: '08',
  gstin: '',
  pan: '',
  bankName: '',
  accountNo: '',
  ifsc: '',
  paymentTerms: 'Net 15',
  openingBalance: 0,
  tdsApplicable: false,
  tdsRate: 0,
  status: 'Active',
};

export default function Vendors() {
  const { state, enriched, saveVendor, deleteOrDeactivateVendor, recordVendorPayment, showToast } = useERP();
  const [formOpen, setFormOpen] = useState(false);
  const [viewVendor, setViewVendor] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [payModal, setPayModal] = useState(null);
  const [form, setForm] = useState(EMPTY_VENDOR);
  const [activeTab, setActiveTab] = useState('details');

  const openPayModal = (vendor) => {
    const openBills = enriched.bills.filter(
      (b) => b.vendorId === vendor.id && b.outstanding > 0 && b.status !== 'Draft' && b.status !== 'Cancelled'
    );
    const firstBill = openBills[0];
    setPayModal({
      vendorId: vendor.id,
      vendorName: vendor.name,
      currentOutstanding: Number(vendor.outstanding || 0),
      billId: firstBill ? firstBill.id : '',
      bookingId: firstBill?.bookingId || '',
      branchId: firstBill?.branchId || (state.activeBranchId === 'ALL' ? 'BR-JAI' : state.activeBranchId),
      date: toISODate(),
      amount: firstBill ? firstBill.outstanding : Math.max(0, Number(vendor.outstanding || 0)),
      paymentMode: 'Bank Transfer',
      accountId: state.bankAccounts[1]?.id || state.bankAccounts[0]?.id || '1002',
      referenceNumber: '',
      notes: firstBill ? `Payment for ${firstBill.billNumber}` : `Payment to ${vendor.name}`,
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      showToast('Vendor name is required.', 'error');
      return;
    }
    saveVendor({
      ...form,
      openingBalance: Number(form.openingBalance || 0),
      tdsRate: form.tdsApplicable ? Number(form.tdsRate || 0) : 0,
    });
    setFormOpen(false);
  };

  const columns = [
    {
      key: 'name',
      header: 'Vendor Name',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.name}</div>
          <div className="text-[11px] text-slate-500">{r.type} · {r.contactPerson}</div>
        </div>
      ),
    },
    {
      key: 'mobile',
      header: 'Contact',
      render: (r) => (
        <div>
          <div className="font-mono-num">{r.mobile}</div>
          <div className="text-[11px] text-slate-500">{r.email}</div>
        </div>
      ),
    },
    {
      key: 'gstin',
      header: 'GSTIN / TDS',
      render: (r) => (
        <div className="font-mono-num text-[11px]">
          <div>{r.gstin || '-'}</div>
          <div className="text-slate-500">{r.tdsApplicable ? `TDS ${r.tdsRate}%` : 'No TDS'}</div>
        </div>
      ),
    },
    {
      key: 'totalBilled',
      header: 'Total Billed',
      align: 'right',
      sortable: true,
      render: (r) => formatINR(r.totalBilled),
    },
    {
      key: 'outstanding',
      header: 'Payable O/S',
      align: 'right',
      sortable: true,
      render: (r) => (
        <span className={r.outstanding > 0 ? 'font-semibold text-red-700' : 'text-slate-700'}>
          {formatINR(r.outstanding)}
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
            onClick={() => {
              setActiveTab('details');
              setViewVendor(r);
            }}
            className="p-1.5 rounded text-slate-500 hover:text-teal-700 hover:bg-slate-100"
            title="View Vendor"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('ledger');
              setViewVendor(r);
            }}
            className="p-1.5 rounded text-slate-500 hover:text-blue-700 hover:bg-slate-100"
            title="Vendor Ledger"
          >
            <BookOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openPayModal(r)}
            className="p-1.5 rounded text-slate-500 hover:text-emerald-700 hover:bg-slate-100"
            title="Record Payment / Update Payable O/S"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setForm({ ...EMPTY_VENDOR, ...r });
              setFormOpen(true);
            }}
            className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            title="Edit Vendor"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setConfirmTarget(r)}
            className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-slate-100"
            title={r.hasTransactions ? 'Deactivate Vendor' : 'Delete Vendor'}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const liveViewVendor = viewVendor
    ? enriched.vendors.find((v) => v.id === viewVendor.id) || viewVendor
    : null;

  const ledgerRows = liveViewVendor
    ? [
        ...(Number(liveViewVendor.openingBalance || 0) !== 0
          ? [{ date: '-', ref: 'OPENING', type: 'Opening Payable Balance', credit: Number(liveViewVendor.openingBalance), debit: 0 }]
          : []),
        ...state.purchaseBills
          .filter((b) => b.vendorId === liveViewVendor.id && b.status !== 'Draft' && b.status !== 'Cancelled')
          .map((b) => ({ date: b.billDate, ref: b.billNumber, type: 'Purchase Bill', credit: b.netPayableAfterTds ?? b.grandTotal, debit: 0 })),
        ...state.vendorPayments
          .filter((p) => p.vendorId === liveViewVendor.id)
          .map((p) => ({ date: p.date, ref: p.paymentNumber, type: `Payment (${p.paymentMode})`, debit: p.amount, credit: 0 })),
        ...state.debitNotes
          .filter((d) => d.vendorId === liveViewVendor.id)
          .map((d) => ({ date: d.date, ref: d.noteNumber, type: 'Debit Note', debit: d.grandTotal, credit: 0 })),
      ].sort((a, b) => (a.date === '-' ? -1 : b.date === '-' ? 1 : a.date > b.date ? 1 : -1))
    : [];

  const payModalOpenBills = payModal
    ? enriched.bills.filter(
        (b) => b.vendorId === payModal.vendorId && b.outstanding > 0 && b.status !== 'Draft' && b.status !== 'Cancelled'
      )
    : [];

  return (
    <div>
      <PageHeader
        title="Vendors & Travel Suppliers"
        subtitle="Manage airlines, hotels, DMCs, transport, visa & insurance partners, banking, and vendor ledgers"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_VENDOR);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
          >
            <Plus className="w-3.5 h-3.5" /> Add Vendor
          </button>
        }
      />

      <DataTable
        data={enriched.vendors}
        columns={columns}
        searchPlaceholder="Search vendors, GSTIN, contact..."
        searchKeys={['name', 'type', 'contactPerson', 'gstin', 'mobile']}
        filters={[
          { key: 'type', label: 'Vendor Types', options: VENDOR_TYPES },
          { key: 'status', label: 'Statuses', options: ['Active', 'Inactive'] },
        ]}
      />

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? 'Edit Vendor' : 'Add New Vendor'}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="vendor-form"
              className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              {form.id ? 'Save Vendor' : 'Create Vendor'}
            </button>
          </>
        }
      >
        <form id="vendor-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Vendor Category</label>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              {VENDOR_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Vendor Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Contact Person</label>
            <input
              value={form.contactPerson}
              onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mobile</label>
            <input
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
            <select
              value={form.stateCode}
              onChange={(e) => setForm({ ...form, stateCode: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>{s.code} - {s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">GSTIN (Demo)</label>
            <input
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">PAN (Demo)</label>
            <input
              value={form.pan}
              onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Bank Name</label>
            <input
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Bank Account No.</label>
            <input
              value={form.accountNo}
              onChange={(e) => setForm({ ...form, accountNo: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">IFSC Code</label>
            <input
              value={form.ifsc}
              onChange={(e) => setForm({ ...form, ifsc: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Payment Terms</label>
            <select
              value={form.paymentTerms}
              onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              <option value="Immediate">Immediate</option>
              <option value="Advance">Advance</option>
              <option value="Net 7">Net 7</option>
              <option value="Net 15">Net 15</option>
              <option value="Net 30">Net 30</option>
            </select>
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.tdsApplicable}
                onChange={(e) => setForm({ ...form, tdsApplicable: e.target.checked })}
              />
              TDS Applicable
            </label>
            {form.tdsApplicable && (
              <input
                type="number"
                min="0"
                max="30"
                step="0.5"
                value={form.tdsRate}
                onChange={(e) => setForm({ ...form, tdsRate: e.target.value })}
                placeholder="TDS %"
                className="w-24 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Opening Payable Balance (INR)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.openingBalance ?? 0}
              onChange={(e) => setForm({ ...form, openingBalance: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(liveViewVendor)}
        onClose={() => setViewVendor(null)}
        title={liveViewVendor?.name || ''}
        subtitle={liveViewVendor ? `${liveViewVendor.type} · Terms: ${liveViewVendor.paymentTerms}` : ''}
        size="xl"
        footer={
          liveViewVendor && (
            <button
              type="button"
              onClick={() => openPayModal(liveViewVendor)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <ArrowUpRight className="w-3.5 h-3.5" /> Record Payment / Update O/S
            </button>
          )
        }
      >
        {liveViewVendor && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <button
                type="button"
                onClick={() => setActiveTab('details')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                  activeTab === 'details' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Vendor Profile & Banking
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ledger')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                  activeTab === 'ledger' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Vendor Ledger ({ledgerRows.length})
              </button>
            </div>

            {activeTab === 'details' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Total Billed</div>
                  <div className="font-mono-num font-semibold mt-1">{formatINR(liveViewVendor.totalBilled)}</div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Total Paid</div>
                  <div className="font-mono-num font-semibold text-emerald-700 mt-1">{formatINR(liveViewVendor.totalPaid)}</div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Payable Outstanding</div>
                  <div className="font-mono-num font-semibold text-red-700 mt-1">{formatINR(liveViewVendor.outstanding)}</div>
                </div>
                <div className="col-span-2 sm:col-span-3 grid grid-cols-2 gap-2.5 pt-2">
                  <div><span className="text-slate-500">Contact Person:</span> {liveViewVendor.contactPerson}</div>
                  <div><span className="text-slate-500">Mobile / Email:</span> {liveViewVendor.mobile} / {liveViewVendor.email}</div>
                  <div><span className="text-slate-500">GSTIN / PAN:</span> <span className="font-mono-num">{liveViewVendor.gstin} / {liveViewVendor.pan}</span></div>
                  <div><span className="text-slate-500">Bank A/c:</span> <span className="font-mono-num">{liveViewVendor.bankName} · {liveViewVendor.accountNo} ({liveViewVendor.ifsc})</span></div>
                </div>
              </div>
            )}

            {activeTab === 'ledger' && (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Reference</th>
                      <th className="px-3 py-2">Particulars</th>
                      <th className="px-3 py-2 text-right">Debit (Paid)</th>
                      <th className="px-3 py-2 text-right">Credit (Billed)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ledgerRows.map((r, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2 font-mono-num">{r.date === '-' ? '-' : formatDate(r.date)}</td>
                        <td className="px-3 py-2 font-mono-num font-medium">{r.ref}</td>
                        <td className="px-3 py-2">{r.type}</td>
                        <td className="px-3 py-2 text-right font-mono-num text-emerald-700">{r.debit ? formatINR(r.debit) : '-'}</td>
                        <td className="px-3 py-2 text-right font-mono-num">{r.credit ? formatINR(r.credit) : '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Record Payment & Update Payable O/S Modal */}
      <Modal
        open={Boolean(payModal)}
        onClose={() => setPayModal(null)}
        title={payModal ? `Record Payment — ${payModal.vendorName}` : 'Record Vendor Payment'}
        subtitle="Recording a payment automatically reduces the vendor's Payable O/S and posts a Payment Voucher"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPayModal(null)}
              className="px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const res = recordVendorPayment({ ...payModal, amount: Number(payModal.amount || 0) });
                if (res) setPayModal(null);
              }}
              className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              Post Payment & Update O/S
            </button>
          </>
        }
      >
        {payModal && (
          <div className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-md">
              <div>
                <div className="text-slate-500">Current Payable O/S</div>
                <div className="text-sm font-semibold font-mono-num text-red-700 mt-0.5">
                  {formatINR(payModal.currentOutstanding)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Updated Payable O/S</div>
                <div className="text-sm font-semibold font-mono-num text-emerald-700 mt-0.5">
                  {formatINR(payModal.currentOutstanding - Number(payModal.amount || 0))}
                </div>
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Against Purchase Bill</label>
              <select
                value={payModal.billId}
                onChange={(e) => {
                  const bill = payModalOpenBills.find((b) => b.id === e.target.value);
                  setPayModal({
                    ...payModal,
                    billId: e.target.value,
                    bookingId: bill?.bookingId || '',
                    branchId: bill?.branchId || payModal.branchId,
                    amount: bill ? bill.outstanding : Math.max(0, payModal.currentOutstanding),
                    notes: bill ? `Payment for ${bill.billNumber}` : `On-account payment to ${payModal.vendorName}`,
                  });
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              >
                <option value="">General / On-Account Payment (Reduces Total O/S)</option>
                {payModalOpenBills.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.billNumber} — Due {formatDate(b.dueDate)} — Bal: {formatINR(b.outstanding)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Amount Paid (INR) *</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={payModal.amount}
                  onChange={(e) => setPayModal({ ...payModal, amount: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Payment Date</label>
                <input
                  type="date"
                  value={payModal.date}
                  onChange={(e) => setPayModal({ ...payModal, date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Payment Mode</label>
                <select
                  value={payModal.paymentMode}
                  onChange={(e) => setPayModal({ ...payModal, paymentMode: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Paid From Account</label>
                <select
                  value={payModal.accountId}
                  onChange={(e) => setPayModal({ ...payModal, accountId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                >
                  {state.bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">UTR / Cheque / Reference No.</label>
              <input
                placeholder="e.g. HDFC-UTR-90211"
                value={payModal.referenceNumber}
                onChange={(e) => setPayModal({ ...payModal, referenceNumber: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-num"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Notes</label>
              <input
                value={payModal.notes}
                onChange={(e) => setPayModal({ ...payModal, notes: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={() => deleteOrDeactivateVendor(confirmTarget.id)}
        title={confirmTarget?.hasTransactions ? 'Deactivate Vendor' : 'Delete Vendor'}
        message={
          confirmTarget?.hasTransactions
            ? `${confirmTarget?.name} is linked to purchase bills or bookings. Deactivate instead of deleting?`
            : `Delete ${confirmTarget?.name} permanently?`
        }
        confirmLabel={confirmTarget?.hasTransactions ? 'Deactivate' : 'Delete'}
      />
    </div>
  );
}
