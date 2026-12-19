/**
 * @fileoverview HTTP request handlers for tenant SaaS subscriptions.
 * Combines tenant-scoped endpoints (view current/historical subscriptions, request plan
 * changes, cancel) with Platform Super Admin endpoints (provision and activate subscriptions).
 */

import {
  activateSubscriptionByPlatformAdmin,
  cancelSubscriptionForTenant,
  createSubscriptionForTenant,
  getActiveSubscriptionForTenant,
  listTenantSubscriptions,
  requestSubscriptionForTenant,
} from '../services/subscription.service.js';

/**
 * Retrieve the authenticated tenant's currently active subscription (or `null` if none).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function getCurrentSubscriptionHandler(req, res, next) {
  try {
    const sub = await getActiveSubscriptionForTenant(req.user.tenant_id);
    res.status(200).json({ success: true, data: sub ? sub.toJSON() : null });
  } catch (err) {
    next(err);
  }
}

/**
 * List all subscription records (active, pending, cancelled, expired) for the authenticated tenant.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function listSubscriptionsHandler(req, res, next) {
  try {
    const subs = await listTenantSubscriptions(req.user.tenant_id);
    res.status(200).json({ success: true, data: subs });
  } catch (err) {
    next(err);
  }
}

/**
 * Platform Super Admin handler to provision a subscription directly for a target `tenant_id`.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function createSubscriptionHandler(req, res, next) {
  try {
    const sub = await createSubscriptionForTenant({
      tenantId: req.body?.tenant_id,
      payload: req.body,
    });
    res.status(201).json({ success: true, data: sub });
  } catch (err) {
    next(err);
  }
}

/**
 * Tenant-initiated handler to request a new subscription or plan upgrade for approval/activation.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function requestSubscriptionHandler(req, res, next) {
  try {
    const sub = await requestSubscriptionForTenant({
      tenantId: req.user.tenant_id,
      payload: req.body,
    });
    res.status(201).json({ success: true, data: sub });
  } catch (err) {
    next(err);
  }
}

/**
 * Platform Super Admin handler to activate a pending subscription by ID.
 * Supersedes any existing active subscription by default unless `replace_active: false` is explicitly passed.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function activateSubscriptionHandler(req, res, next) {
  try {
    const sub = await activateSubscriptionByPlatformAdmin({
      subscriptionId: req.params.id,
      replace_active: req.body?.replace_active !== false,
    });
    res.status(200).json({ success: true, data: sub });
  } catch (err) {
    next(err);
  }
}

/**
 * Cancel a subscription belonging to the authenticated tenant.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function cancelSubscriptionHandler(req, res, next) {
  try {
    const sub = await cancelSubscriptionForTenant({
      tenantId: req.user.tenant_id,
      subscriptionId: req.params.id,
    });
    res.status(200).json({ success: true, data: sub });
  } catch (err) {
    next(err);
  }
}
