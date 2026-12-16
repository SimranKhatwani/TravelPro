import { AppError } from '../../utils/AppError.js';
import { toObjectId } from '../../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { Notification } from './notification.model.js';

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
    return created;
  }
  return Notification.create(doc);
}

export async function listNotifications({ tenantId, userId, branchScope, queryParams = {} }) {
  const filter = {
    tenant_id: toObjectId(tenantId),
    $or: [{ user_id: null }, { user_id: toObjectId(userId) }],
  };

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

export async function markNotificationRead({ tenantId, notificationId }) {
  const notif = await Notification.findOneAndUpdate(
    { _id: toObjectId(notificationId), tenant_id: toObjectId(tenantId) },
    { $set: { is_read: true, read_at: new Date() } },
    { returnDocument: 'after' }
  );
  if (!notif) {
    throw new AppError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');
  }
  return notif.toJSON();
}

export async function markAllNotificationsRead({ tenantId, userId }) {
  const result = await Notification.updateMany(
    {
      tenant_id: toObjectId(tenantId),
      is_read: false,
      $or: [{ user_id: null }, { user_id: toObjectId(userId) }],
    },
    { $set: { is_read: true, read_at: new Date() } }
  );
  return { modified_count: result.modifiedCount };
}
