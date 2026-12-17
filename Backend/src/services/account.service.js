import { AppError } from '../utils/AppError.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import { recordAuditLog } from './auditLog.service.js';
import { Account } from '../models/account.model.js';
import { BankReconciliation } from '../models/bankReconciliation.model.js';
import { JournalLine } from '../models/journalLine.model.js';

export const DEFAULT_CHART_OF_ACCOUNTS = Object.freeze([
  // Assets
  { account_code: '1001', account_name: 'Cash in Hand', account_type: 'Asset', account_group: 'Cash & Cash Equivalents', normal_balance: 'Debit', opening_balance: 0 },
  { account_code: '1002', account_name: 'Bank Account - Primary', account_type: 'Asset', account_group: 'Bank Accounts', normal_balance: 'Debit', opening_balance: 0 },
  { account_code: '1101', account_name: 'Accounts Receivable', account_type: 'Asset', account_group: 'Current Assets', normal_balance: 'Debit', opening_balance: 0 },
  { account_code: '1102', account_name: 'Vendor Advances', account_type: 'Asset', account_group: 'Current Assets', normal_balance: 'Debit', opening_balance: 0 },
  { account_code: '1103', account_name: 'Input GST Receivable (ITC)', account_type: 'Asset', account_group: 'Duties & Taxes', normal_balance: 'Debit', opening_balance: 0 },
  { account_code: '1104', account_name: 'Commission Receivable', account_type: 'Asset', account_group: 'Current Assets', normal_balance: 'Debit', opening_balance: 0 },
  // Liabilities
  { account_code: '2001', account_name: 'Accounts Payable', account_type: 'Liability', account_group: 'Current Liabilities', normal_balance: 'Credit', opening_balance: 0 },
  { account_code: '2002', account_name: 'Output GST Payable', account_type: 'Liability', account_group: 'Duties & Taxes', normal_balance: 'Credit', opening_balance: 0 },
  { account_code: '2003', account_name: 'TCS Payable (Sec 206C)', account_type: 'Liability', account_group: 'Duties & Taxes', normal_balance: 'Credit', opening_balance: 0 },
  { account_code: '2004', account_name: 'Customer Advances', account_type: 'Liability', account_group: 'Current Liabilities', normal_balance: 'Credit', opening_balance: 0 },
  { account_code: '2005', account_name: 'TDS Payable', account_type: 'Liability', account_group: 'Duties & Taxes', normal_balance: 'Credit', opening_balance: 0 },
  // Equity
  { account_code: '3001', account_name: "Owner's Capital", account_type: 'Equity', account_group: 'Capital Account', normal_balance: 'Credit', opening_balance: 0 },
  { account_code: '3002', account_name: 'Retained Earnings', account_type: 'Equity', account_group: 'Reserves & Surplus', normal_balance: 'Credit', opening_balance: 0 },
  // Income
  { account_code: '4001', account_name: 'Travel Package & Sales Revenue', account_type: 'Income', account_group: 'Direct Income', normal_balance: 'Credit', opening_balance: 0 },
  { account_code: '4002', account_name: 'Service Charge Income', account_type: 'Income', account_group: 'Direct Income', normal_balance: 'Credit', opening_balance: 0 },
  { account_code: '4003', account_name: 'Commission Income', account_type: 'Income', account_group: 'Indirect Income', normal_balance: 'Credit', opening_balance: 0 },
  // Expenses
  { account_code: '5001', account_name: 'Travel Service Costs', account_type: 'Expense', account_group: 'Direct Expenses', normal_balance: 'Debit', opening_balance: 0 },
  { account_code: '5002', account_name: 'Office & Admin Expenses', account_type: 'Expense', account_group: 'Indirect Expenses', normal_balance: 'Debit', opening_balance: 0 },
  { account_code: '5003', account_name: 'Staff Salaries & Incentives', account_type: 'Expense', account_group: 'Indirect Expenses', normal_balance: 'Debit', opening_balance: 0 },
  { account_code: '5004', account_name: 'Agent Commission Expense', account_type: 'Expense', account_group: 'Direct Expenses', normal_balance: 'Debit', opening_balance: 0 },
  { account_code: '5005', account_name: 'Marketing & Advertising', account_type: 'Expense', account_group: 'Indirect Expenses', normal_balance: 'Debit', opening_balance: 0 },
  { account_code: '5006', account_name: 'Bank Charges & Gateway Fees', account_type: 'Expense', account_group: 'Indirect Expenses', normal_balance: 'Debit', opening_balance: 0 },
  { account_code: '5007', account_name: 'Cancellation & Refund Charges', account_type: 'Expense', account_group: 'Indirect Expenses', normal_balance: 'Debit', opening_balance: 0 },
]);

