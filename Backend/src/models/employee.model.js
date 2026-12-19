import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';
import { phoneSchemaValidator } from '../utils/phone.js';

const { Schema } = mongoose;

/**
 * Employee model (`employees` collection).
 *
 * Domain role: Stores staff HR profiles, branch assignment, compensation, commission eligibility,
 * and optional linkage to a login `User` account.
 *
 * References:
 * - Tenant-scoped via `tenant_id` (`Tenant`) and optional `branch_id` (`Branch`).
 * - Optional link to `user_id` (`User`); referenced by `Enquiry`, `Booking` (`assigned_employee_id`), and `Commission`.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound unique index `(tenant_id, employee_code)` ensures unique employee codes within each tenant.
 */
const employeeSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenant_id is required'],
      index: true,
    },
    branch_id: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    user_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    employee_code: {
      type: String,
      required: [true, 'employee_code is required'],
      trim: true,
      uppercase: true,
      maxlength: 32,
    },
    employee_name: {
      type: String,
      required: [true, 'employee_name is required'],
      trim: true,
      maxlength: 120,
    },
    designation: {
      type: String,
      trim: true,
      default: '',
    },
    department: {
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
    joining_date: {
      type: Date,
      default: Date.now,
    },
    salary: {
      type: Number,
      default: 0,
      min: 0,
    },
    commission_eligible: {
      type: Boolean,
      default: false,
    },
    employment_status: {
      type: String,
      enum: ['active', 'on_leave', 'resigned', 'terminated'],
      default: 'active',
    },
  },
  { pk: 'employee_id', collection: 'employees' }
);

// Enforce unique employee codes per tenant
employeeSchema.index({ tenant_id: 1, employee_code: 1 }, { unique: true });

export const Employee =
  mongoose.models.Employee || mongoose.model('Employee', employeeSchema);
