import { AppError } from '../utils/AppError.js';
import { sameObjectId, toObjectId } from '../utils/objectId.js';
import { Tenant } from '../models/tenant.model.js';
import { Branch } from '../models/branch.model.js';

export async function createBranch({ tenantId, payload }) {
  const {
    branch_code,
    branch_name,
    address = '',
    city = '',
    state = '',
    phone = '',
    email = '',
    contact_person = '',
    status = 'active',
  } = payload || {};

  if (!branch_code || !branch_name) {
    throw new AppError('branch_code and branch_name are required', 400, 'VALIDATION_ERROR');
  }

  const tenant = await Tenant.findOne({ _id: toObjectId(tenantId), status: 'active' });
  if (!tenant) {
    throw new AppError('Active tenant not found', 404, 'TENANT_NOT_FOUND');
  }

  const normalizedCode = String(branch_code).trim().toUpperCase();
  const existing = await Branch.findOne({
    tenant_id: tenant._id,
    branch_code: normalizedCode,
  });
  if (existing) {
    throw new AppError(
      `Branch code "${normalizedCode}" already exists in this tenant`,
      409,
      'DUPLICATE_BRANCH_CODE'
    );
  }

  const branch = await Branch.create({
    tenant_id: tenant._id,
    branch_code: normalizedCode,
    branch_name: String(branch_name).trim(),
    address: String(address || '').trim(),
    city: String(city || '').trim(),
    state: String(state || '').trim(),
    phone: String(phone || '').trim(),
    email: String(email || '').trim().toLowerCase(),
    contact_person: String(contact_person || '').trim(),
    status: status === 'inactive' ? 'inactive' : 'active',
  });

  return branch.toJSON();
}

export async function listBranches({ tenantId, branchScope }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) {
    filter._id = toObjectId(branchScope);
  }
  const branches = await Branch.find(filter).sort({ branch_code: 1 });
  return branches.map((b) => b.toJSON());
}

export async function getBranchById({ tenantId, branchId, branchScope }) {
  const branch = await Branch.findOne({
    _id: toObjectId(branchId),
    tenant_id: toObjectId(tenantId),
  });
  if (!branch) {
    throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');
  }
  if (branchScope && !sameObjectId(branch._id, branchScope)) {
    throw new AppError(
      'Forbidden: branch-restricted user cannot access another branch',
      403,
      'BRANCH_ACCESS_DENIED'
    );
  }
  return branch.toJSON();
}

export async function updateBranch({ tenantId, branchId, branchScope, payload }) {
  if (branchScope && !sameObjectId(branchId, branchScope)) {
    throw new AppError(
      'Forbidden: branch-restricted user cannot modify another branch',
      403,
      'BRANCH_ACCESS_DENIED'
    );
  }

  const branch = await Branch.findOne({
    _id: toObjectId(branchId),
    tenant_id: toObjectId(tenantId),
  });
  if (!branch) {
    throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');
  }

  const { branch_name, address, city, state, phone, email, contact_person, status } = payload || {};
  if (branch_name !== undefined) branch.branch_name = String(branch_name).trim();
  if (address !== undefined) branch.address = String(address).trim();
  if (city !== undefined) branch.city = String(city).trim();
  if (state !== undefined) branch.state = String(state).trim();
  if (phone !== undefined) branch.phone = String(phone).trim();
  if (email !== undefined) branch.email = String(email).trim().toLowerCase();
  if (contact_person !== undefined) branch.contact_person = String(contact_person).trim();
  if (status !== undefined && ['active', 'inactive'].includes(status)) branch.status = status;

  await branch.save();
  return branch.toJSON();
}
