import { isValidObjectId, toObjectId } from '../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { AuditLog } from '../models/auditLog.model.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'current_password',
  'new_password',
  'token',
  'access_token',
  'refresh_token',
  'secret',
  'api_secret',
  'api_key',
  'credentials',
  'credentials_encrypted',
  'authorization',
]);

function sanitizeMetadata(value, depth = 0) {
  if (value === null || value === undefined || depth > 4) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (typeof value === 'object' && !(value instanceof Date)) {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(String(k).toLowerCase())) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = sanitizeMetadata(v, depth + 1);
      }
    }
    return clean;
  }
  return value;
}

/**
 * Record a sanitized audit log entry inside a tenant.
 */
export async function recordAuditLog({
  tenantId,
  branchId = null,
  userId = null,
  module,
  action,
  entityType = '',
  entityId = '',
  summary = '',
  metadata = null,
  ipAddress = '',
  session = null,
}) {
  if (!tenantId || !module || !action) return null;

  const doc = {
    tenant_id: toObjectId(tenantId),
    branch_id: branchId ? toObjectId(branchId) : null,
    user_id: userId ? toObjectId(userId) : null,
    module,
    action,
    entity_type: entityType,
    entity_id: entityId ? String(entityId) : '',
    summary,
    metadata: metadata ? sanitizeMetadata(metadata) : null,
    ip_address: ipAddress,
  };

  if (session) {
    const [created] = await AuditLog.create([doc], { session });
    return created;
  }
  return AuditLog.create(doc);
}

export async function listAuditLogs({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  if (queryParams.module) filter.module = String(queryParams.module).trim();
  if (queryParams.action) filter.action = String(queryParams.action).trim();

  const { page, limit, skip, sort } = parsePagination(queryParams);
  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .populate({ path: 'user_id', select: 'full_name email' })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    AuditLog.countDocuments(filter),
  ]);

  return {
    items: items.map((i) => i.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Record a platform-level Super Admin audit log entry (outside any single tenant).
 */
export async function recordPlatformAuditLog({
  tenantId = null,
  actorEmail = '',
  module = 'platform',
  action,
  entityType = '',
  entityId = '',
  summary = '',
  metadata = null,
  ipAddress = '',
}) {
  if (!action) return null;

  return AuditLog.create({
    scope: 'platform',
    actor_type: 'platform_super_admin',
    actor_email: String(actorEmail || '').trim().toLowerCase(),
    tenant_id: tenantId && isValidObjectId(tenantId) ? toObjectId(tenantId) : null,
    branch_id: null,
    user_id: null,
    module,
    action,
    entity_type: entityType,
    entity_id: entityId ? String(entityId) : '',
    summary,
    metadata: metadata ? sanitizeMetadata(metadata) : null,
    ip_address: ipAddress,
  });
}

/**
 * List audit logs across the platform for Super Admin inspection.
 * Supports scope, tenant_id, action, module, entity_type, actor_email, search, and date_from/date_to filters.
 */
export async function listPlatformAuditLogs({ queryParams = {} } = {}) {
  const filter = {};
  if (queryParams.scope && ['platform', 'tenant'].includes(String(queryParams.scope))) {
    filter.scope = String(queryParams.scope);
  }
  if (queryParams.tenant_id && isValidObjectId(queryParams.tenant_id)) {
    filter.tenant_id = toObjectId(queryParams.tenant_id);
  }
  if (queryParams.module) filter.module = String(queryParams.module).trim();
  if (queryParams.action) filter.action = String(queryParams.action).trim();
  if (queryParams.entity_type) filter.entity_type = String(queryParams.entity_type).trim();
  if (queryParams.actor_email) {
    filter.actor_email = new RegExp(String(queryParams.actor_email).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }
  if (queryParams.search) {
    const safeRegex = new RegExp(String(queryParams.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { action: safeRegex },
      { summary: safeRegex },
      { entity_type: safeRegex },
      { actor_email: safeRegex },
    ];
  }
  if (queryParams.date_from || queryParams.date_to) {
    filter.createdAt = {};
    if (queryParams.date_from) filter.createdAt.$gte = new Date(queryParams.date_from);
    if (queryParams.date_to) {
      const end = new Date(queryParams.date_to);
      end.setUTCHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }

  const { page, limit, skip, sort } = parsePagination(queryParams);
  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .populate({ path: 'user_id', select: 'full_name email' })
      .populate({ path: 'tenant_id', select: 'tenant_code tenant_name' })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    AuditLog.countDocuments(filter),
  ]);

  return {
    items: items.map((i) => i.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}
