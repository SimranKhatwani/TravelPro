/**
 * @fileoverview Double-entry General Ledger Journal Entry service.
 *
 * Enforces strict accounting invariants:
 * - Every entry requires at least 2 valid non-zero lines, with each line strictly Debit or Credit.
 * - Posted entries must balance (total Debit == total Credit within 0.01) and are immutable;
 *   corrections require posting an offsetting Reversal entry.
 * - Automated system journals enforce idempotency per `(tenant_id, source_type, source_id)`
 *   to prevent duplicate ledger postings from retries or double submissions.
 */
import { AppError } from '../utils/AppError.js';
import { buildDateRangeFilter } from '../utils/financialYear.js';
import { approxEqual, round2 } from '../utils/numbers.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { generateDocumentNumber } from '../utils/sequence.js';
import { validateBranchRef } from '../utils/tenantRefs.js';
import { withTransaction } from '../utils/withTransaction.js';
import { Account } from '../models/account.model.js';
import { resolveSystemAccount } from './account.service.js';
import { recordAuditLog } from './auditLog.service.js';
import { Party } from '../models/party.model.js';
import { getOrCreateTenantSettings } from './setting.service.js';
import { JournalEntry } from '../models/journalEntry.model.js';
import { JournalLine } from '../models/journalLine.model.js';

/**
 * Validates, resolves, and normalizes raw journal lines for a tenant.
 * Ensures non-negative amounts, disallows lines with both debit and credit, resolves
 * active accounts by `account_id` or system `account_code` (lazily seeding system accounts),
 * validates optional party sub-ledger links, and totals debits and credits.
 *
 * @param {string|import('mongoose').Types.ObjectId} tenantId - Tenant identifier.
 * @param {Array<object>} [rawLines=[]] - Candidate journal lines.
 * @param {import('mongoose').ClientSession|null} [session=null] - Optional Mongoose session.
 * @returns {Promise<{lines: Array<object>, totalDebit: number, totalCredit: number}>} Normalized lines and totals.
 */
async function validateAndNormalizeLines(tenantId, rawLines = [], session = null) {
  if (!Array.isArray(rawLines) || rawLines.length < 2) {
    throw new AppError(
      'A journal entry requires at least 2 valid lines',
      400,
      'INVALID_JOURNAL_LINES'
    );
  }

  const normalized = [];
  let totalDebit = 0;
  let totalCredit = 0;

  for (const line of rawLines) {
    const debit = round2(line.debit_amount ?? line.debit ?? 0);
    const credit = round2(line.credit_amount ?? line.credit ?? 0);

    if (debit < 0 || credit < 0) {
      throw new AppError('Debit and credit amounts cannot be negative', 400, 'INVALID_AMOUNT');
    }
    if (debit > 0 && credit > 0) {
      throw new AppError(
        'A single journal line cannot have both debit and credit amounts',
        400,
        'INVALID_JOURNAL_LINES'
      );
    }
    if (debit === 0 && credit === 0) continue;

    let account = null;
    if (line.account_id) {
      if (!isValidObjectId(line.account_id)) {
        throw new AppError('Invalid account_id in journal line', 400, 'INVALID_OBJECT_ID');
      }
      const q = Account.findOne({
        _id: toObjectId(line.account_id),
        tenant_id: toObjectId(tenantId),
        status: 'active',
      });
      if (session) q.session(session);
      account = await q;
    } else if (line.account_code) {
      account = await resolveSystemAccount(tenantId, String(line.account_code), session);
    }

    if (!account) {
      throw new AppError(
        'Journal line account not found or inactive in this tenant',
        400,
        'INVALID_ACCOUNT_REFERENCE'
      );
    }

    let partyId = null;
    if (line.party_id) {
      const pq = Party.findOne({
        _id: toObjectId(line.party_id),
        tenant_id: toObjectId(tenantId),
      });
      if (session) pq.session(session);
      const party = await pq;
      if (!party) {
        throw new AppError('Journal line party_id not found in this tenant', 400, 'INVALID_PARTY_REFERENCE');
      }
      partyId = party._id;
    }

    totalDebit = round2(totalDebit + debit);
    totalCredit = round2(totalCredit + credit);

    normalized.push({
      account_id: account._id,
      debit_amount: debit,
      credit_amount: credit,
      description: line.description || '',
      party_id: partyId,
    });
  }

  if (normalized.length < 2) {
    throw new AppError(
      'At least 2 non-zero journal lines are required',
      400,
      'INVALID_JOURNAL_LINES'
    );
  }

  return { lines: normalized, totalDebit, totalCredit };
}

