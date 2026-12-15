import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Plus, Eye, Pencil, Trash2, Check, X, ArrowRightLeft, Printer } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { TRAVEL_CATEGORIES, formatDate, formatINR, round2, toISODate } from '../../utils/formatters.js';

function emptyQuotation(state) {
  return {
    date: toISODate(),
    validUntil: toISODate(new Date(Date.now() + 14 * 86400000)),
    customerId: state.customers[0]?.id || '',
    branchId: state.activeBranchId === 'ALL' ? 'BR-JAI' : state.activeBranchId,
    category: 'Holiday Package',
    destination: '',
    travelStartDate: toISODate(new Date(Date.now() + 20 * 86400000)),
    returnDate: toISODate(new Date(Date.now() + 25 * 86400000)),
    adults: 2,
    children: 0,
    vendorCost: 0,
    sellingPrice: 0,
    discount: 0,
    gstRate: 5,
    applyTcs: false,
    tcsRate: 0,
    status: 'Draft',
    notes: '',
  };
}

export default function Quotations() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    state,
    enriched,
    saveQuotation,
    deleteQuotationDraft,
    updateQuotationStatus,
    convertQuotationToBooking,
    showToast,
  } = useERP();

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(() => emptyQuotation(state));
  const [viewQtn, setViewQtn] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setForm(emptyQuotation(state));
      setFormOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, state]);

  const computeQuoteTotal = (q) => {
    const net = round2(Math.max(0, Number(q.sellingPrice || 0) - Number(q.discount || 0)));
    const gst = round2((net * Number(q.gstRate || 0)) / 100);
    const tcs = q.applyTcs ? round2(((net + gst) * Number(q.tcsRate || 5)) / 100) : 0;
    return { net, gst, tcs, total: round2(net + gst + tcs) };
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.destination.trim()) {
      showToast('Destination is required.', 'error');
      return;
    }
    saveQuotation({
      ...form,
      adults: Number(form.adults || 1),
      children: Number(form.children || 0),
      vendorCost: Number(form.vendorCost || 0),
      sellingPrice: Number(form.sellingPrice || 0),
      discount: Number(form.discount || 0),
      gstRate: Number(form.gstRate || 0),
      tcsRate: form.applyTcs ? Number(form.tcsRate || 5) : 0,
    });
    setFormOpen(false);
  };

  const rows = enriched.quotations.map((q) => {
    const cust = state.customers.find((c) => c.id === q.customerId);
    const calc = computeQuoteTotal(q);
    return {
      ...q,
      customerName: cust?.companyName || cust?.name || 'Customer',
      grandTotal: calc.total,
    };
  });

  const columns = [
    {
      key: 'quotationNumber',
      header: 'Quote #',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-mono-num font-semibold text-slate-900">{r.quotationNumber}</div>
          <div className="text-[11px] text-slate-500">Valid till {formatDate(r.validUntil)}</div>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer & Itinerary',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.customerName}</div>
          <div className="text-[11px] text-slate-500">{r.category} · {r.destination}</div>
        </div>
      ),
    },
    {
      key: 'travelStartDate',
      header: 'Travel Dates',
      render: (r) => <span className="font-mono-num text-[11px]">{formatDate(r.travelStartDate)} - {formatDate(r.returnDate)}</span>,
    },
    { key: 'grandTotal', header: 'Total Quote', align: 'right', sortable: true, render: (r) => formatINR(r.grandTotal) },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setViewQtn(r)} className="p-1.5 rounded text-slate-500 hover:text-teal-700 hover:bg-slate-100" title="View & Print">
            <Eye className="w-3.5 h-3.5" />
          </button>
          {r.status !== 'Converted' && (
            <button
              type="button"
              onClick={() => {
                setForm(r);
                setFormOpen(true);
              }}
              className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              title="Edit"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {(r.status === 'Draft' || r.status === 'Sent') && (
            <>
              <button type="button" onClick={() => updateQuotationStatus(r.id, 'Accepted')} className="p-1.5 rounded text-slate-500 hover:text-emerald-700 hover:bg-slate-100" title="Mark Accepted">
                <Check className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => updateQuotationStatus(r.id, 'Rejected')} className="p-1.5 rounded text-slate-500 hover:text-red-700 hover:bg-slate-100" title="Mark Rejected">
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {r.status !== 'Converted' && r.status !== 'Rejected' && (
            <button
              type="button"
              onClick={() => {
                const bId = convertQuotationToBooking(r.id);
                if (bId) navigate('/bookings');
              }}
              className="p-1.5 rounded text-slate-500 hover:text-blue-700 hover:bg-slate-100"
              title="Convert to Booking"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
            </button>
          )}
          {r.status !== 'Converted' && (
            <button type="button" onClick={() => setDeleteTarget(r)} className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-slate-100" title="Delete Draft">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const liveCalc = computeQuoteTotal(form);

  return (
    <div>
      <PageHeader
        title="Travel Quotations"
        subtitle="Create customer proposals, print PDFs, track acceptance, and convert directly into bookings"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(emptyQuotation(state));
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
          >
            <Plus className="w-3.5 h-3.5" /> Create Quotation
          </button>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        searchPlaceholder="Search quote #, customer, destination..."
        searchKeys={['quotationNumber', 'customerName', 'destination', 'category']}
        filters={[{ key: 'status', label: 'Statuses', options: ['Draft', 'Sent', 'Accepted', 'Rejected', 'Converted'] }]}
      />

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? `Edit Quotation ${form.quotationNumber}` : 'New Travel Quotation'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" form="qtn-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">Save Quotation</button>
          </>
        }
      >
        <form id="qtn-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Customer *</label>
            <select value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              {state.customers.map((c) => <option key={c.id} value={c.id}>{c.companyName || c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Travel Service</label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              {TRAVEL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Destination *</label>
            <input required value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              {['Draft', 'Sent', 'Accepted', 'Rejected'].map((s) => <option key={s} value={s}>{s}</option>)}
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
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Est. Vendor Cost (Internal)</label>
            <input type="number" min="0" value={form.vendorCost} onChange={(e) => setForm({ ...form, vendorCost: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Selling Price (INR)</label>
            <input type="number" min="0" value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Discount (INR)</label>
            <input type="number" min="0" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">GST %</label>
            <select value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num">
              {[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}
            </select>
          </div>
          <div className="sm:col-span-2 flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-md text-xs">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.applyTcs} onChange={(e) => setForm({ ...form, applyTcs: e.target.checked, tcsRate: e.target.checked ? 5 : 0 })} />
              Include Outbound TCS (5%)
            </label>
            <div className="font-mono-num font-semibold text-slate-900">
              Total Quotation Value: {formatINR(liveCalc.total)} (incl. GST {formatINR(liveCalc.gst)})
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Itinerary / Notes</label>
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
        </form>
      </Modal>

      {/* Printable Quotation Preview */}
      <Modal
        open={Boolean(viewQtn)}
        onClose={() => setViewQtn(null)}
        title={viewQtn ? `Quotation ${viewQtn.quotationNumber}` : ''}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md">
              <Printer className="w-3.5 h-3.5" /> Print / Save PDF
            </button>
          </>
        }
      >
        {viewQtn && (
          <div className="print-container p-4 border border-slate-200 rounded-md space-y-4 text-xs">
            <div className="flex justify-between items-start border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{state.company.name}</h2>
                <p className="text-slate-500">{state.company.address}, {state.company.city}</p>
                <p className="text-slate-500">GSTIN: {state.company.gstin} · {state.company.phone}</p>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold text-teal-700">TRAVEL QUOTATION</div>
                <div className="font-mono-num font-semibold">{viewQtn.quotationNumber}</div>
                <div className="text-slate-500">Date: {formatDate(viewQtn.date)} · Valid: {formatDate(viewQtn.validUntil)}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-slate-500 font-medium">Prepared For:</div>
                <div className="font-semibold text-slate-900">{viewQtn.customerName}</div>
              </div>
              <div>
                <div className="text-slate-500 font-medium">Trip Details:</div>
                <div>{viewQtn.category} to {viewQtn.destination}</div>
                <div>{formatDate(viewQtn.travelStartDate)} to {formatDate(viewQtn.returnDate)} ({viewQtn.adults}A, {viewQtn.children}C)</div>
              </div>
            </div>

            <table className="w-full border border-slate-200">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-left">Package / Service</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-3 py-2">{viewQtn.category} — {viewQtn.destination}</td>
                  <td className="px-3 py-2 text-right font-mono-num">{formatINR(viewQtn.sellingPrice)}</td>
                </tr>
                {viewQtn.discount > 0 && (
                  <tr>
                    <td className="px-3 py-2 text-slate-600">Special Discount</td>
                    <td className="px-3 py-2 text-right font-mono-num text-emerald-700">-{formatINR(viewQtn.discount)}</td>
                  </tr>
                )}
                <tr>
                  <td className="px-3 py-2">GST ({viewQtn.gstRate}%)</td>
                  <td className="px-3 py-2 text-right font-mono-num">{formatINR(computeQuoteTotal(viewQtn).gst)}</td>
                </tr>
                {viewQtn.applyTcs && (
                  <tr>
                    <td className="px-3 py-2">TCS ({viewQtn.tcsRate}% Illustrative)</td>
                    <td className="px-3 py-2 text-right font-mono-num">{formatINR(computeQuoteTotal(viewQtn).tcs)}</td>
                  </tr>
                )}
                <tr className="bg-slate-50 font-bold">
                  <td className="px-3 py-2">Estimated Grand Total</td>
                  <td className="px-3 py-2 text-right font-mono-num">{formatINR(viewQtn.grandTotal)}</td>
                </tr>
              </tbody>
            </table>

            {viewQtn.notes && <p className="text-slate-600">Notes: {viewQtn.notes}</p>}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteQuotationDraft(deleteTarget.id)}
        title="Delete Quotation"
        message={`Delete quotation ${deleteTarget?.quotationNumber}?`}
        confirmLabel="Delete"
      />
    </div>
  );
}
