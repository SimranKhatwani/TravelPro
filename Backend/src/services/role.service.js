/**
 * @file Role service managing tenant-scoped RBAC roles, anti-privilege-escalation enforcement,
 * system role protection, and module permission matrix retrieval.
 */

import {
  DEFAULT_ROLE_NAMES,
  getModulePermissionsMatrix,
} from '../constants/permissions.js';
import { AppError } from '../utils/AppError.js';
import { toObjectId } from '../utils/objectId.js';
import { withTransaction } from '../utils/withTransaction.js';
import { Permission } from '../models/permission.model.js';
import {
  deletePermissionsForRole,
  getPermissionsForRole,
  normalizeAndValidatePermissions,
  replacePermissionsForRole,
} from './permission.service.js';
import { User } from '../models/user.model.js';
import { Role } from '../models/role.model.js';

/**
 * Escape special regular expression metacharacters for safe case-insensitive exact name lookups.
 *
 * @param {string} value - Raw string input.
 * @returns {string} Escaped regex pattern string.
 */
function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Prevent privilege escalation: acting user cannot grant permissions they do not hold.
 */
function assertNoPrivilegeEscalation(descriptors, actingPermissionSet) {
  const unauthorized = descriptors
    .map((d) => d.permission_key)
    .filter((key) => !actingPermissionSet.has(key));

  if (unauthorized.length > 0) {
    throw new AppError(
      `Privilege escalation denied: you cannot assign permissions you do not hold (${unauthorized.join(', ')})`,
      403,
      'PRIVILEGE_ESCALATION_DENIED'
    );
  }
}

/**
 * Ensure a role name is unique (case-insensitive) within the tenant, optionally excluding
 * the role currently being updated.
 *
 * @param {string} tenantId - Tenant identifier.
 * @param {string} roleName - Candidate role name.
 * @param {string|null} [excludeRoleId=null] - Role ID to exclude on rename.
 * @param {import('mongoose').ClientSession | null} [session=null] - Optional transaction session.
 * @throws {AppError} 409 DUPLICATE_ROLE if another role has the same name.
 */
async function assertUniqueRoleNameInTenant(tenantId, roleName, excludeRoleId = null, session = null) {
  const filter = {
    tenant_id: toObjectId(tenantId),
    role_name: { $regex: new RegExp(`^${escapeRegex(roleName.trim())}$`, 'i') },
  };
  if (excludeRoleId) {
    filter._id = { $ne: toObjectId(excludeRoleId) };
  }
  const query = Role.findOne(filter);
  if (session) query.session(session);
  const existing = await query;
  if (existing) {
    throw new AppError(
      `Role "${roleName.trim()}" already exists in this tenant`,
      409,
      'DUPLICATE_ROLE'
    );
  }
}

/**
 * Create a custom (non-system) RBAC role and its validated permission records inside a transaction.
 * Blocks privilege escalation by verifying the acting user holds every permission being granted.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.actorUserId - Acting user ID.
 * @param {Set<string>} params.actingPermissionSet - Effective permissions held by the acting user.
 * @param {object} params.payload - `{ role_name, description, permissions }`.
 * @returns {Promise<{ role: object, permissions: object[] }>} Created role and permissions.
 */
export async function createRole({
  tenantId,
  actorUserId,
  actingPermissionSet,
  payload,
}) {
  const { role_name, description = '', permissions = [] } = payload || {};
  if (!role_name || !String(role_name).trim()) {
    throw new AppError('role_name is required', 400, 'VALIDATION_ERROR');
  }

  const trimmedName = String(role_name).trim();
  const descriptors = normalizeAndValidatePermissions(permissions);
  assertNoPrivilegeEscalation(descriptors, actingPermissionSet);

  return withTransaction(async (session) => {
    await assertUniqueRoleNameInTenant(tenantId, trimmedName, null, session);

    const createOpts = session ? { session } : undefined;
    const [role] = await Role.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          role_name: trimmedName,
          description: String(description || '').trim(),
          is_system_role: false,
          status: 'active',
          created_by: toObjectId(actorUserId),
          updated_by: toObjectId(actorUserId),
        },
      ],
      createOpts
    );

    const createdPermissions = await replacePermissionsForRole(
      role._id,
      tenantId,
      descriptors.map((d) => d.permission_key),
      session
    );

    return {
      role: role.toJSON(),
      permissions: createdPermissions.map((p) => p.toJSON()),
    };
  });
}

