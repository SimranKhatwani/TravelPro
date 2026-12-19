/**
 * @fileoverview Bank Reconciliation service for importing bank/cash statement entries,
 * matching them against posted `FinancialTransaction` ledger records, tracking discrepancies,
 * and finalizing reconciliation periods.
 */
import { AppError } from '../utils/AppError.js';
import { round2 } from '../utils/numbers.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import { validateBranchRef } from '../utils/tenantRefs.js';
import { withTransaction } from '../utils/withTransaction.js';
import { Account } from '../models/account.model.js';
import { recordAuditLog } from './auditLog.service.js';
import { FinancialTransaction } from '../models/financialTransaction.model.js';
import { BankReconciliation } from '../models/bankReconciliation.model.js';
import { ReconciliationItem } from '../models/reconciliationItem.model.js';

/**
 * Recomputes `matched_total` and `unmatched_total` on a BankReconciliation header
 * from its child `ReconciliationItem` documents. Discrepancy items remain in `unmatched_total`
 * until resolved so the reconciliation header highlights remaining variances.
 *
 * @param {object} reconciliation - Mongoose BankReconciliation document.
 * @param {import('mongoose').ClientSession|null} [session=null] - Optional Mongoose session.
 * @returns {Promise<Array<object>>} All child ReconciliationItem documents.
 */
async function recomputeTotals(reconciliation, session = null) {
  const q = ReconciliationItem.find({ reconciliation_id: reconciliation._id });
  if (session) q.session(session);
  const items = await q;

  const matchedTotal = round2(
    items.filter((i) => i.match_status === 'matched').reduce((s, i) => s + i.amount, 0)
  );
  const unmatchedTotal = round2(
    items.filter((i) => i.match_status !== 'matched').reduce((s, i) => s + i.amount, 0)
  );
  reconciliation.matched_total = matchedTotal;
  reconciliation.unmatched_total = unmatchedTotal;
  await reconciliation.save(session ? { session } : undefined);
  return items;
}

/**
 * Creates a new bank reconciliation session for an active Asset account along with its
 * initial statement line items inside an atomic transaction, computing initial totals
 * and writing an audit log.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Statement metadata (`account_id`, dates, balances, `items`).
 * @returns {Promise<object>} Serialized BankReconciliation with created `items`.
 */
export async function createBankReconciliation({
  tenantId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  const {
    account_id,
    branch_id = null,
    statement_start_date,
    statement_end_date,
    opening_balance,
    closing_balance,
    items = [],
  } = payload;

  if (!isValidObjectId(account_id) || !statement_start_date || !statement_end_date) {
    throw new AppError(
      'account_id, statement_start_date, and statement_end_date are required',
      400,
      'VALIDATION_ERROR'
    );
  }

  return withTransaction(async (session) => {
    const aq = Account.findOne({
      _id: toObjectId(account_id),
      tenant_id: toObjectId(tenantId),
      account_type: 'Asset',
      status: 'active',
    });
    if (session) aq.session(session);
    const account = await aq;
    if (!account) {
      throw new AppError('Active Asset bank/cash account not found in this tenant', 404, 'ACCOUNT_NOT_FOUND');
    }

    const branch = await validateBranchRef(tenantId, branch_id, branchScope, session);
    const createOpts = session ? { session } : undefined;

    const [recon] = await BankReconciliation.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          branch_id: branch ? branch._id : null,
          account_id: account._id,
          statement_start_date: new Date(statement_start_date),
          statement_end_date: new Date(statement_end_date),
          opening_balance: Number(opening_balance ?? 0),
          closing_balance: Number(closing_balance ?? 0),
          status: 'in_progress',
          created_by: toObjectId(actorUserId),
        },
      ],
      createOpts
    );

    let createdItems = [];
    if (Array.isArray(items) && items.length > 0) {
      createdItems = await ReconciliationItem.insertMany(
        items.map((item) => ({
          tenant_id: toObjectId(tenantId),
          reconciliation_id: recon._id,
          statement_date: item.statement_date || new Date(),
          description: item.description || 'Bank statement entry',
          reference_number: item.reference_number || '',
          entry_type: item.entry_type || 'deposit',
          amount: round2(item.amount),
          match_status: 'unmatched',
        })),
        createOpts
      );
    }

    await recomputeTotals(recon, session);

    await recordAuditLog({
      tenantId,
      branchId: recon.branch_id,
      userId: actorUserId,
      module: 'accounting_taxation',
      action: 'create_bank_reconciliation',
      entityType: 'BankReconciliation',
      entityId: recon._id,
      summary: `Created bank reconciliation for ${account.account_name}`,
      session,
    });

    return {
      ...recon.toJSON(),
      items: createdItems.map((i) => i.toJSON()),
    };
  });
}

