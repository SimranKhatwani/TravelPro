import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';
import { phoneSchemaValidator } from '../utils/phone.js';

const { Schema } = mongoose;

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
      default: null,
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

notificationSchema.index({ tenant_id: 1, is_read: 1, createdAt: -1 });
notificationSchema.index(
  { tenant_id: 1, channel: 1, event_key: 1 },
  { unique: true, partialFilterExpression: { event_key: { $type: 'string' } } }
);

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
