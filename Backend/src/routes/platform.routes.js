import { Router } from 'express';
import {
  authenticatePlatformAdmin,
  issuePlatformAdminToken,
  verifyPlatformAdminCredentials,
} from '../middlewares/platformAdmin.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { listPlatformAuditLogs, recordPlatformAuditLog } from '../services/auditLog.service.js';
import {
  createProvider,
  deleteProvider,
  listProviders,
  updateProvider,
} from '../services/bookingProvider.service.js';
import {
  getPlatformDashboard,
  getPlatformTenantDetails,
  listPlatformSubscriptions,
  listPlatformTenants,
  listPlatformUsers,
  onboardPlatformTenant,
  updatePlatformSubscriptionStatus,
  updatePlatformTenantStatus,
  updatePlatformUserStatus,
} from '../services/platform.service.js';
import {
  activateSubscriptionByPlatformAdmin,
  createPlan,
  createSubscriptionForTenant,
  deletePlan,
  listPlans,
  updatePlan,
} from '../services/subscription.service.js';
import { AppError } from '../utils/AppError.js';

const router = Router();

// ---------- Platform Super Admin Authentication ----------
router.post('/auth/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      throw new AppError('email and password are required', 400, 'VALIDATION_ERROR');
    }

    if (!verifyPlatformAdminCredentials(email, password)) {
      throw new AppError('Invalid platform super admin credentials', 401, 'INVALID_CREDENTIALS');
    }

    const normEmail = String(email).trim().toLowerCase();
    const token = issuePlatformAdminToken(normEmail);
    await recordPlatformAuditLog({
      actorEmail: normEmail,
      module: 'platform',
      action: 'platform_admin_login',
      entityType: 'PlatformAdmin',
      summary: `Platform Super Admin ${normEmail} logged in`,
      ipAddress: req.ip || '',
    }).catch(() => null);

    res.status(200).json({
      success: true,
      data: {
        token,
        token_type: 'Bearer',
        role: 'PLATFORM_SUPER_ADMIN',
        email: normEmail,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.use(authenticatePlatformAdmin);

router.get('/auth/me', (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      email: req.platformAdmin?.email || 'superadmin@travelpro.platform',
      role: 'PLATFORM_SUPER_ADMIN',
      scope: 'platform_super_admin',
    },
  });
});

router.post('/auth/logout', async (req, res, next) => {
  try {
    await recordPlatformAuditLog({
      actorEmail: req.platformAdmin?.email || '',
      module: 'platform',
      action: 'platform_admin_logout',
      entityType: 'PlatformAdmin',
      summary: `Platform Super Admin signed out`,
      ipAddress: req.ip || '',
    }).catch(() => null);
    res.status(200).json({ success: true, data: { logged_out: true } });
  } catch (err) {
    next(err);
  }
});

