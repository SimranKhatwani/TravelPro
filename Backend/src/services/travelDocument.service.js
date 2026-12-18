import { AppError } from '../utils/AppError.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  buildTenantStorageKey,
  getStorageProvider,
} from '../utils/storageProvider.js';
import { recordAuditLog } from './auditLog.service.js';
import { Booking } from '../models/booking.model.js';
import { BookingPassenger } from '../models/bookingPassenger.model.js';
import { Party } from '../models/party.model.js';
import { TravelDocument } from '../models/travelDocument.model.js';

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
    const initialKey = buildTenantStorageKey(tenantId, file.originalname);
    const stored = await provider.putObject({
      storageKey: initialKey,
      buffer: file.buffer,
      mimeType: file.mimetype,
      metadata: {
        tenantId: String(tenantId),
        bookingId: String(booking._id),
        documentType: document_type,
        originalName: file.originalname,
      },
    });
    storageKey = stored.storage_key;
    storageProviderName = stored.provider || provider.name;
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
    notes: String(payload.notes || '').trim(),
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

export async function createBatchTravelDocuments({
  tenantId,
  branchScope,
  actorUserId,
  files = [],
  payload = {},
}) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new AppError('At least one file is required for batch upload', 400, 'VALIDATION_ERROR');
  }

  const uploaded = [];
  for (const file of files) {
    const doc = await createTravelDocument({
      tenantId,
      branchScope,
      actorUserId,
      file,
      payload,
    });
    uploaded.push(doc);
  }
  return uploaded;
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
    .populate({
      path: 'booking_id',
      select: 'booking_number destination travel_start_date party_id',
      populate: { path: 'party_id', model: Party, select: 'party_name phone email' },
    })
    .populate({ path: 'passenger_id', select: 'passenger_name passenger_type' })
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

export async function updateTravelDocument({
  tenantId,
  documentId,
  branchScope,
  actorUserId,
  file = null,
  payload = {},
}) {
  const doc = await getTravelDocumentById({ tenantId, documentId, branchScope });

  if (payload.document_type !== undefined) {
    const allowedTypes = ['passport', 'visa', 'ticket', 'hotel_voucher', 'insurance', 'other'];
    if (!allowedTypes.includes(payload.document_type)) {
      throw new AppError('Invalid document_type', 400, 'VALIDATION_ERROR');
    }
    doc.document_type = payload.document_type;
  }

  if (payload.status !== undefined) {
    if (!['pending', 'verified', 'expired', 'archived'].includes(payload.status)) {
      throw new AppError('Invalid document status', 400, 'VALIDATION_ERROR');
    }
    doc.status = payload.status;
  }

  if (payload.issue_date !== undefined) {
    doc.issue_date = payload.issue_date || null;
  }
  if (payload.expiry_date !== undefined) {
    doc.expiry_date = payload.expiry_date || null;
  }
  if (payload.notes !== undefined) {
    doc.notes = String(payload.notes || '').trim();
  }
  if (payload.file_name !== undefined && !file) {
    const trimmedName = String(payload.file_name || '').trim();
    if (trimmedName) doc.file_name = trimmedName;
  }

  if (payload.passenger_id !== undefined) {
    if (!payload.passenger_id) {
      doc.passenger_id = null;
    } else {
      if (!isValidObjectId(payload.passenger_id)) {
        throw new AppError('Invalid passenger_id format', 400, 'INVALID_OBJECT_ID');
      }
      const pax = await BookingPassenger.findOne({
        _id: toObjectId(payload.passenger_id),
        booking_id: doc.booking_id,
      });
      if (!pax) {
        throw new AppError('Passenger does not belong to this booking', 400, 'INVALID_PASSENGER');
      }
      doc.passenger_id = pax._id;
    }
  }

  if (file) {
    if (!ALLOWED_DOCUMENT_MIME_TYPES.has(file.mimetype)) {
      throw new AppError(
        `Unsupported document MIME type: ${file.mimetype}`,
        400,
        'UNSUPPORTED_FILE_TYPE'
      );
    }

    const oldProvider = doc.storage_provider;
    const oldKey = doc.storage_key;

    const provider = getStorageProvider();
    const initialKey = buildTenantStorageKey(tenantId, file.originalname);
    const stored = await provider.putObject({
      storageKey: initialKey,
      buffer: file.buffer,
      mimeType: file.mimetype,
      metadata: {
        tenantId: String(tenantId),
        bookingId: String(doc.booking_id),
        documentType: doc.document_type,
        originalName: file.originalname,
        replacedDocumentId: String(doc._id),
      },
    });

    doc.file_name = file.originalname;
    doc.mime_type = file.mimetype;
    doc.file_size = file.size;
    doc.storage_provider = stored.provider || provider.name;
    doc.storage_key = stored.storage_key;
    doc.file_url = `/api/v1/travel-documents/${doc._id}/download`;

    if (oldKey && oldProvider !== 'external') {
      try {
        await getStorageProvider(oldProvider).deleteObject(oldKey);
      } catch {
        // Ignore cleanup failures for missing legacy blobs
      }
    }
  }

  await doc.save();

  await recordAuditLog({
    tenantId,
    branchId: doc.branch_id,
    userId: actorUserId,
    module: 'travel_operations',
    action: 'update_travel_document',
    entityType: 'TravelDocument',
    entityId: doc._id,
    summary: `Updated travel document ${doc.file_name} (${doc.storage_provider})`,
  });

  return doc.toJSON();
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
