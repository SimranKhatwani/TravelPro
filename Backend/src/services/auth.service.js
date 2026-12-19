/**
 * @fileoverview Tenant user authentication service handling login, JWT issuance,
 * session revocation via `token_version` increments, and password rotation.
 *
 * Enforces multi-tenant isolation by verifying tenant status, role-to-tenant ownership,
 * branch-to-tenant ownership, and expanding effective role permissions at login.
 */
import jwt from 'jsonwebtoken';
import { expandEffectivePermissions } from '../constants/permissions.js';
import { AppError } from '../utils/AppError.js';
import { sameObjectId } from '../utils/objectId.js';
import { Branch } from '../models/branch.model.js';
import { Permission } from '../models/permission.model.js';
import { Role } from '../models/role.model.js';
import { Tenant } from '../models/tenant.model.js';
import { User } from '../models/user.model.js';

/**
 * Signs a short-lived JWT access token embedding `user_id`, `tenant_id`, and `token_version`
 * so middleware can reject revoked tokens without maintaining a server-side blocklist.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.userId - Authenticated user ID.
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Authenticated tenant ID.
 * @param {number} params.tokenVersion - Monotonic session version counter on the User document.
 * @returns {string} Signed JWT bearer token.
 */
function signAccessToken({ userId, tenantId, tokenVersion }) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError('JWT_SECRET is not configured', 500, 'SERVER_MISCONFIGURED');
  }
  const expiresIn = process.env.JWT_ACCESS_EXPIRES_IN || process.env.JWT_EXPIRES_IN || '1d';
  return jwt.sign(
    {
      sub: String(userId),
      user_id: String(userId),
      tenant_id: String(tenantId),
      token_version: tokenVersion,
    },
    secret,
    { expiresIn }
  );
}

/**
 * Authenticates a tenant user using `tenant_code`, `email`, and `password`.
 * Verifies active status across Tenant, User, Role, and assigned Branch, expands
 * effective permissions, updates `last_login`, and issues a versioned JWT.
 *
 * @param {object} params
 * @param {string} params.tenant_code - Case-insensitive tenant code.
 * @param {string} params.email - User email within the tenant.
 * @param {string} params.password - Plaintext password to verify against stored hash.
 * @returns {Promise<object>} Access token and serialized user, tenant, branch, role, and permissions.
 */
export async function loginUser({ tenant_code, email, password }) {
  if (!tenant_code || !email || !password) {
    throw new AppError(
      'tenant_code, email, and password are required',
      400,
      'VALIDATION_ERROR'
    );
  }

  const normalizedTenantCode = String(tenant_code).trim().toUpperCase();
  const normalizedEmail = String(email).trim().toLowerCase();

  const tenant = await Tenant.findOne({ tenant_code: normalizedTenantCode });
  if (!tenant) {
    throw new AppError('Invalid tenant code or credentials', 401, 'INVALID_CREDENTIALS');
  }

  if (tenant.status !== 'active') {
    throw new AppError('Tenant account is inactive or suspended', 403, 'TENANT_INACTIVE');
  }

  const user = await User.findOne({
    tenant_id: tenant._id,
    email: normalizedEmail,
  }).select('+password +token_version');

  if (!user) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  if (user.status !== 'active') {
    throw new AppError('User account is inactive', 403, 'USER_INACTIVE');
  }

  const passwordValid = await user.comparePassword(String(password));
  if (!passwordValid) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const role = await Role.findOne({
    _id: user.role_id,
    tenant_id: tenant._id,
  });

  if (!role || !sameObjectId(role.tenant_id, tenant._id)) {
    throw new AppError(
      'Assigned role does not belong to the authenticated tenant',
      403,
      'ROLE_TENANT_MISMATCH'
    );
  }

  if (role.status !== 'active') {
    throw new AppError('Assigned role is inactive', 403, 'ROLE_INACTIVE');
  }

  let branch = null;
  if (user.branch_id) {
    branch = await Branch.findOne({
      _id: user.branch_id,
      tenant_id: tenant._id,
    });
    if (!branch || branch.status !== 'active') {
      throw new AppError(
        'Assigned branch is inactive or does not belong to tenant',
        403,
        'BRANCH_INVALID'
      );
    }
  }

  const permissionDocs = await Permission.find({ role_id: role._id }).sort({ permission_key: 1 });
  const rawPermissions = permissionDocs.map((p) => p.permission_key);
  const permissions = expandEffectivePermissions(rawPermissions, role.role_name);

  user.last_login = new Date();
  await user.save();

  const token = signAccessToken({
    userId: user._id,
    tenantId: tenant._id,
    tokenVersion: user.token_version ?? 0,
  });

  return {
    token,
    token_type: 'Bearer',
    expires_in: process.env.JWT_ACCESS_EXPIRES_IN || process.env.JWT_EXPIRES_IN || '1d',
    user: user.toJSON(),
    tenant: tenant.toJSON(),
    branch: branch ? branch.toJSON() : null,
    role: role.toJSON(),
    permissions,
  };
}

/**
 * Revokes all active JWT sessions for the authenticated user by atomically incrementing
 * `token_version` so previously issued tokens fail auth middleware verification.
 *
 * @param {string|import('mongoose').Types.ObjectId} userId - User identifier.
 * @param {string|import('mongoose').Types.ObjectId} tenantId - Tenant identifier.
 * @returns {Promise<{message: string}>} Logout confirmation.
 */
export async function logoutUser(userId, tenantId) {
  const updated = await User.findOneAndUpdate(
    { _id: userId, tenant_id: tenantId },
    { $inc: { token_version: 1 } },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  return { message: 'Logged out successfully' };
}

/**
 * Rotates the authenticated user's password after verifying the current password,
 * bumps `token_version` to invalidate older sessions, and returns a fresh access token
 * for the active session.
 *
 * @param {string|import('mongoose').Types.ObjectId} userId - User identifier.
 * @param {string|import('mongoose').Types.ObjectId} tenantId - Tenant identifier.
 * @param {object} params - Password change payload.
 * @param {string} params.current_password - Existing password for verification.
 * @param {string} params.new_password - Replacement password (minimum 6 characters, distinct from current).
 * @returns {Promise<{message: string, token: string, token_type: string}>} Confirmation with new JWT.
 */
export async function changeUserPassword(userId, tenantId, { current_password, new_password }) {
  if (!current_password || !new_password) {
    throw new AppError(
      'current_password and new_password are required',
      400,
      'VALIDATION_ERROR'
    );
  }

  if (String(new_password).length < 6) {
    throw new AppError(
      'new_password must be at least 6 characters long',
      400,
      'VALIDATION_ERROR'
    );
  }

  if (current_password === new_password) {
    throw new AppError(
      'new_password must be different from current_password',
      400,
      'VALIDATION_ERROR'
    );
  }

  const user = await User.findOne({ _id: userId, tenant_id: tenantId }).select(
    '+password +token_version'
  );
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  const matches = await user.comparePassword(String(current_password));
  if (!matches) {
    throw new AppError('Current password is incorrect', 401, 'INVALID_CREDENTIALS');
  }

  user.password = String(new_password);
  user.token_version = (user.token_version ?? 0) + 1;
  await user.save();

  const token = signAccessToken({
    userId: user._id,
    tenantId,
    tokenVersion: user.token_version,
  });

  return {
    message: 'Password updated successfully',
    token,
    token_type: 'Bearer',
  };
}
