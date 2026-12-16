import { Branch } from '../modules/branches/branch.model.js';
import { getActiveSubscriptionForTenant } from '../modules/subscriptions/subscription.service.js';
import { User } from '../modules/users/user.model.js';
import { AppError } from '../utils/AppError.js';

/**
 * Require the authenticated tenant to hold a valid active subscription.
 */
export async function requireActiveSubscription(req, res, next) {
  try {
    if (!req.user?.tenant_id) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }

    const subscription = await getActiveSubscriptionForTenant(req.user.tenant_id);
    if (!subscription || !subscription.plan_id || subscription.plan_id.status !== 'active') {
      return next(
        new AppError(
          'Active subscription required to perform this operation',
          403,
          'SUBSCRIPTION_REQUIRED'
        )
      );
    }

    req.subscription = subscription.toJSON();
    req.plan = subscription.plan_id.toJSON();
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Require the tenant's active subscription plan to include a specific feature key.
 */
export function requireFeature(featureKey) {
  return async function featureGuard(req, res, next) {
    try {
      if (!req.plan) {
        const subscription = await getActiveSubscriptionForTenant(req.user?.tenant_id);
        if (!subscription || !subscription.plan_id) {
          return next(
            new AppError(
              'Active subscription required to access this feature',
              403,
              'SUBSCRIPTION_REQUIRED'
            )
          );
        }
        req.subscription = subscription.toJSON();
        req.plan = subscription.plan_id.toJSON();
      }

      const features = req.plan.features || [];
      if (!features.includes(featureKey)) {
        return next(
          new AppError(
            `Your current subscription plan (${req.plan.plan_name}) does not include feature: ${featureKey}`,
            403,
            'FEATURE_NOT_IN_PLAN'
          )
        );
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Enforce plan branch_limit before creating a new branch.
 */
export async function enforceBranchQuota(req, res, next) {
  try {
    if (!req.user?.tenant_id) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }

    let plan = req.plan;
    if (!plan) {
      const sub = await getActiveSubscriptionForTenant(req.user.tenant_id);
      if (!sub || !sub.plan_id) {
        return next(
          new AppError('Active subscription required to create branches', 403, 'SUBSCRIPTION_REQUIRED')
        );
      }
      req.subscription = sub.toJSON();
      plan = sub.plan_id.toJSON();
      req.plan = plan;
    }

    const branchCount = await Branch.countDocuments({
      tenant_id: req.user.tenant_id,
      status: 'active',
    });

    if (branchCount >= plan.branch_limit) {
      return next(
        new AppError(
          `Branch quota exceeded: plan "${plan.plan_name}" allows at most ${plan.branch_limit} active branch(es)`,
          403,
          'BRANCH_QUOTA_EXCEEDED'
        )
      );
    }

    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Enforce plan user_limit (when defined) before creating a new user.
 */
export async function enforceUserQuota(req, res, next) {
  try {
    if (!req.user?.tenant_id) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }

    let plan = req.plan;
    if (!plan) {
      const sub = await getActiveSubscriptionForTenant(req.user.tenant_id);
      if (!sub || !sub.plan_id) {
        return next(
          new AppError('Active subscription required to create users', 403, 'SUBSCRIPTION_REQUIRED')
        );
      }
      req.subscription = sub.toJSON();
      plan = sub.plan_id.toJSON();
      req.plan = plan;
    }

    if (plan.user_limit !== null && plan.user_limit !== undefined) {
      const userCount = await User.countDocuments({
        tenant_id: req.user.tenant_id,
        status: 'active',
      });

      if (userCount >= plan.user_limit) {
        return next(
          new AppError(
            `User quota exceeded: plan "${plan.plan_name}" allows at most ${plan.user_limit} active user(s)`,
            403,
            'USER_QUOTA_EXCEEDED'
          )
        );
      }
    }

    return next();
  } catch (err) {
    return next(err);
  }
}
