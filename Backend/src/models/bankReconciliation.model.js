import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/**
 * Bank Reconciliation model (`bank_reconciliations` collection).
 *
 * Domain role: Header record for a periodic bank/cash statement reconciliation session
 * comparing imported statement lines (`ReconciliationItem` children) against ledger transactions.
 *
 * References:
 * - Tenant-scoped via `tenant_id` (`Tenant`) and optional `branch_id` (`Branch`).
 * - Links to `account_id` (`Account`) and `created_by` (`User`); parent to `ReconciliationItem`.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound indexes support filtering reconciliation history by branch/status or account ordered by `statement_end_date`.
 * - Status transitions from `in_progress` to `completed` once statement items are reconciled and finalized.
 */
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

// Optimize latest reconciliation lookups by branch/status and by bank account
bankReconciliationSchema.index({ tenant_id: 1, branch_id: 1, status: 1, statement_end_date: -1 });
bankReconciliationSchema.index({ tenant_id: 1, account_id: 1, statement_end_date: -1 });

export const BankReconciliation =
  mongoose.models.BankReconciliation ||
  mongoose.model('BankReconciliation', bankReconciliationSchema);
