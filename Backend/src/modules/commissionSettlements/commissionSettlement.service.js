import { AppError } from '../../utils/AppError.js';
import { assertPositiveAmount, round2 } from '../../utils/numbers.js';
import { isValidObjectId, toObjectId } from '../../utils/objectId.js';
import { generateDocumentNumber } from '../../utils/sequence.js';
import { withTransaction } from '../../utils/withTransaction.js';
import { Account } from '../accounts/account.model.js';
import { resolveSystemAccount } from '../accounts/account.service.js';
import { recordAuditLog } from '../auditLogs/auditLog.service.js';
import { Commission } from '../commissions/commission.model.js';
import { createAndPostSystemJournal } from '../journalEntries/journalEntry.service.js';
import { getOrCreateTenantSettings } from '../settings/setting.service.js';
import { CommissionSettlement } from './commissionSettlement.model.js';

export async function settleCommission({ tenantId, actorUserId, payload = {} }) {
  const {
    commission_id,
    payment_account_id = null,
    payment_mode = 'Bank Transfer',
    settled_amount,
    reference_number = '',
    notes = '',
  } = payload;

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
      payAcc = await resolveSystemAccount(tenantId, payment_mode === 'Cash' ? '1001' : '1002', session);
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
      narration: `Commission settlement ${settlementNumber} for ${commission.commission_number}`,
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
