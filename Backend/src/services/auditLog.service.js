/**
 * @fileoverview Audit logging service for both tenant-scoped business actions and
 * platform-level Super Admin events. Automatically redacts sensitive credential/token
 * keys from metadata payloads prior to persistence.
 */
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

/**
 * Recursively clones and redacts sensitive fields from audit metadata objects while
 * bounding recursion depth and array length to prevent oversized log documents.
 *
 * @param {*} value - Raw metadata value.
 * @param {number} [depth=0] - Current traversal depth (capped at 4).
 * @returns {*} Sanitized metadata safe for persistence.
 */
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
 * Records a sanitized audit log entry inside a tenant, optionally participating in an
 * active Mongoose transaction session so audit records roll back if the primary operation fails.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} [params.branchId=null] - Branch identifier if branch-scoped.
 * @param {string|import('mongoose').Types.ObjectId|null} [params.userId=null] - Acting user ID.
 * @param {string} params.module - Functional module name.
 * @param {string} params.action - Action verb identifier.
 * @param {string} [params.entityType=''] - Target model/entity name.
 * @param {string|import('mongoose').Types.ObjectId} [params.entityId=''] - Target entity ID.
 * @param {string} [params.summary=''] - Human-readable summary of the event.
 * @param {object|null} [params.metadata=null] - Supplemental structured details (auto-redacted).
 * @param {string} [params.ipAddress=''] - Client IP address.
 * @param {import('mongoose').ClientSession|null} [params.session=null] - Optional Mongoose transaction session.
 * @returns {Promise<object|null>} Created AuditLog document, or null if required fields are missing.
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

/**
 * Lists paginated audit logs for a tenant, honoring branch scope and optional module/action filters.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {object} [params.queryParams={}] - Pagination, sorting, and filter params (`module`, `action`).
 * @returns {Promise<{items: Array<object>, pagination: object}>} Paginated audit log records.
 */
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
 * Records a platform-level Super Admin audit log entry (outside any single tenant).
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId|null} [params.tenantId=null] - Optional affected tenant ID.
 * @param {string} [params.actorEmail=''] - Super Admin email address.
 * @param {string} [params.module='platform'] - Platform module identifier.
 * @param {string} params.action - Action identifier.
 * @param {string} [params.entityType=''] - Target entity type.
 * @param {string|import('mongoose').Types.ObjectId} [params.entityId=''] - Target entity ID.
 * @param {string} [params.summary=''] - Human-readable event summary.
 * @param {object|null} [params.metadata=null] - Supplemental metadata (auto-redacted).
 * @param {string} [params.ipAddress=''] - Client IP address.
 * @returns {Promise<object|null>} Created AuditLog document, or null if `action` is omitted.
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
 * Lists audit logs across the platform for Super Admin inspection.
 * Escapes user-supplied regex patterns and supports scope, tenant_id, action, module,
 * entity_type, actor_email, free-text search, and UTC date_from/date_to filters.
 *
 * @param {object} [params={}]
 * @param {object} [params.queryParams={}] - Filter and pagination parameters.
 * @returns {Promise<{items: Array<object>, pagination: object}>} Paginated platform/tenant audit logs.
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
