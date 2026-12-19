/**
 * @fileoverview Financial Transaction service managing receipts, vendor payments,
 * operating expenses, refunds, and customer/vendor advances.
 *
 * Every transaction atomically records the `FinancialTransaction`, applies optional
 * invoice/bill allocations, posts a balanced double-entry journal entry to the general
 * ledger, and writes an audit log entry.
 */
import { AppError } from '../utils/AppError.js';
import { buildDateRangeFilter } from '../utils/financialYear.js';
import { assertNonNegativeAmount, assertPositiveAmount, round2 } from '../utils/numbers.js';
import { isValidObjectId, toObjectId } from '../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { generateDocumentNumber } from '../utils/sequence.js';
import { validateBranchRef, validatePartyRef } from '../utils/tenantRefs.js';
import { withTransaction } from '../utils/withTransaction.js';
import { Account } from '../models/account.model.js';
import { resolveSystemAccount } from './account.service.js';
import { recordAuditLog } from './auditLog.service.js';
import { Booking } from '../models/booking.model.js';
import { createAndPostSystemJournal } from './journalEntry.service.js';
import { getOrCreateTenantSettings } from './setting.service.js';
import { applyAllocationInSession } from './transactionAllocation.service.js';
import { FinancialTransaction } from '../models/financialTransaction.model.js';

/**
 * Maps a free-form `expense_category` string to the corresponding Chart of Accounts
 * expense code (5003 Salaries, 5005 Marketing, 5006 Bank/Gateway, or 5002 Office/Admin).
 *
 * @param {string} [category=''] - Expense category label.
 * @returns {string} System expense account code.
 */
function resolveExpenseAccountCode(category = '') {
  const cat = String(category).toLowerCase();
  if (cat.includes('salary') || cat.includes('incentive')) return '5003';
  if (cat.includes('marketing') || cat.includes('advert')) return '5005';
  if (cat.includes('bank') || cat.includes('gateway')) return '5006';
  return '5002';
}

/**
 * Resolves the tenant settings `number_prefixes` key and fallback prefix for a
 * financial transaction type.
 *
 * @param {string} type - Transaction type ('receipt' | 'payment' | 'expense' | 'refund' | 'advance_received' | 'advance_paid').
 * @returns {{key: string, fallback: string}} Sequence key and fallback prefix.
 */
function resolvePrefixKey(type) {
  switch (type) {
    case 'receipt':
      return { key: 'receipt', fallback: 'RCP-' };
    case 'payment':
      return { key: 'payment', fallback: 'PAY-' };
    case 'expense':
      return { key: 'expense', fallback: 'EXP-' };
    case 'refund':
      return { key: 'refund', fallback: 'REF-' };
    case 'advance_received':
    case 'advance_paid':
      return { key: 'advance', fallback: 'ADV-' };
    default:
      return { key: 'receipt', fallback: 'TXN-' };
  }
}

/**
 * Posts the double-entry journal corresponding to a `FinancialTransaction`:
 * - `receipt`: Dr Bank/Cash / Cr Accounts Receivable (1101)
 * - `advance_received`: Dr Bank/Cash / Cr Customer Advances (2004)
 * - `payment`: Dr Accounts Payable (2001) / Cr Bank/Cash
 * - `advance_paid`: Dr Vendor Advances (1102) / Cr Bank/Cash
 * - `expense`: Dr Expense (5002–5006) [+ Dr Input GST (1103) if tax > 0] / Cr Bank/Cash
 * - `refund`: Dr Accounts Receivable (1101 when `refundAgainstAr`) or Cancellation/Refund Charges (5007) / Cr Bank/Cash
 *
 * @param {object} tx - Persisted FinancialTransaction document.
 * @param {string|import('mongoose').Types.ObjectId} actorUserId - Acting user ID.
 * @param {object} [options={}]
 * @param {boolean} [options.refundAgainstAr=false] - Whether a refund reverses an AR credit rather than booking refund expense.
 * @param {import('mongoose').ClientSession|null} [session=null] - Optional Mongoose session.
 * @returns {Promise<{entry: object, lines: Array<object>}>} Posted journal entry and lines.
 */
