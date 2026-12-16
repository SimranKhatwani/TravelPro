import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

const bookingStatusHistorySchema = new Schema(
  {
    status: { type: String, required: true },
    changed_at: { type: Date, default: Date.now },
    changed_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    remark: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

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

bookingSchema.index({ tenant_id: 1, booking_number: 1 }, { unique: true });
bookingSchema.index({ tenant_id: 1, branch_id: 1, booking_status: 1 });

export const Booking = mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
