/**
 * @fileoverview Tenant branch management service providing CRUD operations,
 * branch-scoped access enforcement, last-branch retention protection, and
 * referential integrity checks prior to branch deletion.
 */
import { AppError } from '../utils/AppError.js';
import { sameObjectId, toObjectId } from '../utils/objectId.js';
import { Tenant } from '../models/tenant.model.js';
import { Branch } from '../models/branch.model.js';
import { User } from '../models/user.model.js';
import { Employee } from '../models/employee.model.js';
import { Enquiry } from '../models/enquiry.model.js';
import { Quotation } from '../models/quotation.model.js';
import { Booking } from '../models/booking.model.js';
import { SalesInvoice } from '../models/salesInvoice.model.js';
import { PurchaseBill } from '../models/purchaseBill.model.js';
import { FinancialTransaction } from '../models/financialTransaction.model.js';
import { JournalEntry } from '../models/journalEntry.model.js';

/**
 * Creates a new branch under an active tenant after enforcing per-tenant uniqueness
 * on the uppercase-normalized `branch_code`.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {object} params.payload - Branch details (`branch_code` and `branch_name` required).
 * @returns {Promise<object>} Created Branch object.
 */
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

/**
 * Lists branches for a tenant, restricting results to `branchScope` when the caller
 * is bound to a single branch.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional enforced branch ID.
 * @returns {Promise<Array<object>>} Serialized Branch records sorted by `branch_code`.
 */
export async function listBranches({ tenantId, branchScope }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) {
    filter._id = toObjectId(branchScope);
  }
  const branches = await Branch.find(filter).sort({ branch_code: 1 });
  return branches.map((b) => b.toJSON());
}

/**
 * Retrieves a single branch by ID within the tenant while rejecting cross-branch reads
 * for branch-restricted users.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.branchId - Branch identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional enforced branch ID.
 * @returns {Promise<object>} Serialized Branch object.
 */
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

/**
 * Updates mutable profile and status fields on a branch, ensuring branch-restricted
 * callers cannot modify a different branch.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.branchId - Branch identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional enforced branch ID.
 * @param {object} params.payload - Branch fields to update.
 * @returns {Promise<object>} Updated Branch object.
 */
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

/**
 * Deletes a branch only if it is not the tenant's sole remaining branch and has no
 * linked operational or accounting records (users, employees, enquiries, quotations,
 * bookings, invoices, bills, financial transactions, or journal entries).
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.branchId - Branch identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional enforced branch ID.
 * @returns {Promise<{deleted: boolean, branch_id: string}>} Deletion confirmation.
 */
export async function deleteBranch({ tenantId, branchId, branchScope }) {
  if (branchScope && !sameObjectId(branchId, branchScope)) {
    throw new AppError(
      'Forbidden: branch-restricted user cannot delete another branch',
      403,
      'BRANCH_ACCESS_DENIED'
    );
  }

  const tid = toObjectId(tenantId);
  const bid = toObjectId(branchId);

  const branch = await Branch.findOne({ _id: bid, tenant_id: tid });
  if (!branch) {
    throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');
  }

  const totalBranches = await Branch.countDocuments({ tenant_id: tid });
  if (totalBranches <= 1) {
    throw new AppError(
      'Cannot delete the only remaining branch for this tenant',
      409,
      'LAST_BRANCH_REQUIRED'
    );
  }

  const [
    userRef,
    empRef,
    enqRef,
    quoteRef,
    bookingRef,
    invoiceRef,
    billRef,
    txRef,
    jeRef,
  ] = await Promise.all([
    User.exists({ tenant_id: tid, branch_id: bid }),
    Employee.exists({ tenant_id: tid, branch_id: bid }),
    Enquiry.exists({ tenant_id: tid, branch_id: bid }),
    Quotation.exists({ tenant_id: tid, branch_id: bid }),
    Booking.exists({ tenant_id: tid, branch_id: bid }),
    SalesInvoice.exists({ tenant_id: tid, branch_id: bid }),
    PurchaseBill.exists({ tenant_id: tid, branch_id: bid }),
    FinancialTransaction.exists({ tenant_id: tid, branch_id: bid }),
    JournalEntry.exists({ tenant_id: tid, branch_id: bid }),
  ]);

  if (userRef || empRef || enqRef || quoteRef || bookingRef || invoiceRef || billRef || txRef || jeRef) {
    throw new AppError(
      'Cannot delete branch because it is linked to existing users, employees, bookings, invoices, or ledger entries. Mark it inactive instead.',
      409,
      'BRANCH_IN_USE'
    );
  }

  await Branch.deleteOne({ _id: bid, tenant_id: tid });
  return { deleted: true, branch_id: String(bid) };
}