/**
 * List all roles in a tenant (system roles first, then alphabetical) with attached permissions
 * and `permission_count`.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} [params.status] - Optional `'active'` or `'inactive'` filter.
 * @returns {Promise<Array<object>>} Role records with nested `permissions`.
 */
export async function listRoles({ tenantId, status }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (status && ['active', 'inactive'].includes(status)) {
    filter.status = status;
  }

  const roles = await Role.find(filter).sort({ is_system_role: -1, role_name: 1 });
  const roleIds = roles.map((r) => r._id);

  const permissions = roleIds.length
    ? await Permission.find({ role_id: { $in: roleIds } }).sort({ permission_key: 1 })
    : [];

  const permMap = new Map();
  for (const perm of permissions) {
    const key = String(perm.role_id);
    if (!permMap.has(key)) permMap.set(key, []);
    permMap.get(key).push(perm.toJSON());
  }

  return roles.map((role) => {
    const rolePerms = permMap.get(String(role._id)) || [];
    return {
      ...role.toJSON(),
      permission_count: rolePerms.length,
      permissions: rolePerms,
    };
  });
}

/**
 * Fetch a single tenant role and its assigned permissions.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.roleId - Role ID.
 * @returns {Promise<{ role: object, permissions: object[] }>}
 */
export async function getRoleById({ tenantId, roleId }) {
  const role = await Role.findOne({
    _id: toObjectId(roleId),
    tenant_id: toObjectId(tenantId),
  });
  if (!role) {
    throw new AppError('Role not found', 404, 'ROLE_NOT_FOUND');
  }

  const permissions = await getPermissionsForRole(role._id, tenantId);
  return {
    role: role.toJSON(),
    permissions: permissions.map((p) => p.toJSON()),
  };
}

/**
 * Update a role's name, description, and/or permission set inside a transaction.
 * Enforces system-role safeguards (system roles cannot be renamed; `Tenant Admin` permissions
 * are immutable; only `Tenant Admin` can edit system roles) and prevents privilege escalation on
 * both existing and newly requested permissions.
 *
 * @param {object} params
 * @returns {Promise<{ role: object, permissions: object[] }>} Updated role and permissions.
 */
