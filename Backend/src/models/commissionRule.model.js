import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/**
 * Commission Rule model (`commission_rules` collection).
 *
 * Domain role: Defines reusable tenant-level commission calculation templates
 * by beneficiary type, travel service type, and basis (percentage of selling/margin or flat).
 *
 * References:
 * - Tenant-scoped via `tenant_id` (`Tenant`).
 * - Optionally referenced by `Commission` (`commission_rule_id`) when accruals are auto-computed.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound unique index `(tenant_id, rule_name)` prevents duplicate rule names within a tenant.
 */
const commissionRuleSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    rule_name: { type: String, required: true, trim: true },
    beneficiary_type: {
      type: String,
      enum: ['employee', 'agent', 'vendor'],
      required: true,
    },
    service_type: { type: String, trim: true, default: 'All' },
    calculation_basis: {
      type: String,
      enum: ['percentage_of_selling', 'percentage_of_margin', 'flat'],
      default: 'percentage_of_selling',
    },
    rate: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  },
  { pk: 'commission_rule_id', collection: 'commission_rules' }
);

// Enforce unique commission rule names per tenant
commissionRuleSchema.index({ tenant_id: 1, rule_name: 1 }, { unique: true });

export const CommissionRule =
  mongoose.models.CommissionRule || mongoose.model('CommissionRule', commissionRuleSchema);
