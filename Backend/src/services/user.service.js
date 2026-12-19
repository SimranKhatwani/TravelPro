/**
 * User Management service.
 * Manages tenant-scoped user accounts, single-role assignments, branch scoping,
 * privilege-escalation guards (actors cannot assign roles exceeding their own
 * permissions), status toggles, password updates (bcrypt), and encrypted password
 * reveal for authorized tenant admins.
 */
import { AppError } from '../utils/AppError.js';
import { decryptCredentials } from '../utils/crypto.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import { Branch } from '../models/branch.model.js';
import { Permission } from '../models/permission.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';

/**
 * Verify that the target role exists within the tenant and is active before assignment.
 */
async function validateTenantRole(roleId, tenantId) {
  if (!isValidObjectId(roleId)) {
    throw new AppError('Invalid role_id format', 400, 'INVALID_OBJECT_ID');
  }
  const role = await Role.findOne({
    _id: toObjectId(roleId),
    tenant_id: toObjectId(tenantId),
  });
  if (!role) {
    throw new AppError(
      'Selected role does not exist or belongs to another tenant',
      400,
      'INVALID_ROLE_REFERENCE'
    );
  }
  if (role.status !== 'active') {
    throw new AppError('Selected role is inactive', 400, 'ROLE_INACTIVE');
  }
  return role;
}

/**
 * Prevent privilege escalation by ensuring every permission grant attached to
 * the target role is also held by the acting user.
 */
async function assertRoleWithinActorAuthority(roleId, actingPermissionSet) {
  const rolePerms = await Permission.find({ role_id: toObjectId(roleId) });
  const unauthorized = rolePerms
    .map((p) => p.permission_key)
    .filter((key) => !actingPermissionSet.has(key));

  if (unauthorized.length > 0) {
    throw new AppError(
      'Forbidden: cannot assign or modify a role with permissions exceeding your authority',
      403,
      'PRIVILEGE_ESCALATION_DENIED'
    );
  }
}

async function validateTenantBranch(branchId, tenantId, branchScope = null) {
  if (branchId === null || branchId === undefined || branchId === '') {
    if (branchScope) {
      return Branch.findOne({ _id: toObjectId(branchScope), tenant_id: toObjectId(tenantId) });
    }
    return null;
  }

  if (!isValidObjectId(branchId)) {
    throw new AppError('Invalid branch_id format', 400, 'INVALID_OBJECT_ID');
  }

  const branch = await Branch.findOne({
    _id: toObjectId(branchId),
    tenant_id: toObjectId(tenantId),
  });
  if (!branch) {
    throw new AppError(
      'Selected branch does not exist or belongs to another tenant',
      400,
      'INVALID_BRANCH_REFERENCE'
    );
  }
  if (branch.status !== 'active') {
    throw new AppError('Selected branch is inactive', 400, 'BRANCH_INACTIVE');
  }
  if (branchScope && !sameObjectId(branch._id, branchScope)) {
    throw new AppError(
      'Forbidden: branch-restricted user cannot assign users to another branch',
      403,
      'BRANCH_ACCESS_DENIED'
    );
  }
  return branch;
}

function populateUserQuery(query) {
  return query
    .populate({ path: 'role_id', select: 'role_name description is_system_role status' })
    .populate({ path: 'branch_id', select: 'branch_code branch_name city state status' });
}

