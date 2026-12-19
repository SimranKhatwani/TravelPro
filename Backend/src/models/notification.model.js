import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';
import { phoneSchemaValidator } from '../utils/phone.js';

const { Schema } = mongoose;

/**
 * Notification model (`notifications` collection).
 *
 * Domain role: Tracks multi-channel notifications (`in_app`, `email`, `sms`), delivery status/retries,
 * and read state for tenant workflows and alerts.
 *
 * References:
 * - Tenant-scoped via `tenant_id` (`Tenant`), optional `branch_id` (`Branch`), `user_id` (`User`),
 *   and polymorphic `(entity_type, entity_id)` target entity.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Partial unique index `(tenant_id, channel, event_key)` (when `event_key` is a string) provides idempotent deduplication of automated alerts.
 */
const notificationSchema = createEntitySchema(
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
    type: {
      type: String,
      enum: ['info', 'success', 'warning', 'alert'],
      default: 'info',
    },
    channel: {
      type: String,
      enum: ['in_app', 'email', 'sms'],
      default: 'in_app',
    },
    event_key: {
      type: String,
      trim: true,
      default: null, // Optional idempotency key to prevent duplicate automated notifications per channel
    },
    recipient_email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    recipient_phone: {
      type: String,
      trim: true,
      default: '',
      validate: phoneSchemaValidator,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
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
    delivery_status: {
      type: String,
      enum: ['pending', 'sent', 'failed', 'sandbox_sent'],
      default: 'sent',
    },
    retry_count: {
      type: Number,
      default: 0,
      min: 0,
    },
    last_error: {
      type: String,
      default: '',
    },
    sent_at: {
      type: Date,
      default: null,
    },
    is_read: {
      type: Boolean,
      default: false,
    },
    read_at: {
      type: Date,
      default: null,
    },
  },
  { pk: 'notification_id', collection: 'notifications' }
);

// Optimize unread notification feeds and enforce per-channel event deduplication when event_key is set
notificationSchema.index({ tenant_id: 1, is_read: 1, createdAt: -1 });
notificationSchema.index(
  { tenant_id: 1, channel: 1, event_key: 1 },
  { unique: true, partialFilterExpression: { event_key: { $type: 'string' } } }
);

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
