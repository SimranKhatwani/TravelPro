import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/**
 * Commission Settlement model (`commission_settlements` collection).
 *
 * Domain role: Records individual payout disbursements made against a `Commission` accrual,
 * supporting partial or full settlement across payroll, cash, or bank channels.
 *
 * References:
 * - Tenant-scoped via `tenant_id` (`Tenant`) and optional `branch_id` (`Branch`).
 * - Child of `commission_id` (`Commission`); links to `payment_account_id` (`Account`) and `created_by` (`User`).
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound unique index `(tenant_id, settlement_number)` prevents duplicate settlement voucher numbers per tenant.
 */
const commissionSettlementSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', default: null },
    settlement_number: { type: String, required: true, trim: true },
    commission_id: {
      type: Schema.Types.ObjectId,
      ref: 'Commission',
      required: true,
      index: true,
    },
    payment_account_id: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
    payment_mode: {
      type: String,
      enum: ['In Salary', 'In Hand', 'Cash', 'Bank Transfer', 'UPI', 'Cheque', 'Card'],
      default: 'Bank Transfer',
    },
    settlement_date: { type: Date, default: Date.now },
    settled_amount: { type: Number, required: true, min: 0.01 },
    reference_number: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
    created_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { pk: 'settlement_id', collection: 'commission_settlements' }
);

// Enforce unique settlement voucher numbers per tenant
commissionSettlementSchema.index({ tenant_id: 1, settlement_number: 1 }, { unique: true });

export const CommissionSettlement =
  mongoose.models.CommissionSettlement ||
  mongoose.model('CommissionSettlement', commissionSettlementSchema);