async function postTransactionJournal(tx, actorUserId, { refundAgainstAr = false } = {}, session = null) {
  const bankAccId = tx.account_id;
  const total = tx.total_amount;
  const partyId = tx.party_id;

  let voucherType = 'Journal';
  let lines = [];

  if (tx.transaction_type === 'receipt') {
    voucherType = 'Receipt';
    lines = [
      { account_id: bankAccId, debit_amount: total, credit_amount: 0, description: tx.description || tx.transaction_number },
      { account_code: '1101', debit_amount: 0, credit_amount: total, description: `Receipt ${tx.transaction_number}`, party_id: partyId },
    ];
  } else if (tx.transaction_type === 'advance_received') {
    voucherType = 'Advance';
    lines = [
      { account_id: bankAccId, debit_amount: total, credit_amount: 0, description: tx.description || tx.transaction_number },
      { account_code: '2004', debit_amount: 0, credit_amount: total, description: `Customer advance ${tx.transaction_number}`, party_id: partyId },
    ];
  } else if (tx.transaction_type === 'payment') {
    voucherType = 'Payment';
    lines = [
      { account_code: '2001', debit_amount: total, credit_amount: 0, description: `Payment ${tx.transaction_number}`, party_id: partyId },
      { account_id: bankAccId, debit_amount: 0, credit_amount: total, description: tx.description || tx.transaction_number },
    ];
  } else if (tx.transaction_type === 'advance_paid') {
    voucherType = 'Advance';
    lines = [
      { account_code: '1102', debit_amount: total, credit_amount: 0, description: `Vendor advance ${tx.transaction_number}`, party_id: partyId },
      { account_id: bankAccId, debit_amount: 0, credit_amount: total, description: tx.description || tx.transaction_number },
    ];
  } else if (tx.transaction_type === 'expense') {
    voucherType = 'Expense';
    const expCode = resolveExpenseAccountCode(tx.expense_category);
    lines = [
      { account_code: expCode, debit_amount: tx.amount, credit_amount: 0, description: tx.description || tx.expense_category || tx.transaction_number },
      { account_id: bankAccId, debit_amount: 0, credit_amount: total, description: `Expense payment ${tx.transaction_number}` },
    ];
    if (tx.tax_amount > 0) {
      lines.push({
        account_code: '1103',
        debit_amount: tx.tax_amount,
        credit_amount: 0,
        description: `Input GST on expense ${tx.transaction_number}`,
      });
    }
  } else if (tx.transaction_type === 'refund') {
    voucherType = 'Refund';
    const debitAccountCode = refundAgainstAr ? '1101' : '5007';
    lines = [
      { account_code: debitAccountCode, debit_amount: total, credit_amount: 0, description: `Refund ${tx.transaction_number}`, party_id: partyId },
      { account_id: bankAccId, debit_amount: 0, credit_amount: total, description: tx.description || tx.transaction_number },
    ];
  }

  return createAndPostSystemJournal({
    tenantId: tx.tenant_id,
    branchId: tx.branch_id,
    entryDate: tx.transaction_date,
    voucherType,
    narration: `${tx.transaction_type} ${tx.transaction_number}`,
    sourceType: 'FinancialTransaction',
    sourceId: tx._id,
    actorUserId,
    lines,
    session,
  });
}

/**
 * Creates a `FinancialTransaction`, applies any inline invoice/bill allocations,
 * posts its balanced double-entry journal, and records an audit log inside an
 * existing Mongoose session. Exposed separately so upstream flows (such as payment
 * gateway webhooks/verification) can compose it atomically with other writes.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} [params.branchScope=null] - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Transaction attributes and optional `allocations[]`.
 * @param {import('mongoose').ClientSession|null} [params.session=null] - Active Mongoose transaction session.
 * @returns {Promise<{transactionDoc: object, transaction: object}>} Mongoose doc and serialized payload with allocations and journal.
 */
