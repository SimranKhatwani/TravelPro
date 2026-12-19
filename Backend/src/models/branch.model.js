import mongoose from 'mongoose';
import { phoneSchemaValidator } from '../utils/phone.js';

const { Schema } = mongoose;

/**
 * Branch model (`branches` collection).
 *
 * Domain role: Represents a physical or operational office belonging to a `Tenant`.
 * Used for branch-level data partitioning, staff assignment, and financial/operational reporting.
 *
 * References:
 * - Child of `tenant_id` (`Tenant`).
 * - Referenced via `branch_id` across operational, HR, and accounting models (`User`, `Employee`, `Booking`, `SalesInvoice`, `JournalEntry`, etc.).
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound unique index `(tenant_id, branch_code)` prevents duplicate branch codes within a tenant.
 * - Uses `id: false` with `_id` aliased to `branch_id` and stripped in `toJSON` for API response consistency.
 */
const branchSchema = new Schema(
  {
    _id: {
      type: Schema.Types.ObjectId,
      auto: true,
      alias: 'branch_id',
    },
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenant_id is required'],
      index: true,
    },
    branch_code: {
      type: String,
      required: [true, 'branch_code is required'],
      trim: true,
      uppercase: true,
      maxlength: 32,
    },
    branch_name: {
      type: String,
      required: [true, 'branch_name is required'],
      trim: true,
      maxlength: 150,
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    city: {
      type: String,
      trim: true,
      default: '',
    },
    state: {
      type: String,
      trim: true,
      default: '',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
      validate: phoneSchemaValidator,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    contact_person: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  {
    timestamps: true,
    id: false,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        ret.branch_id = ret._id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Enforce unique branch codes within each tenant
branchSchema.index({ tenant_id: 1, branch_code: 1 }, { unique: true });

export const Branch = mongoose.models.Branch || mongoose.model('Branch', branchSchema);
