/**
 * Quotation model (`quotations` collection).
 * Header record for customer travel proposals linked optionally to an `Enquiry`
 * and required `Party`. Tracks revision history (`revision_number`), GST totals,
 * approval user, and lifecycle transitions up to `converted` (into a `Booking`).
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

const quotationSchema = createEntitySchema(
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
    enquiry_id: {
      type: Schema.Types.ObjectId,
      ref: 'Enquiry',
      default: null,
    },
    quotation_number: {
      type: String,
      required: true,
      trim: true,
    },
    revision_number: {
      type: Number,
      default: 1,
      min: 1,
    },
    party_id: {
      type: Schema.Types.ObjectId,
      ref: 'Party',
      required: true,
    },
    quotation_date: {
      type: Date,
      default: Date.now,
    },
    validity_date: {
      type: Date,
      default: null,
    },
    place_of_supply: {
      type: String,
      trim: true,
      default: '',
    },
    subtotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },
    cgst_amount: {
      type: Number,
      default: 0,
      min: 0,
    },
    sgst_amount: {
      type: Number,
      default: 0,
      min: 0,
    },
    igst_amount: {
      type: Number,
      default: 0,
      min: 0,
    },
    total_tax: {
      type: Number,
      default: 0,
      min: 0,
    },
    total_amount: {
      type: Number,
      default: 0,
      min: 0,
    },
    quotation_status: {
      type: String,
      enum: ['draft', 'sent', 'revised', 'approved', 'rejected', 'expired', 'converted'],
      default: 'draft',
    },
    terms_and_conditions: {
      type: String,
      trim: true,
      default: '',
    },
    approved_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approved_at: {
      type: Date,
      default: null,
    },
    created_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { pk: 'quotation_id', collection: 'quotations' }
);

quotationSchema.index({ tenant_id: 1, quotation_number: 1 }, { unique: true });

export const Quotation =
  mongoose.models.Quotation || mongoose.model('Quotation', quotationSchema);
