import { Plan } from '../models/plan.model.js';
import { Subscription } from '../models/subscription.model.js';
import { Tenant } from '../models/tenant.model.js';
import { AppError } from '../utils/AppError.js';
import { isValidObjectId, toObjectId } from '../utils/objectId.js';
import { withTransaction } from '../utils/withTransaction.js';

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
  const {
    plan_name,
    description = '',
    price,
    billing_cycle = 'monthly',
    branch_limit,
    user_limit = null,
    features = [],
  } = payload || {};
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

export async function updatePlan(planId, payload = {}) {
  const plan = await Plan.findOne({ _id: toObjectId(planId) });
  if (!plan) {
    throw new AppError('Plan not found', 404, 'PLAN_NOT_FOUND');
  }
  const allowed = [
    'plan_name',
    'description',
    'price',
    'billing_cycle',
    'branch_limit',
    'user_limit',
    'features',
    'status',
  ];
  for (const field of allowed) {
    if (payload[field] !== undefined) plan[field] = payload[field];
  }
  await plan.save();
  return plan.toJSON();
}

export async function deletePlan(planId) {
  const pid = toObjectId(planId);
  const plan = await Plan.findOne({ _id: pid });
  if (!plan) {
    throw new AppError('Plan not found', 404, 'PLAN_NOT_FOUND');
  }
  const subRef = await Subscription.exists({ plan_id: pid });
  if (subRef) {
    throw new AppError(
      'Cannot delete plan because existing tenant subscriptions reference it. Deactivate it instead.',
      409,
      'PLAN_IN_USE'
    );
  }
  await Plan.deleteOne({ _id: pid });
  return { deleted: true, plan_id: String(pid) };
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

function computePeriodDates(plan, startDateInput = new Date(), endDateInput = null) {
  const start = new Date(startDateInput);
  if (Number.isNaN(start.getTime())) {
    throw new AppError('Invalid start_date', 400, 'VALIDATION_ERROR');
  }
  let end = endDateInput ? new Date(endDateInput) : new Date(start);
  if (!endDateInput) {
    const months = plan.billing_cycle === 'annual' ? 12 : plan.billing_cycle === 'quarterly' ? 3 : 1;
    end.setMonth(end.getMonth() + months);
  }
  if (Number.isNaN(end.getTime()) || end <= start) {
    throw new AppError('end_date must be after start_date', 400, 'VALIDATION_ERROR');
  }
  return { start, end };
}

/**
 * Platform Super Admin creates/assigns a subscription for a tenant.
 * Plan price and limits come strictly from the Plan document.
 */
export async function createSubscriptionForTenant({ tenantId, payload }) {
  const {
    plan_id,
    start_date = new Date(),
    end_date = null,
    next_billing_date = null,
    payment_status = 'paid',
    subscription_status = 'active',
    replace_active = false,
  } = payload || {};

  if (!isValidObjectId(tenantId)) {
    throw new AppError('Valid tenant_id is required', 400, 'VALIDATION_ERROR');
  }
  if (!isValidObjectId(plan_id)) {
    throw new AppError('Valid plan_id is required', 400, 'VALIDATION_ERROR');
  }

  return withTransaction(async (session) => {
    const tq = Tenant.findOne({ _id: toObjectId(tenantId), status: 'active' });
    if (session) tq.session(session);
    const tenant = await tq;
    if (!tenant) {
      throw new AppError('Active tenant not found', 404, 'TENANT_NOT_FOUND');
    }

    const pq = Plan.findOne({ _id: toObjectId(plan_id), status: 'active' });
    if (session) pq.session(session);
    const plan = await pq;
    if (!plan) {
      throw new AppError('Active plan not found', 404, 'PLAN_NOT_FOUND');
    }

    const { start, end } = computePeriodDates(plan, start_date, end_date);
    const opts = session ? { session } : undefined;

    if (subscription_status === 'active') {
      const overlapQ = Subscription.findOne({
        tenant_id: tenant._id,
        subscription_status: 'active',
        start_date: { $lte: end },
        end_date: { $gte: start },
      });
      if (session) overlapQ.session(session);
      const overlap = await overlapQ;

      if (overlap) {
        if (!replace_active) {
          throw new AppError(
            'An active subscription already overlaps with the requested period',
            409,
            'OVERLAPPING_SUBSCRIPTION'
          );
        }
        overlap.subscription_status = 'cancelled';
        await overlap.save(opts);
      }
    }

    const [sub] = await Subscription.create(
      [
        {
          tenant_id: tenant._id,
          plan_id: plan._id,
          start_date: start,
          end_date: end,
          next_billing_date: next_billing_date ? new Date(next_billing_date) : end,
          amount: plan.price, // Strictly derived from Plan
          payment_status,
          subscription_status,
        },
      ],
      opts
    );

    const popQ = Subscription.findOne({ _id: sub._id }).populate('plan_id');
    if (session) popQ.session(session);
    const populated = await popQ;
    return populated.toJSON();
  });
}

/**
 * Tenant Admin submits a subscription/upgrade request.
 * Always creates a PENDING record with server-derived plan pricing (never active/paid).
 */
export async function requestSubscriptionForTenant({ tenantId, payload = {} }) {
  const { plan_id } = payload;
  if (!isValidObjectId(plan_id)) {
    throw new AppError('Valid plan_id is required', 400, 'VALIDATION_ERROR');
  }

  const plan = await Plan.findOne({ _id: toObjectId(plan_id), status: 'active' });
  if (!plan) {
    throw new AppError('Active plan not found', 404, 'PLAN_NOT_FOUND');
  }

  const { start, end } = computePeriodDates(plan, new Date(), null);

  const sub = await Subscription.create({
    tenant_id: toObjectId(tenantId),
    plan_id: plan._id,
    start_date: start,
    end_date: end,
    next_billing_date: end,
    amount: plan.price,
    payment_status: 'pending',
    subscription_status: 'pending',
  });

  const populated = await Subscription.findOne({ _id: sub._id }).populate('plan_id');
  return populated.toJSON();
}

/**
 * Platform Super Admin activates a pending subscription request.
 */
export async function activateSubscriptionByPlatformAdmin({
  subscriptionId,
  replace_active = true,
}) {
  return withTransaction(async (session) => {
    const sq = Subscription.findOne({ _id: toObjectId(subscriptionId) }).populate('plan_id');
    if (session) sq.session(session);
    const sub = await sq;
    if (!sub) {
      throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
    }
    if (sub.subscription_status !== 'pending') {
      throw new AppError(
        `Only pending subscriptions can be activated (current: ${sub.subscription_status})`,
        400,
        'INVALID_SUBSCRIPTION_STATUS'
      );
    }

    const opts = session ? { session } : undefined;
    const overlapQ = Subscription.findOne({
      tenant_id: sub.tenant_id,
      _id: { $ne: sub._id },
      subscription_status: 'active',
      start_date: { $lte: sub.end_date },
      end_date: { $gte: sub.start_date },
    });
    if (session) overlapQ.session(session);
    const overlap = await overlapQ;

    if (overlap) {
      if (!replace_active) {
        throw new AppError(
          'An active subscription overlaps this period',
          409,
          'OVERLAPPING_SUBSCRIPTION'
        );
      }
      overlap.subscription_status = 'cancelled';
      await overlap.save(opts);
    }

    sub.payment_status = 'paid';
    sub.subscription_status = 'active';
    await sub.save(opts);

    return sub.toJSON();
  });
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
