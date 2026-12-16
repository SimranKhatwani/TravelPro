import { AppError } from '../../utils/AppError.js';
import { assertPositiveAmount, round2 } from '../../utils/numbers.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../../utils/objectId.js';
import { withTransaction } from '../../utils/withTransaction.js';
import { recordAuditLog } from '../auditLogs/auditLog.service.js';
import { Booking } from '../bookings/booking.model.js';
import { FinancialTransaction } from '../financialTransactions/financialTransaction.model.js';
import { PurchaseBill } from '../purchaseBills/purchaseBill.model.js';
import { SalesInvoice } from '../salesInvoices/salesInvoice.model.js';
import { TransactionAllocation } from './transactionAllocation.model.js';

/**
 * Allocate part or all of a FinancialTransaction against a SalesInvoice or PurchaseBill
 * inside an active transaction session.
 */
export async function applyAllocationInSession({
  tenantId,
  transaction,
  targetType,
  targetId,
  allocatedAmount,
  actorUserId,
  session = null,
}) {
  const amount = assertPositiveAmount(allocatedAmount, 'allocated_amount');

  if (transaction.status !== 'posted') {
    throw new AppError('Only posted transactions can be allocated', 400, 'INVALID_TRANSACTION_STATUS');
  }

  if (amount > round2(transaction.unallocated_amount + 0.01)) {
    throw new AppError(
      `Allocation amount (${amount}) exceeds transaction unallocated balance (${transaction.unallocated_amount})`,
      400,
      'ALLOCATION_EXCEEDS_TRANSACTION_BALANCE'
    );
  }

  const opts = session ? { session } : undefined;

  if (targetType === 'SalesInvoice') {
    if (!['receipt', 'advance_received'].includes(transaction.transaction_type)) {
      throw new AppError(
        'Only customer receipts or advances can be allocated to a SalesInvoice',
        400,
        'INVALID_ALLOCATION_TYPE'
      );
    }

    const iq = SalesInvoice.findOne({ _id: toObjectId(targetId), tenant_id: toObjectId(tenantId) });
    if (session) iq.session(session);
    const invoice = await iq;

    if (!invoice) {
      throw new AppError('Target SalesInvoice not found in this tenant', 404, 'INVOICE_NOT_FOUND');
    }
    if (transaction.party_id && !sameObjectId(transaction.party_id, invoice.party_id)) {
      throw new AppError(
        'Transaction party does not match target SalesInvoice customer',
        400,
        'PARTY_MISMATCH'
      );
    }
    if (['draft', 'cancelled'].includes(invoice.invoice_status)) {
      throw new AppError('Cannot allocate to a draft or cancelled invoice', 400, 'INVALID_TARGET_STATUS');
    }
    if (amount > round2(invoice.outstanding_amount + 0.01)) {
      throw new AppError(
        `Allocation amount (${amount}) exceeds invoice outstanding balance (${invoice.outstanding_amount})`,
        400,
        'ALLOCATION_EXCEEDS_DOCUMENT_BALANCE'
      );
    }

    const [allocation] = await TransactionAllocation.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          transaction_id: transaction._id,
          target_type: 'SalesInvoice',
          target_invoice_id: invoice._id,
          allocated_amount: amount,
          created_by: toObjectId(actorUserId),
        },
      ],
      opts
    );

    invoice.amount_paid = round2(invoice.amount_paid + amount);
    invoice.outstanding_amount = round2(Math.max(0, invoice.outstanding_amount - amount));
    invoice.invoice_status = invoice.outstanding_amount <= 0.01 ? 'paid' : 'partially_paid';
    if (invoice.outstanding_amount <= 0.01) invoice.outstanding_amount = 0;
    await invoice.save(opts);

    if (invoice.booking_id) {
      const bq = Booking.findOne({ _id: invoice.booking_id, tenant_id: toObjectId(tenantId) });
      if (session) bq.session(session);
      const booking = await bq;
      if (booking) {
        booking.amount_paid = round2(booking.amount_paid + amount);
        booking.balance_amount = round2(Math.max(0, booking.total_amount - booking.amount_paid));
        await booking.save(opts);
      }
    }

    transaction.allocated_amount = round2(transaction.allocated_amount + amount);
    transaction.unallocated_amount = round2(Math.max(0, transaction.unallocated_amount - amount));
    if (transaction.unallocated_amount <= 0.01) transaction.unallocated_amount = 0;
    await transaction.save(opts);

    return allocation;
  }

  if (targetType === 'PurchaseBill') {
    if (!['payment', 'advance_paid'].includes(transaction.transaction_type)) {
      throw new AppError(
        'Only vendor payments or advances can be allocated to a PurchaseBill',
        400,
        'INVALID_ALLOCATION_TYPE'
      );
    }

    const bq = PurchaseBill.findOne({ _id: toObjectId(targetId), tenant_id: toObjectId(tenantId) });
    if (session) bq.session(session);
    const bill = await bq;

    if (!bill) {
      throw new AppError('Target PurchaseBill not found in this tenant', 404, 'BILL_NOT_FOUND');
    }
    if (transaction.party_id && !sameObjectId(transaction.party_id, bill.party_id)) {
      throw new AppError(
        'Transaction party does not match target PurchaseBill vendor',
        400,
        'PARTY_MISMATCH'
      );
    }
    if (['draft', 'cancelled'].includes(bill.status)) {
      throw new AppError('Cannot allocate to a draft or cancelled purchase bill', 400, 'INVALID_TARGET_STATUS');
    }
    if (amount > round2(bill.outstanding_amount + 0.01)) {
      throw new AppError(
        `Allocation amount (${amount}) exceeds bill outstanding balance (${bill.outstanding_amount})`,
        400,
        'ALLOCATION_EXCEEDS_DOCUMENT_BALANCE'
      );
    }

    const [allocation] = await TransactionAllocation.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          transaction_id: transaction._id,
          target_type: 'PurchaseBill',
          target_bill_id: bill._id,
          allocated_amount: amount,
          created_by: toObjectId(actorUserId),
        },
      ],
      opts
    );

    bill.paid_amount = round2(bill.paid_amount + amount);
    bill.outstanding_amount = round2(Math.max(0, bill.outstanding_amount - amount));
    bill.status = bill.outstanding_amount <= 0.01 ? 'paid' : 'partially_paid';
    if (bill.outstanding_amount <= 0.01) bill.outstanding_amount = 0;
    await bill.save(opts);

    transaction.allocated_amount = round2(transaction.allocated_amount + amount);
    transaction.unallocated_amount = round2(Math.max(0, transaction.unallocated_amount - amount));
    if (transaction.unallocated_amount <= 0.01) transaction.unallocated_amount = 0;
    await transaction.save(opts);

    return allocation;
  }

  throw new AppError('target_type must be SalesInvoice or PurchaseBill', 400, 'VALIDATION_ERROR');
}