export async function updateRole({
  tenantId,
  roleId,
  actorUserId,
  actingUserRoleName,
  actingPermissionSet,
  payload,
}) {
  const { role_name, description, permissions } = payload || {};

  return withTransaction(async (session) => {
    const roleQuery = Role.findOne({
      _id: toObjectId(roleId),
      tenant_id: toObjectId(tenantId),
    });
    if (session) roleQuery.session(session);
    const role = await roleQuery;

    if (!role) {
      throw new AppError('Role not found', 404, 'ROLE_NOT_FOUND');
    }

    if (role.is_system_role) {
      if (role_name !== undefined && String(role_name).trim() !== role.role_name) {
        throw new AppError('System roles cannot be renamed', 403, 'SYSTEM_ROLE_PROTECTED');
      }
      if (
        role.role_name === DEFAULT_ROLE_NAMES.TENANT_ADMIN &&
        permissions !== undefined
      ) {
        throw new AppError(
          'Tenant Admin system role permissions cannot be modified',
          403,
          'SYSTEM_ROLE_PROTECTED'
        );
      }
      if (actingUserRoleName !== DEFAULT_ROLE_NAMES.TENANT_ADMIN) {
        throw new AppError(
          'Only Tenant Admin can modify system role details',
          403,
          'SYSTEM_ROLE_PROTECTED'
        );
      }
    }

    if (role_name !== undefined) {
      const trimmed = String(role_name).trim();
      if (!trimmed) {
        throw new AppError('role_name cannot be empty', 400, 'VALIDATION_ERROR');
      }
      if (trimmed.toLowerCase() !== role.role_name.toLowerCase()) {
        await assertUniqueRoleNameInTenant(tenantId, trimmed, role._id, session);
      }
      role.role_name = trimmed;
    }

    if (description !== undefined) {
      role.description = String(description).trim();
    }

    let updatedPermissions = null;
    if (permissions !== undefined) {
      const descriptors = normalizeAndValidatePermissions(permissions);
      assertNoPrivilegeEscalation(descriptors, actingPermissionSet);

      const existingPerms = await getPermissionsForRole(role._id, tenantId, session);
      const unauthorizedExisting = existingPerms
        .map((p) => p.permission_key)
        .filter((k) => !actingPermissionSet.has(k));
      if (unauthorizedExisting.length > 0) {
        throw new AppError(
          'Cannot modify a role that holds permissions above your authority',
          403,
          'PRIVILEGE_ESCALATION_DENIED'
        );
      }

      updatedPermissions = await replacePermissionsForRole(
        role._id,
        tenantId,
        descriptors.map((d) => d.permission_key),
        session
      );
    } else {
      updatedPermissions = await getPermissionsForRole(role._id, tenantId, session);
    }

    role.updated_by = toObjectId(actorUserId);
    await role.save(session ? { session } : undefined);

    return {
      role: role.toJSON(),
      permissions: updatedPermissions.map((p) => p.toJSON()),
    };
  });
}

/**
 * Activate or deactivate a custom role.
 * Default system roles and roles currently assigned to active users cannot be deactivated.
 *
 * @param {object} params
 * @returns {Promise<object>} Updated role JSON.
 */
export async function updateRoleStatus({ tenantId, roleId, actorUserId, status }) {
  if (!['active', 'inactive'].includes(status)) {
    throw new AppError('status must be active or inactive', 400, 'VALIDATION_ERROR');
  }

  const role = await Role.findOne({
    _id: toObjectId(roleId),
    tenant_id: toObjectId(tenantId),
  });
  if (!role) {
    throw new AppError('Role not found', 404, 'ROLE_NOT_FOUND');
  }

  if (role.is_system_role && status === 'inactive') {
    throw new AppError(
      'Default system roles cannot be deactivated',
      403,
      'SYSTEM_ROLE_PROTECTED'
    );
  }

  if (status === 'inactive') {
    const activeAssignedUsers = await User.countDocuments({
      tenant_id: toObjectId(tenantId),
      role_id: role._id,
      status: 'active',
    });
    if (activeAssignedUsers > 0) {
      throw new AppError(
        'Cannot deactivate a role assigned to active users',
        409,
        'ROLE_IN_USE'
      );
    }
  }

  role.status = status;
  role.updated_by = toObjectId(actorUserId);
  await role.save();
  return role.toJSON();
}

/**
 * Permanently delete an unused custom role and its Permission records inside a transaction.
 * Rejects deletion of system roles or roles still referenced by any user (active or inactive).
 *
 * @param {object} params
 * @returns {Promise<{ deleted: boolean, role_id: string }>}
 */