/**
 * Creates and immediately posts a balanced system journal entry from an upstream business
 * document (invoice, bill, payment, adjustment note, commission, or reversal).
 * Enforces idempotency via `(source_type, source_id)` for non-manual sources so duplicate
 * ledger entries cannot be created.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} [params.branchId=null] - Branch identifier.
 * @param {Date|string} [params.entryDate=new Date()] - Accounting posting date.
 * @param {string} [params.voucherType='Journal'] - Voucher classification.
 * @param {string} [params.narration=''] - Journal narration/description.
 * @param {string} params.sourceType - Originating entity type (e.g., 'SalesInvoice', 'FinancialTransaction').
 * @param {string|import('mongoose').Types.ObjectId|null} params.sourceId - Originating document ID.
 * @param {string|import('mongoose').Types.ObjectId|null} [params.actorUserId=null] - Acting user ID.
 * @param {Array<object>} [params.lines=[]] - Unnormalized Dr/Cr lines.
 * @param {import('mongoose').ClientSession|null} [params.session=null] - Active Mongoose session.
 * @returns {Promise<{entry: object, lines: Array<object>}>} Created JournalEntry and JournalLine records.
 */
export async function createAndPostSystemJournal({
  tenantId,
  branchId = null,
  entryDate = new Date(),
  voucherType = 'Journal',
  narration = '',
  sourceType,
  sourceId,
  actorUserId = null,
  lines = [],
  session = null,
}) {
  if (sourceId && sourceType !== 'Manual') {
    const existingQuery = JournalEntry.findOne({
      tenant_id: toObjectId(tenantId),
      source_type: sourceType,
      source_id: toObjectId(sourceId),
    });
    if (session) existingQuery.session(session);
    const existing = await existingQuery;
    if (existing) {
      throw new AppError(
        `Journal already exists for ${sourceType} (${sourceId})`,
        409,
        'DUPLICATE_JOURNAL'
      );
    }
  }

  const { lines: normalizedLines, totalDebit, totalCredit } = await validateAndNormalizeLines(
    tenantId,
    lines,
    session
  );

  if (!approxEqual(totalDebit, totalCredit, 0.01)) {
    throw new AppError(
      `Unbalanced system journal: debit (${totalDebit}) != credit (${totalCredit})`,
      400,
      'UNBALANCED_JOURNAL'
    );
  }

  const settings = await getOrCreateTenantSettings(tenantId);
  const prefix = settings.number_prefixes?.journal || 'JV-';
  const entryNumber = await generateDocumentNumber(tenantId, 'journal', prefix, session);

  const createOpts = session ? { session } : undefined;
  const [entry] = await JournalEntry.create(
    [
      {
        tenant_id: toObjectId(tenantId),
        branch_id: branchId ? toObjectId(branchId) : null,
        entry_number: entryNumber,
        entry_date: entryDate,
        voucher_type: voucherType,
        narration,
        source_type: sourceType,
        source_id: sourceId ? toObjectId(sourceId) : null,
        total_debit: totalDebit,
        total_credit: totalCredit,
        status: 'posted',
        created_by: actorUserId ? toObjectId(actorUserId) : null,
        posted_by: actorUserId ? toObjectId(actorUserId) : null,
        posted_at: new Date(),
      },
    ],
    createOpts
  );

  const createdLines = await JournalLine.insertMany(
    normalizedLines.map((l) => ({ ...l, tenant_id: entry.tenant_id, journal_entry_id: entry._id })),
    createOpts
  );

  return {
    entry: entry.toJSON(),
    lines: createdLines.map((l) => l.toJSON()),
  };
}

