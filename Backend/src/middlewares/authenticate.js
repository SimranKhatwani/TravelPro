/**
 * @fileoverview JWT authentication and live tenant/user/role/branch context resolution.
 * Execution order: `authenticate` must run first in protected route pipelines so downstream
 * guards (`enforceTenantAccess`, `enforceBranchAccess`, `authorizePermission`, `requireActiveSubscription`)
 * can trust `req.user`, `req.tenant`, `req.branch`, `req.role`, `req.rawPermissionSet`, and `req.permissionSet`.
 */

import jwt from 'jsonwebtoken';
import { expandEffectivePermissions } from '../constants/permissions.js';
import { Branch } from '../models/branch.model.js';
import { Permission } from '../models/permission.model.js';
import { Role } from '../models/role.model.js';
import { Tenant } from '../models/tenant.model.js';
import { User } from '../models/user.model.js';
import { AppError } from '../utils/AppError.js';
import { isValidObjectId, sameObjectId } from '../utils/objectId.js';

/**
 * Verify a JWT Bearer token and resolve live tenant, user, role, branch, and permissions.
 * Shared across HTTP authentication middleware and Socket.IO handshake auth.
 *
 * Performs live DB lookups on every invocation rather than trusting stale JWT claims so that
 * deactivated tenants/users/roles/branches and incremented `token_version` revocations take effect immediately.
 *
 * @param {string} token - Raw JWT string (without the `Bearer ` prefix).
 * @returns {Promise<{
 *   user: Record<string, any>,
 *   tenant: Record<string, any>,
 *   branch: Record<string, any> | null,
 *   role: Record<string, any>,
 *   rawPermissions: string[],
 *   rawPermissionSet: Set<string>,
 *   permissions: string[],
 *   permissionSet: Set<string>
 * }>}
 */
export async function verifyAndResolveTenantUser(token) {
  if (!token) {
    throw new AppError('Authentication token is required', 401, 'UNAUTHORIZED');
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError('JWT configuration error', 500, 'SERVER_MISCONFIGURED');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, secret);
  } catch {
    throw new AppError('Invalid or expired authentication token', 401, 'INVALID_TOKEN');
  }

  if (!isValidObjectId(decoded?.user_id) || !isValidObjectId(decoded?.tenant_id)) {
    throw new AppError('Malformed authentication token payload', 401, 'INVALID_TOKEN');
  }

  const tenant = await Tenant.findOne({ _id: decoded.tenant_id });
  if (!tenant) {
    throw new AppError('Tenant account not found', 401, 'UNAUTHORIZED');
  }
  if (tenant.status !== 'active') {
    throw new AppError('Tenant account is inactive', 401, 'TENANT_INACTIVE');
  }

  // `token_version` is excluded from default projections; select it explicitly for revocation checks.
  const user = await User.findOne({
    _id: decoded.user_id,
    tenant_id: tenant._id,
  }).select('+token_version');

  if (!user) {
    throw new AppError('Authenticated user not found', 401, 'UNAUTHORIZED');
  }
  if (user.status !== 'active') {
    throw new AppError('User account is inactive', 401, 'USER_INACTIVE');
  }

  const tokenVersion = decoded.token_version ?? 0;
  if ((user.token_version ?? 0) !== tokenVersion) {
    throw new AppError('Session has been revoked. Please log in again.', 401, 'TOKEN_REVOKED');
  }

  const role = await Role.findOne({
    _id: user.role_id,
    tenant_id: tenant._id,
  });

  if (!role || !sameObjectId(role.tenant_id, tenant._id)) {
    throw new AppError('User role does not belong to the authenticated tenant', 403, 'ROLE_TENANT_MISMATCH');
  }
  if (role.status !== 'active') {
    throw new AppError('Assigned user role is inactive', 403, 'ROLE_INACTIVE');
  }

  let branch = null;
  if (user.branch_id) {
    branch = await Branch.findOne({ _id: user.branch_id, tenant_id: tenant._id });
    if (!branch || branch.status !== 'active') {
      throw new AppError('Assigned branch is inactive or does not belong to tenant', 403, 'BRANCH_INVALID');
    }
  }

  // Keep raw DB permission keys separate from expanded keys so RBAC middleware can tell
  // whether a role explicitly opted into 3-segment submodule-level restrictions.
  const permissionDocs = await Permission.find({ role_id: role._id }).sort({ permission_key: 1 });
  const rawPermissionKeys = permissionDocs.map((p) => p.permission_key);
  const permissionKeys = expandEffectivePermissions(rawPermissionKeys, role.role_name);

  return {
    user: {
      user_id: user._id,
      tenant_id: tenant._id,
      branch_id: user.branch_id || null,
      role_id: role._id,
      role_name: role.role_name,
      is_system_role: role.is_system_role,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      status: user.status,
      last_login: user.last_login,
    },
    tenant: tenant.toJSON(),
    branch: branch ? branch.toJSON() : null,
    role: role.toJSON(),
    rawPermissions: rawPermissionKeys,
    rawPermissionSet: new Set(rawPermissionKeys),
    permissions: permissionKeys,
    permissionSet: new Set(permissionKeys),
  };
}

/**
 * Express middleware to authenticate an incoming `Authorization: Bearer <token>` header
 * and attach resolved user, tenant, branch, role, and permission context to `req`.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return next(new AppError('Authentication token is required', 401, 'UNAUTHORIZED'));
    }

    const token = authHeader.slice(7).trim();
    const resolved = await verifyAndResolveTenantUser(token);
    Object.assign(req, resolved);
    return next();
  } catch (err) {
    return next(err);
  }
}
