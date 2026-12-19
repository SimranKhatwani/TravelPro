/**
 * QuotationItem model (`quotation_items` collection).
 * Service line-item breakdown for a `Quotation`, storing both supplier `cost_price`
 * (for margin calculation) and customer `selling_price` with GST tax snapshots.
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';
import { TRAVEL_SERVICE_TYPES } from './enquiryItem.model.js';

const { Schema } = mongoose;

const quotationItemSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      default: null,
    },
    quotation_id: {
      type: Schema.Types.ObjectId,
      ref: 'Quotation',
      required: true,
      index: true,
    },
    enquiry_item_id: {
      type: Schema.Types.ObjectId,
      ref: 'EnquiryItem',
      default: null,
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
    quantity: {
      type: Number,
      default: 1,
      min: 1,
    },
    cost_price: {
      type: Number,
      default: 0,
      min: 0,
    },
    selling_price: {
      type: Number,
      required: true,
      min: 0,
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },
    tax_rate: {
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
    tax_amount: {
      type: Number,
      default: 0,
      min: 0,
    },
    total_amount: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { pk: 'quotation_item_id', collection: 'quotation_items' }
);

quotationItemSchema.index({ tenant_id: 1, quotation_id: 1 });
quotationItemSchema.index({ tenant_id: 1, enquiry_item_id: 1 });

export const QuotationItem =
  mongoose.models.QuotationItem || mongoose.model('QuotationItem', quotationItemSchema);
