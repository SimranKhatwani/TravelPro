/**
 * @fileoverview Commission Rules, Commission Calculation, Revision, Cancellation, and
 * Payout Settlement service.
 *
 * Double-entry accounting lifecycle:
 * 1. Accrual (on creation): Dr Agent Commission Expense (5004) / Cr Accounts Payable (2001).
 * 2. Revision/Cancellation (before any payout): Reverses prior posted Commission journal(s)
 *    and posts a new balanced accrual when modified.
 * 3. Settlement (on payout): Dr Accounts Payable (2001) / Cr Cash or Bank Account (1001/1002
 *    or specified `payment_account_id`).
 */
import { AppError } from '../utils/AppError.js';
import { assertPositiveAmount, round2 } from '../utils/numbers.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import { generateDocumentNumber } from '../utils/sequence.js';
import { validateEmployeeRef, validatePartyRef } from '../utils/tenantRefs.js';
import { withTransaction } from '../utils/withTransaction.js';
import { Account } from '../models/account.model.js';
import { resolveSystemAccount } from './account.service.js';
import { recordAuditLog } from './auditLog.service.js';
import { Booking } from '../models/booking.model.js';
import { BookingService } from '../models/bookingService.model.js';
import { JournalEntry } from '../models/journalEntry.model.js';
import { createAndPostSystemJournal, reverseJournalEntryInSession } from './journalEntry.service.js';
import { getOrCreateTenantSettings } from './setting.service.js';
import { Commission } from '../models/commission.model.js';
import { CommissionRule } from '../models/commissionRule.model.js';
import { CommissionSettlement } from '../models/commissionSettlement.model.js';

/**
 * Creates a reusable commission rule for a tenant (employee or agent/party beneficiary).
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {object} [params.payload={}] - Rule definition (`rule_name`, `beneficiary_type`, `rate` required).
 * @returns {Promise<object>} Created CommissionRule object.
 */
export async function createCommissionRule({ tenantId, payload = {} }) {
  const { rule_name, beneficiary_type, service_type = 'All', calculation_basis, rate } = payload;
  if (!rule_name || !beneficiary_type || rate === undefined) {
    throw new AppError(
      'rule_name, beneficiary_type, and rate are required',
      400,
      'VALIDATION_ERROR'
    );
  }
  const rule = await CommissionRule.create({
    tenant_id: toObjectId(tenantId),
    rule_name: String(rule_name).trim(),
    beneficiary_type,
    service_type,
    calculation_basis: calculation_basis || 'percentage_of_selling',
    rate: Number(rate),
    status: 'active',
  });
  return rule.toJSON();
}

/**
 * Lists all commission rules for a tenant, sorted newest first.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @returns {Promise<Array<object>>} Serialized CommissionRule records.
 */
export async function listCommissionRules({ tenantId }) {
  const rules = await CommissionRule.find({ tenant_id: toObjectId(tenantId) }).sort({ createdAt: -1 });
  return rules.map((r) => r.toJSON());
}

/**
 * Updates an existing commission rule after verifying per-tenant `rule_name` uniqueness
 * and non-negative rate constraints.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.ruleId - CommissionRule identifier.
 * @param {object} [params.payload={}] - Fields to update.
 * @returns {Promise<object>} Updated CommissionRule object.
 */
export async function updateCommissionRule({ tenantId, ruleId, payload = {} }) {
  const rule = await CommissionRule.findOne({
    _id: toObjectId(ruleId),
    tenant_id: toObjectId(tenantId),
  });
  if (!rule) throw new AppError('Commission rule not found', 404, 'RULE_NOT_FOUND');

  if (payload.rule_name !== undefined) {
    const trimmed = String(payload.rule_name).trim();
    if (!trimmed) throw new AppError('rule_name cannot be empty', 400, 'VALIDATION_ERROR');
    if (trimmed !== rule.rule_name) {
      const dup = await CommissionRule.findOne({
        tenant_id: toObjectId(tenantId),
        rule_name: trimmed,
        _id: { $ne: rule._id },
      });
      if (dup) throw new AppError('Commission rule name already exists in this tenant', 409, 'DUPLICATE_RULE');
    }
    rule.rule_name = trimmed;
  }
  if (payload.beneficiary_type !== undefined) rule.beneficiary_type = payload.beneficiary_type;
  if (payload.service_type !== undefined) rule.service_type = String(payload.service_type).trim();
  if (payload.calculation_basis !== undefined) rule.calculation_basis = payload.calculation_basis;
  if (payload.rate !== undefined) {
    const rateNum = Number(payload.rate);
    if (Number.isNaN(rateNum) || rateNum < 0) {
      throw new AppError('rate must be a non-negative number', 400, 'VALIDATION_ERROR');
    }
    rule.rate = rateNum;
  }
  if (payload.status !== undefined) rule.status = payload.status;

  await rule.save();
  return rule.toJSON();
}

