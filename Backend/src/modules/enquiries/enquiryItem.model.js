import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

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

const enquiryItemSchema = createEntitySchema(
  {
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
      required: true,
      trim: true,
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

export const EnquiryItem =
  mongoose.models.EnquiryItem || mongoose.model('EnquiryItem', enquiryItemSchema);