export async function createFinancialTransactionInSession({
  tenantId,
  branchScope = null,
  actorUserId,
  payload = {},
  session = null,
}) {
  const {
    transaction_type,
    party_id = null,
    booking_id = null,
    branch_id = null,
    payment_mode = 'Bank Transfer',
    account_id = null,
    amount,
    tax_amount = 0,
    allocations = [],
    refund_against_ar = false,
  } = payload;

  const validTypes = ['receipt', 'payment', 'expense', 'refund', 'advance_received', 'advance_paid'];
  if (!validTypes.includes(transaction_type)) {
    throw new AppError(`transaction_type must be one of: ${validTypes.join(', ')}`, 400, 'VALIDATION_ERROR');
  }

  const baseAmt = assertPositiveAmount(amount, 'amount');
  const taxAmt = assertNonNegativeAmount(tax_amount, 'tax_amount');
  const totalAmt = round2(baseAmt + taxAmt);

  if (transaction_type !== 'expense' && !party_id) {
    throw new AppError(`party_id is required for ${transaction_type}`, 400, 'VALIDATION_ERROR');
  }

  let party = null;
  if (party_id) {
    party = await validatePartyRef(tenantId, party_id, null, session);
  }

  const branch = await validateBranchRef(tenantId, branch_id, branchScope, session);

  let booking = null;
  if (booking_id) {
    if (!isValidObjectId(booking_id)) {
      throw new AppError('Invalid booking_id format', 400, 'INVALID_OBJECT_ID');
    }
    const bq = Booking.findOne({ _id: toObjectId(booking_id), tenant_id: toObjectId(tenantId) });
    if (session) bq.session(session);
    booking = await bq;
    if (!booking) throw new AppError('Booking not found in this tenant', 404, 'BOOKING_NOT_FOUND');
  }

  let cashBankAccount = null;
  if (account_id) {
    if (!isValidObjectId(account_id)) {
      throw new AppError('Invalid account_id format', 400, 'INVALID_OBJECT_ID');
    }
    const aq = Account.findOne({
      _id: toObjectId(account_id),
      tenant_id: toObjectId(tenantId),
      status: 'active',
    });
    if (session) aq.session(session);
    cashBankAccount = await aq;
    if (!cashBankAccount) {
      throw new AppError('Cash/Bank account not found in this tenant', 400, 'INVALID_ACCOUNT_REFERENCE');
    }
  } else {
    const defaultCode = payment_mode === 'Cash' ? '1001' : '1002';
    cashBankAccount = await resolveSystemAccount(tenantId, defaultCode, session);
  }

  const settings = await getOrCreateTenantSettings(tenantId);
  const { key, fallback } = resolvePrefixKey(transaction_type);
  const prefix = settings.number_prefixes?.[key] || fallback;
  const txNumber = await generateDocumentNumber(tenantId, key, prefix, session);

  const isAllocatable = ['receipt', 'payment', 'advance_received', 'advance_paid'].includes(
    transaction_type
  );
  const createOpts = session ? { session } : undefined;

  const [tx] = await FinancialTransaction.create(
    [
      {
        tenant_id: toObjectId(tenantId),
        branch_id: branch ? branch._id : booking?.branch_id || null,
        transaction_number: txNumber,
        transaction_type,
        party_id: party ? party._id : null,
        booking_id: booking ? booking._id : null,
        transaction_date: payload.transaction_date || new Date(),
        payment_mode,
        account_id: cashBankAccount._id,
        expense_category: payload.expense_category || '',
        amount: baseAmt,
        tax_amount: taxAmt,
        total_amount: totalAmt,
        allocated_amount: 0,
        unallocated_amount: isAllocatable ? totalAmt : 0,
        reference_number: payload.reference_number || '',
        description: payload.description || '',
        status: 'posted',
        created_by: toObjectId(actorUserId),
        approved_by: toObjectId(actorUserId),
      },
    ],
    createOpts
  );

  const createdAllocations = [];
  if (Array.isArray(allocations) && allocations.length > 0) {
    for (const alloc of allocations) {
      const targetType =
        alloc.target_type || (alloc.target_invoice_id ? 'SalesInvoice' : 'PurchaseBill');
      const targetId = alloc.target_invoice_id || alloc.target_bill_id;
      const createdAlloc = await applyAllocationInSession({
        tenantId,
        transaction: tx,
        targetType,
        targetId,
        allocatedAmount: alloc.allocated_amount,
        actorUserId,
        session,
      });
      createdAllocations.push(createdAlloc.toJSON());
    }
  }

  const journal = await postTransactionJournal(tx, actorUserId, { refundAgainstAr: refund_against_ar }, session);

  await recordAuditLog({
    tenantId,
    branchId: tx.branch_id,
    userId: actorUserId,
    module: 'financial_management',
    action: `create_${transaction_type}`,
    entityType: 'FinancialTransaction',
    entityId: tx._id,
    summary: `Posted ${transaction_type} ${tx.transaction_number} for ${tx.total_amount}`,
    session,
  });

  return {
    transactionDoc: tx,
    transaction: {
      ...tx.toJSON(),
      allocations: createdAllocations,
      journal: journal.entry,
    },
  };
}

