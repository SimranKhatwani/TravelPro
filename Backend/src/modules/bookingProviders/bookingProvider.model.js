import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const bookingProviderSchema = createEntitySchema(
  {
    provider_code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    provider_name: {
      type: String,
      required: true,
      trim: true,
    },
    provider_type: {
      type: String,
      required: true,
      enum: ['GDS', 'Airline', 'Hotel', 'Bus', 'Rail', 'Aggregator', 'Other'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    supported_services: {
      type: [String],
      default: [],
    },
    capabilities: {
      type: [String],
      default: ['availability_search', 'external_booking', 'sync_status'],
    },
    required_credential_fields: {
      type: [String],
      default: ['api_key', 'api_secret'],
    },
    base_url: {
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
  { pk: 'provider_id', collection: 'booking_providers' }
);

bookingProviderSchema.index({ provider_code: 1 }, { unique: true });

export const BookingProvider =
  mongoose.models.BookingProvider || mongoose.model('BookingProvider', bookingProviderSchema);
