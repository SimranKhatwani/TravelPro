import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

const commissionSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', default: null },
    commission_number: { type: String, required: true, trim: true },
    booking_id: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    commission_rule_id: { type: Schema.Types.ObjectId, ref: 'CommissionRule', default: null },
    beneficiary_type: { type: String, enum: ['employee', 'party'], required: true },
    employee_id: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    party_id: { type: Schema.Types.ObjectId, ref: 'Party', default: null },
    commission_basis: {
      type: String,
      enum: ['percentage_of_selling', 'percentage_of_margin', 'flat'],
      default: 'percentage_of_selling',
    },
    base_amount: { type: Number, required: true, min: 0 },
    rate: { type: Number, required: true, min: 0 },
    commission_amount: { type: Number, required: true, min: 0 },
    settled_amount: { type: Number, default: 0, min: 0 },
    pending_amount: { type: Number, required: true, min: 0 },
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

commissionSchema.index({ tenant_id: 1, commission_number: 1 }, { unique: true });

export const Commission =
  mongoose.models.Commission || mongoose.model('Commission', commissionSchema);