export async function deleteRole({ tenantId, roleId }) {
  return withTransaction(async (session) => {
    const roleQuery = Role.findOne({
      _id: toObjectId(roleId),
      tenant_id: toObjectId(tenantId),
    });
    if (session) roleQuery.session(session);
    const role = await roleQuery;

    if (!role) {
      throw new AppError('Role not found', 404, 'ROLE_NOT_FOUND');
    }

    if (role.is_system_role) {
      throw new AppError('System roles cannot be deleted', 403, 'SYSTEM_ROLE_PROTECTED');
    }

    const activeUsersQuery = User.countDocuments({
      tenant_id: toObjectId(tenantId),
      role_id: role._id,
      status: 'active',
    });
    if (session) activeUsersQuery.session(session);
    const activeUsersCount = await activeUsersQuery;

    if (activeUsersCount > 0) {
      throw new AppError(
        'Cannot delete role because active users are assigned to it',
        409,
        'ROLE_IN_USE'
      );
    }

    const totalUsersQuery = User.countDocuments({
      tenant_id: toObjectId(tenantId),
      role_id: role._id,
    });
    if (session) totalUsersQuery.session(session);
    const totalUsersCount = await totalUsersQuery;

    if (totalUsersCount > 0) {
      throw new AppError(
        'Cannot delete role while users reference it; reassign users first',
        409,
        'ROLE_IN_USE'
      );
    }

    await deletePermissionsForRole(role._id, tenantId, session);
    await Role.deleteOne(
      { _id: role._id, tenant_id: toObjectId(tenantId) },
      session ? { session } : undefined
    );

    return { deleted: true, role_id: role._id };
  });
}

/**
 * Retrieve all Permission documents assigned to a tenant role.
 *
 * @param {object} params
 * @returns {Promise<Array<object>>}
 */
export async function getRolePermissions({ tenantId, roleId }) {
  const permissions = await getPermissionsForRole(roleId, tenantId);
  return permissions.map((p) => p.toJSON());
}

/**
 * Replace the full permission set on a role inside a transaction while enforcing system-role
 * protections and bidirectional anti-privilege-escalation checks (actor must hold both existing
 * and new permissions).
 *
 * @param {object} params
 * @returns {Promise<{ role: object, permissions: object[] }>}
 */
export async function updateRolePermissions({
  tenantId,
  roleId,
  actorUserId,
  actingUserRoleName,
  actingPermissionSet,
  permissions,
}) {
  const descriptors = normalizeAndValidatePermissions(permissions);
  assertNoPrivilegeEscalation(descriptors, actingPermissionSet);

  return withTransaction(async (session) => {
    const roleQuery = Role.findOne({
      _id: toObjectId(roleId),
      tenant_id: toObjectId(tenantId),
    });
    if (session) roleQuery.session(session);
    const role = await roleQuery;

    if (!role) {
      throw new AppError('Role not found', 404, 'ROLE_NOT_FOUND');
    }

    if (role.is_system_role) {
      if (role.role_name === DEFAULT_ROLE_NAMES.TENANT_ADMIN) {
        throw new AppError(
          'Tenant Admin system role permissions cannot be modified',
          403,
          'SYSTEM_ROLE_PROTECTED'
        );
      }
      if (actingUserRoleName !== DEFAULT_ROLE_NAMES.TENANT_ADMIN) {
        throw new AppError(
          'Only Tenant Admin can update system role permissions',
          403,
          'SYSTEM_ROLE_PROTECTED'
        );
      }
    }

    const existingPerms = await getPermissionsForRole(role._id, tenantId, session);
    const unauthorizedExisting = existingPerms
      .map((p) => p.permission_key)
      .filter((k) => !actingPermissionSet.has(k));

    if (unauthorizedExisting.length > 0) {
      throw new AppError(
        'Cannot update permissions on a role with authority higher than your own',
        403,
        'PRIVILEGE_ESCALATION_DENIED'
      );
    }

    const updated = await replacePermissionsForRole(
      role._id,
      tenantId,
      descriptors.map((d) => d.permission_key),
      session
    );

    role.updated_by = toObjectId(actorUserId);
    await role.save(session ? { session } : undefined);

    return {
      role: role.toJSON(),
      permissions: updated.map((p) => p.toJSON()),
    };
  });
}

/**
 * Return the structured module-by-action RBAC permission matrix for UI permission builders.
 *
 * @returns {Array<object>} Module permission descriptors.
 */
export function listPermissionModules() {
  return getModulePermissionsMatrix();
}
