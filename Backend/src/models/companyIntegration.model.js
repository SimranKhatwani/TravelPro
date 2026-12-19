import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/**
 * Company Integration model (`company_integrations` collection).
 *
 * Domain role: Stores a tenant's encrypted credentials, sandbox/live configuration, and sync health
 * for an external `BookingProvider`.
 *
 * References:
 * - Tenant-scoped via `tenant_id` (`Tenant`).
 * - Links to `provider_id` (`BookingProvider`); referenced by `ProviderBooking` (`integration_id`).
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound unique index `(tenant_id, provider_id)` allows at most one active configuration per provider per tenant.
 * - `credentials_encrypted` is excluded from default queries (`select: false`) and stripped in `toJSON`.
 */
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
      select: false, // AES-encrypted credential payload; never returned in default queries or JSON serialization
    },
    credentials_hint: {
      type: String,
      default: '****', // Masked suffix shown in UI without decrypting credentials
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

// Allow only one integration configuration per provider within each tenant
companyIntegrationSchema.index({ tenant_id: 1, provider_id: 1 }, { unique: true });

export const CompanyIntegration =
  mongoose.models.CompanyIntegration ||
  mongoose.model('CompanyIntegration', companyIntegrationSchema);