function inferNormalBalance(accountType) {
  return accountType === 'Asset' || accountType === 'Expense' ? 'Debit' : 'Credit';
}

/**
 * Idempotently seed default Chart of Accounts for a tenant.
 */
export async function seedDefaultChartOfAccounts(tenantId, session = null) {
  const tid = toObjectId(tenantId);
  const ops = DEFAULT_CHART_OF_ACCOUNTS.map((acc) => ({
    updateOne: {
      filter: { tenant_id: tid, account_code: acc.account_code },
      update: {
        $setOnInsert: {
          ...acc,
          tenant_id: tid,
          is_system_account: true,
          status: 'active',
        },
      },
      upsert: true,
    },
  }));
  await Account.bulkWrite(ops, session ? { session } : undefined);
  const accounts = await Account.find({ tenant_id: tid }).sort({ account_code: 1 });
  return accounts;
}

export async function resolveSystemAccount(tenantId, accountCode, session = null) {
  const tid = toObjectId(tenantId);
  let query = Account.findOne({ tenant_id: tid, account_code: accountCode });
  if (session) query.session(session);
  let acc = await query;
  if (!acc) {
    const def = DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.account_code === accountCode);
    if (def) {
      await Account.updateOne(
        { tenant_id: tid, account_code: def.account_code },
        {
          $setOnInsert: {
            ...def,
            tenant_id: tid,
            is_system_account: true,
            status: 'active',
          },
        },
        { upsert: true, ...(session ? { session } : {}) }
      );
      query = Account.findOne({ tenant_id: tid, account_code: accountCode });
      if (session) query.session(session);
      acc = await query;
    }
  }
  return acc;
}

async function assertValidParentAccount(tenantId, parentAccountId, selfAccountId = null) {
  if (!parentAccountId) return null;
  if (!isValidObjectId(parentAccountId)) {
    throw new AppError('Invalid parent_account_id', 400, 'INVALID_OBJECT_ID');
  }
  if (selfAccountId && sameObjectId(parentAccountId, selfAccountId)) {
    throw new AppError('Account cannot be its own parent', 400, 'INVALID_HIERARCHY');
  }
  const parent = await Account.findOne({
    _id: toObjectId(parentAccountId),
    tenant_id: toObjectId(tenantId),
  });
  if (!parent) {
    throw new AppError('Parent account not found in this tenant', 400, 'INVALID_ACCOUNT_REFERENCE');
  }
  // Prevent cycles up the chain
  let cursor = parent;
  const visited = new Set(selfAccountId ? [String(selfAccountId)] : []);
  while (cursor) {
    if (visited.has(String(cursor._id))) {
      throw new AppError('Circular account hierarchy detected', 400, 'INVALID_HIERARCHY');
    }
    visited.add(String(cursor._id));
    if (!cursor.parent_account_id) break;
    cursor = await Account.findOne({
      _id: cursor.parent_account_id,
      tenant_id: toObjectId(tenantId),
    });
  }
  return parent;
}