/**
 * Creates a manual journal entry (either saved as `'draft'` or immediately `'posted'`
 * when balanced and `post_immediately` is true) inside an atomic transaction, recording
 * an audit log.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Journal header and `lines[]`.
 * @returns {Promise<object>} Created JournalEntry with nested `lines`.
 */
export async function createManualJournalEntry({
  tenantId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  const { branch_id = null, entry_date = new Date(), narration = '', lines = [], post_immediately = false } =
    payload;

  return withTransaction(async (session) => {
    const branch = await validateBranchRef(tenantId, branch_id, branchScope, session);
    const { lines: normalizedLines, totalDebit, totalCredit } = await validateAndNormalizeLines(
      tenantId,
      lines,
      session
    );

    if (post_immediately && !approxEqual(totalDebit, totalCredit, 0.01)) {
      throw new AppError(
        `Cannot post unbalanced journal: debit (${totalDebit}) must equal credit (${totalCredit})`,
        400,
        'UNBALANCED_JOURNAL'
      );
    }

    const settings = await getOrCreateTenantSettings(tenantId);
    const prefix = settings.number_prefixes?.journal || 'JV-';
    const entryNumber = await generateDocumentNumber(tenantId, 'journal', prefix, session);
    const createOpts = session ? { session } : undefined;

    const status = post_immediately ? 'posted' : 'draft';
    const [entry] = await JournalEntry.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          branch_id: branch ? branch._id : null,
          entry_number: entryNumber,
          entry_date,
          voucher_type: payload.voucher_type || 'Journal',
          narration,
          source_type: 'Manual',
          source_id: null,
          total_debit: totalDebit,
          total_credit: totalCredit,
          status,
          created_by: toObjectId(actorUserId),
          posted_by: post_immediately ? toObjectId(actorUserId) : null,
          posted_at: post_immediately ? new Date() : null,
        },
      ],
      createOpts
    );

    const createdLines = await JournalLine.insertMany(
      normalizedLines.map((l) => ({ ...l, tenant_id: entry.tenant_id, journal_entry_id: entry._id })),
      createOpts
    );

    await recordAuditLog({
      tenantId,
      branchId: branch?._id || null,
      userId: actorUserId,
      module: 'accounting_taxation',
      action: post_immediately ? 'create_and_post_journal' : 'create_draft_journal',
      entityType: 'JournalEntry',
      entityId: entry._id,
      summary: `Created ${status} journal ${entry.entry_number}`,
      session,
    });

    return {
      ...entry.toJSON(),
      lines: createdLines.map((l) => l.toJSON()),
    };
  });
}

/**
 * Updates a `'draft'` manual journal entry inside an atomic transaction, replacing its
 * lines if provided. Posted or reversed entries are strictly immutable and rejected.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.entryId - JournalEntry identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Updated `lines`, `narration`, or `entry_date`.
 * @returns {Promise<object>} Updated JournalEntry with populated `lines`.
 */
