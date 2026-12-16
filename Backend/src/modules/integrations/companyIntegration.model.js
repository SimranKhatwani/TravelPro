import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

const companyIntegrationSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    provider_id: {
      type: Schema.Types.ObjectId,
      ref: 'BookingProvider',
      required: true,
    },
    credentials_encrypted: {
      type: String,
      required: true,
      select: false,
    },
    credentials_hint: {
      type: String,
      default: '****',
    },
    configuration: {
      type: Schema.Types.Mixed,
      default: () => ({ sandbox_mode: true }),
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'error'],
      default: 'active',
    },
    last_sync_at: {
      type: Date,
      default: null,
    },
    last_error: {
      type: String,
      default: '',
    },
  },
  {
    pk: 'integration_id',
    collection: 'company_integrations',
    transform(doc, ret) {
      delete ret.credentials_encrypted;
      return ret;
    },
  }
);

companyIntegrationSchema.index({ tenant_id: 1, provider_id: 1 }, { unique: true });

export const CompanyIntegration =
  mongoose.models.CompanyIntegration ||
  mongoose.model('CompanyIntegration', companyIntegrationSchema);
