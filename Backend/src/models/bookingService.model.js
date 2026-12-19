import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';
import { TRAVEL_SERVICE_TYPES } from './enquiryItem.model.js';

const { Schema } = mongoose;

/**
 * Booking Service line item model (`booking_services` collection).
 *
 * Domain role: Represents an individual bookable travel component (Flight, Hotel, Visa, etc.)
 * within a `Booking`, tracking supplier cost, customer selling price, tax snapshot, and fulfillment status.
 *
 * References:
 * - Child of `booking_id` (`Booking`), scoped by `tenant_id` (`Tenant`).
 * - Optional links to `quotation_item_id` (`QuotationItem`) and `supplier_party_id` (`Party`).
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound indexes support filtering booking services by status and reconciling supplier payables.
 */
const bookingServiceSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      default: null,
    },
    booking_id: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      index: true,
    },
    quotation_item_id: {
      type: Schema.Types.ObjectId,
      ref: 'QuotationItem',
      default: null,
    },
    service_type: {
      type: String,
      required: true,
      enum: TRAVEL_SERVICE_TYPES,
    },
    supplier_party_id: {
      type: Schema.Types.ObjectId,
      ref: 'Party',
      default: null,
    },
    provider_name: {
      type: String,
      trim: true,
      default: '',
    },
    reference_number: {
      type: String,
      trim: true,
      default: '',
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    service_start_date: {
      type: Date,
      default: null,
    },
    service_end_date: {
      type: Date,
      default: null,
    },
    quantity: {
      type: Number,
      default: 1,
      min: 1,
    },
    cost_price: {
      type: Number,
      default: 0,
      min: 0,
    },
    selling_price: {
      type: Number,
      required: true,
      min: 0,
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },
    tax_rate: {
      type: Number,
      default: 0,
      min: 0,
    },
    tax_amount: {
      type: Number,
      default: 0,
      min: 0,
    },
    total_amount: {
      type: Number,
      required: true,
      min: 0,
    },
    service_status: {
      type: String,
      enum: ['pending', 'confirmed', 'ticketed', 'completed', 'cancelled'],
      default: 'confirmed',
    },
  },
  { pk: 'booking_service_id', collection: 'booking_services' }
);

// Optimize booking line-item status lookups and supplier-level service queries per tenant
bookingServiceSchema.index({ tenant_id: 1, booking_id: 1, service_status: 1 });
bookingServiceSchema.index({ tenant_id: 1, supplier_party_id: 1 });

export const BookingService =
  mongoose.models.BookingService || mongoose.model('BookingService', bookingServiceSchema);
