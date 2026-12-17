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
