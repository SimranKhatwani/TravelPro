import { Branch } from '../models/branch.model.js';
import { Employee } from '../models/employee.model.js';
import { Party } from '../models/party.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { AppError } from './AppError.js';
import { isValidObjectId, sameObjectId, toObjectId } from './objectId.js';
import { generateDocumentNumber } from './sequence.js';

export async function validatePartyRef(tenantId, partyId, allowedTypes = null, session = null) {
  if (!isValidObjectId(partyId)) {
    throw new AppError('Invalid party_id format', 400, 'INVALID_OBJECT_ID');
  }
  const query = Party.findOne({ _id: toObjectId(partyId), tenant_id: toObjectId(tenantId) });
  if (session) query.session(session);
  const party = await query;
  if (!party) {
    throw new AppError('Party not found in this tenant', 400, 'INVALID_PARTY_REFERENCE');
  }
  if (allowedTypes && !allowedTypes.includes(party.party_type)) {
    throw new AppError(
      `Party must be of type: ${allowedTypes.join(', ')}`,
      400,
      'INVALID_PARTY_TYPE'
    );
  }
  return party;
}

export async function validateBranchRef(
  tenantId,
  branchId,
  branchScope = null,
  session = null
) {
  if (!branchId) {
    if (branchScope) {
      const query = Branch.findOne({
        _id: toObjectId(branchScope),
        tenant_id: toObjectId(tenantId),
      });
      if (session) query.session(session);
      return query;
    }
    return null;
  }

  if (!isValidObjectId(branchId)) {
    throw new AppError('Invalid branch_id format', 400, 'INVALID_OBJECT_ID');
  }

  const query = Branch.findOne({ _id: toObjectId(branchId), tenant_id: toObjectId(tenantId) });
  if (session) query.session(session);
  const branch = await query;

  if (!branch) {
    throw new AppError('Branch not found in this tenant', 400, 'INVALID_BRANCH_REFERENCE');
  }
  if (branchScope && !sameObjectId(branch._id, branchScope)) {
    throw new AppError('Branch-restricted user cannot target another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  return branch;
}

export async function validateEmployeeRef(tenantId, employeeId, session = null) {
  if (!employeeId) return null;
  if (!isValidObjectId(employeeId)) {
    throw new AppError('Invalid employee_id format', 400, 'INVALID_OBJECT_ID');
  }
  const tid = toObjectId(tenantId);
  const oid = toObjectId(employeeId);

  const query = Employee.findOne({ _id: oid, tenant_id: tid });
  if (session) query.session(session);
  let employee = await query;
  if (employee) return employee;

  // Allow assigning directly to a Tenant staff User by user_id; materialize/link an Employee row transparently.
  const userQuery = User.findOne({ _id: oid, tenant_id: tid }).populate({
    path: 'role_id',
    model: Role,
    select: 'role_name',
  });
  if (session) userQuery.session(session);
  const staffUser = await userQuery;
  if (!staffUser) {
    throw new AppError('Employee not found in this tenant', 400, 'INVALID_EMPLOYEE_REFERENCE');
  }

  const existingByUserQuery = Employee.findOne({
    tenant_id: tid,
    $or: [
      { user_id: staffUser._id },
      ...(staffUser.email ? [{ email: String(staffUser.email).trim().toLowerCase() }] : []),
    ],
  });
  if (session) existingByUserQuery.session(session);
  employee = await existingByUserQuery;
  if (employee) return employee;

  const code = await generateDocumentNumber(tid, 'employee', 'EMP-');
  const [created] = await Employee.create(
    [
      {
        tenant_id: tid,
        branch_id: staffUser.branch_id || null,
        user_id: staffUser._id,
        employee_code: code,
        employee_name: staffUser.full_name,
        designation: staffUser.role_id?.role_name || 'Staff',
        department: 'Operations',
        phone: staffUser.phone || '',
        email: staffUser.email || '',
        employment_status: staffUser.status === 'active' ? 'active' : 'resigned',
      },
    ],
    session ? { session } : {}
  );
  return created;
}
