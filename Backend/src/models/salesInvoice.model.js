/**
 * SalesInvoice model (`sales_invoices` collection).
 * Tenant- and branch-scoped customer tax invoice header linked to `Party` and
 * optionally `Booking`. Captures GST breakup, TCS (`tcs_rate`/`tcs_amount`),
 * rounding, `amount_paid`, `credited_amount`, and live `outstanding_amount`.
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

const salesInvoiceSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    invoice_number: { type: String, required: true, trim: true },
    party_id: { type: Schema.Types.ObjectId, ref: 'Party', required: true },
    booking_id: { type: Schema.Types.ObjectId, ref: 'Booking', default: null },
    invoice_date: { type: Date, default: Date.now },
    due_date: { type: Date, default: null },
    place_of_supply: { type: String, trim: true, default: '' },
    is_intra_state: { type: Boolean, default: true },
    subtotal: { type: Number, default: 0, min: 0 },
    discount_amount: { type: Number, default: 0, min: 0 },
    taxable_amount: { type: Number, default: 0, min: 0 },
    cgst_amount: { type: Number, default: 0, min: 0 },
    sgst_amount: { type: Number, default: 0, min: 0 },
    igst_amount: { type: Number, default: 0, min: 0 },
    total_tax: { type: Number, default: 0, min: 0 },
    tcs_rate: { type: Number, default: 0, min: 0 },
    tcs_amount: { type: Number, default: 0, min: 0 },
    round_off: { type: Number, default: 0 },
    grand_total: { type: Number, default: 0, min: 0 },
    amount_paid: { type: Number, default: 0, min: 0 },
    credited_amount: { type: Number, default: 0, min: 0 },
    outstanding_amount: { type: Number, default: 0, min: 0 },
    invoice_status: {
      type: String,
      enum: ['draft', 'issued', 'partially_paid', 'paid', 'overdue', 'cancelled'],
      default: 'issued',
    },
    notes: { type: String, trim: true, default: '' },
    created_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { pk: 'invoice_id', collection: 'sales_invoices' }
);

salesInvoiceSchema.index({ tenant_id: 1, invoice_number: 1 }, { unique: true });

export const SalesInvoice =
  mongoose.models.SalesInvoice || mongoose.model('SalesInvoice', salesInvoiceSchema);
