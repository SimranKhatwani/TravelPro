/**
 * SalesInvoiceItem model (`sales_invoice_items` collection).
 * Line-item tax snapshot linked to a `SalesInvoice` (`invoice_id`).
 * Stores SAC code, discount, taxable value, and CGST/SGST/IGST amounts as billed
 * so historical invoices remain unaffected by future tax-rate updates.
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

const salesInvoiceItemSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', default: null },
    invoice_id: { type: Schema.Types.ObjectId, ref: 'SalesInvoice', required: true, index: true },
    service_type: { type: String, trim: true, default: 'Other' },
    sac_code: { type: String, trim: true, default: '998559' },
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
  { pk: 'invoice_item_id', collection: 'sales_invoice_items' }
);

salesInvoiceItemSchema.index({ tenant_id: 1, invoice_id: 1 });
salesInvoiceItemSchema.index({ tenant_id: 1, service_type: 1 });

export const SalesInvoiceItem =
  mongoose.models.SalesInvoiceItem || mongoose.model('SalesInvoiceItem', salesInvoiceItemSchema);
