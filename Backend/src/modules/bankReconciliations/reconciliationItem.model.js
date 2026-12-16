import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

const reconciliationItemSchema = createEntitySchema(
  {
    reconciliation_id: {
      type: Schema.Types.ObjectId,
      ref: 'BankReconciliation',
      required: true,
      index: true,
    },
    statement_date: { type: Date, required: true },
    description: { type: String, required: true, trim: true },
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

export const ReconciliationItem =
  mongoose.models.ReconciliationItem ||
  mongoose.model('ReconciliationItem', reconciliationItemSchema);
