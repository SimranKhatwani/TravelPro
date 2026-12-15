import { useState } from 'react';
import { Plus, Eye, Pencil, Trash2, BookOpen } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { INDIAN_STATES, formatDate, formatINR } from '../../utils/formatters.js';

const EMPTY_CUSTOMER = {
  type: 'Individual',
  name: '',
  companyName: '',
  mobile: '',
  email: '',
  address: '',
  stateCode: '08',
  state: 'Rajasthan',
  gstin: '',
  pan: '',
  creditLimit: 200000,
  openingBalance: 0,
  paymentTerms: 'Immediate',
  status: 'Active',
};

export default function Customers() {
  const { state, enriched, saveCustomer, deleteOrDeactivateCustomer, showToast } = useERP();
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [viewCustomer, setViewCustomer] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [form, setForm] = useState(EMPTY_CUSTOMER);
  const [activeTab, setActiveTab] = useState('details');

  const openNew = () => {
    setForm(EMPTY_CUSTOMER);
    setFormModalOpen(true);
  };

  const openEdit = (cust) => {
    setForm({ ...EMPTY_CUSTOMER, ...cust });
    setFormModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.mobile.trim()) {
      showToast('Customer Name and Mobile are required.', 'error');
      return;
    }
    const st = INDIAN_STATES.find((s) => s.code === form.stateCode);
    saveCustomer({
      ...form,
      state: st?.name || form.state,
      creditLimit: Number(form.creditLimit || 0),
      openingBalance: Number(form.openingBalance || 0),
    });
    setFormModalOpen(false);
  };

  const columns = [
    {
      key: 'name',
      header: 'Customer / Company',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.companyName || r.name}</div>
          <div className="text-[11px] text-slate-500">
            {r.companyName ? `${r.name} · ` : ''}
            {r.type} · {r.state}
          </div>
        </div>
      ),
    },
    {
      key: 'mobile',
      header: 'Contact',
      render: (r) => (
        <div>
          <div className="font-mono-num text-slate-800">{r.mobile}</div>
          <div className="text-[11px] text-slate-500">{r.email}</div>
        </div>
      ),
    },
    {
      key: 'gstin',
      header: 'GSTIN / PAN',
      render: (r) => (
        <div className="font-mono-num text-[11px]">
          <div>{r.gstin || 'Unregistered'}</div>
          <div className="text-slate-500">{r.pan || '-'}</div>
        </div>
      ),
    },
    {
      key: 'creditLimit',
      header: 'Credit Limit',
      align: 'right',
      sortable: true,
      render: (r) => formatINR(r.creditLimit),
    },
    {
      key: 'outstanding',
      header: 'Outstanding',
      align: 'right',
      sortable: true,
      render: (r) => (
        <span className={r.outstanding > 0 ? 'font-semibold text-amber-700' : 'text-slate-700'}>
          {formatINR(r.outstanding)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusLabel status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab('details');
              setViewCustomer(r);
            }}
            className="p-1.5 rounded text-slate-500 hover:text-teal-700 hover:bg-slate-100"
            title="View Profile & Ledger"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('ledger');
              setViewCustomer(r);
            }}
            className="p-1.5 rounded text-slate-500 hover:text-blue-700 hover:bg-slate-100"
            title="Customer Ledger"
          >
            <BookOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            title="Edit Customer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setConfirmTarget(r)}
            className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-slate-100"
            title={r.hasTransactions ? 'Deactivate Customer' : 'Delete Customer'}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const customerLedgerRows = viewCustomer
    ? [
        ...state.salesInvoices
          .filter((i) => i.customerId === viewCustomer.id && i.status !== 'Draft' && i.status !== 'Cancelled')
          .map((i) => ({ date: i.invoiceDate, ref: i.invoiceNumber, type: 'Sales Invoice', debit: i.grandTotal, credit: 0 })),
        ...state.customerReceipts
          .filter((r) => r.customerId === viewCustomer.id)
          .map((r) => ({ date: r.date, ref: r.receiptNumber, type: `Receipt (${r.paymentMode})`, debit: 0, credit: r.amount })),
        ...state.creditNotes
          .filter((c) => c.customerId === viewCustomer.id)
          .map((c) => ({ date: c.date, ref: c.noteNumber, type: 'Credit Note', debit: 0, credit: c.grandTotal })),
      ].sort((a, b) => (a.date > b.date ? 1 : -1))
    : [];

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Manage individual travelers and B2B corporate clients, credit limits, and customer ledgers"
        actions={
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
          >
            <Plus className="w-3.5 h-3.5" /> Add Customer
          </button>
        }
      />

      <DataTable
        data={enriched.customers}
        columns={columns}
        searchPlaceholder="Search by name, company, mobile, GSTIN..."
        searchKeys={['name', 'companyName', 'mobile', 'email', 'gstin', 'pan']}
        filters={[
          { key: 'type', label: 'Types', options: ['Individual', 'Business'] },
          { key: 'status', label: 'Statuses', options: ['Active', 'Inactive'] },
        ]}
      />

      {/* Create / Edit Customer Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={form.id ? 'Edit Customer' : 'Add New Customer'}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="customer-form"
              className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              {form.id ? 'Save Changes' : 'Create Customer'}
            </button>
          </>
        }
      >
        <form id="customer-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Customer Type</label>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              <option value="Individual">Individual</option>
              <option value="Business">Business</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Customer Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Company Name</label>
            <input
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              placeholder="Optional for individual travelers"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mobile *</label>
            <input
              required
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
            <label className="block text-xs font-medium text-slate-700 mb-1">State (Place of Supply)</label>
            <select
              value={form.stateCode}
              onChange={(e) => setForm({ ...form, stateCode: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} - {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Billing Address</label>
            <input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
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
            <label className="block text-xs font-medium text-slate-700 mb-1">Credit Limit (INR)</label>
            <input
              type="number"
              min="0"
              value={form.creditLimit}
              onChange={(e) => setForm({ ...form, creditLimit: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Opening Balance (INR)</label>
            <input
              type="number"
              value={form.openingBalance}
              onChange={(e) => setForm({ ...form, openingBalance: e.target.value })}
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

      {/* View Customer Details & Ledger Modal */}
      <Modal
        open={Boolean(viewCustomer)}
        onClose={() => setViewCustomer(null)}
        title={viewCustomer ? viewCustomer.companyName || viewCustomer.name : ''}
        subtitle={viewCustomer ? `${viewCustomer.type} · ${viewCustomer.state} · Terms: ${viewCustomer.paymentTerms}` : ''}
        size="xl"
      >
        {viewCustomer && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <button
                type="button"
                onClick={() => setActiveTab('details')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                  activeTab === 'details' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Profile & Summary
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ledger')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                  activeTab === 'ledger' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Customer Ledger ({customerLedgerRows.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('bookings')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                  activeTab === 'bookings' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Bookings ({enriched.bookings.filter((b) => b.customerId === viewCustomer.id).length})
              </button>
            </div>

            {activeTab === 'details' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Total Billed</div>
                  <div className="font-mono-num font-semibold text-slate-900 mt-1">{formatINR(viewCustomer.totalBilled)}</div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Total Received</div>
                  <div className="font-mono-num font-semibold text-emerald-700 mt-1">{formatINR(viewCustomer.totalReceived)}</div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Outstanding</div>
                  <div className="font-mono-num font-semibold text-amber-700 mt-1">{formatINR(viewCustomer.outstanding)}</div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Credit Limit</div>
                  <div className="font-mono-num font-semibold text-slate-900 mt-1">{formatINR(viewCustomer.creditLimit)}</div>
                </div>
                <div className="col-span-2 sm:col-span-4 grid grid-cols-2 gap-3 pt-2 text-xs">
                  <div><span className="text-slate-500">Contact:</span> {viewCustomer.name} ({viewCustomer.mobile})</div>
                  <div><span className="text-slate-500">Email:</span> {viewCustomer.email || '-'}</div>
                  <div><span className="text-slate-500">GSTIN:</span> <span className="font-mono-num">{viewCustomer.gstin || 'Unregistered'}</span></div>
                  <div><span className="text-slate-500">PAN:</span> <span className="font-mono-num">{viewCustomer.pan || '-'}</span></div>
                  <div className="col-span-2"><span className="text-slate-500">Address:</span> {viewCustomer.address}, {viewCustomer.state}</div>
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
                      <th className="px-3 py-2 text-right">Debit (Dr)</th>
                      <th className="px-3 py-2 text-right">Credit (Cr)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customerLedgerRows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-mono-num">{formatDate(row.date)}</td>
                        <td className="px-3 py-2 font-mono-num font-medium">{row.ref}</td>
                        <td className="px-3 py-2">{row.type}</td>
                        <td className="px-3 py-2 text-right font-mono-num">{row.debit ? formatINR(row.debit) : '-'}</td>
                        <td className="px-3 py-2 text-right font-mono-num text-emerald-700">{row.credit ? formatINR(row.credit) : '-'}</td>
                      </tr>
                    ))}
                    {customerLedgerRows.length === 0 && (
                      <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">No ledger postings yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === 'bookings' && (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Booking #</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Service & Destination</th>
                      <th className="px-3 py-2 text-right">Selling Price</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {enriched.bookings
                      .filter((b) => b.customerId === viewCustomer.id)
                      .map((b) => (
                        <tr key={b.id}>
                          <td className="px-3 py-2 font-mono-num font-medium">{b.bookingNumber}</td>
                          <td className="px-3 py-2 font-mono-num">{formatDate(b.bookingDate)}</td>
                          <td className="px-3 py-2">{b.category} · {b.destination}</td>
                          <td className="px-3 py-2 text-right font-mono-num">{formatINR(b.sellingPrice)}</td>
                          <td className="px-3 py-2"><StatusLabel status={b.status} /></td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={() => deleteOrDeactivateCustomer(confirmTarget.id)}
        title={confirmTarget?.hasTransactions ? 'Deactivate Customer' : 'Delete Customer'}
        message={
          confirmTarget?.hasTransactions
            ? `${confirmTarget?.name} is linked to existing bookings or invoices and cannot be permanently deleted. Mark this customer as Inactive?`
            : `Permanently delete ${confirmTarget?.name}? This action cannot be undone.`
        }
        confirmLabel={confirmTarget?.hasTransactions ? 'Mark Inactive' : 'Delete'}
      />
    </div>
  );
}
