import { useState } from 'react';
import { Plus, Eye, Trash2, FileText, Upload } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { formatDate, toISODate } from '../../utils/formatters.js';

const DOC_TYPES = ['Passport', 'Visa', 'Flight Ticket', 'Hotel Voucher', 'Insurance', 'Invoice', 'Vendor Bill', 'Payment Receipt'];

const EMPTY_DOC = {
  title: '',
  docType: 'Flight Ticket',
  bookingId: '',
  customerId: '',
  referenceNo: '',
  issueDate: toISODate(),
  expiryDate: '',
  fileName: '',
  fileSize: '',
  fileDataUrl: '',
  status: 'Verified',
  notes: '',
};

export default function TravelDocuments() {
  const { state, saveTravelDocument, deleteTravelDocument, showToast } = useERP();
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_DOC);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({
        ...prev,
        fileName: file.name,
        fileSize: `${Math.max(1, Math.round(file.size / 1024))} KB`,
        fileDataUrl: typeof reader.result === 'string' ? reader.result : '',
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      showToast('Document title is required.', 'error');
      return;
    }
    saveTravelDocument(form);
    setFormOpen(false);
  };

  const rows = state.travelDocuments.map((d) => {
    const cust = state.customers.find((c) => c.id === d.customerId);
    const bkg = state.bookings.find((b) => b.id === d.bookingId);
    return {
      ...d,
      customerName: cust?.companyName || cust?.name || '-',
      bookingNumber: bkg?.bookingNumber || '-',
    };
  });

  const columns = [
    {
      key: 'title',
      header: 'Document Title',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.title}</div>
          <div className="text-[11px] text-slate-500">{r.docType} · {r.fileName || 'Digital Record'}</div>
        </div>
      ),
    },
    { key: 'bookingNumber', header: 'Booking #', render: (r) => <span className="font-mono-num">{r.bookingNumber}</span> },
    { key: 'customerName', header: 'Customer' },
    { key: 'referenceNo', header: 'Ref / PNR / Visa #', render: (r) => <span className="font-mono-num">{r.referenceNo || '-'}</span> },
    { key: 'expiryDate', header: 'Valid / Expiry', render: (r) => <span className="font-mono-num">{formatDate(r.expiryDate)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setPreviewDoc(r)} className="p-1.5 rounded text-slate-500 hover:text-teal-700 hover:bg-slate-100" title="Preview Document">
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => setDeleteTarget(r)} className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-slate-100" title="Remove">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Travel Documents Vault"
        subtitle="Store and preview passports, visas, e-tickets, hotel vouchers, insurance policies, and billing proofs"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm({
                ...EMPTY_DOC,
                bookingId: state.bookings[0]?.id || '',
                customerId: state.customers[0]?.id || '',
              });
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
          >
            <Plus className="w-3.5 h-3.5" /> Upload Document
          </button>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        searchPlaceholder="Search document title, PNR, customer..."
        searchKeys={['title', 'docType', 'referenceNo', 'customerName', 'bookingNumber']}
        filters={[
          { key: 'docType', label: 'Types', options: DOC_TYPES },
          { key: 'status', label: 'Statuses', options: ['Verified', 'Pending Review'] },
        ]}
      />

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Upload Travel Document"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" form="doc-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">Save Document</button>
          </>
        }
      >
        <form id="doc-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Document Title *</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Dubai Visa Copy" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Document Type</label>
            <select value={form.docType} onChange={(e) => setForm({ ...form, docType: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              {DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Linked Booking</label>
            <select value={form.bookingId} onChange={(e) => setForm({ ...form, bookingId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              <option value="">None</option>
              {state.bookings.map((b) => <option key={b.id} value={b.id}>{b.bookingNumber} - {b.destination}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Customer</label>
            <select value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              {state.customers.map((c) => <option key={c.id} value={c.id}>{c.companyName || c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reference / PNR / Number</label>
            <input value={form.referenceNo} onChange={(e) => setForm({ ...form, referenceNo: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Issue Date</label>
            <input type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Expiry / Travel End Date</label>
            <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Attach File (Image / PDF)</label>
            <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-md cursor-pointer hover:bg-slate-50 text-xs text-slate-600">
              <Upload className="w-4 h-4 text-teal-600" />
              <span>{form.fileName ? `${form.fileName} (${form.fileSize})` : 'Choose file from device...'}</span>
              <input type="file" accept="image/*,.pdf" onChange={handleFileChange} className="hidden" />
            </label>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.title || 'Document Preview'}
        subtitle={previewDoc ? `${previewDoc.docType} · Ref: ${previewDoc.referenceNo || '-'}` : ''}
        size="lg"
      >
        {previewDoc && (
          <div className="space-y-4 text-xs">
            {previewDoc.fileDataUrl && previewDoc.fileDataUrl.startsWith('data:image') ? (
              <img src={previewDoc.fileDataUrl} alt={previewDoc.title} className="max-h-96 mx-auto rounded border border-slate-200" />
            ) : (
              <div className="p-8 bg-slate-50 border border-slate-200 rounded-md text-center space-y-2">
                <FileText className="w-10 h-10 text-teal-600 mx-auto" />
                <div className="font-semibold text-slate-900">{previewDoc.fileName || previewDoc.title}</div>
                <div className="text-slate-500">
                  {previewDoc.docType} · Booking: {previewDoc.bookingNumber} · Customer: {previewDoc.customerName}
                </div>
                <div className="text-slate-500">
                  Issue: {formatDate(previewDoc.issueDate)} · Valid Till: {formatDate(previewDoc.expiryDate)}
                </div>
                {previewDoc.notes && <div className="text-slate-600 pt-2">{previewDoc.notes}</div>}
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTravelDocument(deleteTarget.id)}
        title="Remove Travel Document"
        message={`Remove "${deleteTarget?.title}" from the document vault?`}
        confirmLabel="Remove"
      />
    </div>
  );
}
