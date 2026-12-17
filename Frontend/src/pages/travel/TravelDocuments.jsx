import { useEffect, useState } from 'react';
import { Plus, FileDown, Trash2, Upload, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { formatDate } from '../../utils/formatters.js';

const DOC_TYPES = [
  { value: 'passport', label: 'Passport' },
  { value: 'visa', label: 'Visa Document' },
  { value: 'ticket', label: 'Flight / Travel Ticket' },
  { value: 'hotel_voucher', label: 'Hotel Voucher' },
  { value: 'insurance', label: 'Travel Insurance' },
  { value: 'other', label: 'Other Document' },
];

export default function TravelDocuments() {
  const { hasPermission, activeBranchId, scopeQuery, showToast } = useERP();
  const canCreate = hasPermission('travel_operations.create');
  const canEdit = hasPermission('travel_operations.edit');
  const canDelete = hasPermission('travel_operations.delete');

  const [rows, setRows] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    booking_id: '',
    document_type: 'ticket',
    issue_date: '',
    expiry_date: '',
    file: null,
  });
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [docRes, bkgRes] = await Promise.all([
        api.get('/travel-documents', scopeQuery({ limit: 100 })),
        api.get('/bookings', { limit: 100 }).catch(() => ({ data: [] })),
      ]);
      setRows(Array.isArray(docRes?.data) ? docRes.data : []);
      const bList = Array.isArray(bkgRes?.data) ? bkgRes.data : [];
      setBookings(bList);
      if (bList[0] && !form.booking_id) {
        setForm((p) => ({ ...p, booking_id: bList[0].booking_id }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeBranchId]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!form.file || !form.booking_id) {
      showToast('Booking and file selection are required.', 'error');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('booking_id', form.booking_id);
      fd.append('document_type', form.document_type);
      if (form.issue_date) fd.append('issue_date', form.issue_date);
      if (form.expiry_date) fd.append('expiry_date', form.expiry_date);
      fd.append('file', form.file);

      await api.upload('/travel-documents', fd);
      showToast('Travel document uploaded to secure tenant storage');
      setFormOpen(false);
      setForm((p) => ({ ...p, file: null }));
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleVerify = async (docId) => {
    try {
      await api.patch(`/travel-documents/${docId}/status`, { status: 'verified' });
      showToast('Document marked as verified');
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const columns = [
    {
      key: 'file_name',
      header: 'File Name',
      sortable: true,
      render: (r) => <span className="font-medium text-slate-900">{r.file_name}</span>,
    },
    {
      key: 'document_type',
      header: 'Type',
      sortable: true,
      render: (r) => <span className="capitalize">{String(r.document_type).replace(/_/g, ' ')}</span>,
    },
    {
      key: 'booking',
      header: 'Booking #',
      render: (r) => (
        <span className="font-mono-num text-slate-700">{r.booking_id?.booking_number || '-'}</span>
      ),
    },
    {
      key: 'storage_provider',
      header: 'Storage',
      render: (r) => <span className="uppercase text-[11px] font-mono-num">{r.storage_provider}</span>,
    },
    {
      key: 'expiry_date',
      header: 'Expiry',
      render: (r) => <span className="font-mono-num">{r.expiry_date ? formatDate(r.expiry_date) : '-'}</span>,
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => api.download(`/travel-documents/${r.document_id}/download`, r.file_name)}
            className="p-1.5 rounded text-teal-700 hover:bg-teal-50"
            title="Authorized Download"
          >
            <FileDown className="w-3.5 h-3.5" />
          </button>
          {canEdit && r.status === 'pending' && (
            <button
              type="button"
              onClick={() => handleVerify(r.document_id)}
              className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50"
              title="Mark Verified"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              className="p-1.5 rounded text-red-600 hover:bg-red-50"
              title="Delete Document"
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
        title="Travel & Client Documents Vault"
        subtitle="Tenant-isolated document storage supporting local & S3 drivers with authorized downloads"
        actions={
          canCreate && (
            <button
              type="button"
              onClick={() => setFormOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> Upload Document
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={loadData} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="document_id"
        loading={loading}
        searchPlaceholder="Search file name, document type..."
        searchKeys={['file_name', 'document_type']}
      />

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Upload Travel Document" size="md">
        <form onSubmit={handleUpload} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Linked Booking *</label>
            <select
              required
              value={form.booking_id}
              onChange={(e) => setForm({ ...form, booking_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              <option value="">Select Booking</option>
              {bookings.map((b) => (
                <option key={b.booking_id} value={b.booking_id}>
                  {b.booking_number} · {b.destination}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Document Type *</label>
            <select
              value={form.document_type}
              onChange={(e) => setForm({ ...form, document_type: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              {DOC_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Issue Date</label>
              <input type="date" value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Expiry Date</label>
              <input type="date" value={form.expiry_date} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Select File (PDF / Image / Doc) *</label>
            <label className="flex items-center gap-2 px-3 py-2.5 border border-dashed border-slate-300 rounded-md cursor-pointer hover:bg-slate-50">
              <Upload className="w-4 h-4 text-teal-600" />
              <span>{form.file ? form.file.name : 'Choose file to upload...'}</span>
              <input
                type="file"
                required
                className="hidden"
                onChange={(e) => setForm({ ...form, file: e.target.files?.[0] || null })}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={uploading} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700 disabled:opacity-60">
              {uploading ? 'Uploading...' : 'Upload File'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Travel Document"
        message={`Permanently delete ${deleteTarget?.file_name} from storage?`}
        confirmLabel="Delete File"
        onConfirm={async () => {
          try {
            await api.delete(`/travel-documents/${deleteTarget.document_id}`);
            showToast('Travel document deleted');
            await loadData();
          } catch (err) {
            showToast(err.message, 'error');
          }
        }}
      />
    </div>
  );
}
