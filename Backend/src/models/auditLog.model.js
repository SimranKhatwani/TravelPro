import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/**
 * Audit Log model (`audit_logs` collection).
 *
 * Domain role: Append-only security and compliance trail recording state-changing actions
 * across tenant modules and platform super-admin operations.
 *
 * References:
 * - Conditionally scoped by `tenant_id` (`Tenant`) when `scope !== 'platform'`; `null` for platform-level events.
 * - Optional `branch_id` (`Branch`), `user_id` (`User`), and polymorphic `(entity_type, entity_id)` target reference.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id` for tenant-scoped logs.
 * - Compound descending indexes on `(tenant_id, createdAt)` and `(tenant_id, module, createdAt)` optimize chronological audit feeds.
 */
const auditLogSchema = createEntitySchema(
  {
    scope: {
      type: String,
      enum: ['tenant', 'platform'],
      default: 'tenant',
      index: true,
    },
    actor_type: {
      type: String,
      enum: ['user', 'platform_super_admin'],
      default: 'user',
    },
    actor_email: {
      type: String,
      trim: true,
      default: '',
    },
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      // Required for tenant-scoped activity; omitted only for platform super-admin actions
      required: function requireTenantForTenantScope() {
        return this.scope !== 'platform';
      },
      default: null,
      index: true,
    },
    branch_id: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    user_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    module: {
      type: String,
      required: true,
      trim: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    entity_type: {
      type: String,
      trim: true,
      default: '',
    },
    entity_id: {
      type: String,
      trim: true,
      default: '',
    },
    summary: {
      type: String,
      trim: true,
      default: '',
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: null,
    },
    ip_address: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { pk: 'audit_log_id', collection: 'audit_logs' }
);

// Support fast reverse-chronological tenant and module-filtered audit queries
auditLogSchema.index({ tenant_id: 1, createdAt: -1 });
auditLogSchema.index({ tenant_id: 1, module: 1, createdAt: -1 });

export const AuditLog =
  mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
