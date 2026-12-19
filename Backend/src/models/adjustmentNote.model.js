import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/**
 * Credit and Debit Note model (`adjustment_notes` collection).
 *
 * Domain role: Records post-issuance GST/value adjustments against posted sales invoices
 * (credit notes reducing customer receivable) or purchase bills (debit notes reducing vendor payable).
 *
 * References:
 * - Tenant-scoped via `tenant_id` (`Tenant`) and optional `branch_id` (`Branch`).
 * - Links to `party_id` (`Party`), `target_invoice_id` (`SalesInvoice`), `target_bill_id` (`PurchaseBill`), and `created_by` (`User`).
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound unique index `(tenant_id, note_number)` guarantees unique voucher numbering per tenant.
 * - Status lifecycle (`draft`, `posted`, `cancelled`) separates unposted drafts from ledger-affecting notes.
 */
const adjustmentNoteSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    note_type: { type: String, enum: ['credit_note', 'debit_note'], required: true },
    target_type: { type: String, enum: ['SalesInvoice', 'PurchaseBill'], required: true },
    target_invoice_id: { type: Schema.Types.ObjectId, ref: 'SalesInvoice', default: null }, // Populated when target_type is SalesInvoice
    target_bill_id: { type: Schema.Types.ObjectId, ref: 'PurchaseBill', default: null }, // Populated when target_type is PurchaseBill
    party_id: { type: Schema.Types.ObjectId, ref: 'Party', required: true },
    note_number: { type: String, required: true, trim: true },
    note_date: { type: Date, default: Date.now },
    reason: { type: String, required: true, trim: true },
    subtotal: { type: Number, required: true, min: 0 },
    // GST component snapshots persisted at note creation for tax return reconciliation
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

// Enforce per-tenant sequential/unique credit and debit note numbers
adjustmentNoteSchema.index({ tenant_id: 1, note_number: 1 }, { unique: true });

export const AdjustmentNote =
  mongoose.models.AdjustmentNote || mongoose.model('AdjustmentNote', adjustmentNoteSchema);
