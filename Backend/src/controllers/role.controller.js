/**
 * @fileoverview HTTP request handlers for tenant RBAC roles and module/submodule permissions.
 * Forwards the acting user's `req.permissionSet` and `req.user.role_name` to the service layer
 * to prevent privilege escalation (e.g., granting permissions the actor does not hold).
 */

import {
  createRole,
  deleteRole,
  getRoleById,
  getRolePermissions,
  listPermissionModules,
  listRoles,
  updateRole,
  updateRolePermissions,
  updateRoleStatus,
} from '../services/role.service.js';

/**
 * Create a custom RBAC role for the authenticated tenant.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function createRoleHandler(req, res, next) {
  try {
    const result = await createRole({
      tenantId: req.user.tenant_id,
      actorUserId: req.user.user_id,
      actingPermissionSet: req.permissionSet,
      payload: req.body,
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

/**
 * List all roles belonging to the authenticated tenant, optionally filtered by status.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function listRolesHandler(req, res, next) {
  try {
    const roles = await listRoles({
      tenantId: req.user.tenant_id,
      status: req.query?.status,
    });
    res.status(200).json({ success: true, data: roles });
  } catch (err) {
    next(err);
  }
}

/**
 * Retrieve a single tenant role and its assigned permissions by role ID.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function getRoleByIdHandler(req, res, next) {
  try {
    const result = await getRoleById({
      tenantId: req.user.tenant_id,
      roleId: req.params.id,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

/**
 * Update a tenant role's metadata and/or permissions while enforcing privilege-escalation guards.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function updateRoleHandler(req, res, next) {
  try {
    const result = await updateRole({
      tenantId: req.user.tenant_id,
      roleId: req.params.id,
      actorUserId: req.user.user_id,
      actingUserRoleName: req.user.role_name,
      actingPermissionSet: req.permissionSet,
      payload: req.body,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

/**
 * Activate or deactivate a tenant role (system roles cannot be deactivated).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function updateRoleStatusHandler(req, res, next) {
  try {
    const role = await updateRoleStatus({
      tenantId: req.user.tenant_id,
      roleId: req.params.id,
      actorUserId: req.user.user_id,
      status: req.body?.status,
    });
    res.status(200).json({ success: true, data: role });
  } catch (err) {
    next(err);
  }
}

/**
 * Delete an unused custom role within the authenticated tenant.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function deleteRoleHandler(req, res, next) {
  try {
    const result = await deleteRole({
      tenantId: req.user.tenant_id,
      roleId: req.params.id,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

/**
 * Return the catalog of available RBAC permission modules, submodules, and actions.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function listPermissionModulesHandler(req, res, next) {
  try {
    const modules = listPermissionModules();
    res.status(200).json({ success: true, data: modules });
  } catch (err) {
    next(err);
  }
}

/**
 * Fetch the explicit permission keys assigned to a specific tenant role.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function getRolePermissionsHandler(req, res, next) {
  try {
    const permissions = await getRolePermissions({
      tenantId: req.user.tenant_id,
      roleId: req.params.id,
    });
    res.status(200).json({ success: true, data: permissions });
  } catch (err) {
    next(err);
  }
}

/**
 * Replace the permission keys assigned to a tenant role, bounded by the actor's own permissions.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function updateRolePermissionsHandler(req, res, next) {
  try {
    const result = await updateRolePermissions({
      tenantId: req.user.tenant_id,
      roleId: req.params.id,
      actorUserId: req.user.user_id,
      actingUserRoleName: req.user.role_name,
      actingPermissionSet: req.permissionSet,
      permissions: req.body?.permissions,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
