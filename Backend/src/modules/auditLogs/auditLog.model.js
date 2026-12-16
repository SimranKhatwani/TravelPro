import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

const auditLogSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenant_id is required'],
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

auditLogSchema.index({ tenant_id: 1, createdAt: -1 });
auditLogSchema.index({ tenant_id: 1, module: 1, createdAt: -1 });

export const AuditLog =
  mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
