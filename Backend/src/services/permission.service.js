import {
  DEFAULT_ROLE_DEFINITIONS,
  getPermissionDescriptor,
} from '../constants/permissions.js';
import { AppError } from '../utils/AppError.js';
import { toObjectId } from '../utils/objectId.js';
import { Role } from '../models/role.model.js';
import { Permission } from '../models/permission.model.js';

/**
 * Normalize and validate a list of permission inputs (string keys or {module, action} objects).
 * Rejects invalid keys and duplicate keys in the payload.
 * @param {Array<string | { permission_key?: string, module?: string, action?: string }>} items
 */
export function normalizeAndValidatePermissions(items) {
  if (!Array.isArray(items)) {
    throw new AppError('permissions must be an array', 400, 'INVALID_PERMISSIONS_PAYLOAD');
  }

  const seen = new Set();
  const normalized = [];

  for (const item of items) {
    let candidateKey = '';
    if (typeof item === 'string') {
      candidateKey = item.trim().toLowerCase();
    } else if (item && typeof item === 'object') {
      if (item.permission_key) {
        candidateKey = String(item.permission_key).trim().toLowerCase();
      } else if (item.module && item.action) {
        candidateKey = `${String(item.module).trim().toLowerCase()}.${String(item.action).trim().toLowerCase()}`;
      }
    }

    const descriptor = getPermissionDescriptor(candidateKey);
    if (!descriptor) {
      throw new AppError(
        `Invalid permission: ${typeof item === 'string' ? item : JSON.stringify(item)}`,
        400,
        'INVALID_PERMISSION'
      );
    }

    if (seen.has(descriptor.permission_key)) {
      throw new AppError(
        `Duplicate permission in payload: ${descriptor.permission_key}`,
        409,
        'DUPLICATE_PERMISSION'
      );
    }

    seen.add(descriptor.permission_key);
    normalized.push(descriptor);
  }

  return normalized;
}

/**
 * Verify that a role belongs to the given tenant before any permission operation.
 * @param {string | import('mongoose').Types.ObjectId} roleId
 * @param {string | import('mongoose').Types.ObjectId} tenantId
 * @param {import('mongoose').ClientSession | null} [session]
 */
async function assertRoleBelongsToTenant(roleId, tenantId, session = null) {
  const query = Role.findOne({ _id: toObjectId(roleId), tenant_id: toObjectId(tenantId) });
  if (session) query.session(session);
  const role = await query;
  if (!role) {
    throw new AppError('Role not found for this tenant', 404, 'ROLE_NOT_FOUND');
  }
  return role;
}

/**
 * Fetch all Permission documents for a tenant-owned role.
 */
export async function getPermissionsForRole(roleId, tenantId, session = null) {
  await assertRoleBelongsToTenant(roleId, tenantId, session);
  const query = Permission.find({ role_id: toObjectId(roleId) }).sort({ permission_key: 1 });
  if (session) query.session(session);
  return query;
}

/**
 * Replace all Permission documents for a role inside a tenant.
 */
export async function replacePermissionsForRole(
  roleId,
  tenantId,
  permissionInputs,
  session = null
) {
  const role = await assertRoleBelongsToTenant(roleId, tenantId, session);
  const descriptors = normalizeAndValidatePermissions(permissionInputs);

  const deleteOpts = session ? { session } : undefined;
  await Permission.deleteMany({ role_id: role._id }, deleteOpts);

  if (descriptors.length === 0) {
    return [];
  }

  const docs = descriptors.map((d) => ({
    role_id: role._id,
    permission_key: d.permission_key,
    module: d.module,
    submodule: d.submodule || '',
    action: d.action,
    description: d.description,
  }));

  const insertOpts = session ? { session } : undefined;
  return Permission.insertMany(docs, insertOpts);
}

/**
 * Assign a single Permission document to a tenant-owned role.
 * Rejects duplicates via unique index (role_id + permission_key).
 */
export async function assignPermissionToRole(roleId, tenantId, permissionInput, session = null) {
  const role = await assertRoleBelongsToTenant(roleId, tenantId, session);
  const [descriptor] = normalizeAndValidatePermissions([permissionInput]);

  const existingQuery = Permission.findOne({
    role_id: role._id,
    permission_key: descriptor.permission_key,
  });
  if (session) existingQuery.session(session);
  const existing = await existingQuery;
  if (existing) {
    throw new AppError(
      `Permission ${descriptor.permission_key} is already assigned to this role`,
      409,
      'DUPLICATE_PERMISSION'
    );
  }

  const createOpts = session ? { session } : undefined;
  const [created] = await Permission.create(
    [
      {
        role_id: role._id,
        permission_key: descriptor.permission_key,
        module: descriptor.module,
        submodule: descriptor.submodule || '',
        action: descriptor.action,
        description: descriptor.description,
      },
    ],
    createOpts
  );
  return created;
}

/**
 * Delete all Permission documents belonging to a role.
 */
export async function deletePermissionsForRole(roleId, tenantId, session = null) {
  const role = await assertRoleBelongsToTenant(roleId, tenantId, session);
  const opts = session ? { session } : undefined;
  return Permission.deleteMany({ role_id: role._id }, opts);
}

/**
 * Idempotently provision default system roles and their Permission documents for a tenant.
 * Re-running this function will never duplicate roles or permissions.
 */
export async function seedDefaultRolesForTenant(tenantId, createdBy = null, session = null) {
  const tid = toObjectId(tenantId);
  const provisionedRoles = {};

  for (const def of DEFAULT_ROLE_DEFINITIONS) {
    const roleFilter = { tenant_id: tid, role_name: def.role_name };
    const roleUpdate = {
      $setOnInsert: {
        tenant_id: tid,
        role_name: def.role_name,
        description: def.description,
        is_system_role: def.is_system_role,
        status: 'active',
        created_by: createdBy ? toObjectId(createdBy) : null,
        updated_by: createdBy ? toObjectId(createdBy) : null,
      },
    };
    const roleOpts = {
      upsert: true,
      returnDocument: 'after',
      setDefaultsOnInsert: true,
      ...(session ? { session } : {}),
    };

    const role = await Role.findOneAndUpdate(roleFilter, roleUpdate, roleOpts);

    if (def.permission_keys.length > 0) {
      const bulkOps = def.permission_keys.map((key) => {
        const descriptor = getPermissionDescriptor(key);
        return {
          updateOne: {
            filter: { role_id: role._id, permission_key: descriptor.permission_key },
            update: {
              $setOnInsert: {
                role_id: role._id,
                permission_key: descriptor.permission_key,
                module: descriptor.module,
                action: descriptor.action,
                description: descriptor.description,
              },
            },
            upsert: true,
          },
        };
      });

      await Permission.bulkWrite(bulkOps, session ? { session } : undefined);
    }

    provisionedRoles[def.role_name] = role;
  }

  return provisionedRoles;
}