/**
 * Deletes a commission rule only if no Commission records reference it, preserving
 * historical calculation traceability.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.ruleId - CommissionRule identifier.
 * @returns {Promise<{deleted: boolean, commission_rule_id: string}>} Deletion confirmation.
 */
export async function deleteCommissionRule({ tenantId, ruleId }) {
  const tid = toObjectId(tenantId);
  const rid = toObjectId(ruleId);
  const rule = await CommissionRule.findOne({ _id: rid, tenant_id: tid });
  if (!rule) throw new AppError('Commission rule not found', 404, 'RULE_NOT_FOUND');

  const inUse = await Commission.exists({ tenant_id: tid, commission_rule_id: rid });
  if (inUse) {
    throw new AppError(
      'Cannot delete commission rule because existing commissions reference it.',
      409,
      'RULE_IN_USE'
    );
  }

  await CommissionRule.deleteOne({ _id: rid, tenant_id: tid });
  return { deleted: true, commission_rule_id: String(rid) };
}

const VALID_SETTLEMENT_MODES = ['In Salary', 'In Hand', 'Cash', 'Bank Transfer', 'UPI', 'Cheque', 'Card'];

/**
 * Escapes special regular-expression characters in dynamic document numbers used for
 * journal narration fallback matching.
 *
 * @param {string} value - Raw string to escape.
 * @returns {string} RegExp-safe literal string.
 */
function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Computes the commissionable `baseAmount` and `commissionAmount` from a booking and its
 * services using `percentage_of_selling`, `percentage_of_margin`, or flat-amount rules.
 * Margin is floored at 0 so negative-margin bookings never produce negative commissions.
 *
 * @param {object} params
 * @param {object} params.booking - Booking document.
 * @param {Array<object>} [params.services=[]] - Associated BookingService line items.
 * @param {string} [params.basis='percentage_of_selling'] - Calculation basis.
 * @param {number} [params.rate=0] - Percentage rate or flat amount.
 * @returns {{baseAmount: number, commissionAmount: number}} Rounded base and commission amounts.
 */
function computeCommissionAmounts({ booking, services = [], basis = 'percentage_of_selling', rate = 0 }) {
  const totalSelling = round2(
    booking.subtotal || services.reduce((s, x) => s + Number(x.selling_price || 0) * Number(x.quantity || 1), 0)
  );
  const totalCost = round2(services.reduce((s, x) => s + Number(x.cost_price || 0) * Number(x.quantity || 1), 0));
  const margin = round2(Math.max(0, totalSelling - totalCost));

  let baseAmount = totalSelling;
  let commissionAmount = 0;

  if (basis === 'percentage_of_selling') {
    baseAmount = totalSelling;
    commissionAmount = round2((baseAmount * Number(rate || 0)) / 100);
  } else if (basis === 'percentage_of_margin') {
    baseAmount = margin;
    commissionAmount = round2((baseAmount * Number(rate || 0)) / 100);
  } else {
    baseAmount = totalSelling;
    commissionAmount = round2(Number(rate || 0));
  }

  return { baseAmount, commissionAmount };
}

/**
 * Locates active posted Commission journals linked either by `source_id` or narration
 * pattern so cancellations and revisions reverse every previously posted accrual.
 *
 * @param {string|import('mongoose').Types.ObjectId} tenantId - Tenant identifier.
 * @param {object} commission - Commission document.
 * @param {import('mongoose').ClientSession|null} [session=null] - Optional Mongoose session.
 * @returns {Promise<Array<object>>} Posted JournalEntry documents for this commission.
 */
