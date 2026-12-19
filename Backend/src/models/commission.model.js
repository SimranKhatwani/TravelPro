import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/**
 * Commission model (`commissions` collection).
 *
 * Domain role: Tracks accrued commission payables owed to an internal `Employee` or external `Party` (agent/partner)
 * for a `Booking`, along with partial/full settlement balances.
 *
 * References:
 * - Tenant-scoped via `tenant_id` (`Tenant`) and optional `branch_id` (`Branch`).
 * - Links to `booking_id` (`Booking`), optional `commission_rule_id` (`CommissionRule`), `employee_id` (`Employee`), `party_id` (`Party`), and `created_by` (`User`).
 * - Parent to `CommissionSettlement` payout records.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound unique index `(tenant_id, commission_number)` guarantees unique commission voucher numbers per tenant.
 * - Status lifecycle tracks progression from `pending`/`approved` through `partially_settled` to `settled` or `cancelled`.
 */
const commissionSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', default: null },
    commission_number: { type: String, required: true, trim: true },
    booking_id: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    commission_rule_id: { type: Schema.Types.ObjectId, ref: 'CommissionRule', default: null },
    beneficiary_type: { type: String, enum: ['employee', 'party'], required: true },
    employee_id: { type: Schema.Types.ObjectId, ref: 'Employee', default: null }, // Populated when beneficiary_type is 'employee'
    party_id: { type: Schema.Types.ObjectId, ref: 'Party', default: null }, // Populated when beneficiary_type is 'party'
    commission_basis: {
      type: String,
      enum: ['percentage_of_selling', 'percentage_of_margin', 'flat'],
      default: 'percentage_of_selling',
    },
    base_amount: { type: Number, required: true, min: 0 },
    rate: { type: Number, required: true, min: 0 },
    commission_amount: { type: Number, required: true, min: 0 },
    settled_amount: { type: Number, default: 0, min: 0 }, // Cumulative payouts recorded via CommissionSettlement
    pending_amount: { type: Number, required: true, min: 0 }, // Remaining payable balance (commission_amount - settled_amount)
    status: {
      type: String,
      enum: ['pending', 'approved', 'partially_settled', 'settled', 'cancelled'],
      default: 'approved',
    },
    notes: { type: String, trim: true, default: '' },
    created_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { pk: 'commission_id', collection: 'commissions' }
);

// Enforce unique commission voucher numbers per tenant
commissionSchema.index({ tenant_id: 1, commission_number: 1 }, { unique: true });

export const Commission =
  mongoose.models.Commission || mongoose.model('Commission', commissionSchema);
