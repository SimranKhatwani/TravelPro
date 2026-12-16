import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

const bankReconciliationSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', default: null },
    account_id: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
    statement_start_date: { type: Date, required: true },
    statement_end_date: { type: Date, required: true },
    opening_balance: { type: Number, required: true },
    closing_balance: { type: Number, required: true },
    matched_total: { type: Number, default: 0 },
    unmatched_total: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['in_progress', 'completed'],
      default: 'in_progress',
    },
    created_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    completed_at: { type: Date, default: null },
  },
  { pk: 'reconciliation_id', collection: 'bank_reconciliations' }
);

export const BankReconciliation =
  mongoose.models.BankReconciliation ||
  mongoose.model('BankReconciliation', bankReconciliationSchema);
