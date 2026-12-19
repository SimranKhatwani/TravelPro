/**
 * Plan model (`plans` collection).
 * Global SaaS subscription catalog managed exclusively by Platform Super Admins.
 * Defines pricing, billing cycle, branch/user quotas (`user_limit: null` = unlimited),
 * and feature keys referenced by tenant `Subscription` records.
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const planSchema = createEntitySchema(
  {
    plan_name: {
      type: String,
      required: [true, 'plan_name is required'],
      trim: true,
      maxlength: 80,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    price: {
      type: Number,
      required: [true, 'price is required'],
      min: 0,
    },
    billing_cycle: {
      type: String,
      enum: ['monthly', 'quarterly', 'annual'],
      default: 'monthly',
    },
    branch_limit: {
      type: Number,
      required: [true, 'branch_limit is required'],
      min: 1,
    },
    user_limit: {
      type: Number,
      default: null,
      min: 1,
    },
    features: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  { pk: 'plan_id', collection: 'plans' }
);

planSchema.index({ plan_name: 1 }, { unique: true });

export const Plan = mongoose.models.Plan || mongoose.model('Plan', planSchema);