/**
 * Creates and posts a `FinancialTransaction` (with optional allocations and journal)
 * inside a self-managed atomic database transaction.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Transaction payload.
 * @returns {Promise<object>} Serialized transaction with `allocations` and `journal`.
 */
export async function createFinancialTransaction({
  tenantId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  return withTransaction(async (session) => {
    const result = await createFinancialTransactionInSession({
      tenantId,
      branchScope,
      actorUserId,
      payload,
      session,
    });
    return result.transaction;
  });
}

/**
 * Lists paginated financial transactions for a tenant, supporting branch scope,
 * `transaction_type`, `party_id`, `status`, and transaction date range filters.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {object} [params.queryParams={}] - Pagination and filter parameters.
 * @returns {Promise<{items: Array<object>, pagination: object}>} Paginated FinancialTransaction list.
 */
export async function listFinancialTransactions({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  if (queryParams.transaction_type) filter.transaction_type = queryParams.transaction_type;
  if (queryParams.party_id && isValidObjectId(queryParams.party_id)) {
    filter.party_id = toObjectId(queryParams.party_id);
  }
  if (queryParams.status) filter.status = queryParams.status;

  const dateRange = buildDateRangeFilter(queryParams);
  if (dateRange) filter.transaction_date = dateRange;

  const { page, limit, skip, sort } = parsePagination(queryParams, { transaction_date: -1, createdAt: -1 });
  const [items, total] = await Promise.all([
    FinancialTransaction.find(filter)
      .populate({ path: 'party_id', select: 'party_name party_type' })
      .populate({ path: 'account_id', select: 'account_code account_name' })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    FinancialTransaction.countDocuments(filter),
  ]);

  return {
    items: items.map((t) => t.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Aggregates posted financial transactions grouped by `transaction_type`, returning
 * transaction counts and rounded total, allocated, and unallocated amounts.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {object} [params.queryParams={}] - Optional date range filter parameters.
 * @returns {Promise<Record<string, {count: number, total_amount: number, allocated_amount: number, unallocated_amount: number}>>} Totals keyed by transaction type.
 */
export async function getFinancialSummary({ tenantId, branchScope, queryParams = {} }) {
  const match = { tenant_id: toObjectId(tenantId), status: 'posted' };
  if (branchScope) match.branch_id = toObjectId(branchScope);

  const dateRange = buildDateRangeFilter(queryParams);
  if (dateRange) match.transaction_date = dateRange;

  const breakdown = await FinancialTransaction.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$transaction_type',
        count: { $sum: 1 },
        total_amount: { $sum: '$total_amount' },
        allocated_amount: { $sum: '$allocated_amount' },
        unallocated_amount: { $sum: '$unallocated_amount' },
      },
    },
  ]);

  const byType = {};
  for (const row of breakdown) {
    byType[row._id] = {
      count: row.count,
      total_amount: round2(row.total_amount),
      allocated_amount: round2(row.allocated_amount),
      unallocated_amount: round2(row.unallocated_amount),
    };
  }
  return byType;
}
