/**
 * Subscription model (`subscriptions` collection).
 * Links a `Tenant` to a SaaS `Plan`, tracking validity window (`start_date`..`end_date`),
 * payment status, and lifecycle (`pending` tenant request -> `active` upon Super Admin approval).
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

const subscriptionSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenant_id is required'],
      index: true,
    },
    plan_id: {
      type: Schema.Types.ObjectId,
      ref: 'Plan',
      required: [true, 'plan_id is required'],
      index: true,
    },
    start_date: {
      type: Date,
      required: [true, 'start_date is required'],
    },
    end_date: {
      type: Date,
      required: [true, 'end_date is required'],
    },
    next_billing_date: {
      type: Date,
      default: null,
    },
    amount: {
      type: Number,
      required: [true, 'amount is required'],
      min: 0,
    },
    payment_status: {
      type: String,
      enum: ['paid', 'pending', 'failed', 'trial'],
      default: 'paid',
    },
    subscription_status: {
      type: String,
      enum: ['active', 'expired', 'cancelled', 'pending'],
      default: 'active',
    },
  },
  { pk: 'subscription_id', collection: 'subscriptions' }
);

subscriptionSchema.index({ tenant_id: 1, subscription_status: 1, end_date: 1 });

export const Subscription =
  mongoose.models.Subscription || mongoose.model('Subscription', subscriptionSchema);
