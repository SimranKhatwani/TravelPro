import { AppError } from '../../utils/AppError.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../../utils/objectId.js';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  buildTenantStorageKey,
  getStorageProvider,
} from '../../utils/storageProvider.js';
import { recordAuditLog } from '../auditLogs/auditLog.service.js';
import { Booking } from '../bookings/booking.model.js';
import { BookingPassenger } from '../bookings/bookingPassenger.model.js';
import { TravelDocument } from './travelDocument.model.js';

export async function createTravelDocument({
  tenantId,
  branchScope,
  actorUserId,
  file = null,
  payload = {},
}) {
  const { booking_id, passenger_id = null, document_type, issue_date = null, expiry_date = null } =
    payload;

  if (!booking_id || !document_type) {
    throw new AppError('booking_id and document_type are required', 400, 'VALIDATION_ERROR');
  }
  if (!isValidObjectId(booking_id)) {
    throw new AppError('Invalid booking_id format', 400, 'INVALID_OBJECT_ID');
  }

  const booking = await Booking.findOne({
    _id: toObjectId(booking_id),
    tenant_id: toObjectId(tenantId),
  });
  if (!booking) throw new AppError('Booking not found in this tenant', 404, 'BOOKING_NOT_FOUND');
  if (branchScope && !sameObjectId(booking.branch_id, branchScope)) {
    throw new AppError('Forbidden: booking belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  let passengerIdObj = null;
  if (passenger_id) {
    if (!isValidObjectId(passenger_id)) {
      throw new AppError('Invalid passenger_id format', 400, 'INVALID_OBJECT_ID');
    }
    const pax = await BookingPassenger.findOne({
      _id: toObjectId(passenger_id),
      booking_id: booking._id,
    });
    if (!pax) {
      throw new AppError('Passenger does not belong to this booking', 400, 'INVALID_PASSENGER');
    }
    passengerIdObj = pax._id;
  }

  let storageProviderName = 'external';
  let storageKey = '';
  let fileUrl = payload.file_url || '';
  let fileName = payload.file_name || '';
  let mimeType = payload.mime_type || 'application/octet-stream';
  let fileSize = Number(payload.file_size || 0);

  if (file) {
    if (!ALLOWED_DOCUMENT_MIME_TYPES.has(file.mimetype)) {
      throw new AppError(
        `Unsupported document MIME type: ${file.mimetype}`,
        400,
        'UNSUPPORTED_FILE_TYPE'
      );
    }
    const provider = getStorageProvider();
    storageKey = buildTenantStorageKey(tenantId, file.originalname);
    await provider.putObject({
      storageKey,
      buffer: file.buffer,
      mimeType: file.mimetype,
    });
    storageProviderName = provider.name;
    fileName = file.originalname;
    mimeType = file.mimetype;
    fileSize = file.size;
    fileUrl = `/api/v1/travel-documents/stored/${storageKey}`;
  }

  if (!fileUrl || !fileName) {
    throw new AppError(
      'Either a multipart file upload or file_url + file_name must be provided',
      400,
      'VALIDATION_ERROR'
    );
  }

  const doc = await TravelDocument.create({
    tenant_id: toObjectId(tenantId),
    branch_id: booking.branch_id,
    booking_id: booking._id,
    passenger_id: passengerIdObj,
    document_type,
    file_name: fileName,
    mime_type: mimeType,
    file_size: fileSize,
    file_url: fileUrl,
    storage_provider: storageProviderName,
    storage_key: storageKey,
    issue_date: issue_date || null,
    expiry_date: expiry_date || null,
    uploaded_by: toObjectId(actorUserId),
    status: payload.status || 'pending',
  });

  if (file) {
    doc.file_url = `/api/v1/travel-documents/${doc._id}/download`;
    await doc.save();
  }

  await recordAuditLog({
    tenantId,
    branchId: booking.branch_id,
    userId: actorUserId,
    module: 'travel_operations',
    action: 'upload_travel_document',
    entityType: 'TravelDocument',
    entityId: doc._id,
    summary: `Uploaded ${doc.document_type} document (${storageProviderName}) for booking ${booking.booking_number}`,
  });

  return doc.toJSON();
}

export async function listTravelDocuments({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  if (queryParams.booking_id && isValidObjectId(queryParams.booking_id)) {
    filter.booking_id = toObjectId(queryParams.booking_id);
  }
  if (queryParams.document_type) filter.document_type = queryParams.document_type;
  if (queryParams.status) filter.status = queryParams.status;

  const docs = await TravelDocument.find(filter)
    .populate({ path: 'booking_id', select: 'booking_number' })
    .populate({ path: 'passenger_id', select: 'passenger_name' })
    .sort({ createdAt: -1 });
  return docs.map((d) => d.toJSON());
}

export async function getTravelDocumentById({ tenantId, documentId, branchScope }) {
  const doc = await TravelDocument.findOne({
    _id: toObjectId(documentId),
    tenant_id: toObjectId(tenantId),
  });
  if (!doc) throw new AppError('Travel document not found', 404, 'DOCUMENT_NOT_FOUND');
  if (branchScope && !sameObjectId(doc.branch_id, branchScope)) {
    throw new AppError('Forbidden: document belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  return doc;
}

export async function downloadTravelDocumentBuffer({ tenantId, documentId, branchScope }) {
  const doc = await getTravelDocumentById({ tenantId, documentId, branchScope });
  if (!doc.storage_key || doc.storage_provider === 'external') {
    throw new AppError('Document is stored externally or missing storage key', 404, 'FILE_NOT_FOUND');
  }

  const provider = getStorageProvider(doc.storage_provider);
  const buffer = await provider.getObjectBuffer(doc.storage_key);
  return {
    buffer,
    fileName: doc.file_name,
    mimeType: doc.mime_type || 'application/octet-stream',
  };
}

export async function updateTravelDocumentStatus({
  tenantId,
  documentId,
  branchScope,
  actorUserId,
  status,
}) {
  if (!['pending', 'verified', 'expired', 'archived'].includes(status)) {
    throw new AppError('Invalid document status', 400, 'VALIDATION_ERROR');
  }
  const doc = await getTravelDocumentById({ tenantId, documentId, branchScope });
  doc.status = status;
  await doc.save();

  await recordAuditLog({
    tenantId,
    branchId: doc.branch_id,
    userId: actorUserId,
    module: 'travel_operations',
    action: 'update_document_status',
    entityType: 'TravelDocument',
    entityId: doc._id,
    summary: `Travel document ${doc.file_name} marked as ${status}`,
  });

  return doc.toJSON();
}

export async function deleteTravelDocument({ tenantId, documentId, branchScope, actorUserId }) {
  const doc = await getTravelDocumentById({ tenantId, documentId, branchScope });

  if (doc.storage_key && doc.storage_provider !== 'external') {
    const provider = getStorageProvider(doc.storage_provider);
    await provider.deleteObject(doc.storage_key);
  }

  await TravelDocument.deleteOne({ _id: doc._id, tenant_id: toObjectId(tenantId) });

  await recordAuditLog({
    tenantId,
    branchId: doc.branch_id,
    userId: actorUserId,
    module: 'travel_operations',
    action: 'delete_travel_document',
    entityType: 'TravelDocument',
    entityId: doc._id,
    summary: `Deleted travel document ${doc.file_name}`,
  });

  return { deleted: true, document_id: doc._id };
}
