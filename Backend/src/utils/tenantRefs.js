import { Branch } from '../modules/branches/branch.model.js';
import { Employee } from '../modules/employees/employee.model.js';
import { Party } from '../modules/parties/party.model.js';
import { AppError } from './AppError.js';
import { isValidObjectId, sameObjectId, toObjectId } from './objectId.js';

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
  const query = Employee.findOne({
    _id: toObjectId(employeeId),
    tenant_id: toObjectId(tenantId),
  });
  if (session) query.session(session);
  const employee = await query;
  if (!employee) {
    throw new AppError('Employee not found in this tenant', 400, 'INVALID_EMPLOYEE_REFERENCE');
  }
  return employee;
}
