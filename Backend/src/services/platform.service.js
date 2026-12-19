/**
 * @file Platform Super Admin service for cross-tenant analytics, tenant onboarding and lifecycle
 * management, subscription activation/overrides, and global user status administration.
 */

import { AppError } from '../utils/AppError.js';
import { decryptCredentials } from '../utils/crypto.js';
import { isValidObjectId, toObjectId } from '../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { validateAndNormalizeTaxIds } from '../utils/taxId.js';
import { withTransaction } from '../utils/withTransaction.js';
import { DEFAULT_ROLE_NAMES } from '../constants/permissions.js';
import { seedDefaultChartOfAccounts } from './account.service.js';
import { recordPlatformAuditLog } from './auditLog.service.js';
import { seedDefaultRolesForTenant } from './permission.service.js';
import { getOrCreateTenantSettings } from './setting.service.js';
import {
  activateSubscriptionByPlatformAdmin,
  createSubscriptionForTenant,
} from './subscription.service.js';
import { AuditLog } from '../models/auditLog.model.js';
import { BookingProvider } from '../models/bookingProvider.model.js';
import { Branch } from '../models/branch.model.js';
import { Plan } from '../models/plan.model.js';
import { Subscription } from '../models/subscription.model.js';
import { Tenant } from '../models/tenant.model.js';
import { User } from '../models/user.model.js';

/**
 * Aggregate cross-tenant KPIs for the Platform Super Admin dashboard: tenant statuses,
 * subscription states (checking `end_date` for real-time expiry), plan/provider counts,
 * 12-month registration growth, and recent audit activity.
 *
 * @returns {Promise<object>} Platform-wide summary metrics and recent activity lists.
 */
export async function getPlatformDashboard() {
  const [
    totalTenants,
    activeTenants,
    inactiveTenants,
    suspendedTenants,
    totalSubs,
    activeSubs,
    expiredSubs,
    pendingSubs,
    cancelledSubs,
    totalPlans,
    activePlans,
    totalProviders,
    activeProviders,
    growthAgg,
    recentTenants,
    recentActivity,
  ] = await Promise.all([
    Tenant.countDocuments(),
    Tenant.countDocuments({ status: 'active' }),
    Tenant.countDocuments({ status: 'inactive' }),
    Tenant.countDocuments({ status: 'suspended' }),
    Subscription.countDocuments(),
    Subscription.countDocuments({ subscription_status: 'active', end_date: { $gte: new Date() } }),
    Subscription.countDocuments({
      $or: [
        { subscription_status: 'expired' },
        { subscription_status: 'active', end_date: { $lt: new Date() } },
      ],
    }),
    Subscription.countDocuments({ subscription_status: 'pending' }),
    Subscription.countDocuments({ subscription_status: 'cancelled' }),
    Plan.countDocuments(),
    Plan.countDocuments({ status: 'active' }),
    BookingProvider.countDocuments(),
    BookingProvider.countDocuments({ status: 'active' }),
    Tenant.aggregate([
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 12 },
    ]),
    Tenant.find().sort({ createdAt: -1 }).limit(5),
    AuditLog.find()
      .populate({ path: 'tenant_id', select: 'tenant_code tenant_name' })
      .populate({ path: 'user_id', select: 'full_name email' })
      .sort({ createdAt: -1 })
      .limit(10),
  ]);

  return {
    tenants: {
      total: totalTenants,
      active: activeTenants,
      inactive: inactiveTenants + suspendedTenants,
      suspended: suspendedTenants,
    },
    subscriptions: {
      total: totalSubs,
      active: activeSubs,
      expired: expiredSubs,
      pending: pendingSubs,
      cancelled: cancelledSubs,
    },
    plans: {
      total: totalPlans,
      active: activePlans,
    },
    providers: {
      total: totalProviders,
      active: activeProviders,
    },
    tenant_growth: growthAgg.map((g) => ({ month: g._id, registrations: g.count })),
    recent_tenants: recentTenants.map((t) => t.toJSON()),
    recent_activity: recentActivity.map((a) => a.toJSON()),
  };
}

/**
 * List all tenants on the platform with branch counts, user counts, and each tenant's
 * current active (or latest) subscription.
 *
 * @param {object} [queryParams={}] - Optional `status`, `search`, and pagination/sort params.
 * @returns {Promise<{ items: object[], pagination: object }>} Paginated tenant directory.
 */
