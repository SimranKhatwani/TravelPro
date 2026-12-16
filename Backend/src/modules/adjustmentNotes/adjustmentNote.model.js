import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

const adjustmentNoteSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    note_type: { type: String, enum: ['credit_note', 'debit_note'], required: true },
    target_type: { type: String, enum: ['SalesInvoice', 'PurchaseBill'], required: true },
    target_invoice_id: { type: Schema.Types.ObjectId, ref: 'SalesInvoice', default: null },
    target_bill_id: { type: Schema.Types.ObjectId, ref: 'PurchaseBill', default: null },
    party_id: { type: Schema.Types.ObjectId, ref: 'Party', required: true },
    note_number: { type: String, required: true, trim: true },
    note_date: { type: Date, default: Date.now },
    reason: { type: String, required: true, trim: true },
    subtotal: { type: Number, required: true, min: 0 },
    cgst_amount: { type: Number, default: 0, min: 0 },
    sgst_amount: { type: Number, default: 0, min: 0 },
    igst_amount: { type: Number, default: 0, min: 0 },
    tax_amount: { type: Number, default: 0, min: 0 },
    total_amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['draft', 'posted', 'cancelled'], default: 'posted' },
    created_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { pk: 'adjustment_note_id', collection: 'adjustment_notes' }
);

adjustmentNoteSchema.index({ tenant_id: 1, note_number: 1 }, { unique: true });

export const AdjustmentNote =
  mongoose.models.AdjustmentNote || mongoose.model('AdjustmentNote', adjustmentNoteSchema);
