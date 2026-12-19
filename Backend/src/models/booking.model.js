import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/** Embedded status transition audit entry stored within a booking's `status_history` array. */
const bookingStatusHistorySchema = new Schema(
  {
    status: { type: String, required: true },
    changed_at: { type: Date, default: Date.now },
    changed_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    remark: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

/**
 * Booking model (`bookings` collection).
 *
 * Domain role: Core operational travel order created directly or converted from an `Enquiry`/`Quotation`.
 * Aggregates commercial totals, payment/balance tracking, and status audit history.
 *
 * References:
 * - Tenant-scoped via `tenant_id` (`Tenant`) and optional `branch_id` (`Branch`).
 * - Links to `party_id` (`Party`), `enquiry_id` (`Enquiry`), `quotation_id` (`Quotation`), `assigned_employee_id` (`Employee`), and `created_by` (`User`).
 * - Parent to `BookingPassenger`, `BookingService`, `TravelDocument`, `ProviderBooking`, `Payment`, and `Commission`.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound unique index `(tenant_id, booking_number)` prevents duplicate booking codes within a tenant.
 * - `status_history` preserves an append-only timeline across `pending` -> `confirmed` -> `in_progress` -> `completed` / `cancelled`.
 */
const bookingSchema = createEntitySchema(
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
      index: true,
    },
    booking_number: {
      type: String,
      required: true,
      trim: true,
    },
    party_id: {
      type: Schema.Types.ObjectId,
      ref: 'Party',
      required: true,
    },
    enquiry_id: {
      type: Schema.Types.ObjectId,
      ref: 'Enquiry',
      default: null,
    },
    quotation_id: {
      type: Schema.Types.ObjectId,
      ref: 'Quotation',
      default: null,
    },
    assigned_employee_id: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      default: null,
    },
    booking_date: {
      type: Date,
      default: Date.now,
    },
    travel_start_date: {
      type: Date,
      default: null,
    },
    travel_end_date: {
      type: Date,
      default: null,
    },
    destination: {
      type: String,
      trim: true,
      default: '',
    },
    booking_status: {
      type: String,
      enum: ['pending', 'confirmed', 'in_progress', 'completed', 'cancelled'],
      default: 'confirmed',
    },
    subtotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },
    taxes: {
      type: Number,
      default: 0,
      min: 0,
    },
    total_amount: {
      type: Number,
      default: 0,
      min: 0,
    },
    amount_paid: {
      type: Number,
      default: 0,
      min: 0,
    },
    balance_amount: {
      type: Number,
      default: 0,
      min: 0,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    status_history: {
      type: [bookingStatusHistorySchema],
      default: [],
    },
    created_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { pk: 'booking_id', collection: 'bookings' }
);

// Enforce unique booking numbers per tenant and optimize branch/status operational boards
bookingSchema.index({ tenant_id: 1, booking_number: 1 }, { unique: true });
bookingSchema.index({ tenant_id: 1, branch_id: 1, booking_status: 1 });

export const Booking = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
