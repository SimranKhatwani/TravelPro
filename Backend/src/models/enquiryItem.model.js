import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/** Canonical travel service categories shared across enquiry items, quotations, and booking services. */
export const TRAVEL_SERVICE_TYPES = [
  'Flight',
  'Hotel',
  'Bus',
  'Train',
  'Visa',
  'Holiday Package',
  'Transfer',
  'Other',
];

/**
 * Enquiry Item model (`enquiry_items` collection).
 *
 * Domain role: Represents an individual requested travel component (route, dates, quantity, preferences)
 * inside a customer `Enquiry`.
 *
 * References:
 * - Child of `enquiry_id` (`Enquiry`), scoped by `tenant_id` (`Tenant`).
 * - Referenced optionally by `QuotationItem` (`enquiry_item_id`) during quote generation.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound index `(tenant_id, enquiry_id, service_type)` accelerates item lookups per enquiry and service category.
 */
const enquiryItemSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      default: null,
    },
    enquiry_id: {
      type: Schema.Types.ObjectId,
      ref: 'Enquiry',
      required: true,
      index: true,
    },
    service_type: {
      type: String,
      required: true,
      enum: TRAVEL_SERVICE_TYPES,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    origin: {
      type: String,
      trim: true,
      default: '',
    },
    destination: {
      type: String,
      trim: true,
      default: '',
    },
    check_in_date: {
      type: Date,
      default: null,
    },
    check_out_date: {
      type: Date,
      default: null,
    },
    quantity: {
      type: Number,
      default: 1,
      min: 1,
    },
    preferences: {
      type: Schema.Types.Mixed,
      default: () => ({}),
    },
  },
  { pk: 'enquiry_item_id', collection: 'enquiry_items' }
);

// Optimize tenant-scoped retrieval of enquiry items grouped by service type
enquiryItemSchema.index({ tenant_id: 1, enquiry_id: 1, service_type: 1 });

export const EnquiryItem =
  mongoose.models.EnquiryItem || mongoose.model('EnquiryItem', enquiryItemSchema);
