/**
 * PurchaseBill model (`purchase_bills` collection).
 * Tenant- and branch-scoped supplier/vendor bill header storing GST breakup
 * (CGST/SGST intra-state or IGST inter-state), TDS deduction, `net_payable_amount`,
 * and live payment/debit-note balances. `bill_number` is unique per tenant.
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

const purchaseBillSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    bill_number: { type: String, required: true, trim: true },
    vendor_bill_reference: { type: String, trim: true, default: '' },
    party_id: { type: Schema.Types.ObjectId, ref: 'Party', required: true },
    booking_id: { type: Schema.Types.ObjectId, ref: 'Booking', default: null },
    bill_date: { type: Date, default: Date.now },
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
    tds_rate: { type: Number, default: 0, min: 0 },
    tds_amount: { type: Number, default: 0, min: 0 },
    round_off: { type: Number, default: 0 },
    grand_total: { type: Number, default: 0, min: 0 },
    net_payable_amount: { type: Number, default: 0, min: 0 },
    paid_amount: { type: Number, default: 0, min: 0 },
    debited_amount: { type: Number, default: 0, min: 0 },
    outstanding_amount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['draft', 'posted', 'partially_paid', 'paid', 'overdue', 'cancelled'],
      default: 'posted',
    },
    notes: { type: String, trim: true, default: '' },
    created_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { pk: 'bill_id', collection: 'purchase_bills' }
);

purchaseBillSchema.index({ tenant_id: 1, bill_number: 1 }, { unique: true });

export const PurchaseBill =
  mongoose.models.PurchaseBill || mongoose.model('PurchaseBill', purchaseBillSchema);
