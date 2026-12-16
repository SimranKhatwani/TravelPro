import {
  activateSubscriptionByPlatformAdmin,
  cancelSubscriptionForTenant,
  createSubscriptionForTenant,
  getActiveSubscriptionForTenant,
  listTenantSubscriptions,
  requestSubscriptionForTenant,
} from '../services/subscription.service.js';

export async function getCurrentSubscriptionHandler(req, res, next) {
  try {
    const sub = await getActiveSubscriptionForTenant(req.user.tenant_id);
    res.status(200).json({ success: true, data: sub ? sub.toJSON() : null });
  } catch (err) {
    next(err);
  }
}

export async function listSubscriptionsHandler(req, res, next) {
  try {
    const subs = await listTenantSubscriptions(req.user.tenant_id);
    res.status(200).json({ success: true, data: subs });
  } catch (err) {
    next(err);
  }
}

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