async function findActiveCommissionJournals(tenantId, commission, session = null) {
  const numPattern = new RegExp(`commission\\s+${escapeRegex(commission.commission_number)}\\b`, 'i');
  const q = JournalEntry.find({
    tenant_id: toObjectId(tenantId),
    voucher_type: 'Commission',
    status: 'posted',
    $or: [
      { source_type: 'Commission', source_id: commission._id },
      { narration: numPattern },
    ],
  }).sort({ createdAt: 1 });
  if (session) q.session(session);
  return q;
}

/**
 * Calculates and creates an approved Commission for a booking (benefiting exactly one
 * employee or external agent/vendor party) inside an atomic transaction, posting the
 * accrual journal (Dr 5004 Commission Expense / Cr 2001 Accounts Payable) and audit log.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Booking ID, single beneficiary ID, and optional rule/rate overrides.
 * @returns {Promise<object>} Created Commission with posted accrual `journal`.
 */
export async function calculateAndCreateCommission({
  tenantId,
  actorUserId,
  payload = {},
}) {
  const {
    booking_id,
    commission_rule_id = null,
    employee_id = null,
    party_id = null,
    commission_basis = null,
    rate = null,
    notes = '',
  } = payload;

  if (!isValidObjectId(booking_id)) {
    throw new AppError('Valid booking_id is required', 400, 'VALIDATION_ERROR');
  }

  const hasEmployee = Boolean(employee_id);
  const hasParty = Boolean(party_id);
  if (hasEmployee === hasParty) {
    throw new AppError(
      'A commission must have exactly one beneficiary: either employee_id or party_id',
      400,
      'INVALID_BENEFICIARY'
    );
  }

  return withTransaction(async (session) => {
    const bq = Booking.findOne({ _id: toObjectId(booking_id), tenant_id: toObjectId(tenantId) });
    if (session) bq.session(session);
    const booking = await bq;
    if (!booking) throw new AppError('Booking not found in this tenant', 404, 'BOOKING_NOT_FOUND');

    let employee = null;
    let party = null;
    if (hasEmployee) {
      employee = await validateEmployeeRef(tenantId, employee_id, session);
    } else {
      party = await validatePartyRef(tenantId, party_id, ['agent', 'vendor', 'supplier'], session);
    }

    let rule = null;
    if (commission_rule_id) {
      if (!isValidObjectId(commission_rule_id)) {
        throw new AppError('Invalid commission_rule_id', 400, 'INVALID_OBJECT_ID');
      }
      const rq = CommissionRule.findOne({
        _id: toObjectId(commission_rule_id),
        tenant_id: toObjectId(tenantId),
        status: 'active',
      });
      if (session) rq.session(session);
      rule = await rq;
      if (!rule) throw new AppError('Active commission rule not found', 404, 'RULE_NOT_FOUND');
    }

    const effectiveBasis = commission_basis || rule?.calculation_basis || 'percentage_of_selling';
    const effectiveRate = rate !== null && rate !== undefined ? Number(rate) : Number(rule?.rate ?? 0);

    const bsq = BookingService.find({ booking_id: booking._id });
    if (session) bsq.session(session);
    const services = await bsq;

    const { baseAmount, commissionAmount } = computeCommissionAmounts({
      booking,
      services,
      basis: effectiveBasis,
      rate: effectiveRate,
    });

    if (commissionAmount <= 0) {
      throw new AppError('Calculated commission amount must be greater than 0', 400, 'INVALID_AMOUNT');
    }

    const settings = await getOrCreateTenantSettings(tenantId);
    const prefix = settings.number_prefixes?.commission || 'COM-';
    const commissionNumber = await generateDocumentNumber(tenantId, 'commission', prefix, session);
    const createOpts = session ? { session } : undefined;

    const [commission] = await Commission.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          branch_id: booking.branch_id,
          commission_number: commissionNumber,
          booking_id: booking._id,
          commission_rule_id: rule ? rule._id : null,
          beneficiary_type: employee ? 'employee' : 'party',
          employee_id: employee ? employee._id : null,
          party_id: party ? party._id : null,
          commission_basis: effectiveBasis,
          base_amount: baseAmount,
          rate: effectiveRate,
          commission_amount: commissionAmount,
          settled_amount: 0,
          pending_amount: commissionAmount,
          status: 'approved',
          notes,
          created_by: toObjectId(actorUserId),
        },
      ],
      createOpts
    );

    const journal = await createAndPostSystemJournal({
      tenantId,
      branchId: booking.branch_id,
      entryDate: new Date(),
      voucherType: 'Commission',
      narration: `Commission ${commissionNumber} for booking ${booking.booking_number}`,
      sourceType: 'Commission',
      sourceId: commission._id,
      actorUserId,
      lines: [
        {
          account_code: '5004',
          debit_amount: commissionAmount,
          credit_amount: 0,
          description: `Commission expense ${commissionNumber}`,
        },
        {
          account_code: '2001',
          debit_amount: 0,
          credit_amount: commissionAmount,
          description: `Commission payable ${commissionNumber}`,
          party_id: party ? party._id : null,
        },
      ],
      session,
    });

    await recordAuditLog({
      tenantId,
      branchId: booking.branch_id,
      userId: actorUserId,
      module: 'financial_management',
      action: 'create_commission',
      entityType: 'Commission',
      entityId: commission._id,
      summary: `Generated commission ${commissionNumber} (${commissionAmount})`,
      session,
    });

    return { ...commission.toJSON(), journal: journal.entry };
  });
}

