/**
 * @fileoverview Employee directory service managing HR/staff records, optional linking
 * to login `User` accounts, branch-scoped access control, and referential deletion guards.
 */
import { AppError } from '../utils/AppError.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { generateDocumentNumber } from '../utils/sequence.js';
import { recordAuditLog } from './auditLog.service.js';
import { Branch } from '../models/branch.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { Employee } from '../models/employee.model.js';
import { Enquiry } from '../models/enquiry.model.js';
import { Booking } from '../models/booking.model.js';
import { Commission } from '../models/commission.model.js';

/**
 * Validates optional `branch_id` and `user_id` references within the tenant and enforces
 * that branch-restricted actors cannot assign employees to another branch.
 *
 * @param {string|import('mongoose').Types.ObjectId} tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null|undefined} branchId - Candidate branch ID.
 * @param {string|import('mongoose').Types.ObjectId|null|undefined} userId - Candidate linked login User ID.
 * @param {string|import('mongoose').Types.ObjectId|null} branchScope - Enforced branch scope, if any.
 * @returns {Promise<{resolvedBranchId: object|null, resolvedUserId: object|null}>} Validated ObjectIds.
 */
async function validateBranchAndUserRefs(tenantId, branchId, userId, branchScope) {
  let resolvedBranchId = branchScope || null;
  if (branchId !== undefined && branchId !== null && branchId !== '') {
    if (!isValidObjectId(branchId)) {
      throw new AppError('Invalid branch_id format', 400, 'INVALID_OBJECT_ID');
    }
    const branch = await Branch.findOne({ _id: toObjectId(branchId), tenant_id: toObjectId(tenantId) });
    if (!branch) {
      throw new AppError('Branch not found in this tenant', 400, 'INVALID_BRANCH_REFERENCE');
    }
    if (branchScope && !sameObjectId(branch._id, branchScope)) {
      throw new AppError('Cannot assign employee to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    resolvedBranchId = branch._id;
  }

  let resolvedUserId = null;
  if (userId !== undefined && userId !== null && userId !== '') {
    if (!isValidObjectId(userId)) {
      throw new AppError('Invalid user_id format', 400, 'INVALID_OBJECT_ID');
    }
    const user = await User.findOne({ _id: toObjectId(userId), tenant_id: toObjectId(tenantId) });
    if (!user) {
      throw new AppError('Referenced user not found in this tenant', 400, 'INVALID_USER_REFERENCE');
    }
    resolvedUserId = user._id;
  }

  return { resolvedBranchId, resolvedUserId };
}

/**
 * Creates a tenant employee record (auto-generating `EMP-` codes when omitted),
 * links optional branch/user references, and logs an audit entry.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Employee attributes (`employee_name` required).
 * @returns {Promise<object>} Serialized Employee object.
 */
export async function createEmployee({ tenantId, branchScope, actorUserId, payload = {} }) {
  const { employee_name, employee_code, branch_id, user_id } = payload;
  if (!employee_name) {
    throw new AppError('employee_name is required', 400, 'VALIDATION_ERROR');
  }

  const { resolvedBranchId, resolvedUserId } = await validateBranchAndUserRefs(
    tenantId,
    branch_id,
    user_id,
    branchScope
  );

  const code = employee_code
    ? String(employee_code).trim().toUpperCase()
    : await generateDocumentNumber(tenantId, 'employee', 'EMP-');

  const employee = await Employee.create({
    ...payload,
    tenant_id: toObjectId(tenantId),
    branch_id: resolvedBranchId,
    user_id: resolvedUserId,
    employee_code: code,
    employee_name: String(employee_name).trim(),
  });

  await recordAuditLog({
    tenantId,
    branchId: resolvedBranchId,
    userId: actorUserId,
    module: 'administration',
    action: 'create_employee',
    entityType: 'Employee',
    entityId: employee._id,
    summary: `Created employee ${employee.employee_name} (${employee.employee_code})`,
  });

  return employee.toJSON();
}

/**
 * Lists paginated employees for a tenant with branch and user/role details populated.
 * When `queryParams.include_staff === 'true'`, merges active login `User` accounts that
 * lack an `Employee` profile (deduplicated by `user_id` and email) so assignment dropdowns
 * include all active staff members.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {object} [params.queryParams={}] - Pagination and filter options (`branch_id`, `employment_status`, `include_staff`).
 * @returns {Promise<{items: Array<object>, pagination: object}>} Paginated employee/staff list.
 */
export async function listEmployees({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  else if (queryParams.branch_id && isValidObjectId(queryParams.branch_id)) {
    filter.branch_id = toObjectId(queryParams.branch_id);
  }

  if (queryParams.employment_status) {
    filter.employment_status = String(queryParams.employment_status).trim();
  }

  const { page, limit, skip, sort } = parsePagination(queryParams, { employee_name: 1 });
  const [items, total] = await Promise.all([
    Employee.find(filter)
      .populate({ path: 'branch_id', select: 'branch_code branch_name' })
      .populate({
        path: 'user_id',
        select: 'full_name email status role_id',
        populate: { path: 'role_id', model: Role, select: 'role_name' },
      })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Employee.countDocuments(filter),
  ]);

  const formattedEmployees = items.map((e) => {
    const obj = e.toJSON();
    return {
      ...obj,
      role_name: obj.user_id?.role_id?.role_name || obj.designation || '',
      has_employee: true,
    };
  });

  if (queryParams.include_staff === 'true') {
    const linkedUserIds = new Set();
    const linkedEmails = new Set();
    for (const emp of formattedEmployees) {
      const uid = emp.user_id?.user_id || emp.user_id?._id || emp.user_id;
      if (uid) linkedUserIds.add(String(uid));
      if (emp.email) linkedEmails.add(String(emp.email).trim().toLowerCase());
    }

    const userFilter = { tenant_id: toObjectId(tenantId), status: 'active' };
    const effectiveBranch = branchScope || (isValidObjectId(queryParams.branch_id) ? queryParams.branch_id : null);
    if (effectiveBranch) {
      userFilter.$or = [{ branch_id: toObjectId(effectiveBranch) }, { branch_id: null }];
    }

    const staffUsers = await User.find(userFilter)
      .populate({ path: 'branch_id', select: 'branch_code branch_name' })
      .populate({ path: 'role_id', model: Role, select: 'role_name' })
      .sort({ full_name: 1 });

    for (const u of staffUsers) {
      const uid = String(u._id);
      const email = String(u.email || '').trim().toLowerCase();
      if (linkedUserIds.has(uid) || (email && linkedEmails.has(email))) continue;
      formattedEmployees.push({
        employee_id: uid,
        user_id: uid,
        tenant_id: String(u.tenant_id),
        branch_id: u.branch_id || null,
        employee_code: '',
        employee_name: u.full_name,
        designation: u.role_id?.role_name || 'Staff',
        role_name: u.role_id?.role_name || 'Staff',
        department: 'Operations',
        phone: u.phone || '',
        email: u.email || '',
        employment_status: 'active',
        has_employee: false,
      });
    }

    formattedEmployees.sort((a, b) =>
      String(a.employee_name || '').localeCompare(String(b.employee_name || ''))
    );

    return {
      items: formattedEmployees,
      pagination: buildPaginationMeta(formattedEmployees.length, page, limit),
    };
  }

  return {
    items: formattedEmployees,
    pagination: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Retrieves a single employee record by ID with branch and user populated, enforcing
 * branch scope for branch-restricted callers.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.employeeId - Employee identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @returns {Promise<object>} Serialized Employee object.
 */
export async function getEmployeeById({ tenantId, employeeId, branchScope }) {
  const employee = await Employee.findOne({
    _id: toObjectId(employeeId),
    tenant_id: toObjectId(tenantId),
  })
    .populate({ path: 'branch_id', select: 'branch_code branch_name' })
    .populate({ path: 'user_id', select: 'full_name email status' });

  if (!employee) {
    throw new AppError('Employee not found', 404, 'EMPLOYEE_NOT_FOUND');
  }
  if (branchScope && !sameObjectId(employee.branch_id?._id || employee.branch_id, branchScope)) {
    throw new AppError('Cannot access employee from another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  return employee.toJSON();
}

/**
 * Updates mutable employee profile and assignment fields after validating branch scope
 * and optional branch/user re-assignments, and records an audit log.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.employeeId - Employee identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Fields to update.
 * @returns {Promise<object>} Updated Employee object.
 */
export async function updateEmployee({ tenantId, employeeId, branchScope, actorUserId, payload = {} }) {
  const employee = await Employee.findOne({
    _id: toObjectId(employeeId),
    tenant_id: toObjectId(tenantId),
  });
  if (!employee) {
    throw new AppError('Employee not found', 404, 'EMPLOYEE_NOT_FOUND');
  }
  if (branchScope && !sameObjectId(employee.branch_id, branchScope)) {
    throw new AppError('Cannot modify employee from another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  if (payload.branch_id !== undefined || payload.user_id !== undefined) {
    const { resolvedBranchId, resolvedUserId } = await validateBranchAndUserRefs(
      tenantId,
      payload.branch_id !== undefined ? payload.branch_id : employee.branch_id,
      payload.user_id !== undefined ? payload.user_id : employee.user_id,
      branchScope
    );
    if (payload.branch_id !== undefined) employee.branch_id = resolvedBranchId;
    if (payload.user_id !== undefined) employee.user_id = resolvedUserId;
  }

  const allowed = [
    'employee_name',
    'designation',
    'department',
    'phone',
    'email',
    'joining_date',
    'salary',
    'commission_eligible',
    'employment_status',
  ];
  for (const field of allowed) {
    if (payload[field] !== undefined) employee[field] = payload[field];
  }

  await employee.save();

  await recordAuditLog({
    tenantId,
    branchId: employee.branch_id,
    userId: actorUserId,
    module: 'administration',
    action: 'update_employee',
    entityType: 'Employee',
    entityId: employee._id,
    summary: `Updated employee ${employee.employee_name}`,
  });

  return employee.toJSON();
}

/**
 * Deletes an employee record only when not referenced by any enquiry, booking, or
 * commission within the tenant, preventing broken historical assignments.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.employeeId - Employee identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @returns {Promise<{deleted: boolean, employee_id: string}>} Deletion confirmation.
 */
export async function deleteEmployee({ tenantId, employeeId, branchScope, actorUserId }) {
  const tid = toObjectId(tenantId);
  const eid = toObjectId(employeeId);

  const employee = await Employee.findOne({ _id: eid, tenant_id: tid });
  if (!employee) {
    throw new AppError('Employee not found', 404, 'EMPLOYEE_NOT_FOUND');
  }
  if (branchScope && !sameObjectId(employee.branch_id, branchScope)) {
    throw new AppError('Cannot delete employee from another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const [enqRef, bkgRef, comRef] = await Promise.all([
    Enquiry.exists({ tenant_id: tid, assigned_employee_id: eid }),
    Booking.exists({ tenant_id: tid, assigned_employee_id: eid }),
    Commission.exists({ tenant_id: tid, employee_id: eid }),
  ]);

  if (enqRef || bkgRef || comRef) {
    throw new AppError(
      'Cannot delete employee because they are assigned to enquiries, bookings, or commissions. Update their employment status instead.',
      409,
      'EMPLOYEE_IN_USE'
    );
  }

  await Employee.deleteOne({ _id: eid, tenant_id: tid });

  await recordAuditLog({
    tenantId,
    branchId: employee.branch_id,
    userId: actorUserId,
    module: 'administration',
    action: 'delete_employee',
    entityType: 'Employee',
    entityId: eid,
    summary: `Deleted employee ${employee.employee_name} (${employee.employee_code})`,
  });

  return { deleted: true, employee_id: String(eid) };
}
