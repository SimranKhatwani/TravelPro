/**
 * @fileoverview Travel & Client Documents Vault page in the Travel Operations module.
 * Groups passenger/booking documents collectively by booking, supports single and batch
 * multipart uploads to MongoDB GridFS, live authenticated Blob image/PDF previews,
 * metadata editing/re-upload, verification status updates, and file downloads.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileDown,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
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

const DOC_STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'verified', label: 'Verified' },
  { value: 'expired', label: 'Expired' },
  { value: 'archived', label: 'Archived' },
];

function formatDocType(type) {
  const match = DOC_TYPES.find((t) => t.value === type);
  return match ? match.label : String(type || 'Other').replace(/_/g, ' ');
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (!n) return '-';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Renders an authenticated GridFS image thumbnail via Blob URL (revoked on unmount)
 * or a clickable file-type tile for PDFs and non-image documents.
 */
function DocumentPreviewThumb({ doc, onClick }) {
  const isImage = String(doc?.mime_type || '').startsWith('image/');
  const [thumbUrl, setThumbUrl] = useState('');
  const [failed, setFailed] = useState(false);

  // Fetch authenticated Blob URL for the full-size image/PDF preview modal and revoke on cleanup
  useEffect(() => {
    if (!isImage || !doc?.document_id || doc.storage_provider === 'external') return undefined;
    let active = true;
    let createdUrl = '';

    api
      .openBlob(`/travel-documents/${doc.document_id}/view`)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setThumbUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [doc?.document_id, doc?.storage_key, doc?.mime_type, isImage]);

  if (isImage && thumbUrl && !failed) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full h-36 rounded-md overflow-hidden border border-slate-200 bg-slate-100 hover:border-teal-400 transition-colors cursor-pointer group relative"
        title="Click to view full image"
      >
        <img
          src={thumbUrl}
          alt={doc.file_name}
          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
        />
        <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-slate-900/75 text-white rounded">
          <Eye className="w-3 h-3" /> View
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full h-24 rounded-md border border-dashed border-slate-200 bg-slate-50 hover:bg-slate-100 flex flex-col items-center justify-center gap-1 text-slate-500 cursor-pointer"
      title="Click to preview document"
    >
      {isImage ? <ImageIcon className="w-6 h-6 text-teal-600" /> : <FileText className="w-6 h-6 text-slate-500" />}
      <span className="text-[11px] font-medium text-slate-600">
        {isImage && !failed ? 'Loading image preview...' : 'Click to view file'}
      </span>
    </button>
  );
}

/**
 * Travel Documents Vault component managing GridFS multi-document upload,
 * collective booking grouping, Blob preview modal, and edit/re-upload workflows.
 */