/**
 * Links a statement line item to a posted `FinancialTransaction` on the exact same
 * bank/cash account. Marks the item `matched` when amounts agree within a 0.05 tolerance
 * (accommodating minor rounding), or `discrepancy` otherwise, then recalculates totals.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.reconciliationId - Reconciliation ID.
 * @param {string|import('mongoose').Types.ObjectId} params.itemId - Statement item ID.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {string|import('mongoose').Types.ObjectId} params.transactionId - Posted FinancialTransaction ID.
 * @returns {Promise<{reconciliation: object, item: object}>} Updated reconciliation and matched item.
 */
export async function matchReconciliationItem({
  tenantId,
  reconciliationId,
  itemId,
  actorUserId,
  transactionId,
}) {
  if (!isValidObjectId(transactionId)) {
    throw new AppError('Valid matched_transaction_id is required', 400, 'VALIDATION_ERROR');
  }

  return withTransaction(async (session) => {
    const rq = BankReconciliation.findOne({
      _id: toObjectId(reconciliationId),
      tenant_id: toObjectId(tenantId),
    });
    if (session) rq.session(session);
    const recon = await rq;
    if (!recon) throw new AppError('Bank reconciliation not found', 404, 'RECONCILIATION_NOT_FOUND');

    const iq = ReconciliationItem.findOne({
      _id: toObjectId(itemId),
      reconciliation_id: recon._id,
    });
    if (session) iq.session(session);
    const item = await iq;
    if (!item) throw new AppError('Reconciliation item not found', 404, 'ITEM_NOT_FOUND');

    const tq = FinancialTransaction.findOne({
      _id: toObjectId(transactionId),
      tenant_id: toObjectId(tenantId),
      status: 'posted',
    });
    if (session) tq.session(session);
    const tx = await tq;

    if (!tx) {
      throw new AppError(
        'Financial transaction not found in this tenant',
        404,
        'TRANSACTION_NOT_FOUND'
      );
    }
    if (!sameObjectId(tx.account_id, recon.account_id)) {
      throw new AppError(
        'Transaction belongs to a different bank/cash account than this reconciliation',
        400,
        'ACCOUNT_MISMATCH'
      );
    }

    item.matched_transaction_id = tx._id;
    item.match_status = Math.abs(tx.total_amount - item.amount) <= 0.05 ? 'matched' : 'discrepancy';
    await item.save(session ? { session } : undefined);

    await recomputeTotals(recon, session);

    await recordAuditLog({
      tenantId,
      branchId: recon.branch_id,
      userId: actorUserId,
      module: 'accounting_taxation',
      action: 'match_reconciliation_item',
      entityType: 'ReconciliationItem',
      entityId: item._id,
      summary: `Matched statement item to ${tx.transaction_number} (${item.match_status})`,
      session,
    });

    return { reconciliation: recon.toJSON(), item: item.toJSON() };
  });
}

/**
 * Finalizes a bank reconciliation after recomputing matched/unmatched totals,
 * setting `status` to `'completed'` with a completion timestamp and audit entry.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.reconciliationId - Reconciliation ID.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @returns {Promise<object>} Completed BankReconciliation object.
 */
export async function completeBankReconciliation({ tenantId, reconciliationId, actorUserId }) {
  const recon = await BankReconciliation.findOne({
    _id: toObjectId(reconciliationId),
    tenant_id: toObjectId(tenantId),
  });
  if (!recon) throw new AppError('Bank reconciliation not found', 404, 'RECONCILIATION_NOT_FOUND');

  await recomputeTotals(recon);
  recon.status = 'completed';
  recon.completed_at = new Date();
  await recon.save();

  await recordAuditLog({
    tenantId,
    branchId: recon.branch_id,
    userId: actorUserId,
    module: 'accounting_taxation',
    action: 'complete_bank_reconciliation',
    entityType: 'BankReconciliation',
    entityId: recon._id,
    summary: `Completed bank reconciliation`,
  });

  return recon.toJSON();
}

/**
 * Lists all bank reconciliations for a tenant, sorted newest first with account details populated.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @returns {Promise<Array<object>>} Serialized BankReconciliation records.
 */
export async function listBankReconciliations({ tenantId }) {
  const list = await BankReconciliation.find({ tenant_id: toObjectId(tenantId) })
    .populate('account_id', 'account_code account_name')
    .sort({ createdAt: -1 });
  return list.map((r) => r.toJSON());
}

/**
 * Fetches a single bank reconciliation with its account details, statement items, and
 * populated matched `FinancialTransaction` summaries.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.reconciliationId - Reconciliation ID.
 * @returns {Promise<object>} BankReconciliation object with nested `items`.
 */
export async function getBankReconciliationById({ tenantId, reconciliationId }) {
  const recon = await BankReconciliation.findOne({
    _id: toObjectId(reconciliationId),
    tenant_id: toObjectId(tenantId),
  }).populate('account_id', 'account_code account_name');
  if (!recon) throw new AppError('Bank reconciliation not found', 404, 'RECONCILIATION_NOT_FOUND');

  const items = await ReconciliationItem.find({ reconciliation_id: recon._id }).populate(
    'matched_transaction_id',
    'transaction_number transaction_type total_amount transaction_date'
  );
  return { ...recon.toJSON(), items: items.map((i) => i.toJSON()) };
}