export async function listPlatformTenants(queryParams = {}) {
  const filter = {};
  if (queryParams.status && ['active', 'inactive', 'suspended'].includes(queryParams.status)) {
    filter.status = queryParams.status;
  }
  if (queryParams.search) {
    const regex = new RegExp(
      String(queryParams.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'i'
    );
    filter.$or = [
      { tenant_code: regex },
      { tenant_name: regex },
      { email: regex },
      { owner_name: regex },
    ];
  }

  const { page, limit, skip, sort } = parsePagination(queryParams);
  const [tenants, total] = await Promise.all([
    Tenant.find(filter).sort(sort).skip(skip).limit(limit),
    Tenant.countDocuments(filter),
  ]);

  const tenantIds = tenants.map((t) => t._id);
  const [branchCounts, userCounts, subscriptions] = await Promise.all([
    Branch.aggregate([
      { $match: { tenant_id: { $in: tenantIds } } },
      { $group: { _id: '$tenant_id', count: { $sum: 1 } } },
    ]),
    User.aggregate([
      { $match: { tenant_id: { $in: tenantIds } } },
      { $group: { _id: '$tenant_id', count: { $sum: 1 } } },
    ]),
    Subscription.find({ tenant_id: { $in: tenantIds } })
      .populate('plan_id')
      .sort({ createdAt: -1 }),
  ]);

  const branchMap = new Map(branchCounts.map((b) => [String(b._id), b.count]));
  const userMap = new Map(userCounts.map((u) => [String(u._id), u.count]));
  const subMap = new Map();
  for (const s of subscriptions) {
    const tid = String(s.tenant_id);
    if (!subMap.has(tid) || s.subscription_status === 'active') {
      if (!subMap.has(tid) || subMap.get(tid).subscription_status !== 'active') {
        subMap.set(tid, s.toJSON());
      }
    }
  }

  const items = tenants.map((t) => {
    const json = t.toJSON();
    return {
      ...json,
      branch_count: branchMap.get(String(t._id)) || 0,
      user_count: userMap.get(String(t._id)) || 0,
      current_subscription: subMap.get(String(t._id)) || null,
    };
  });

  return {
    items,
    pagination: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Retrieve full platform-level details for a single tenant including its branches,
 * subscription history, and user count.
 *
 * @param {string} tenantId - Target tenant ObjectId string.
 * @returns {Promise<{ tenant: object, branches: object[], subscriptions: object[], user_count: number }>}
 */
export async function getPlatformTenantDetails(tenantId) {
  if (!isValidObjectId(tenantId)) {
    throw new AppError('Invalid tenant_id format', 400, 'INVALID_OBJECT_ID');
  }

  const tenant = await Tenant.findOne({ _id: toObjectId(tenantId) });
  if (!tenant) {
    throw new AppError('Tenant not found', 404, 'TENANT_NOT_FOUND');
  }

  const [branches, subscriptions, usersCount] = await Promise.all([
    Branch.find({ tenant_id: tenant._id }).sort({ createdAt: 1 }),
    Subscription.find({ tenant_id: tenant._id }).populate('plan_id').sort({ createdAt: -1 }),
    User.countDocuments({ tenant_id: tenant._id }),
  ]);

  return {
    tenant: tenant.toJSON(),
    branches: branches.map((b) => b.toJSON()),
    subscriptions: subscriptions.map((s) => s.toJSON()),
    user_count: usersCount,
  };
}

/**
 * Transition a tenant's operational status (`active`, `inactive`, or `suspended`) and record
 * a platform-level audit entry.
 *
 * @param {object} params
 * @param {string} params.tenantId - Target tenant ID.
 * @param {'active'|'inactive'|'suspended'} params.status - New tenant status.
 * @param {string} [params.actorEmail=''] - Super Admin email for audit trail attribution.
 * @returns {Promise<object>} Updated tenant JSON.
 */
export async function updatePlatformTenantStatus({ tenantId, status, actorEmail = '' }) {
  if (!['active', 'inactive', 'suspended'].includes(status)) {
    throw new AppError('status must be active, inactive, or suspended', 400, 'VALIDATION_ERROR');
  }
  const tenant = await Tenant.findOne({ _id: toObjectId(tenantId) });
  if (!tenant) {
    throw new AppError('Tenant not found', 404, 'TENANT_NOT_FOUND');
  }
  tenant.status = status;
  await tenant.save();

  await recordPlatformAuditLog({
    tenantId: tenant._id,
    actorEmail,
    module: 'platform',
    action: 'update_tenant_status',
    entityType: 'Tenant',
    entityId: tenant._id,
    summary: `Platform Super Admin set tenant ${tenant.tenant_code} status to ${status}`,
  });

  return tenant.toJSON();
}

/**
 * Onboard a new tenant organization from the Platform Super Admin console.
 * Atomically creates the `Tenant` and its initial HQ `Branch`, normalizes tax IDs (PAN/GSTIN),
 * seeds default RBAC roles, tenant settings, and Chart of Accounts, creates the initial
 * Tenant Admin user, and optionally activates an initial subscription plan.
 *
 * @param {object} params
 * @param {object} [params.payload={}] - Onboarding details (`tenant_code`, `tenant_name`, `owner_name`, `email`, tax IDs, HQ branch, `plan_id`, etc.).
 * @param {string} [params.actorEmail=''] - Super Admin email for audit attribution.
 * @returns {Promise<{ tenant: object, branch: object, subscription: object|null }>}
 */
export async function onboardPlatformTenant({ payload = {}, actorEmail = '' }) {
  const {
    tenant_code,
    tenant_name,
    owner_name,
    email,
    phone = '',
    business_type = 'Travel Agency',
    GSTIN = '',
    PAN = '',
    address = '',
    city = '',
    state = 'Rajasthan',
    country = 'India',
    branch_code = 'HQ',
    branch_name = 'Head Office',
    admin_password = 'Password@123',
    plan_id = null,
  } = payload;

  if (!tenant_code || !tenant_name || !owner_name || !email) {
    throw new AppError(
      'tenant_code, tenant_name, owner_name, and email are required',
      400,
      'VALIDATION_ERROR'
    );
  }

  const normCode = String(tenant_code).trim().toUpperCase();
  const normalizedTax = validateAndNormalizeTaxIds({ PAN, GSTIN, state });
  const existing = await Tenant.findOne({ tenant_code: normCode });
  if (existing) {
    throw new AppError(`Tenant code ${normCode} already exists`, 409, 'DUPLICATE_TENANT_CODE');
  }

  const created = await withTransaction(async (session) => {
    const opts = session ? { session } : undefined;
    const [tenant] = await Tenant.create(
      [
        {
          tenant_code: normCode,
          tenant_name: String(tenant_name).trim(),
          owner_name: String(owner_name).trim(),
          email: String(email).trim().toLowerCase(),
          phone,
          business_type,
          GSTIN: normalizedTax.GSTIN,
          PAN: normalizedTax.PAN,
          address,
          city,
          state,
          country,
          status: 'active',
        },
      ],
      opts
    );

    const [branch] = await Branch.create(
      [
        {
          tenant_id: tenant._id,
          branch_code: String(branch_code || 'HQ').trim().toUpperCase(),
          branch_name: String(branch_name || `${tenant_name} HQ`).trim(),
          city,
          state,
          email: String(email).trim().toLowerCase(),
          phone,
          contact_person: owner_name,
          status: 'active',
        },
      ],
      opts
    );

    return { tenant, branch };
  });

  await recordPlatformAuditLog({
    tenantId: created.tenant._id,
    actorEmail,
    module: 'platform',
    action: 'onboard_tenant',
    entityType: 'Tenant',
    entityId: created.tenant._id,
    summary: `Platform Super Admin onboarded tenant ${created.tenant.tenant_code}`,
  });

  // Seed default roles, CoA, settings, initial Tenant Admin user & subscription cleanly
  const roles = await seedDefaultRolesForTenant(created.tenant._id);
  await getOrCreateTenantSettings(created.tenant._id);
  await seedDefaultChartOfAccounts(created.tenant._id);

  await User.create({
    tenant_id: created.tenant._id,
    role_id: roles[DEFAULT_ROLE_NAMES.TENANT_ADMIN]._id,
    branch_id: null,
    full_name: owner_name,
    email: String(email).trim().toLowerCase(),
    phone,
    password: admin_password,
    status: 'active',
  });

  let subscription = null;
  if (plan_id) {
    subscription = await createSubscriptionForTenant({
      tenantId: created.tenant._id,
      payload: { plan_id, replace_active: true, subscription_status: 'active', payment_status: 'paid' },
    });
  }

  return {
    tenant: created.tenant.toJSON(),
    branch: created.branch.toJSON(),
    subscription,
  };
}

/**
 * List subscriptions across all tenants with optional tenant, plan, and status filters.
 *
 * @param {object} [queryParams={}] - Filter and pagination parameters.
 * @returns {Promise<{ items: object[], pagination: object }>} Paginated subscriptions.
 */
export async function listPlatformSubscriptions(queryParams = {}) {
  const filter = {};
  if (queryParams.tenant_id && isValidObjectId(queryParams.tenant_id)) {
    filter.tenant_id = toObjectId(queryParams.tenant_id);
  }
  if (queryParams.plan_id && isValidObjectId(queryParams.plan_id)) {
    filter.plan_id = toObjectId(queryParams.plan_id);
  }
  if (
    queryParams.subscription_status &&
    ['active', 'pending', 'expired', 'cancelled'].includes(queryParams.subscription_status)
  ) {
    filter.subscription_status = queryParams.subscription_status;
  }

  const { page, limit, skip, sort } = parsePagination(queryParams);
  const [items, total] = await Promise.all([
    Subscription.find(filter)
      .populate({ path: 'tenant_id', select: 'tenant_code tenant_name email status' })
      .populate('plan_id')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Subscription.countDocuments(filter),
  ]);

  return {
    items: items.map((s) => s.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Update a tenant subscription's status from the Platform Super Admin console.
 * Activating a `pending` subscription delegates to `activateSubscriptionByPlatformAdmin` so
 * any overlapping active subscription is atomically superseded and `payment_status` becomes `paid`.
 *
 * @param {object} params
 * @param {string} params.subscriptionId - Target subscription ID.
 * @param {'active'|'cancelled'|'expired'|'pending'} params.status - Target status.
 * @param {string} [params.actorEmail=''] - Super Admin email for audit attribution.
 * @returns {Promise<object>} Updated subscription JSON.
 */
export async function updatePlatformSubscriptionStatus({
  subscriptionId,
  status,
  actorEmail = '',
}) {
  if (!['active', 'cancelled', 'expired', 'pending'].includes(status)) {
    throw new AppError('Invalid subscription_status', 400, 'VALIDATION_ERROR');
  }

  if (status === 'active') {
    const activated = await activateSubscriptionByPlatformAdmin({
      subscriptionId,
      replace_active: true,
    });
    await recordPlatformAuditLog({
      tenantId: activated.tenant_id,
      actorEmail,
      module: 'platform',
      action: 'activate_subscription',
      entityType: 'Subscription',
      entityId: subscriptionId,
      summary: `Platform Super Admin activated subscription ${subscriptionId}`,
    });
    return activated;
  }

  const sub = await Subscription.findOne({ _id: toObjectId(subscriptionId) }).populate('plan_id');
  if (!sub) {
    throw new AppError('Subscription not found', 404, 'SUBSCRIPTION_NOT_FOUND');
  }
  sub.subscription_status = status;
  await sub.save();

  await recordPlatformAuditLog({
    tenantId: sub.tenant_id,
    actorEmail,
    module: 'platform',
    action: 'update_subscription_status',
    entityType: 'Subscription',
    entityId: sub._id,
    summary: `Platform Super Admin changed subscription status to ${status}`,
  });

  return sub.toJSON();
}

/**
 * List users across all tenants with optional status, tenant, and text search (matching
 * user fields or tenant code/name) plus global active/inactive summary counts.
 *
 * @param {object} [queryParams={}] - Filter and pagination parameters.
 * @returns {Promise<{ items: object[], pagination: object, summary: { total: number, active: number, inactive: number } }>}
 */
export async function listPlatformUsers(queryParams = {}) {
  const filter = {};
  if (queryParams.status && ['active', 'inactive'].includes(queryParams.status)) {
    filter.status = queryParams.status;
  }
  if (queryParams.tenant_id && isValidObjectId(queryParams.tenant_id)) {
    filter.tenant_id = toObjectId(queryParams.tenant_id);
  }
  if (queryParams.search) {
    const regex = new RegExp(
      String(queryParams.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'i'
    );
    const matchingTenants = await Tenant.find({
      $or: [{ tenant_code: regex }, { tenant_name: regex }],
    }).select('_id');
    const tenantIds = matchingTenants.map((t) => t._id);

    filter.$or = [
      { full_name: regex },
      { email: regex },
      { phone: regex },
      ...(tenantIds.length > 0 ? [{ tenant_id: { $in: tenantIds } }] : []),
    ];
  }

  const { page, limit, skip, sort } = parsePagination(queryParams);
  const [users, total, activeCount, inactiveCount] = await Promise.all([
    User.find(filter)
      .populate({ path: 'tenant_id', select: 'tenant_code tenant_name status' })
      .populate({ path: 'branch_id', select: 'branch_code branch_name status' })
      .populate({ path: 'role_id', select: 'role_name is_system_role status' })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    User.countDocuments(filter),
    User.countDocuments({ status: 'active' }),
    User.countDocuments({ status: 'inactive' }),
  ]);

  return {
    items: users.map((u) => u.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
    summary: {
      total: activeCount + inactiveCount,
      active: activeCount,
      inactive: inactiveCount,
    },
  };
}

/**
 * Activate or deactivate any tenant user from the Platform Super Admin console.
 * Increments `token_version` when deactivating so active JWTs are immediately invalidated.
 *
 * @param {object} params
 * @param {string} params.userId - Target user ID.
 * @param {'active'|'inactive'} params.status - New user status.
 * @param {string} [params.actorEmail=''] - Super Admin email for audit attribution.
 * @returns {Promise<object>} Updated, populated user JSON.
 */
export async function updatePlatformUserStatus({ userId, status, actorEmail = '' }) {
  if (!['active', 'inactive'].includes(status)) {
    throw new AppError('status must be active or inactive', 400, 'VALIDATION_ERROR');
  }

  const user = await User.findOne({ _id: toObjectId(userId) }).select('+token_version');
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  user.status = status;
  if (status === 'inactive') {
    user.token_version = (user.token_version ?? 0) + 1;
  }
  await user.save();

  await recordPlatformAuditLog({
    tenantId: user.tenant_id,
    actorEmail,
    module: 'platform',
    action: 'update_user_status',
    entityType: 'User',
    entityId: user._id,
    summary: `Platform Super Admin marked user ${user.email} as ${status}`,
  }).catch(() => null);

  const populated = await User.findOne({ _id: user._id })
    .populate({ path: 'tenant_id', select: 'tenant_code tenant_name status' })
    .populate({ path: 'branch_id', select: 'branch_code branch_name status' })
    .populate({ path: 'role_id', select: 'role_name is_system_role status' });

  return populated.toJSON();
}

/**
 * Reveal a tenant user's current password for an authenticated Platform Super Admin.
 * Decrypts `password_encrypted` stored alongside the bcrypt hash on the `User` document.
 *
 * @param {object} params
 * @param {string} params.userId - Target user ObjectId string.
 * @returns {Promise<{ user_id: string, available: boolean, password: string|null }>}
 */
export async function revealPlatformUserPassword({ userId }) {
  const user = await User.findOne({ _id: toObjectId(userId) }).select('+password_encrypted');
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (!user.password_encrypted) {
    return {
      user_id: String(user._id),
      available: false,
      password: null,
    };
  }

  try {
    const decoded = decryptCredentials(user.password_encrypted);
    return {
      user_id: String(user._id),
      available: typeof decoded?.password === 'string' && decoded.password.length > 0,
      password: decoded?.password || null,
    };
  } catch {
    return {
      user_id: String(user._id),
      available: false,
      password: null,
    };
  }
}

/**
 * Reset a tenant user's password from the Platform Super Admin console.
 * Saving `user.password` updates both the bcrypt hash and encrypted copy via the
 * `User` schema pre-save hook, and increments `token_version` to revoke old sessions.
 *
 * @param {object} params
 * @param {string} params.userId - Target user ObjectId string.
 * @param {string} params.newPassword - New plaintext password (min 6 characters).
 * @param {string} [params.actorEmail=''] - Super Admin email for audit attribution.
 * @returns {Promise<object>} Updated populated user JSON.
 */
export async function updatePlatformUserPassword({ userId, newPassword, actorEmail = '' }) {
  if (!newPassword || String(newPassword).length < 6) {
    throw new AppError('password must be at least 6 characters long', 400, 'VALIDATION_ERROR');
  }

  const user = await User.findOne({ _id: toObjectId(userId) }).select('+token_version');
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  user.password = String(newPassword);
  user.token_version = (user.token_version ?? 0) + 1;
  await user.save();

  await recordPlatformAuditLog({
    tenantId: user.tenant_id,
    actorEmail,
    module: 'platform',
    action: 'update_user_password',
    entityType: 'User',
    entityId: user._id,
    summary: `Platform Super Admin updated password for user ${user.email}`,
  }).catch(() => null);

  const populated = await User.findOne({ _id: user._id })
    .populate({ path: 'tenant_id', select: 'tenant_code tenant_name status' })
    .populate({ path: 'branch_id', select: 'branch_code branch_name status' })
    .populate({ path: 'role_id', select: 'role_name is_system_role status' });

  return populated.toJSON();
}