export async function createAccount({ tenantId, actorUserId, payload = {} }) {
  const { account_code, account_name, account_type, parent_account_id = null } = payload;
  if (!account_code || !account_name || !account_type) {
    throw new AppError(
      'account_code, account_name, and account_type are required',
      400,
      'VALIDATION_ERROR'
    );
  }

  const parent = await assertValidParentAccount(tenantId, parent_account_id);
  const normalBalance = payload.normal_balance || inferNormalBalance(account_type);

  const account = await Account.create({
    tenant_id: toObjectId(tenantId),
    account_code: String(account_code).trim(),
    account_name: String(account_name).trim(),
    account_type,
    account_group: payload.account_group || (parent ? parent.account_group : ''),
    normal_balance: normalBalance,
    parent_account_id: parent ? parent._id : null,
    description: payload.description || '',
    opening_balance: Number(payload.opening_balance || 0),
    is_system_account: false,
    status: 'active',
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    module: 'accounting_taxation',
    action: 'create_account',
    entityType: 'Account',
    entityId: account._id,
    summary: `Created account ${account.account_code} - ${account.account_name}`,
  });

  return account.toJSON();
}

export async function listAccounts({ tenantId, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (queryParams.account_type) filter.account_type = queryParams.account_type;
  if (queryParams.status) filter.status = queryParams.status;

  const accounts = await Account.find(filter)
    .populate({ path: 'parent_account_id', select: 'account_code account_name' })
    .sort({ account_code: 1 });

  return accounts.map((a) => a.toJSON());
}

export async function getAccountById({ tenantId, accountId }) {
  const account = await Account.findOne({
    _id: toObjectId(accountId),
    tenant_id: toObjectId(tenantId),
  }).populate({ path: 'parent_account_id', select: 'account_code account_name' });
  if (!account) {
    throw new AppError('Account not found', 404, 'ACCOUNT_NOT_FOUND');
  }
  return account.toJSON();
}

export async function updateAccount({ tenantId, accountId, actorUserId, payload = {} }) {
  const account = await Account.findOne({
    _id: toObjectId(accountId),
    tenant_id: toObjectId(tenantId),
  });
  if (!account) {
    throw new AppError('Account not found', 404, 'ACCOUNT_NOT_FOUND');
  }

  if (payload.parent_account_id !== undefined) {
    const parent = await assertValidParentAccount(tenantId, payload.parent_account_id, account._id);
    account.parent_account_id = parent ? parent._id : null;
  }

  const allowed = ['account_name', 'account_group', 'description', 'opening_balance', 'status'];
  for (const field of allowed) {
    if (payload[field] !== undefined) account[field] = payload[field];
  }

  await account.save();

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    module: 'accounting_taxation',
    action: 'update_account',
    entityType: 'Account',
    entityId: account._id,
    summary: `Updated account ${account.account_code} - ${account.account_name}`,
  });

  return account.toJSON();
}

export async function deleteAccount({ tenantId, accountId, actorUserId }) {
  const tid = toObjectId(tenantId);
  const oid = toObjectId(accountId);
  const account = await Account.findOne({ _id: oid, tenant_id: tid });
  if (!account) {
    throw new AppError('Account not found', 404, 'ACCOUNT_NOT_FOUND');
  }

  const [journalRefs, childRefs, reconRefs] = await Promise.all([
    JournalLine.countDocuments({ account_id: oid }),
    Account.countDocuments({ tenant_id: tid, parent_account_id: oid }),
    BankReconciliation.countDocuments({ tenant_id: tid, account_id: oid }),
  ]);

  if (journalRefs > 0) {
    throw new AppError(
      'Cannot delete an account with posted or draft journal entries; mark it inactive instead.',
      400,
      'ACCOUNT_IN_USE'
    );
  }
  if (childRefs > 0) {
    throw new AppError('Cannot delete a parent account with child sub-accounts', 400, 'ACCOUNT_HAS_CHILDREN');
  }
  if (reconRefs > 0) {
    throw new AppError('Cannot delete an account linked to bank reconciliations', 400, 'ACCOUNT_IN_USE');
  }

  await Account.deleteOne({ _id: oid, tenant_id: tid });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    module: 'accounting_taxation',
    action: 'delete_account',
    entityType: 'Account',
    entityId: oid,
    summary: `Deleted account ${account.account_code} - ${account.account_name}`,
  });

  return { account_id: String(oid), deleted: true };
}