// ---------- Platform Dashboard ----------
router.get('/dashboard', async (req, res, next) => {
  try {
    const data = await getPlatformDashboard();
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// ---------- Platform Tenant Management ----------
router.get('/tenants', async (req, res, next) => {
  try {
    const result = await listPlatformTenants(req.query);
    res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
  } catch (err) {
    next(err);
  }
});

router.post('/tenants', async (req, res, next) => {
  try {
    const data = await onboardPlatformTenant({
      payload: req.body,
      actorEmail: req.platformAdmin?.email || '',
    });
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/tenants/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const data = await getPlatformTenantDetails(req.params.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.patch('/tenants/:id/status', validateObjectId('id'), async (req, res, next) => {
  try {
    const data = await updatePlatformTenantStatus({
      tenantId: req.params.id,
      status: req.body?.status,
      actorEmail: req.platformAdmin?.email || '',
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// ---------- Platform Plan Management ----------
router.get('/plans', async (req, res, next) => {
  try {
    const plans = await listPlans({ status: req.query?.status });
    res.status(200).json({ success: true, data: plans });
  } catch (err) {
    next(err);
  }
});

router.post('/plans', async (req, res, next) => {
  try {
    const plan = await createPlan(req.body);
    await recordPlatformAuditLog({
      actorEmail: req.platformAdmin?.email || '',
      module: 'platform',
      action: 'create_plan',
      entityType: 'Plan',
      entityId: plan.plan_id,
      summary: `Created SaaS plan ${plan.plan_name}`,
    }).catch(() => null);
    res.status(201).json({ success: true, data: plan });
  } catch (err) {
    next(err);
  }
});

router.put('/plans/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const plan = await updatePlan(req.params.id, req.body);
    await recordPlatformAuditLog({
      actorEmail: req.platformAdmin?.email || '',
      module: 'platform',
      action: 'update_plan',
      entityType: 'Plan',
      entityId: req.params.id,
      summary: `Updated SaaS plan ${plan.plan_name}`,
    }).catch(() => null);
    res.status(200).json({ success: true, data: plan });
  } catch (err) {
    next(err);
  }
});

router.patch('/plans/:id/status', validateObjectId('id'), async (req, res, next) => {
  try {
    const plan = await updatePlan(req.params.id, { status: req.body?.status });
    res.status(200).json({ success: true, data: plan });
  } catch (err) {
    next(err);
  }
});

router.delete('/plans/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const result = await deletePlan(req.params.id);
    await recordPlatformAuditLog({
      actorEmail: req.platformAdmin?.email || '',
      module: 'platform',
      action: 'delete_plan',
      entityType: 'Plan',
      entityId: req.params.id,
      summary: `Deleted SaaS plan ${req.params.id}`,
    }).catch(() => null);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// ---------- Platform Subscription Management ----------
router.get('/subscriptions', async (req, res, next) => {
  try {
    const result = await listPlatformSubscriptions(req.query);
    res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
  } catch (err) {
    next(err);
  }
});

router.post('/subscriptions', async (req, res, next) => {
  try {
    const sub = await createSubscriptionForTenant({
      tenantId: req.body?.tenant_id,
      payload: req.body,
    });
    await recordPlatformAuditLog({
      tenantId: req.body?.tenant_id,
      actorEmail: req.platformAdmin?.email || '',
      module: 'platform',
      action: 'provision_subscription',
      entityType: 'Subscription',
      entityId: sub.subscription_id,
      summary: `Provisioned subscription for tenant ${req.body?.tenant_id}`,
    }).catch(() => null);
    res.status(201).json({ success: true, data: sub });
  } catch (err) {
    next(err);
  }
});

router.patch('/subscriptions/:id/activate', validateObjectId('id'), async (req, res, next) => {
  try {
    const sub = await activateSubscriptionByPlatformAdmin({
      subscriptionId: req.params.id,
      replace_active: req.body?.replace_active !== false,
    });
    await recordPlatformAuditLog({
      tenantId: sub.tenant_id,
      actorEmail: req.platformAdmin?.email || '',
      module: 'platform',
      action: 'activate_subscription',
      entityType: 'Subscription',
      entityId: req.params.id,
      summary: `Activated subscription ${req.params.id}`,
    }).catch(() => null);
    res.status(200).json({ success: true, data: sub });
  } catch (err) {
    next(err);
  }
});

router.patch('/subscriptions/:id/status', validateObjectId('id'), async (req, res, next) => {
  try {
    const sub = await updatePlatformSubscriptionStatus({
      subscriptionId: req.params.id,
      status: req.body?.status,
      actorEmail: req.platformAdmin?.email || '',
    });
    res.status(200).json({ success: true, data: sub });
  } catch (err) {
    next(err);
  }
});

// ---------- Platform Global Booking Providers ----------
router.get('/providers', async (req, res, next) => {
  try {
    const providers = await listProviders({ status: req.query?.status });
    res.status(200).json({ success: true, data: providers });
  } catch (err) {
    next(err);
  }
});

router.post('/providers', async (req, res, next) => {
  try {
    const provider = await createProvider(req.body);
    await recordPlatformAuditLog({
      actorEmail: req.platformAdmin?.email || '',
      module: 'platform',
      action: 'create_booking_provider',
      entityType: 'BookingProvider',
      entityId: provider.provider_id,
      summary: `Registered global provider ${provider.provider_code}`,
    }).catch(() => null);
    res.status(201).json({ success: true, data: provider });
  } catch (err) {
    next(err);
  }
});

router.put('/providers/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const provider = await updateProvider(req.params.id, req.body);
    res.status(200).json({ success: true, data: provider });
  } catch (err) {
    next(err);
  }
});

router.patch('/providers/:id/status', validateObjectId('id'), async (req, res, next) => {
  try {
    const provider = await updateProvider(req.params.id, { status: req.body?.status });
    res.status(200).json({ success: true, data: provider });
  } catch (err) {
    next(err);
  }
});

router.delete('/providers/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const result = await deleteProvider(req.params.id);
    await recordPlatformAuditLog({
      actorEmail: req.platformAdmin?.email || '',
      module: 'platform',
      action: 'delete_booking_provider',
      entityType: 'BookingProvider',
      entityId: req.params.id,
      summary: `Deleted global provider ${req.params.id}`,
    }).catch(() => null);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// ---------- Platform Users Management ----------
router.get('/users', async (req, res, next) => {
  try {
    const result = await listPlatformUsers(req.query);
    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
      summary: result.summary,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id/status', validateObjectId('id'), async (req, res, next) => {
  try {
    const data = await updatePlatformUserStatus({
      userId: req.params.id,
      status: req.body?.status,
      actorEmail: req.platformAdmin?.email || '',
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// ---------- Platform Audit Logs ----------
router.get('/audit-logs', async (req, res, next) => {
  try {
    const result = await listPlatformAuditLogs({ queryParams: req.query });
    res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
  } catch (err) {
    next(err);
  }
});

export default router;
