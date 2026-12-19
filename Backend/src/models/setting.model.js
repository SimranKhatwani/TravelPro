/**
 * Setting model (`settings` collection).
 * One-per-tenant configuration document (`{ tenant_id }` unique index) storing
 * active financial year, origin state code (for GST intra/inter-state rules),
 * GST/TCS toggles and thresholds, and document numbering prefixes.
 */
import mongoose from 'mongoose';
import { getCurrentFinancialYear } from '../utils/financialYear.js';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

const settingSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenant_id is required'],
    },
    financial_year: {
      type: String,
      trim: true,
      default: () => getCurrentFinancialYear(),
    },
    fy_start_month: {
      type: Number,
      min: 1,
      max: 12,
      default: 4,
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'INR',
    },
    company_state: {
      type: String,
      trim: true,
      default: 'Rajasthan',
    },
    company_state_code: {
      type: String,
      trim: true,
      default: '08',
    },
    gst_enabled: {
      type: Boolean,
      default: true,
    },
    gst_registration_type: {
      type: String,
      enum: ['Regular', 'Composition', 'Unregistered'],
      default: 'Regular',
    },
    tcs_enabled: {
      type: Boolean,
      default: true,
    },
    tcs_threshold: {
      type: Number,
      default: 700000,
    },
    number_prefixes: {
      type: Schema.Types.Mixed,
      default: () => ({
        enquiry: 'ENQ-',
        quotation: 'QTN-',
        booking: 'BKG-',
        invoice: 'INV-',
        bill: 'BILL-',
        receipt: 'RCP-',
        payment: 'PAY-',
        expense: 'EXP-',
        refund: 'REF-',
        advance: 'ADV-',
        credit_note: 'CN-',
        debit_note: 'DN-',
        journal: 'JV-',
        commission: 'COM-',
        settlement: 'SET-',
      }),
    },
    tax_rules: {
      type: Schema.Types.Mixed,
      default: () => ({}),
    },
    general: {
      type: Schema.Types.Mixed,
      default: () => ({}),
    },
  },
  { pk: 'setting_id', collection: 'settings' }
);

settingSchema.index({ tenant_id: 1 }, { unique: true });

export const Setting = mongoose.models.Setting || mongoose.model('Setting', settingSchema);
