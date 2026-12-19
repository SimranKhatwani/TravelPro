/**
 * ReconciliationItem model (`reconciliation_items` collection).
 * Individual bank statement line (deposit or withdrawal) attached to a
 * `BankReconciliation` session and optionally matched against a `FinancialTransaction`.
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

const reconciliationItemSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      default: null,
    },
    reconciliation_id: {
      type: Schema.Types.ObjectId,
      ref: 'BankReconciliation',
      required: true,
      index: true,
    },
    statement_date: { type: Date, required: true },
    description: { type: String, trim: true, default: '' },
    reference_number: { type: String, trim: true, default: '' },
    entry_type: { type: String, enum: ['deposit', 'withdrawal'], required: true },
    amount: { type: Number, required: true, min: 0.01 },
    matched_transaction_id: {
      type: Schema.Types.ObjectId,
      ref: 'FinancialTransaction',
      default: null,
    },
    match_status: {
      type: String,
      enum: ['unmatched', 'matched', 'discrepancy'],
      default: 'unmatched',
    },
  },
  { pk: 'reconciliation_item_id', collection: 'reconciliation_items' }
);

reconciliationItemSchema.index({ tenant_id: 1, reconciliation_id: 1, match_status: 1 });
reconciliationItemSchema.index({ tenant_id: 1, matched_transaction_id: 1 });

export const ReconciliationItem =
  mongoose.models.ReconciliationItem ||
  mongoose.model('ReconciliationItem', reconciliationItemSchema);
