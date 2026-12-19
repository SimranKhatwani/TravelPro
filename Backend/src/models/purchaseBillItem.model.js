/**
 * PurchaseBillItem model (`purchase_bill_items` collection).
 * Line-item tax snapshot belonging to a `PurchaseBill` (`bill_id`).
 * Preserves SAC code, ITC eligibility flag, taxable amount, and CGST/SGST/IGST
 * amounts at the time of posting so future tax-rate changes do not alter history.
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

const purchaseBillItemSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', default: null },
    bill_id: { type: Schema.Types.ObjectId, ref: 'PurchaseBill', required: true, index: true },
    service_type: { type: String, trim: true, default: 'Other' },
    sac_code: { type: String, trim: true, default: '998559' },
    itc_eligible: { type: Boolean, default: true },
    description: { type: String, trim: true, default: '' },
    quantity: { type: Number, required: true, min: 1 },
    unit_price: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    taxable_amount: { type: Number, required: true, min: 0 },
    tax_rate: { type: Number, default: 0, min: 0 },
    cgst_amount: { type: Number, default: 0, min: 0 },
    sgst_amount: { type: Number, default: 0, min: 0 },
    igst_amount: { type: Number, default: 0, min: 0 },
    tax_amount: { type: Number, default: 0, min: 0 },
    line_total: { type: Number, required: true, min: 0 },
  },
  { pk: 'bill_item_id', collection: 'purchase_bill_items' }
);

purchaseBillItemSchema.index({ tenant_id: 1, bill_id: 1 });
purchaseBillItemSchema.index({ tenant_id: 1, service_type: 1 });

export const PurchaseBillItem =
  mongoose.models.PurchaseBillItem || mongoose.model('PurchaseBillItem', purchaseBillItemSchema);
