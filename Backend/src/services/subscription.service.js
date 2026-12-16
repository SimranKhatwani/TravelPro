import { AppError } from '../utils/AppError.js';
import { toObjectId } from '../utils/objectId.js';
import { Plan } from '../models/plan.model.js';
import { Subscription } from '../models/subscription.model.js';

export const PLAN_FEATURES = Object.freeze({
  TRAVEL_OPERATIONS: 'travel_operations',
  BOOKING_INTEGRATIONS: 'booking_integrations',
  SALES_PURCHASES: 'sales_purchases',
  FINANCIAL_MANAGEMENT: 'financial_management',
  ACCOUNTING_TAXATION: 'accounting_taxation',
  REPORTS: 'reports',
  BANK_RECONCILIATION: 'bank_reconciliation',
  MULTI_BRANCH: 'multi_branch',
});

export const DEFAULT_PLANS = Object.freeze([
  {
    plan_name: 'Starter',
    description: 'Single-branch travel agency operations and invoicing',
    price: 2499,
    billing_cycle: 'monthly',
    branch_limit: 1,
    user_limit: 5,
    features: [
      PLAN_FEATURES.TRAVEL_OPERATIONS,
      PLAN_FEATURES.SALES_PURCHASES,
      PLAN_FEATURES.FINANCIAL_MANAGEMENT,
      PLAN_FEATURES.REPORTS,
    ],
  },
  {
    plan_name: 'Growth',
    description: 'Multi-branch travel agency ERP with double-entry accounting and GST/TCS',
    price: 5999,
    billing_cycle: 'monthly',
    branch_limit: 5,
    user_limit: 25,
    features: [
      PLAN_FEATURES.TRAVEL_OPERATIONS,
      PLAN_FEATURES.BOOKING_INTEGRATIONS,
      PLAN_FEATURES.SALES_PURCHASES,
      PLAN_FEATURES.FINANCIAL_MANAGEMENT,
      PLAN_FEATURES.ACCOUNTING_TAXATION,
      PLAN_FEATURES.REPORTS,
      PLAN_FEATURES.BANK_RECONCILIATION,
      PLAN_FEATURES.MULTI_BRANCH,
    ],
  },
  {
    plan_name: 'Enterprise',
    description: 'Unlimited-user multi-branch SaaS plan with full API integrations and reporting',
    price: 14999,
    billing_cycle: 'monthly',
    branch_limit: 25,
    user_limit: null,
    features: Object.values(PLAN_FEATURES),
  },
]);

export async function seedDefaultPlans() {
  const plans = [];
  for (const def of DEFAULT_PLANS) {
    const plan = await Plan.findOneAndUpdate(
      { plan_name: def.plan_name },
      { $setOnInsert: { ...def, status: 'active' } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
    plans.push(plan);
  }
  return plans;
}

export async function listPlans({ status } = {}) {
  const filter = {};
  if (status && ['active', 'inactive'].includes(status)) {
    filter.status = status;
  }
  const plans = await Plan.find(filter).sort({ price: 1 });
  return plans.map((p) => p.toJSON());
}

export async function createPlan(payload) {
  const { plan_name, description = '', price, billing_cycle = 'monthly', branch_limit, user_limit = null, features = [] } = payload || {};
  if (!plan_name || price === undefined || branch_limit === undefined) {
    throw new AppError('plan_name, price, and branch_limit are required', 400, 'VALIDATION_ERROR');
  }
  const plan = await Plan.create({
    plan_name: String(plan_name).trim(),
    description: String(description).trim(),
    price: Number(price),
    billing_cycle,
    branch_limit: Number(branch_limit),
    user_limit: user_limit !== null && user_limit !== undefined ? Number(user_limit) : null,
    features: Array.isArray(features) ? features : [],
    status: 'active',
  });
  return plan.toJSON();
}

/**
 * Retrieve the currently active and non-expired subscription for a tenant.
 */
export async function getActiveSubscriptionForTenant(tenantId) {
  const now = new Date();
  const sub = await Subscription.findOne({
    tenant_id: toObjectId(tenantId),
    subscription_status: 'active',
    start_date: { $lte: now },
    end_date: { $gte: now },
  })
    .populate('plan_id')
    .sort({ end_date: -1 });

  return sub;
}

export async function listTenantSubscriptions(tenantId) {
  const subs = await Subscription.find({ tenant_id: toObjectId(tenantId) })
    .populate('plan_id')
    .sort({ start_date: -1 });
  return subs.map((s) => s.toJSON());
}

/**
 * Create a subscription for a tenant while preventing overlapping active subscriptions.
 */
export async function createSubscriptionForTenant({ tenantId, payload }) {
  const {
    plan_id,
    start_date = new Date(),
    end_date,
    next_billing_date = null,
    amount,
    payment_status = 'paid',
    subscription_status = 'active',
  } = payload || {};

  if (!plan_id) {
    throw new AppError('plan_id is required', 400, 'VALIDATION_ERROR');
  }

  const plan = await Plan.findOne({ _id: toObjectId(plan_id), status: 'active' });
  if (!plan) {
    throw new AppError('Active plan not found', 404, 'PLAN_NOT_FOUND');
  }

  const start = new Date(start_date);
  if (Number.isNaN(start.getTime())) {
    throw new AppError('Invalid start_date', 400, 'VALIDATION_ERROR');
  }

  let end = end_date ? new Date(end_date) : new Date(start);
  if (!end_date) {
    const months = plan.billing_cycle === 'annual' ? 12 : plan.billing_cycle === 'quarterly' ? 3 : 1;
    end.setMonth(end.getMonth() + months);
  }
  if (Number.isNaN(end.getTime()) || end <= start) {
    throw new AppError('end_date must be after start_date', 400, 'VALIDATION_ERROR');
  }

  if (subscription_status === 'active') {
    const overlap = await Subscription.findOne({
      tenant_id: toObjectId(tenantId),
      subscription_status: 'active',
      start_date: { $lte: end },
      end_date: { $gte: start },
    });
    if (overlap) {
      throw new AppError(
        'An active subscription already overlaps with the requested period',
        409,
        'OVERLAPPING_SUBSCRIPTION'
      );
    }
  }

  const sub = await Subscription.create({
    tenant_id: toObjectId(tenantId),
    plan_id: plan._id,
    start_date: start,
    end_date: end,
    next_billing_date: next_billing_date ? new Date(next_billing_date) : end,
    amount: amount !== undefined ? Number(amount) : plan.price,
    payment_status,
    subscription_status,
  });

  const populated = await Subscription.findOne({ _id: sub._id }).populate('plan_id');
  return populated.toJSON();
}

export async function cancelSubscriptionForTenant({ tenantId, subscriptionId }) {
  const sub = await Subscription.findOne({
    _id: toObjectId(subscriptionId),
    tenant_id: toObjectId(tenantId),
  });
  if (!sub) {
    throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
  }
  sub.subscription_status = 'cancelled';
  await sub.save();
  return sub.toJSON();
}
