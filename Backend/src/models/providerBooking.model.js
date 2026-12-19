/**
 * ProviderBooking model (`provider_bookings` collection).
 * Tracks external booking references, request/response metadata, sync status,
 * and retry history linking an internal `Booking` to a tenant's `CompanyIntegration`
 * and global `BookingProvider`.
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

const providerBookingSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    provider_id: {
      type: Schema.Types.ObjectId,
      ref: 'BookingProvider',
      required: true,
    },
    integration_id: {
      type: Schema.Types.ObjectId,
      ref: 'CompanyIntegration',
      required: true,
    },
    booking_id: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      index: true,
    },
    external_reference: {
      type: String,
      trim: true,
      default: '',
    },
    request_metadata: {
      type: Schema.Types.Mixed,
      default: () => ({}),
    },
    response_metadata: {
      type: Schema.Types.Mixed,
      default: () => ({}),
    },
    sync_status: {
      type: String,
      enum: ['pending', 'synced', 'failed', 'cancelled'],
      default: 'pending',
    },
    retry_count: {
      type: Number,
      default: 0,
      min: 0,
    },
    last_error: {
      type: String,
      default: '',
    },
    last_sync_at: {
      type: Date,
      default: null,
    },
  },
  { pk: 'provider_booking_id', collection: 'provider_bookings' }
);

providerBookingSchema.index({ tenant_id: 1, booking_id: 1, provider_id: 1 });

export const ProviderBooking =
  mongoose.models.ProviderBooking || mongoose.model('ProviderBooking', providerBookingSchema);