export default function TravelDocuments() {
  const { hasPermission, activeBranchId, scopeQuery, showToast } = useERP();
  const canCreate = hasPermission('travel_operations.create');
  const canEdit = hasPermission('travel_operations.edit');
  const canDelete = hasPermission('travel_operations.delete');

  const [rows, setRows] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Upload (single or multi-file) modal
  const [formOpen, setFormOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    booking_id: '',
    document_type: 'ticket',
    issue_date: '',
    expiry_date: '',
    notes: '',
    files: [],
  });

  // Collective booking document vault modal
  const [activeGroupBookingId, setActiveGroupBookingId] = useState('');

  // Full image / PDF preview modal
  const [previewDoc, setPreviewDoc] = useState(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Edit / Re-upload modal
  const [editDoc, setEditDoc] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    document_type: 'ticket',
    status: 'pending',
    issue_date: '',
    expiry_date: '',
    file_name: '',
    notes: '',
    file: null,
  });
  const [editLocalPreviewUrl, setEditLocalPreviewUrl] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);

  /** Loads travel documents (branch-scoped) and bookings for upload/grouping association. */
  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [docRes, bkgRes] = await Promise.all([
        api.get('/travel-documents', scopeQuery({ limit: 200 })),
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

  // Fetch authenticated Blob URL for the full-size image/PDF preview modal and revoke on cleanup
  useEffect(() => {
    loadData();
  }, [activeBranchId]);

  // Group individual document records by booking/client for the collective vault table
  const collectiveGroups = useMemo(() => {
    const map = new Map();
    for (const doc of rows) {
      const bId = String(doc.booking_id?.booking_id || doc.booking_id || doc.document_id);
      const bkgObj = doc.booking_id && typeof doc.booking_id === 'object' ? doc.booking_id : {};
      const matchedBooking = bookings.find((b) => String(b.booking_id) === bId);
      const clientName =
        bkgObj?.party_id?.party_name ||
        matchedBooking?.party_id?.party_name ||
        doc.passenger_id?.passenger_name ||
        '-';
      const bookingNumber = bkgObj?.booking_number || matchedBooking?.booking_number || '-';
      const destination = bkgObj?.destination || matchedBooking?.destination || '-';

      if (!map.has(bId)) {
        map.set(bId, {
          booking_id: bId,
          booking_number: bookingNumber,
          client_name: clientName,
          destination,
          documents: [],
          doc_types: new Set(),
          storage_providers: new Set(),
          verified_count: 0,
          pending_count: 0,
          latest_expiry: null,
          file_names_text: '',
          doc_types_text: '',
        });
      }

      const grp = map.get(bId);
      grp.documents.push(doc);
      grp.doc_types.add(doc.document_type);
      if (doc.storage_provider) grp.storage_providers.add(doc.storage_provider);
      if (doc.status === 'verified') grp.verified_count += 1;
      if (doc.status === 'pending') grp.pending_count += 1;
      if (doc.expiry_date) {
        const d = new Date(doc.expiry_date);
        if (!grp.latest_expiry || d > new Date(grp.latest_expiry)) {
          grp.latest_expiry = doc.expiry_date;
        }
      }
    }

    return Array.from(map.values()).map((grp) => ({
      ...grp,
      doc_count: grp.documents.length,
      doc_types_list: Array.from(grp.doc_types),
      storage_summary: Array.from(grp.storage_providers).join(', ').toUpperCase(),
      file_names_text: grp.documents.map((d) => d.file_name).join(' '),
      doc_types_text: Array.from(grp.doc_types).map(formatDocType).join(', '),
    }));
  }, [rows, bookings]);

  const activeGroup = useMemo(
    () => collectiveGroups.find((g) => g.booking_id === activeGroupBookingId) || null,
    [collectiveGroups, activeGroupBookingId]
  );

  // Fetch authenticated Blob URL for the full-size image/PDF preview modal and revoke on cleanup
  useEffect(() => {
    if (!previewDoc?.document_id) {
      setPreviewBlobUrl('');
      return undefined;
    }
    let active = true;
    let url = '';
    setLoadingPreview(true);
    api
      .openBlob(`/travel-documents/${previewDoc.document_id}/view`)
      .then((blobUrl) => {
        if (!active) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        url = blobUrl;
        setPreviewBlobUrl(blobUrl);
      })
      .catch((err) => {
        if (active) showToast(err.message || 'Unable to preview document', 'error');
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });

    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [previewDoc?.document_id, previewDoc?.storage_key]);

  // Fetch authenticated Blob URL for the full-size image/PDF preview modal and revoke on cleanup
  useEffect(() => {
    return () => {
      if (editLocalPreviewUrl) URL.revokeObjectURL(editLocalPreviewUrl);
    };
  }, [editLocalPreviewUrl]);

  /** Opens the upload modal pre-targeted to a specific booking (or first available). */
  const openUploadModal = (bookingId = '') => {
    setForm({
      booking_id: bookingId || bookings[0]?.booking_id || '',
      document_type: 'ticket',
      issue_date: '',
      expiry_date: '',
      notes: '',
      files: [],
    });
    setFormOpen(true);
  };

  /**
   * Uploads one file (`POST /travel-documents`) or multiple files (`POST /travel-documents/batch`)
   * via FormData into MongoDB GridFS, then opens that booking's collective vault modal.
   */
  const handleUpload = async (e) => {
    e.preventDefault();
    if (!form.files.length || !form.booking_id) {
      showToast('Booking and at least one file are required.', 'error');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('booking_id', form.booking_id);
      fd.append('document_type', form.document_type);
      if (form.issue_date) fd.append('issue_date', form.issue_date);
      if (form.expiry_date) fd.append('expiry_date', form.expiry_date);
      if (form.notes) fd.append('notes', form.notes);

      if (form.files.length === 1) {
        fd.append('file', form.files[0]);
        await api.upload('/travel-documents', fd);
        showToast('Document saved in database storage (GridFS)');
      } else {
        form.files.forEach((f) => fd.append('files', f));
        await api.upload('/travel-documents/batch', fd);
        showToast(`${form.files.length} documents saved in database storage (GridFS)`);
      }

      const targetBooking = form.booking_id;
      setFormOpen(false);
      setForm((p) => ({ ...p, files: [], notes: '' }));
      await loadData();
      setActiveGroupBookingId(targetBooking);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  /** Populates the edit/re-upload modal for an existing document and clears prior local previews. */
  const openEditModal = (doc) => {
    if (editLocalPreviewUrl) {
      URL.revokeObjectURL(editLocalPreviewUrl);
      setEditLocalPreviewUrl('');
    }
    setEditDoc(doc);
    setEditForm({
      document_type: doc.document_type || 'ticket',
      status: doc.status || 'pending',
      issue_date: doc.issue_date ? String(doc.issue_date).slice(0, 10) : '',
      expiry_date: doc.expiry_date ? String(doc.expiry_date).slice(0, 10) : '',
      file_name: doc.file_name || '',
      notes: doc.notes || '',
      file: null,
    });
  };

  /** Submits multipart metadata updates and optional replacement file to GridFS (`PUT /travel-documents/:id`). */
  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editDoc) return;
    setSavingEdit(true);
    try {
      const fd = new FormData();
      fd.append('document_type', editForm.document_type);
      fd.append('status', editForm.status);
      fd.append('issue_date', editForm.issue_date || '');
      fd.append('expiry_date', editForm.expiry_date || '');
      fd.append('notes', editForm.notes || '');
      if (!editForm.file && editForm.file_name) {
        fd.append('file_name', editForm.file_name);
      }
      if (editForm.file) {
        fd.append('file', editForm.file);
      }

      const res = await api.put(`/travel-documents/${editDoc.document_id}`, fd, {
        isMultipart: true,
      });
      showToast(
        editForm.file
          ? 'Document image/file replaced and updated in database'
          : 'Document details updated'
      );
      if (previewDoc?.document_id === editDoc.document_id && res?.data) {
        setPreviewDoc(res.data);
      }
      setEditDoc(null);
      if (editLocalPreviewUrl) {
        URL.revokeObjectURL(editLocalPreviewUrl);
        setEditLocalPreviewUrl('');
      }
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  /** Marks a pending travel document as `verified` via `PATCH .../status`. */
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
      key: 'client_name',
      header: 'Client & Booking',
      sortable: true,
      render: (grp) => (
        <div>
          <div className="font-semibold text-slate-900">{grp.client_name}</div>
          <div className="text-[11px] font-mono-num text-slate-600">
            {grp.booking_number}
            {grp.destination && grp.destination !== '-' ? ` · ${grp.destination}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'doc_count',
      header: 'Collective Documents',
      sortable: true,
      render: (grp) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200 rounded-full">
              <FolderOpen className="w-3 h-3" /> {grp.doc_count} {grp.doc_count === 1 ? 'Document' : 'Documents'}
            </span>
            {grp.doc_types_list.map((t) => (
              <span
                key={t}
                className="px-2 py-0.5 text-[10.5px] bg-slate-100 text-slate-700 rounded border border-slate-200"
              >
                {formatDocType(t)}
              </span>
            ))}
          </div>
          <div className="text-[11px] text-slate-500 truncate max-w-xs">
            {grp.documents.map((d) => d.file_name).join(', ')}
          </div>
        </div>
      ),
    },
    {
      key: 'latest_expiry',
      header: 'Expiry',
      render: (grp) => (
        <span className="font-mono-num">{grp.latest_expiry ? formatDate(grp.latest_expiry) : '-'}</span>
      ),
    },
    {
      key: 'status',
      header: 'Verification Status',
      render: (grp) => (
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {grp.verified_count > 0 && (
            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full font-medium">
              {grp.verified_count} Verified
            </span>
          )}
          {grp.pending_count > 0 && (
            <span className="px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-full font-medium">
              {grp.pending_count} Pending
            </span>
          )}
          {grp.verified_count === 0 && grp.pending_count === 0 && (
            <StatusLabel status={grp.documents[0]?.status || 'pending'} />
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (grp) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveGroupBookingId(grp.booking_id)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-teal-50 text-teal-800 border border-teal-200 rounded hover:bg-teal-100 cursor-pointer"
            title="View, edit, or delete all documents for this client & booking"
          >
            <Eye className="w-3.5 h-3.5" /> View ({grp.doc_count})
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => openUploadModal(grp.booking_id)}
              className="p-1.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
              title="Add Document(s) to this Booking"
            >
              <Plus className="w-3.5 h-3.5" />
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
        subtitle="Documents grouped collectively by client & booking, stored securely in MongoDB GridFS"
        actions={
          canCreate && (
            <button
              type="button"
              onClick={() => openUploadModal('')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Upload Documents
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={loadData} />

      <DataTable
        data={collectiveGroups}
        columns={columns}
        rowKey="booking_id"
        loading={loading}
        searchPlaceholder="Search client, booking #, file name, type..."
        searchKeys={['client_name', 'booking_number', 'destination', 'file_names_text', 'doc_types_text']}
      />

      {/* Collective Booking & Client Documents Modal */}
      <Modal
        open={Boolean(activeGroup)}
        onClose={() => setActiveGroupBookingId('')}
        title={`Documents — ${activeGroup?.booking_number || ''}`}
        subtitle={`Client: ${activeGroup?.client_name || '-'} · ${activeGroup?.doc_count || 0} ${
          activeGroup?.doc_count === 1 ? 'Document' : 'Documents'
        }`}
        size="xl"
      >
        {activeGroup && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded border border-slate-200">
              <div>
                <div className="font-semibold text-slate-900">
                  {activeGroup.client_name} · {activeGroup.booking_number}
                </div>
                <div className="text-[11px] text-slate-500">
                  Destination: {activeGroup.destination} · Collective view of all uploaded client/booking files
                </div>
              </div>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => openUploadModal(activeGroup.booking_id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 text-white font-medium rounded hover:bg-teal-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add More Documents
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeGroup.documents.map((doc) => (
                <div
                  key={doc.document_id}
                  className="border border-slate-200 rounded-lg p-3 bg-white flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <DocumentPreviewThumb doc={doc} onClick={() => setPreviewDoc(doc)} />

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate" title={doc.file_name}>
                          {doc.file_name}
                        </div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="font-medium text-teal-700">{formatDocType(doc.document_type)}</span>
                          <span>·</span>
                          <span className="font-mono-num uppercase">{doc.storage_provider}</span>
                          <span>·</span>
                          <span className="font-mono-num">{formatBytes(doc.file_size)}</span>
                        </div>
                      </div>
                      <StatusLabel status={doc.status} />
                    </div>

                    <div className="text-[11px] text-slate-500 flex flex-wrap gap-3 font-mono-num">
                      {doc.issue_date && <span>Issued: {formatDate(doc.issue_date)}</span>}
                      {doc.expiry_date && <span>Expiry: {formatDate(doc.expiry_date)}</span>}
                    </div>

                    {doc.notes && (
                      <div className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-100 break-words">
                        {doc.notes}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(doc)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-slate-100 text-slate-800 rounded hover:bg-slate-200 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" /> View
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditModal(doc)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 text-slate-700 rounded hover:bg-slate-50 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" /> Edit / Re-upload
                        </button>
                      )}
                      {canEdit && doc.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleVerify(doc.document_id)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Verify
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => api.download(`/travel-documents/${doc.document_id}/download`, doc.file_name)}
                        className="p-1.5 rounded text-teal-700 hover:bg-teal-50 cursor-pointer"
                        title="Download File"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(doc)}
                          className="p-1.5 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Delete Document"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Full Image / Document Viewer Modal */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.file_name || 'Document Preview'}
        subtitle={`${formatDocType(previewDoc?.document_type)} · Stored in ${String(
          previewDoc?.storage_provider || 'gridfs'
        ).toUpperCase()}`}
        size="xl"
      >
        {previewDoc && (
          <div className="space-y-4 text-xs">
            <div className="bg-slate-950/5 border border-slate-200 rounded-lg p-3 min-h-[260px] flex items-center justify-center overflow-hidden">
              {loadingPreview ? (
                <div className="text-slate-500">Loading document preview...</div>
              ) : previewBlobUrl && String(previewDoc.mime_type || '').startsWith('image/') ? (
                <img
                  src={previewBlobUrl}
                  alt={previewDoc.file_name}
                  className="max-h-[68vh] w-auto object-contain rounded shadow-xs"
                />
              ) : previewBlobUrl && previewDoc.mime_type === 'application/pdf' ? (
                <iframe
                  src={previewBlobUrl}
                  title={previewDoc.file_name}
                  className="w-full h-[65vh] rounded border border-slate-200 bg-white"
                />
              ) : (
                <div className="text-center space-y-2 py-8">
                  <FileText className="w-10 h-10 text-slate-400 mx-auto" />
                  <div className="text-slate-600">Preview is not available for this file format ({previewDoc.mime_type}).</div>
                  <button
                    type="button"
                    onClick={() => api.download(`/travel-documents/${previewDoc.document_id}/download`, previewDoc.file_name)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 text-white rounded cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" /> Download File
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-3 text-slate-600 font-mono-num">
                <StatusLabel status={previewDoc.status} />
                <span>Size: {formatBytes(previewDoc.file_size)}</span>
                {previewDoc.expiry_date && <span>Expiry: {formatDate(previewDoc.expiry_date)}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openEditModal(previewDoc)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Edit / Re-upload
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => api.download(`/travel-documents/${previewDoc.document_id}/download`, previewDoc.file_name)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" /> Download
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(previewDoc)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-rose-200 bg-rose-50 text-rose-700 rounded hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Upload Single or Multiple Documents Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Upload Client & Travel Documents"
        subtitle="Select one or multiple images/PDFs to store collectively in MongoDB GridFS"
        size="md"
      >
        <form onSubmit={handleUpload} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Linked Booking &amp; Client *</label>
            <select
              required
              value={form.booking_id}
              onChange={(e) => setForm({ ...form, booking_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              <option value="">Select Booking</option>
              {bookings.map((b) => (
                <option key={b.booking_id} value={b.booking_id}>
                  {b.booking_number} · {b.party_id?.party_name || 'Customer'} ({b.destination || '-'})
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
              {DOC_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Issue Date</label>
              <input
                type="date"
                value={form.issue_date}
                onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Expiry Date</label>
              <input
                type="date"
                value={form.expiry_date}
                onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Notes</label>
            <input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Optional passenger or document notes"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Select File(s) — Images / PDF / Docs *
            </label>
            <label className="flex items-center gap-2 px-3 py-3 border border-dashed border-slate-300 rounded-md cursor-pointer hover:bg-slate-50">
              <Upload className="w-4 h-4 text-teal-600 shrink-0" />
              <span className="text-slate-700">
                {form.files.length === 0
                  ? 'Choose 1 or multiple images / PDF files...'
                  : form.files.length === 1
                  ? form.files[0].name
                  : `${form.files.length} files selected (${form.files.map((f) => f.name).join(', ')})`}
              </span>
              <input
                type="file"
                multiple
                required
                accept="image/*,.pdf,.doc,.docx,.txt"
                className="hidden"
                onChange={(e) => setForm({ ...form, files: Array.from(e.target.files || []) })}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-3.5 py-2 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700 disabled:opacity-60 cursor-pointer"
            >
              {uploading
                ? 'Uploading to GridFS...'
                : form.files.length > 1
                ? `Upload ${form.files.length} Files`
                : 'Upload File'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit & Re-upload Modal */}
      <Modal
        open={Boolean(editDoc)}
        onClose={() => {
          setEditDoc(null);
          if (editLocalPreviewUrl) {
            URL.revokeObjectURL(editLocalPreviewUrl);
            setEditLocalPreviewUrl('');
          }
        }}
        title={`Edit Document — ${editDoc?.file_name || ''}`}
        subtitle="Update document details, replace/re-upload the image in GridFS, or delete"
        size="md"
      >
        {editDoc && (
          <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Document Type *</label>
                <select
                  value={editForm.document_type}
                  onChange={(e) => setEditForm({ ...editForm, document_type: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  {DOC_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  {DOC_STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!editForm.file && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">File Display Name</label>
                <input
                  required
                  value={editForm.file_name}
                  onChange={(e) => setEditForm({ ...editForm, file_name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Issue Date</label>
                <input
                  type="date"
                  value={editForm.issue_date}
                  onChange={(e) => setEditForm({ ...editForm, issue_date: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Expiry Date</label>
                <input
                  type="date"
                  value={editForm.expiry_date}
                  onChange={(e) => setEditForm({ ...editForm, expiry_date: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Notes</label>
              <input
                value={editForm.notes}
                onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                placeholder="Optional document notes"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Re-upload / Replace Image or File (Optional)
              </label>
              <label className="flex items-center gap-2 px-3 py-2.5 border border-dashed border-slate-300 rounded-md cursor-pointer hover:bg-slate-50">
                <Upload className="w-4 h-4 text-teal-600 shrink-0" />
                <span className="truncate">
                  {editForm.file ? `Replace with: ${editForm.file.name}` : 'Choose new file to replace current file...'}
                </span>
                <input
                  type="file"
                  accept="image/*,.pdf,.doc,.docx,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const nextFile = e.target.files?.[0] || null;
                    if (editLocalPreviewUrl) URL.revokeObjectURL(editLocalPreviewUrl);
                    setEditLocalPreviewUrl(
                      nextFile && nextFile.type.startsWith('image/') ? URL.createObjectURL(nextFile) : ''
                    );
                    setEditForm((prev) => ({ ...prev, file: nextFile }));
                  }}
                />
              </label>
              {editLocalPreviewUrl && (
                <img
                  src={editLocalPreviewUrl}
                  alt="Replacement preview"
                  className="mt-2 h-28 rounded border border-slate-200 object-contain"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              <div>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = editDoc;
                      setEditDoc(null);
                      setDeleteTarget(target);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 border border-rose-200 bg-rose-50 text-rose-700 rounded-md hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditDoc(null)}
                  className="px-3.5 py-2 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700 disabled:opacity-60 cursor-pointer"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Travel Document"
        message={`Permanently delete ${deleteTarget?.file_name} from database storage?`}
        confirmLabel="Delete File"
        onConfirm={async () => {
          try {
            await api.delete(`/travel-documents/${deleteTarget.document_id}`);
            if (previewDoc?.document_id === deleteTarget.document_id) {
              setPreviewDoc(null);
            }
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