export async function createUser({
  tenantId,
  branchScope,
  actingPermissionSet,
  payload,
}) {
  const {
    full_name,
    email,
    phone = '',
    password,
    role_id,
    branch_id = null,
    status = 'active',
  } = payload || {};

  if (!full_name || !email || !password || !role_id) {
    throw new AppError(
      'full_name, email, password, and role_id are required',
      400,
      'VALIDATION_ERROR'
    );
  }

  if (String(password).length < 6) {
    throw new AppError('password must be at least 6 characters long', 400, 'VALIDATION_ERROR');
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = await User.findOne({
    tenant_id: toObjectId(tenantId),
    email: normalizedEmail,
  });
  if (existing) {
    throw new AppError('A user with this email already exists in this tenant', 409, 'DUPLICATE_EMAIL');
  }

  const role = await validateTenantRole(role_id, tenantId);
  await assertRoleWithinActorAuthority(role._id, actingPermissionSet);
  const branch = await validateTenantBranch(branch_id, tenantId, branchScope);

  const user = await User.create({
    tenant_id: toObjectId(tenantId),
    branch_id: branch ? branch._id : null,
    role_id: role._id,
    full_name: String(full_name).trim(),
    email: normalizedEmail,
    phone: String(phone || '').trim(),
    password: String(password),
    status: status === 'inactive' ? 'inactive' : 'active',
  });

  const populated = await populateUserQuery(
    User.findOne({ _id: user._id, tenant_id: toObjectId(tenantId) })
  );
  return populated.toJSON();
}

export async function listUsers({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };

  if (branchScope) {
    filter.branch_id = toObjectId(branchScope);
  } else if (queryParams.branch_id) {
    if (!isValidObjectId(queryParams.branch_id)) {
      throw new AppError('Invalid branch_id filter', 400, 'INVALID_OBJECT_ID');
    }
    filter.branch_id = toObjectId(queryParams.branch_id);
  }

  if (queryParams.status && ['active', 'inactive'].includes(queryParams.status)) {
    filter.status = queryParams.status;
  }

  if (queryParams.role_id) {
    if (!isValidObjectId(queryParams.role_id)) {
      throw new AppError('Invalid role_id filter', 400, 'INVALID_OBJECT_ID');
    }
    filter.role_id = toObjectId(queryParams.role_id);
  }

  const users = await populateUserQuery(User.find(filter).sort({ createdAt: -1 }));
  return users.map((u) => u.toJSON());
}

export async function getUserById({ tenantId, userId, branchScope }) {
  const user = await populateUserQuery(
    User.findOne({ _id: toObjectId(userId), tenant_id: toObjectId(tenantId) })
  );
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (branchScope && !sameObjectId(user.branch_id?._id || user.branch_id, branchScope)) {
    throw new AppError(
      'Forbidden: cannot access user outside your assigned branch',
      403,
      'BRANCH_ACCESS_DENIED'
    );
  }

  return user.toJSON();
}

export async function updateUser({
  tenantId,
  userId,
  branchScope,
  payload,
}) {
  if (payload && Object.prototype.hasOwnProperty.call(payload, 'role_id')) {
    throw new AppError(
      'Role cannot be modified via profile update; use PATCH /api/users/:id/role',
      403,
      'ROLE_UPDATE_NOT_ALLOWED'
    );
  }

  if (payload && Object.prototype.hasOwnProperty.call(payload, 'password')) {
    throw new AppError(
      'Password cannot be updated via user profile update; use PATCH /api/auth/change-password',
      400,
      'PASSWORD_UPDATE_NOT_ALLOWED'
    );
  }

  const user = await User.findOne({
    _id: toObjectId(userId),
    tenant_id: toObjectId(tenantId),
  });
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (branchScope && !sameObjectId(user.branch_id, branchScope)) {
    throw new AppError(
      'Forbidden: cannot modify user outside your assigned branch',
      403,
      'BRANCH_ACCESS_DENIED'
    );
  }

  const { full_name, email, phone, branch_id } = payload || {};

  if (full_name !== undefined) {
    const trimmed = String(full_name).trim();
    if (!trimmed) {
      throw new AppError('full_name cannot be empty', 400, 'VALIDATION_ERROR');
    }
    user.full_name = trimmed;
  }

  if (email !== undefined) {
    const normalizedEmail = String(email).trim().toLowerCase();
    if (normalizedEmail !== user.email) {
      const duplicate = await User.findOne({
        tenant_id: toObjectId(tenantId),
        email: normalizedEmail,
        _id: { $ne: user._id },
      });
      if (duplicate) {
        throw new AppError(
          'A user with this email already exists in this tenant',
          409,
          'DUPLICATE_EMAIL'
        );
      }
      user.email = normalizedEmail;
    }
  }

  if (phone !== undefined) {
    user.phone = String(phone || '').trim();
  }

  if (branch_id !== undefined) {
    const branch = await validateTenantBranch(branch_id, tenantId, branchScope);
    user.branch_id = branch ? branch._id : null;
  }

  await user.save();

  const populated = await populateUserQuery(
    User.findOne({ _id: user._id, tenant_id: toObjectId(tenantId) })
  );
  return populated.toJSON();
}

export async function revealUserPassword({ tenantId, userId, branchScope }) {
  const user = await User.findOne({
    _id: toObjectId(userId),
    tenant_id: toObjectId(tenantId),
  }).select('+password_encrypted');

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (branchScope && !sameObjectId(user.branch_id, branchScope)) {
    throw new AppError(
      'Forbidden: cannot view password of user outside your assigned branch',
      403,
      'BRANCH_ACCESS_DENIED'
    );
  }

  if (!user.password_encrypted) {
    return {
      user_id: String(user._id),
      available: false,
      password: null,
    };
  }

  try {
    const decoded = decryptCredentials(user.password_encrypted);
    return {
      user_id: String(user._id),
      available: typeof decoded?.password === 'string' && decoded.password.length > 0,
      password: decoded?.password || null,
    };
  } catch {
    return {
      user_id: String(user._id),
      available: false,
      password: null,
    };
  }
}

export async function updateUserPassword({
  tenantId,
  userId,
  branchScope,
  actorUserId,
  newPassword,
}) {
  if (!newPassword || String(newPassword).length < 6) {
    throw new AppError('password must be at least 6 characters long', 400, 'VALIDATION_ERROR');
  }

  const user = await User.findOne({
    _id: toObjectId(userId),
    tenant_id: toObjectId(tenantId),
  }).select('+token_version');

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (branchScope && !sameObjectId(user.branch_id, branchScope)) {
    throw new AppError(
      'Forbidden: cannot change password of user outside your assigned branch',
      403,
      'BRANCH_ACCESS_DENIED'
    );
  }

  user.password = String(newPassword);
  if (!sameObjectId(userId, actorUserId)) {
    user.token_version = (user.token_version ?? 0) + 1;
  }
  await user.save();

  const populated = await populateUserQuery(
    User.findOne({ _id: user._id, tenant_id: toObjectId(tenantId) })
  );
  return populated.toJSON();
}

export async function updateUserStatus({
  tenantId,
  userId,
  actorUserId,
  branchScope,
  status,
}) {
  if (!['active', 'inactive'].includes(status)) {
    throw new AppError('status must be active or inactive', 400, 'VALIDATION_ERROR');
  }

  if (sameObjectId(userId, actorUserId) && status === 'inactive') {
    throw new AppError('Users cannot deactivate their own account', 403, 'SELF_ACTION_DENIED');
  }

  const user = await User.findOne({
    _id: toObjectId(userId),
    tenant_id: toObjectId(tenantId),
  }).select('+token_version');

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (branchScope && !sameObjectId(user.branch_id, branchScope)) {
    throw new AppError(
      'Forbidden: cannot change status of user outside your assigned branch',
      403,
      'BRANCH_ACCESS_DENIED'
    );
  }

  user.status = status;
  if (status === 'inactive') {
    user.token_version = (user.token_version ?? 0) + 1;
  }
  await user.save();

  const populated = await populateUserQuery(
    User.findOne({ _id: user._id, tenant_id: toObjectId(tenantId) })
  );
  return populated.toJSON();
}

export async function assignUserRole({
  tenantId,
  userId,
  actorUserId,
  branchScope,
  actingPermissionSet,
  role_id,
}) {
  if (!role_id) {
    throw new AppError('role_id is required', 400, 'VALIDATION_ERROR');
  }

  if (sameObjectId(userId, actorUserId)) {
    throw new AppError('Users cannot change their own role', 403, 'SELF_ROLE_CHANGE_DENIED');
  }

  const user = await User.findOne({
    _id: toObjectId(userId),
    tenant_id: toObjectId(tenantId),
  });
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (branchScope && !sameObjectId(user.branch_id, branchScope)) {
    throw new AppError(
      'Forbidden: cannot assign role to user outside your assigned branch',
      403,
      'BRANCH_ACCESS_DENIED'
    );
  }

  await assertRoleWithinActorAuthority(user.role_id, actingPermissionSet);
  const newRole = await validateTenantRole(role_id, tenantId);
  await assertRoleWithinActorAuthority(newRole._id, actingPermissionSet);

  user.role_id = newRole._id;
  await user.save();

  const populated = await populateUserQuery(
    User.findOne({ _id: user._id, tenant_id: toObjectId(tenantId) })
  );
  return populated.toJSON();
}

export async function deleteUser({ tenantId, userId, actorUserId, branchScope }) {
  if (sameObjectId(userId, actorUserId)) {
    throw new AppError('Users cannot delete their own account', 403, 'SELF_ACTION_DENIED');
  }

  const user = await User.findOne({
    _id: toObjectId(userId),
    tenant_id: toObjectId(tenantId),
  });
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  if (branchScope && !sameObjectId(user.branch_id, branchScope)) {
    throw new AppError(
      'Forbidden: cannot delete user outside your assigned branch',
      403,
      'BRANCH_ACCESS_DENIED'
    );
  }

  await User.deleteOne({ _id: user._id, tenant_id: toObjectId(tenantId) });
  return { deleted: true, user_id: user._id };
}
