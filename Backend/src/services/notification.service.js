/**
 * @fileoverview In-app Notification service managing persistence, real-time Socket.IO
 * broadcast events, and multi-dimensional visibility scoping (tenant, branch, user,
 * and RBAC `allowedModules` so users only see alerts for modules they have access to).
 */
import { AppError } from '../utils/AppError.js';
import { sameObjectId, toObjectId } from '../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { Notification } from '../models/notification.model.js';
import {
  emitNotificationNew,
  emitNotificationRead,
  emitNotificationsReadAll,
} from '../realtime/socket.js';

/**
 * Persists an in-app notification (optionally within an active Mongoose transaction)
 * and emits a real-time `notification:new` event via Socket.IO.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} [params.branchId=null] - Branch scope (null for tenant-wide).
 * @param {string|import('mongoose').Types.ObjectId|null} [params.userId=null] - Target user (null for role/branch broadcast).
 * @param {string} params.module - Functional module key for RBAC module-scoped filtering.
 * @param {string} [params.type='info'] - Severity/style ('info' | 'success' | 'warning' | 'error').
 * @param {string} params.title - Short notification heading.
 * @param {string} params.message - Notification body text.
 * @param {string} [params.entityType=''] - Related entity type.
 * @param {string|import('mongoose').Types.ObjectId} [params.entityId=''] - Related entity ID.
 * @param {import('mongoose').ClientSession|null} [params.session=null] - Optional Mongoose session.
 * @returns {Promise<object>} Created Notification document.
 */
export async function createNotification({
  tenantId,
  branchId = null,
  userId = null,
  module,
  type = 'info',
  title,
  message,
  entityType = '',
  entityId = '',
  session = null,
}) {
  const doc = {
    tenant_id: toObjectId(tenantId),
    branch_id: branchId ? toObjectId(branchId) : null,
    user_id: userId ? toObjectId(userId) : null,
    module,
    type,
    title,
    message,
    entity_type: entityType,
    entity_id: entityId ? String(entityId) : '',
  };

  if (session) {
    const [created] = await Notification.create([doc], { session });
    emitNotificationNew(created.toJSON());
    return created;
  }
  const created = await Notification.create(doc);
  emitNotificationNew(created.toJSON());
  return created;
}

/**
 * Lists paginated notifications visible to a user.
 * Filters by tenant, user-targeted or broadcast (`user_id: null`), branch-targeted or
 * tenant-wide (`branch_id: null` when `branchScope` is set), and `allowedModules` so
 * users never see alerts belonging to modules outside their role permissions.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.userId - Current user ID.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {Array<string>|null} [params.allowedModules=null] - Module keys permitted for the caller's role.
 * @param {object} [params.queryParams={}] - Pagination and `is_read` filters.
 * @returns {Promise<{items: Array<object>, pagination: object}>} Paginated Notification records.
 */
export async function listNotifications({
  tenantId,
  userId,
  branchScope,
  allowedModules = null,
  queryParams = {},
}) {
  if (Array.isArray(allowedModules) && allowedModules.length === 0) {
    const { page, limit } = parsePagination(queryParams);
    return {
      items: [],
      pagination: buildPaginationMeta(0, page, limit),
    };
  }

  const filter = {
    tenant_id: toObjectId(tenantId),
    $or: [{ user_id: null }, { user_id: toObjectId(userId) }],
  };

  if (Array.isArray(allowedModules)) {
    filter.module = { $in: allowedModules };
  }

  if (branchScope) {
    filter.$and = [{ $or: [{ branch_id: null }, { branch_id: toObjectId(branchScope) }] }];
  }

  if (queryParams.is_read === 'true') filter.is_read = true;
  if (queryParams.is_read === 'false') filter.is_read = false;

  const { page, limit, skip, sort } = parsePagination(queryParams);
  const [items, total] = await Promise.all([
    Notification.find(filter).sort(sort).skip(skip).limit(limit),
    Notification.countDocuments(filter),
  ]);

  return {
    items: items.map((n) => n.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Marks a single notification as read after verifying tenant ownership, branch scope,
 * and module-level authorization (`allowedModules`), then emits a Socket.IO read event.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.notificationId - Notification identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} [params.branchScope=null] - Optional branch restriction.
 * @param {Array<string>|null} [params.allowedModules=null] - Permitted module keys for the caller.
 * @returns {Promise<object>} Updated Notification object.
 */
export async function markNotificationRead({
  tenantId,
  notificationId,
  branchScope = null,
  allowedModules = null,
}) {
  const existing = await Notification.findOne({
    _id: toObjectId(notificationId),
    tenant_id: toObjectId(tenantId),
  });
  if (!existing) {
    throw new AppError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');
  }
  if (branchScope && existing.branch_id && !sameObjectId(existing.branch_id, branchScope)) {
    throw new AppError('Forbidden: notification belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  if (Array.isArray(allowedModules) && !allowedModules.includes(existing.module)) {
    throw new AppError('Forbidden: notification belongs to an unassigned module', 403, 'FORBIDDEN');
  }

  existing.is_read = true;
  existing.read_at = new Date();
  await existing.save();
  const json = existing.toJSON();
  emitNotificationRead(json);
  return json;
}

/**
 * Bulk-marks all unread notifications visible to the caller (respecting user, branch,
 * and `allowedModules` scopes) as read and broadcasts a Socket.IO read-all event when
 * any records were modified.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.userId - Current user ID.
 * @param {string|import('mongoose').Types.ObjectId|null} [params.branchScope=null] - Optional branch restriction.
 * @param {Array<string>|null} [params.allowedModules=null] - Permitted module keys for the caller.
 * @returns {Promise<{modified_count: number}>} Count of updated notifications.
 */
export async function markAllNotificationsRead({
  tenantId,
  userId,
  branchScope = null,
  allowedModules = null,
}) {
  if (Array.isArray(allowedModules) && allowedModules.length === 0) {
    return { modified_count: 0 };
  }

  const filter = {
    tenant_id: toObjectId(tenantId),
    is_read: false,
    $or: [{ user_id: null }, { user_id: toObjectId(userId) }],
  };
  if (Array.isArray(allowedModules)) {
    filter.module = { $in: allowedModules };
  }
  if (branchScope) {
    filter.$and = [{ $or: [{ branch_id: null }, { branch_id: toObjectId(branchScope) }] }];
  }

  const result = await Notification.updateMany(
    filter,
    { $set: { is_read: true, read_at: new Date() } }
  );
  if (result.modifiedCount > 0) {
    emitNotificationsReadAll({ tenantId, userId, allowedModules });
  }
  return { modified_count: result.modifiedCount };
}
