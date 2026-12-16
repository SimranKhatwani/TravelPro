import { toObjectId } from '../utils/objectId.js';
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
