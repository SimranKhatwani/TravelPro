import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/**
 * Enquiry model (`enquiries` collection).
 *
 * Domain role: Captures customer travel leads at the top of the sales funnel,
 * including travel dates, passenger counts, budget expectations, and pipeline status.
 *
 * References:
 * - Tenant-scoped via `tenant_id` (`Tenant`) and optional `branch_id` (`Branch`).
 * - Links to `party_id` (`Party`), `assigned_employee_id` (`Employee`), and `created_by` (`User`).
 * - Parent to `EnquiryItem`; optionally converted into `Quotation` and `Booking`.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound unique index `(tenant_id, enquiry_number)` enforces unique enquiry references per tenant.
 * - Additional compound indexes optimize branch/status pipeline views and budget range filtering.
 */
const enquirySchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    branch_id: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    enquiry_number: {
      type: String,
      required: true,
      trim: true,
    },
    party_id: {
      type: Schema.Types.ObjectId,
      ref: 'Party',
      required: [true, 'Customer party_id is required'],
    },
    assigned_employee_id: {
      type: Schema.Types.ObjectId,
      ref: 'Employee',
      default: null,
    },
    enquiry_date: {
      type: Date,
      default: Date.now,
    },
    travel_start_date: {
      type: Date,
      default: null,
    },
    travel_end_date: {
      type: Date,
      default: null,
    },
    destination: {
      type: String,
      trim: true,
      default: '',
    },
    adult_count: {
      type: Number,
      default: 1,
      min: 0,
    },
    child_count: {
      type: Number,
      default: 0,
      min: 0,
    },
    infant_count: {
      type: Number,
      default: 0,
      min: 0,
    },
    estimatedBudget: {
      type: Number,
      default: null,
      validate: {
        validator(val) {
          return val === null || val === undefined || (Number.isFinite(val) && val > 0);
        },
        message: 'estimatedBudget must be a positive number',
      },
    },
    budgetType: {
      type: String,
      enum: {
        values: ['TOTAL_TRIP', 'PER_PERSON', null],
        message: 'budgetType must be TOTAL_TRIP or PER_PERSON',
      },
      default: null,
    },
    enquiry_status: {
      type: String,
      enum: ['new', 'in_progress', 'quoted', 'converted', 'lost', 'cancelled'],
      default: 'new',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    created_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { pk: 'enquiry_id', collection: 'enquiries' }
);

// Enforce unique enquiry numbers per tenant and optimize pipeline/budget filtering
enquirySchema.index({ tenant_id: 1, enquiry_number: 1 }, { unique: true });
enquirySchema.index({ tenant_id: 1, branch_id: 1, enquiry_status: 1 });
enquirySchema.index({ tenant_id: 1, estimatedBudget: 1 });

export const Enquiry = mongoose.models.Enquiry || mongoose.model('Enquiry', enquirySchema);