export async function updateDraftJournalEntry({
  tenantId,
  entryId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  return withTransaction(async (session) => {
    const q = JournalEntry.findOne({ _id: toObjectId(entryId), tenant_id: toObjectId(tenantId) });
    if (session) q.session(session);
    const entry = await q;

    if (!entry) throw new AppError('Journal entry not found', 404, 'JOURNAL_NOT_FOUND');
    if (branchScope && !sameObjectId(entry.branch_id, branchScope)) {
      throw new AppError('Forbidden: journal belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (entry.status !== 'draft') {
      throw new AppError(
        'Posted or reversed journal entries cannot be edited; create a reversal entry instead',
        403,
        'POSTED_JOURNAL_IMMUTABLE'
      );
    }

    const opts = session ? { session } : undefined;
    if (payload.lines) {
      const { lines: normalizedLines, totalDebit, totalCredit } = await validateAndNormalizeLines(
        tenantId,
        payload.lines,
        session
      );
      await JournalLine.deleteMany({ journal_entry_id: entry._id }, opts);
      await JournalLine.insertMany(
        normalizedLines.map((l) => ({ ...l, tenant_id: entry.tenant_id, journal_entry_id: entry._id })),
        opts
      );
      entry.total_debit = totalDebit;
      entry.total_credit = totalCredit;
    }

    if (payload.narration !== undefined) entry.narration = payload.narration;
    if (payload.entry_date !== undefined) entry.entry_date = payload.entry_date;
    await entry.save(opts);

    await recordAuditLog({
      tenantId,
      branchId: entry.branch_id,
      userId: actorUserId,
      module: 'accounting_taxation',
      action: 'update_draft_journal',
      entityType: 'JournalEntry',
      entityId: entry._id,
      summary: `Updated draft journal ${entry.entry_number}`,
      session,
    });

    const lines = await JournalLine.find({ journal_entry_id: entry._id }).populate(
      'account_id',
      'account_code account_name account_type'
    );
    return { ...entry.toJSON(), lines: lines.map((l) => l.toJSON()) };
  });
}

/**
 * Validates that a draft journal entry's lines balance (debit == credit) and transitions
 * it to `'posted'` with posting timestamp, actor, and audit log.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.entryId - JournalEntry identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @returns {Promise<object>} Posted JournalEntry with `lines`.
 */
export async function postJournalEntry({ tenantId, entryId, branchScope, actorUserId }) {
  const entry = await JournalEntry.findOne({
    _id: toObjectId(entryId),
    tenant_id: toObjectId(tenantId),
  });
  if (!entry) throw new AppError('Journal entry not found', 404, 'JOURNAL_NOT_FOUND');
  if (branchScope && !sameObjectId(entry.branch_id, branchScope)) {
    throw new AppError('Forbidden: journal belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  if (entry.status !== 'draft') {
    throw new AppError('Journal entry is already posted or reversed', 400, 'INVALID_STATUS');
  }

  const lines = await JournalLine.find({ journal_entry_id: entry._id });
  const totalDebit = round2(lines.reduce((s, l) => s + l.debit_amount, 0));
  const totalCredit = round2(lines.reduce((s, l) => s + l.credit_amount, 0));

  if (!approxEqual(totalDebit, totalCredit, 0.01)) {
    throw new AppError(
      `Cannot post unbalanced journal: debit (${totalDebit}) must equal credit (${totalCredit})`,
      400,
      'UNBALANCED_JOURNAL'
    );
  }

  entry.total_debit = totalDebit;
  entry.total_credit = totalCredit;
  entry.status = 'posted';
  entry.posted_by = toObjectId(actorUserId);
  entry.posted_at = new Date();
  await entry.save();

  await recordAuditLog({
    tenantId,
    branchId: entry.branch_id,
    userId: actorUserId,
    module: 'accounting_taxation',
    action: 'post_journal',
    entityType: 'JournalEntry',
    entityId: entry._id,
    summary: `Posted journal ${entry.entry_number}`,
  });

  return { ...entry.toJSON(), lines: lines.map((l) => l.toJSON()) };
}

/**
 * Reverses a posted journal entry within an existing Mongoose session by generating an
 * offsetting Reversal journal with swapped debit/credit amounts, marking the original
 * entry `'reversed'`, and linking `reversed_entry_id`.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.entryId - Posted JournalEntry ID to reverse.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {string} [params.reason=''] - Reason appended to reversal narration.
 * @param {import('mongoose').ClientSession|null} [params.session=null] - Active Mongoose session.
 * @returns {Promise<{reversed_entry_id: object, reversal_entry: object, lines: Array<object>}>} Reversal summary.
 */
export async function reverseJournalEntryInSession({
  tenantId,
  entryId,
  branchScope,
  actorUserId,
  reason = '',
  session = null,
}) {
  const q = JournalEntry.findOne({ _id: toObjectId(entryId), tenant_id: toObjectId(tenantId) });
  if (session) q.session(session);
  const original = await q;

  if (!original) throw new AppError('Journal entry not found', 404, 'JOURNAL_NOT_FOUND');
  if (branchScope && !sameObjectId(original.branch_id, branchScope)) {
    throw new AppError('Forbidden: journal belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  if (original.status !== 'posted') {
    throw new AppError('Only posted journal entries can be reversed', 400, 'INVALID_STATUS');
  }

  const linesQuery = JournalLine.find({ journal_entry_id: original._id });
  if (session) linesQuery.session(session);
  const origLines = await linesQuery;

  const reversalLines = origLines.map((l) => ({
    account_id: l.account_id,
    debit_amount: l.credit_amount,
    credit_amount: l.debit_amount,
    description: `Reversal: ${l.description || original.entry_number}`,
    party_id: l.party_id,
  }));

  const { entry: reversalEntry, lines: createdReversalLines } =
    await createAndPostSystemJournal({
      tenantId,
      branchId: original.branch_id,
      entryDate: new Date(),
      voucherType: 'Reversal',
      narration: `Reversal of ${original.entry_number}${reason ? `: ${reason}` : ''}`,
      sourceType: 'Reversal',
      sourceId: original._id,
      actorUserId,
      lines: reversalLines,
      session,
    });

  const opts = session ? { session } : undefined;
  original.status = 'reversed';
  await original.save(opts);

  await JournalEntry.updateOne(
    { _id: reversalEntry.journal_entry_id },
    { $set: { reversed_entry_id: original._id } },
    opts
  );

  await recordAuditLog({
    tenantId,
    branchId: original.branch_id,
    userId: actorUserId,
    module: 'accounting_taxation',
    action: 'reverse_journal',
    entityType: 'JournalEntry',
    entityId: original._id,
    summary: `Reversed journal ${original.entry_number} via ${reversalEntry.entry_number}`,
    session,
  });

  return {
    reversed_entry_id: original._id,
    reversal_entry: reversalEntry,
    lines: createdReversalLines,
  };
}

/**
 * Reverses a posted journal entry inside a self-managed atomic transaction.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.entryId - JournalEntry ID to reverse.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {string} [params.reason=''] - Reason for reversal.
 * @returns {Promise<{reversed_entry_id: object, reversal_entry: object, lines: Array<object>}>} Reversal summary.
 */
export async function reverseJournalEntry({
  tenantId,
  entryId,
  branchScope,
  actorUserId,
  reason = '',
}) {
  return withTransaction((session) =>
    reverseJournalEntryInSession({
      tenantId,
      entryId,
      branchScope,
      actorUserId,
      reason,
      session,
    })
  );
}

/**
 * Lists paginated journal entries for a tenant, honoring `branchScope` and optional
 * `status`, `voucher_type`, and `entry_date` range filters.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {object} [params.queryParams={}] - Pagination and filter criteria.
 * @returns {Promise<{items: Array<object>, pagination: object}>} Paginated JournalEntry records.
 */
export async function listJournalEntries({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  if (queryParams.status) filter.status = queryParams.status;
  if (queryParams.voucher_type) filter.voucher_type = queryParams.voucher_type;

  const dateRange = buildDateRangeFilter(queryParams);
  if (dateRange) filter.entry_date = dateRange;

  const { page, limit, skip, sort } = parsePagination(queryParams, { entry_date: -1, createdAt: -1 });
  const [items, total] = await Promise.all([
    JournalEntry.find(filter).sort(sort).skip(skip).limit(limit),
    JournalEntry.countDocuments(filter),
  ]);

  return {
    items: items.map((e) => e.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Retrieves a single journal entry and its lines (with account and party details populated),
 * enforcing branch scope when present.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.entryId - JournalEntry identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @returns {Promise<object>} JournalEntry object with populated `lines`.
 */
export async function getJournalEntryById({ tenantId, entryId, branchScope }) {
  const entry = await JournalEntry.findOne({
    _id: toObjectId(entryId),
    tenant_id: toObjectId(tenantId),
  });
  if (!entry) throw new AppError('Journal entry not found', 404, 'JOURNAL_NOT_FOUND');
  if (branchScope && !sameObjectId(entry.branch_id, branchScope)) {
    throw new AppError('Forbidden: journal belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const lines = await JournalLine.find({ journal_entry_id: entry._id })
    .populate({ path: 'account_id', select: 'account_code account_name account_type' })
    .populate({ path: 'party_id', select: 'party_name party_type' });

  return {
    ...entry.toJSON(),
    lines: lines.map((l) => l.toJSON()),
  };
}
