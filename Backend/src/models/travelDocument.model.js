/**
 * TravelDocument model (`travel_documents` collection).
 * Stores metadata for uploaded passenger/booking documents (passport, visa, ticket,
 * voucher, insurance) linked to `Booking` and optional `BookingPassenger`.
 * Binary blobs live in MongoDB GridFS (`storage_provider: 'gridfs'`), local disk, or S3.
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

const travelDocumentSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    branch_id: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    booking_id: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      index: true,
    },
    passenger_id: {
      type: Schema.Types.ObjectId,
      ref: 'BookingPassenger',
      default: null,
    },
    document_type: {
      type: String,
      required: true,
      enum: ['passport', 'visa', 'ticket', 'hotel_voucher', 'insurance', 'other'],
    },
    file_name: {
      type: String,
      required: true,
      trim: true,
    },
    mime_type: {
      type: String,
      trim: true,
      default: 'application/octet-stream',
    },
    file_size: {
      type: Number,
      default: 0,
      min: 0,
    },
    file_url: {
      type: String,
      required: true,
      trim: true,
    },
    storage_provider: {
      type: String,
      enum: ['gridfs', 'local', 's3', 'external'],
      default: 'gridfs',
    },
    storage_key: {
      type: String,
      trim: true,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    issue_date: {
      type: Date,
      default: null,
    },
    expiry_date: {
      type: Date,
      default: null,
    },
    uploaded_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    status: {
      type: String,
      enum: ['pending', 'verified', 'expired', 'archived'],
      default: 'pending',
    },
  },
  { pk: 'document_id', collection: 'travel_documents' }
);

travelDocumentSchema.index({ tenant_id: 1, branch_id: 1, booking_id: 1, document_type: 1 });
travelDocumentSchema.index({ tenant_id: 1, status: 1, expiry_date: 1 });

export const TravelDocument =
  mongoose.models.TravelDocument || mongoose.model('TravelDocument', travelDocumentSchema);
