/**
 * Staff Directory orchestration service.
 * Unifies `User` login accounts, `Employee` HR records, `Role` assignments, and
 * per-module/sub-module Read-Only / Write `Permission` matrices into a single
 * tenant-scoped API surface for the Staff Directory screen.
 */
import {
  DEFAULT_ROLE_NAMES,
  expandEffectivePermissions,
  getModulePermissionsMatrix,
} from '../constants/permissions.js';
import { AppError } from '../utils/AppError.js';
import { toObjectId } from '../utils/objectId.js';
import { Employee } from '../models/employee.model.js';
import { Permission } from '../models/permission.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { createEmployee, deleteEmployee, listEmployees, updateEmployee } from './employee.service.js';
import {
  createRole,
  getRolePermissions,
  listRoles,
  updateRolePermissions,
} from './role.service.js';
import {
  assignUserRole,
  createUser,
  deleteUser,
  listUsers,
  updateUser,
  updateUserPassword,
} from './user.service.js';

/**
 * Combine `User` accounts and `Employee` records (matching by `user_id` first,
 * then case-insensitive email fallback) so the Staff Directory renders one row
 * per staff member with unified branch label, role, and login/HR presence flags.
 */
function mergeStaffRecords(users = [], employees = []) {
  const matchedEmpIds = new Set();
  const empByUserId = new Map();
  const empByEmail = new Map();

  for (const emp of employees) {
    const uid = emp.user_id?._id || emp.user_id;
    if (uid) empByUserId.set(String(uid), emp);
    if (emp.email) empByEmail.set(String(emp.email).trim().toLowerCase(), emp);
  }

  const merged = users.map((u) => {
    const emp =
      empByUserId.get(String(u.user_id)) ||
      (u.email ? empByEmail.get(String(u.email).trim().toLowerCase()) : null) ||
      null;
    if (emp) matchedEmpIds.add(String(emp.employee_id));

    const branchObj = u.branch_id || null;
    const branchLabel = branchObj?.branch_name
      ? `${branchObj.branch_name}${branchObj.branch_code ? ` (${branchObj.branch_code})` : ''}`
      : 'All Branches';

    return {
      row_id: `u_${u.user_id}`,
      user_id: String(u.user_id),
      employee_id: emp ? String(emp.employee_id) : '',
      employee_code: emp?.employee_code || '',
      full_name: u.full_name,
      email: u.email,
      phone: u.phone || emp?.phone || '',
      designation: emp?.designation || u.role_id?.role_name || 'Staff',
      department: emp?.department || 'Operations',
      role_id: u.role_id?.role_id ? String(u.role_id.role_id) : String(u.role_id || ''),
      role_name: u.role_id?.role_name || '-',
      branch_id: branchObj?.branch_id ? String(branchObj.branch_id) : String(branchObj || ''),
      branch_label: branchLabel,
      last_login: u.last_login || null,
      status: u.status,
      employment_status: emp?.employment_status || u.status,
      has_login: true,
      has_employee: Boolean(emp),
    };
  });

  for (const emp of employees) {
    if (matchedEmpIds.has(String(emp.employee_id))) continue;
    const branchObj = emp.branch_id || null;
    merged.push({
      row_id: `e_${emp.employee_id}`,
      user_id: '',
      employee_id: String(emp.employee_id),
      employee_code: emp.employee_code || '',
      full_name: emp.employee_name,
      email: emp.email || '-',
      phone: emp.phone || '',
      designation: emp.designation || 'Consultant',
      department: emp.department || 'Travel Operations',
      role_id: '',
      role_name: 'No Login (Consultant)',
      branch_id: branchObj?.branch_id ? String(branchObj.branch_id) : String(branchObj || ''),
      branch_label: branchObj?.branch_name || 'All Branches',
      last_login: null,
      status: emp.employment_status || 'active',
      employment_status: emp.employment_status || 'active',
      has_login: false,
      has_employee: true,
    });
  }

  return merged;
}

export async function getStaffDirectoryOverview({ tenantId, branchScope }) {
  const [usersResult, employeesResult, rolesResult] = await Promise.all([
    listUsers({ tenantId, branchScope }).catch(() => []),
    listEmployees({ tenantId, branchScope, queryParams: { limit: 200 } }).catch(() => ({ items: [] })),
    listRoles({ tenantId }).catch(() => []),
  ]);

  const users = Array.isArray(usersResult) ? usersResult : [];
  const employees = Array.isArray(employeesResult?.items) ? employeesResult.items : [];
  const roles = Array.isArray(rolesResult) ? rolesResult : [];

  return {
    staff: mergeStaffRecords(users, employees),
    users,
    roles,
    modules: getModulePermissionsMatrix(),
  };
}