/**
 * Lists commissions for a tenant, honoring `branchScope` and optional `status` filter,
 * with booking, employee, and party summaries populated.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {object} [params.queryParams={}] - Optional status filter.
 * @returns {Promise<Array<object>>} Serialized Commission records.
 */
export async function listCommissions({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  if (queryParams.status) filter.status = queryParams.status;

  const items = await Commission.find(filter)
    .populate('booking_id', 'booking_number total_amount')
    .populate('employee_id', 'employee_code employee_name')
    .populate('party_id', 'party_name party_type')
    .sort({ createdAt: -1 });
  return items.map((c) => c.toJSON());
}

/**
 * Retrieves a single commission by ID with booking, beneficiary, and rule references
 * populated, enforcing branch scope when present.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.commissionId - Commission identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} [params.branchScope=null] - Optional branch restriction.
 * @returns {Promise<object>} Serialized Commission object.
 */
export async function getCommissionById({ tenantId, commissionId, branchScope = null }) {
  const commission = await Commission.findOne({
    _id: toObjectId(commissionId),
    tenant_id: toObjectId(tenantId),
  })
    .populate('booking_id', 'booking_number total_amount')
    .populate('employee_id', 'employee_code employee_name')
    .populate('party_id', 'party_name party_type')
    .populate('commission_rule_id', 'rule_name calculation_basis rate');

  if (!commission) throw new AppError('Commission not found', 404, 'COMMISSION_NOT_FOUND');
  if (branchScope && !sameObjectId(commission.branch_id, branchScope)) {
    throw new AppError('Forbidden: commission belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  return commission.toJSON();
}

const ALLOWED_COMMISSION_STATUS_TRANSITIONS = {
  pending: ['approved', 'cancelled'],
  approved: ['cancelled'],
  partially_settled: [],
  settled: [],
  cancelled: [],
};

/**
 * Transitions a commission's status along `ALLOWED_COMMISSION_STATUS_TRANSITIONS`.
 * Rejects cancellation once settlements exist; when cancelling an unsettled commission,
 * reverses all posted Commission journals atomically and zeroes `pending_amount`.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.commissionId - Commission identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} [params.branchScope=null] - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {string} params.status - Target commission status.
 * @param {string} [params.reason=''] - Optional cancellation/status remark.
 * @returns {Promise<object>} Updated Commission and `reversal_journal` if cancelled.
 */
export async function updateCommissionStatus({
  tenantId,
  commissionId,
  branchScope = null,
  actorUserId,
  status,
  reason = '',
}) {
  if (!status) throw new AppError('status is required', 400, 'VALIDATION_ERROR');

  return withTransaction(async (session) => {
    const q = Commission.findOne({
      _id: toObjectId(commissionId),
      tenant_id: toObjectId(tenantId),
    });
    if (session) q.session(session);
    const commission = await q;

    if (!commission) throw new AppError('Commission not found', 404, 'COMMISSION_NOT_FOUND');
    if (branchScope && !sameObjectId(commission.branch_id, branchScope)) {
      throw new AppError('Forbidden: commission belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }

    const allowed = ALLOWED_COMMISSION_STATUS_TRANSITIONS[commission.status] || [];
    if (!allowed.includes(status)) {
      throw new AppError(
        `Invalid commission status transition from "${commission.status}" to "${status}"`,
        400,
        'INVALID_STATUS_TRANSITION'
      );
    }

    if (status === 'cancelled' && Number(commission.settled_amount || 0) > 0.01) {
      throw new AppError(
        'Cannot cancel a commission that already has settled payouts',
        400,
        'COMMISSION_HAS_SETTLEMENTS'
      );
    }

    let reversalJournal = null;
    if (status === 'cancelled') {
      const postedJournals = await findActiveCommissionJournals(tenantId, commission, session);
      for (const postedJournal of postedJournals) {
        const rev = await reverseJournalEntryInSession({
          tenantId,
          entryId: postedJournal._id,
          branchScope: null,
          actorUserId,
          reason: reason || `Cancelled commission ${commission.commission_number}`,
          session,
        });
        reversalJournal = rev.reversal_entry;
      }
      commission.pending_amount = 0;
    }

    commission.status = status;
    if (reason) {
      commission.notes = commission.notes ? `${commission.notes}\n${reason}` : reason;
    }
    await commission.save(session ? { session } : undefined);

    await recordAuditLog({
      tenantId,
      branchId: commission.branch_id,
      userId: actorUserId,
      module: 'financial_management',
      action: 'update_commission_status',
      entityType: 'Commission',
      entityId: commission._id,
      summary: `Commission ${commission.commission_number} status set to ${status}`,
      session,
    });

    return {
      ...commission.toJSON(),
      reversal_journal: reversalJournal,
    };
  });
}

/**
 * Updates an unlocked commission inside an atomic transaction.
 * Once any payout has been settled, financial terms (amount, basis, beneficiary, rule)
 * are locked and only `notes` may be modified. For unsettled commissions whose amount
 * or payable party changes, reverses the prior accrual journal(s) and posts a revised
 * balanced journal (with `sourceType: 'Manual'` to bypass single-source-id uniqueness).
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.commissionId - Commission identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} [params.branchScope=null] - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Fields to revise.
 * @returns {Promise<object>} Updated Commission and revised `journal` when accounting changed.
 */
export async function updateCommission({
  tenantId,
  commissionId,
  branchScope = null,
  actorUserId,
  payload = {},
}) {
  return withTransaction(async (session) => {
    const q = Commission.findOne({
      _id: toObjectId(commissionId),
      tenant_id: toObjectId(tenantId),
    });
    if (session) q.session(session);
    const commission = await q;

    if (!commission) throw new AppError('Commission not found', 404, 'COMMISSION_NOT_FOUND');
    if (branchScope && !sameObjectId(commission.branch_id, branchScope)) {
      throw new AppError('Forbidden: commission belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (['cancelled', 'settled'].includes(commission.status)) {
      throw new AppError(
        `Cannot edit a ${commission.status} commission`,
        400,
        'COMMISSION_LOCKED'
      );
    }

    const hasSettled = Number(commission.settled_amount || 0) > 0.01;
    const requestedFinancialChange =
      payload.commission_basis !== undefined ||
      payload.rate !== undefined ||
      payload.commission_amount !== undefined ||
      payload.employee_id !== undefined ||
      payload.party_id !== undefined ||
      payload.commission_rule_id !== undefined;

    if (hasSettled && requestedFinancialChange) {
      throw new AppError(
        'Cannot edit financial amount, basis, or beneficiary after settlements have been posted; only notes can be updated',
        400,
        'COMMISSION_HAS_SETTLEMENTS'
      );
    }

    if (payload.notes !== undefined) {
      commission.notes = String(payload.notes || '').trim();
    }

    if (hasSettled) {
      await commission.save(session ? { session } : undefined);
      await recordAuditLog({
        tenantId,
        branchId: commission.branch_id,
        userId: actorUserId,
        module: 'financial_management',
        action: 'update_commission',
        entityType: 'Commission',
        entityId: commission._id,
        summary: `Updated notes on partially settled commission ${commission.commission_number}`,
        session,
      });
      return commission.toJSON();
    }

    const prevAmount = round2(commission.commission_amount);
    const prevPartyId = commission.party_id ? String(commission.party_id) : null;

    // Beneficiary update if provided
    if (payload.employee_id !== undefined || payload.party_id !== undefined) {
      const nextEmployeeId = payload.employee_id || null;
      const nextPartyId = payload.party_id || null;
      if (Boolean(nextEmployeeId) === Boolean(nextPartyId)) {
        throw new AppError(
          'A commission must have exactly one beneficiary: either employee_id or party_id',
          400,
          'INVALID_BENEFICIARY'
        );
      }
      if (nextEmployeeId) {
        const emp = await validateEmployeeRef(tenantId, nextEmployeeId, session);
        commission.beneficiary_type = 'employee';
        commission.employee_id = emp._id;
        commission.party_id = null;
      } else {
        const pty = await validatePartyRef(tenantId, nextPartyId, ['agent', 'vendor', 'supplier'], session);
        commission.beneficiary_type = 'party';
        commission.party_id = pty._id;
        commission.employee_id = null;
      }
    }

    if (payload.commission_rule_id !== undefined) {
      if (!payload.commission_rule_id) {
        commission.commission_rule_id = null;
      } else {
        if (!isValidObjectId(payload.commission_rule_id)) {
          throw new AppError('Invalid commission_rule_id', 400, 'INVALID_OBJECT_ID');
        }
        const rq = CommissionRule.findOne({
          _id: toObjectId(payload.commission_rule_id),
          tenant_id: toObjectId(tenantId),
          status: 'active',
        });
        if (session) rq.session(session);
        const rule = await rq;
        if (!rule) throw new AppError('Active commission rule not found', 404, 'RULE_NOT_FOUND');
        commission.commission_rule_id = rule._id;
      }
    }

    const bq = Booking.findOne({ _id: commission.booking_id, tenant_id: toObjectId(tenantId) });
    if (session) bq.session(session);
    const booking = await bq;
    if (!booking) throw new AppError('Linked booking not found', 404, 'BOOKING_NOT_FOUND');

    const bsq = BookingService.find({ booking_id: booking._id });
    if (session) bsq.session(session);
    const services = await bsq;

    const rawBasis = payload.commission_basis || commission.commission_basis;
    const nextBasis = rawBasis === 'fixed_amount' ? 'flat' : rawBasis;
    const nextRate = payload.rate !== undefined && payload.rate !== null ? Number(payload.rate) : Number(commission.rate);
    if (Number.isNaN(nextRate) || nextRate < 0) {
      throw new AppError('rate must be a non-negative number', 400, 'VALIDATION_ERROR');
    }

    let nextBaseAmount = commission.base_amount;
    let nextCommissionAmount = commission.commission_amount;

    if (
      payload.commission_amount !== undefined &&
      payload.commission_amount !== null &&
      payload.commission_amount !== '' &&
      (nextBasis === 'flat' || (payload.commission_basis === undefined && payload.rate === undefined))
    ) {
      nextCommissionAmount = assertPositiveAmount(payload.commission_amount, 'commission_amount');
      if (nextBasis === 'flat') {
        commission.rate = nextCommissionAmount;
      } else {
        commission.rate = nextRate;
      }
    } else {
      const calc = computeCommissionAmounts({
        booking,
        services,
        basis: nextBasis,
        rate: nextRate,
      });
      nextBaseAmount = calc.baseAmount;
      nextCommissionAmount = calc.commissionAmount;
      commission.rate = nextRate;
    }

    if (nextCommissionAmount <= 0) {
      throw new AppError('Calculated commission amount must be greater than 0', 400, 'INVALID_AMOUNT');
    }

    commission.commission_basis = nextBasis;
    commission.base_amount = nextBaseAmount;
    commission.commission_amount = nextCommissionAmount;
    commission.pending_amount = nextCommissionAmount;

    const nextPartyId = commission.party_id ? String(commission.party_id) : null;
    const accountingChanged =
      Math.abs(nextCommissionAmount - prevAmount) > 0.005 || nextPartyId !== prevPartyId;

    let journalResult = null;
    if (accountingChanged) {
      const activeJournals = await findActiveCommissionJournals(tenantId, commission, session);
      for (const j of activeJournals) {
        await reverseJournalEntryInSession({
          tenantId,
          entryId: j._id,
          branchScope: null,
          actorUserId,
          reason: `Updated commission ${commission.commission_number}`,
          session,
        });
      }
      const createdJournal = await createAndPostSystemJournal({
        tenantId,
        branchId: commission.branch_id,
        entryDate: new Date(),
        voucherType: 'Commission',
        narration: `Revised commission ${commission.commission_number} for booking ${booking.booking_number}`,
        sourceType: 'Manual',
        sourceId: null,
        actorUserId,
        lines: [
          {
            account_code: '5004',
            debit_amount: nextCommissionAmount,
            credit_amount: 0,
            description: `Commission expense ${commission.commission_number} (revised)`,
          },
          {
            account_code: '2001',
            debit_amount: 0,
            credit_amount: nextCommissionAmount,
            description: `Commission payable ${commission.commission_number} (revised)`,
            party_id: commission.party_id || null,
          },
        ],
        session,
      });
      journalResult = createdJournal.entry;
    }

    await commission.save(session ? { session } : undefined);

    await recordAuditLog({
      tenantId,
      branchId: commission.branch_id,
      userId: actorUserId,
      module: 'financial_management',
      action: 'update_commission',
      entityType: 'Commission',
      entityId: commission._id,
      summary: `Updated commission ${commission.commission_number} (${prevAmount} -> ${nextCommissionAmount})`,
      session,
    });

    return {
      ...commission.toJSON(),
      ...(journalResult ? { journal: journalResult } : {}),
    };
  });
}

/**
 * Records a full or partial payout against an approved/partially_settled commission
 * inside an atomic transaction. Creates a `CommissionSettlement`, updates settled/pending
 * balances and status, and posts a Payment journal (Dr 2001 Accounts Payable / Cr Cash or Bank).
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Settlement details (`commission_id`, `settled_amount`, `payment_mode`, optional `payment_account_id`).
 * @returns {Promise<{settlement: object, commission: object, journal: object}>} Created settlement, updated commission, and posted journal.
 */
export async function settleCommission({ tenantId, actorUserId, payload = {} }) {
  const {
    commission_id,
    payment_account_id = null,
    payment_mode = 'Bank Transfer',
    settled_amount,
    reference_number = '',
    notes = '',
  } = payload;

  if (!VALID_SETTLEMENT_MODES.includes(payment_mode)) {
    throw new AppError(
      `Invalid payment_mode. Must be one of: ${VALID_SETTLEMENT_MODES.join(', ')}`,
      400,
      'INVALID_PAYMENT_MODE'
    );
  }

  if (!isValidObjectId(commission_id)) {
    throw new AppError('Valid commission_id is required', 400, 'VALIDATION_ERROR');
  }

  const settleAmt = assertPositiveAmount(settled_amount, 'settled_amount');

  return withTransaction(async (session) => {
    const cq = Commission.findOne({
      _id: toObjectId(commission_id),
      tenant_id: toObjectId(tenantId),
    });
    if (session) cq.session(session);
    const commission = await cq;

    if (!commission) {
      throw new AppError('Commission not found in this tenant', 404, 'COMMISSION_NOT_FOUND');
    }
    if (['cancelled', 'settled'].includes(commission.status)) {
      throw new AppError('Commission is already settled or cancelled', 400, 'INVALID_COMMISSION_STATUS');
    }
    if (settleAmt > round2(commission.pending_amount + 0.01)) {
      throw new AppError(
        `Settlement amount (${settleAmt}) exceeds pending commission (${commission.pending_amount})`,
        400,
        'SETTLEMENT_EXCEEDS_PENDING'
      );
    }

    let payAcc = null;
    if (payment_account_id) {
      if (!isValidObjectId(payment_account_id)) {
        throw new AppError('Invalid payment_account_id', 400, 'INVALID_OBJECT_ID');
      }
      const aq = Account.findOne({
        _id: toObjectId(payment_account_id),
        tenant_id: toObjectId(tenantId),
        status: 'active',
      });
      if (session) aq.session(session);
      payAcc = await aq;
      if (!payAcc) throw new AppError('Payment account not found in this tenant', 400, 'INVALID_ACCOUNT');
    } else {
      const cashModes = ['Cash', 'In Hand'];
      payAcc = await resolveSystemAccount(tenantId, cashModes.includes(payment_mode) ? '1001' : '1002', session);
    }

    const settings = await getOrCreateTenantSettings(tenantId);
    const prefix = settings.number_prefixes?.settlement || 'SET-';
    const settlementNumber = await generateDocumentNumber(tenantId, 'settlement', prefix, session);
    const opts = session ? { session } : undefined;

    const [settlement] = await CommissionSettlement.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          branch_id: commission.branch_id,
          settlement_number: settlementNumber,
          commission_id: commission._id,
          payment_account_id: payAcc._id,
          payment_mode,
          settlement_date: payload.settlement_date || new Date(),
          settled_amount: settleAmt,
          reference_number,
          notes,
          created_by: toObjectId(actorUserId),
        },
      ],
      opts
    );

    commission.settled_amount = round2(commission.settled_amount + settleAmt);
    commission.pending_amount = round2(Math.max(0, commission.pending_amount - settleAmt));
    if (commission.pending_amount <= 0.01) {
      commission.pending_amount = 0;
      commission.status = 'settled';
    } else {
      commission.status = 'partially_settled';
    }
    await commission.save(opts);

    const journal = await createAndPostSystemJournal({
      tenantId,
      branchId: commission.branch_id,
      entryDate: settlement.settlement_date,
      voucherType: 'Payment',
      narration: `Commission settlement ${settlementNumber} (${payment_mode}) for ${commission.commission_number}`,
      sourceType: 'CommissionSettlement',
      sourceId: settlement._id,
      actorUserId,
      lines: [
        {
          account_code: '2001',
          debit_amount: settleAmt,
          credit_amount: 0,
          description: `Commission payout ${settlementNumber}`,
          party_id: commission.party_id || null,
        },
        {
          account_id: payAcc._id,
          debit_amount: 0,
          credit_amount: settleAmt,
          description: `Bank/Cash payout ${settlementNumber}`,
        },
      ],
      session,
    });

    await recordAuditLog({
      tenantId,
      branchId: commission.branch_id,
      userId: actorUserId,
      module: 'financial_management',
      action: 'settle_commission',
      entityType: 'CommissionSettlement',
      entityId: settlement._id,
      summary: `Settled ${settleAmt} for commission ${commission.commission_number}`,
      session,
    });

    return {
      settlement: settlement.toJSON(),
      commission: commission.toJSON(),
      journal: journal.entry,
    };
  });
}

/**
 * Lists commission settlements for a tenant, optionally filtered by `commission_id`,
 * sorted by `settlement_date` descending with commission and payment account details populated.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {object} [params.queryParams={}] - Optional filter criteria (`commission_id`).
 * @returns {Promise<Array<object>>} Serialized CommissionSettlement records.
 */
export async function listCommissionSettlements({ tenantId, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (queryParams.commission_id && isValidObjectId(queryParams.commission_id)) {
    filter.commission_id = toObjectId(queryParams.commission_id);
  }
  const items = await CommissionSettlement.find(filter)
    .populate('commission_id', 'commission_number commission_amount pending_amount status')
    .populate('payment_account_id', 'account_code account_name')
    .sort({ settlement_date: -1, createdAt: -1 });
  return items.map((s) => s.toJSON());
}
