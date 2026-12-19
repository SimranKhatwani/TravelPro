/**
 * Payment model (`payments` collection).
 * Records booking-level Demo Payment attempts, unique references, receipt numbers,
 * and idempotency keys. Stores only non-sensitive display metadata (`payment_details`)
 * — never raw card numbers, CVV, UPI PINs, or banking passwords.
 * Links to `Booking`, `SalesInvoice`, `Party`, and the resulting `FinancialTransaction`.
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

export const DEMO_PAYMENT_METHODS = [
  'UPI',
  'Credit Card',
  'Debit Card',
  'Net Banking',
  'Cash',
  'Bank Transfer',
];

export const PAYMENT_STATUSES = [
  'PENDING',
  'SUCCESS',
  'FAILED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
];

const paymentSchema = createEntitySchema(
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
    booking_id: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      index: true,
    },
    invoice_id: {
      type: Schema.Types.ObjectId,
      ref: 'SalesInvoice',
      default: null,
    },
    party_id: {
      type: Schema.Types.ObjectId,
      ref: 'Party',
      required: true,
    },
    financial_transaction_id: {
      type: Schema.Types.ObjectId,
      ref: 'FinancialTransaction',
      default: null,
    },
    payment_reference: {
      type: String,
      required: true,
      trim: true,
    },
    receipt_number: {
      type: String,
      trim: true,
      default: '',
    },
    idempotency_key: {
      type: String,
      trim: true,
      default: null,
    },
    payment_mode_env: {
      type: String,
      enum: ['demo'],
      default: 'demo',
      required: true,
    },
    is_demo: {
      type: Boolean,
      default: true,
    },
    payment_method: {
      type: String,
      required: true,
      enum: DEMO_PAYMENT_METHODS,
    },
    payment_method_hint: {
      type: String,
      trim: true,
      default: '',
    },
    payment_details: {
      type: Schema.Types.Mixed,
      default: () => ({}),
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'INR',
      enum: ['INR', 'USD', 'EUR', 'GBP', 'AED'],
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    refunded_amount: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'PENDING',
    },
    failure_reason: {
      type: String,
      trim: true,
      default: '',
    },
    gateway_simulation: {
      type: Schema.Types.Mixed,
      default: null,
    },
    paid_at: {
      type: Date,
      default: null,
    },
    created_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    processed_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { pk: 'payment_id', collection: 'payments' }
);

paymentSchema.index({ tenant_id: 1, payment_reference: 1 }, { unique: true });
paymentSchema.index(
  { tenant_id: 1, idempotency_key: 1 },
  { unique: true, partialFilterExpression: { idempotency_key: { $type: 'string' } } }
);
paymentSchema.index({ tenant_id: 1, booking_id: 1, status: 1 });

export const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