export async function createStaffMember({
  tenantId,
  branchScope,
  actingPermissionSet,
  actorUserId,
  payload = {},
}) {
  const enableLogin = payload.enable_login !== false;
  const enableEmployee = payload.enable_employee !== false;
  if (!enableLogin && !enableEmployee) {
    throw new AppError('Select login access or employee profile to create staff', 400, 'VALIDATION_ERROR');
  }

  let createdUser = null;
  if (enableLogin) {
    createdUser = await createUser({
      tenantId,
      branchScope,
      actingPermissionSet,
      payload: {
        full_name: payload.full_name,
        email: payload.email,
        phone: payload.phone || '',
        password: payload.password,
        role_id: payload.role_id,
        branch_id: payload.branch_id || null,
      },
    });
  }

  let createdEmployee = null;
  if (enableEmployee) {
    const empPayload = {
      employee_name: payload.full_name,
      designation: payload.designation || 'Travel Executive',
      department: payload.department || 'Travel Operations',
      branch_id: payload.branch_id || null,
      phone: payload.phone || '',
      email: payload.email || '',
      employment_status: payload.employment_status || 'active',
      ...(createdUser?.user_id ? { user_id: createdUser.user_id } : {}),
    };
    if (payload.employee_id) {
      createdEmployee = await updateEmployee({
        tenantId,
        branchScope,
        actorUserId,
        employeeId: payload.employee_id,
        payload: empPayload,
      });
    } else {
      createdEmployee = await createEmployee({
        tenantId,
        branchScope,
        actorUserId,
        payload: empPayload,
      });
    }
  }

  return { user: createdUser, employee: createdEmployee };
}

export async function updateStaffMember({
  tenantId,
  branchScope,
  actingPermissionSet,
  actorUserId,
  userId,
  payload = {},
}) {
  let updatedUser = null;
  if (payload.enable_login !== false && userId) {
    updatedUser = await updateUser({
      tenantId,
      branchScope,
      userId,
      payload: {
        full_name: payload.full_name,
        email: payload.email,
        phone: payload.phone || '',
        branch_id: payload.branch_id || null,
      },
    });
    const currentRoleId = updatedUser?.role_id?.role_id || updatedUser?.role_id;
    if (payload.role_id && String(payload.role_id) !== String(currentRoleId)) {
      updatedUser = await assignUserRole({
        tenantId,
        branchScope,
        actingPermissionSet,
        actorUserId,
        userId,
        roleId: payload.role_id,
      });
    }
    if (payload.password !== undefined && payload.password !== null && String(payload.password) !== '') {
      updatedUser = await updateUserPassword({
        tenantId,
        userId,
        branchScope,
        actorUserId,
        newPassword: payload.password,
      });
    }
  }

  let updatedEmployee = null;
  if (payload.enable_employee) {
    const empPayload = {
      employee_name: payload.full_name,
      designation: payload.designation || 'Travel Executive',
      department: payload.department || 'Travel Operations',
      branch_id: payload.branch_id || null,
      phone: payload.phone || '',
      email: payload.email || '',
      employment_status: payload.employment_status || 'active',
      ...(userId ? { user_id: userId } : {}),
    };

    if (payload.employee_id) {
      updatedEmployee = await updateEmployee({
        tenantId,
        branchScope,
        actorUserId,
        employeeId: payload.employee_id,
        payload: empPayload,
      });
    } else {
      updatedEmployee = await createEmployee({
        tenantId,
        branchScope,
        actorUserId,
        payload: empPayload,
      });
    }
  } else if (userId && payload.branch_id !== undefined) {
    await Employee.updateMany(
      { tenant_id: toObjectId(tenantId), user_id: toObjectId(userId) },
      { $set: { branch_id: payload.branch_id ? toObjectId(payload.branch_id) : null } }
    );
  }

  return { user: updatedUser, employee: updatedEmployee };
}