export async function createTransactionAllocation({
  tenantId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  const {
    transaction_id,
    target_type,
    target_invoice_id = null,
    target_bill_id = null,
    allocated_amount,
  } = payload;

  if (!isValidObjectId(transaction_id)) {
    throw new AppError('Valid transaction_id is required', 400, 'VALIDATION_ERROR');
  }

  const hasInvoice = Boolean(target_invoice_id);
  const hasBill = Boolean(target_bill_id);
  if (hasInvoice === hasBill) {
    throw new AppError(
      'Exactly one target (target_invoice_id or target_bill_id) must be provided',
      400,
      'INVALID_ALLOCATION_TARGET'
    );
  }

  const resolvedType = target_type || (hasInvoice ? 'SalesInvoice' : 'PurchaseBill');
  const resolvedTargetId = hasInvoice ? target_invoice_id : target_bill_id;
  if (!isValidObjectId(resolvedTargetId)) {
    throw new AppError('Invalid target document id', 400, 'INVALID_OBJECT_ID');
  }

  return withTransaction(async (session) => {
    const tq = FinancialTransaction.findOne({
      _id: toObjectId(transaction_id),
      tenant_id: toObjectId(tenantId),
    });
    if (session) tq.session(session);
    const transaction = await tq;

    if (!transaction) {
      throw new AppError('Financial transaction not found', 404, 'TRANSACTION_NOT_FOUND');
    }
    if (branchScope && !sameObjectId(transaction.branch_id, branchScope)) {
      throw new AppError('Forbidden: transaction belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }

    const allocation = await applyAllocationInSession({
      tenantId,
      transaction,
      targetType: resolvedType,
      targetId: resolvedTargetId,
      allocatedAmount: allocated_amount,
      actorUserId,
      session,
    });

    await recordAuditLog({
      tenantId,
      branchId: transaction.branch_id,
      userId: actorUserId,
      module: 'financial_management',
      action: 'allocate_transaction',
      entityType: 'TransactionAllocation',
      entityId: allocation._id,
      summary: `Allocated ${allocation.allocated_amount} from ${transaction.transaction_number} to ${resolvedType}`,
      session,
    });

    return allocation.toJSON();
  });
}

export async function listTransactionAllocations({ tenantId, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (queryParams.transaction_id && isValidObjectId(queryParams.transaction_id)) {
    filter.transaction_id = toObjectId(queryParams.transaction_id);
  }
  const items = await TransactionAllocation.find(filter)
    .populate('transaction_id', 'transaction_number transaction_type total_amount')
    .populate('target_invoice_id', 'invoice_number grand_total outstanding_amount')
    .populate('target_bill_id', 'bill_number grand_total outstanding_amount')
    .sort({ allocation_date: -1, createdAt: -1 });
  return items.map((a) => a.toJSON());
}