export async function getStaffMemberPermissions({ tenantId, userId }) {
  const user = await User.findOne({
    _id: toObjectId(userId),
    tenant_id: toObjectId(tenantId),
  }).populate({ path: 'role_id', select: 'role_name is_system_role status' });

  if (!user) {
    throw new AppError('Staff member not found', 404, 'USER_NOT_FOUND');
  }

  const role = user.role_id;
  if (!role) {
    throw new AppError('Assigned role not found', 404, 'ROLE_NOT_FOUND');
  }

  const permDocs = await getRolePermissions({ tenantId, roleId: role._id });
  const rawKeys = permDocs.map((p) => p.permission_key);
  const effectiveKeys = expandEffectivePermissions(rawKeys, role.role_name);

  return {
    user_id: String(user._id),
    full_name: user.full_name,
    role: role.toJSON ? role.toJSON() : role,
    permissions: effectiveKeys,
  };
}

async function cleanupUnusedCustomRoles(tenantId) {
  const customRoles = await Role.find({
    tenant_id: toObjectId(tenantId),
    is_system_role: false,
  }).lean();

  for (const cr of customRoles) {
    const count = await User.countDocuments({ tenant_id: toObjectId(tenantId), role_id: cr._id });
    if (count === 0) {
      await Permission.deleteMany({ role_id: cr._id });
      await Role.deleteOne({ _id: cr._id });
    }
  }
}

export async function updateStaffMemberPermissions({
  tenantId,
  actorUserId,
  actingUserRoleName,
  actingPermissionSet,
  userId,
  permissions = [],
}) {
  const tid = toObjectId(tenantId);
  const user = await User.findOne({ _id: toObjectId(userId), tenant_id: tid });
  if (!user) {
    throw new AppError('Staff member not found', 404, 'USER_NOT_FOUND');
  }

  const currentRole = await Role.findOne({ _id: user.role_id, tenant_id: tid });
  if (!currentRole) {
    throw new AppError('Assigned role not found', 404, 'ROLE_NOT_FOUND');
  }

  if (currentRole.role_name === DEFAULT_ROLE_NAMES.TENANT_ADMIN) {
    throw new AppError('Tenant Admin holds full permissions and cannot be restricted', 403, 'TENANT_ADMIN_LOCKED');
  }

  const usersSharingRole = await User.countDocuments({ tenant_id: tid, role_id: currentRole._id });

  let targetRoleId = currentRole._id;
  const canUpdateInPlace =
    usersSharingRole <= 1 &&
    (!currentRole.is_system_role || actingUserRoleName === DEFAULT_ROLE_NAMES.TENANT_ADMIN);

  if (canUpdateInPlace) {
    await updateRolePermissions({
      tenantId,
      roleId: currentRole._id,
      actorUserId,
      actingUserRoleName,
      actingPermissionSet,
      permissions,
    });
  } else {
    let baseName = `${user.full_name} Access`;
    let candidateName = baseName;
    let suffix = 2;
    while (await Role.exists({ tenant_id: tid, role_name: candidateName })) {
      candidateName = `${baseName} ${suffix++}`;
    }

    const created = await createRole({
      tenantId,
      actorUserId,
      actingPermissionSet,
      payload: {
        role_name: candidateName,
        description: `Dedicated permission profile for ${user.full_name}`,
        permissions,
      },
    });
    targetRoleId = created.role.role_id;
    user.role_id = toObjectId(targetRoleId);
    await user.save();
  }

  await cleanupUnusedCustomRoles(tenantId);

  const permDocs = await getRolePermissions({ tenantId, roleId: targetRoleId });
  const roleObj = await Role.findOne({ _id: targetRoleId, tenant_id: tid });

  return {
    user_id: String(user._id),
    role: roleObj ? roleObj.toJSON() : null,
    permissions: permDocs.map((p) => p.permission_key),
  };
}

export async function deleteStaffMember({ tenantId, userId, branchScope, actorUserId }) {
  const tid = toObjectId(tenantId);
  const uid = toObjectId(userId);

  const user = await User.findOne({ _id: uid, tenant_id: tid });
  if (!user) {
    throw new AppError('Staff member not found', 404, 'USER_NOT_FOUND');
  }

  const linkedEmployees = await Employee.find({ tenant_id: tid, user_id: uid });
  for (const emp of linkedEmployees) {
    await deleteEmployee({
      tenantId,
      employeeId: emp._id,
      branchScope,
      actorUserId,
    });
  }

  const result = await deleteUser({ tenantId, userId, actorUserId, branchScope });
  await cleanupUnusedCustomRoles(tenantId);
  return { ...result, deleted_employees: linkedEmployees.length };
}
