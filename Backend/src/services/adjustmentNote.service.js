/**
 * @fileoverview Adjustment Note service handling Credit Notes (against Sales Invoices)
 * and Debit Notes (against Purchase Bills).
 *
 * All adjustments execute inside an atomic database transaction to update target document
 * outstanding balances/statuses, split GST (CGST/SGST vs. IGST) according to the target
 * document's intra-state flag, post balanced reversal journals, and log an audit trail.
 */
import { AppError } from '../utils/AppError.js';
import { assertPositiveAmount, round2 } from '../utils/numbers.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import { generateDocumentNumber } from '../utils/sequence.js';
import { withTransaction } from '../utils/withTransaction.js';
import { recordAuditLog } from './auditLog.service.js';
import { createAndPostSystemJournal } from './journalEntry.service.js';
import { PurchaseBill } from '../models/purchaseBill.model.js';
import { SalesInvoice } from '../models/salesInvoice.model.js';
import { getOrCreateTenantSettings } from './setting.service.js';
import { AdjustmentNote } from '../models/adjustmentNote.model.js';

/**
 * Issues a Credit Note or Debit Note against a posted Sales Invoice or Purchase Bill.
 *
 * Business & Accounting Rules:
 * - Credit Notes must target a non-draft/non-cancelled `SalesInvoice` and cannot exceed its
 *   `outstanding_amount`. Posts Dr Revenue (4001) + Dr Output GST (2002) / Cr Accounts Receivable (1101).
 * - Debit Notes must target a non-draft/non-cancelled `PurchaseBill` and cannot exceed its
 *   `outstanding_amount`. Posts Dr Accounts Payable (2001) / Cr Travel Service Costs (5001) + Cr Input GST ITC (1103).
 * - Enforces branch scope so branch-restricted users cannot adjust documents of another branch.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Enforced branch ID for branch-restricted actors, or null.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Adjustment note input (`note_type`, target ID, `reason`, `subtotal`/`amount`, `tax_rate`).
 * @returns {Promise<object>} Serialized AdjustmentNote document.
 */
export async function createAdjustmentNote({
  tenantId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  const {
    note_type,
    target_invoice_id = null,
    target_bill_id = null,
    reason,
    subtotal,
    tax_rate = 0,
  } = payload;

  if (!['credit_note', 'debit_note'].includes(note_type)) {
    throw new AppError('note_type must be credit_note or debit_note', 400, 'VALIDATION_ERROR');
  }
  if (!reason || !String(reason).trim()) {
    throw new AppError('reason is required for an adjustment note', 400, 'VALIDATION_ERROR');
  }

  const hasInvoice = Boolean(target_invoice_id);
  const hasBill = Boolean(target_bill_id);
  if (hasInvoice === hasBill) {
    throw new AppError(
      'Exactly one target document (target_invoice_id or target_bill_id) is required',
      400,
      'INVALID_ADJUSTMENT_TARGET'
    );
  }

  if (note_type === 'credit_note' && !hasInvoice) {
    throw new AppError('credit_note must target a SalesInvoice (target_invoice_id)', 400, 'VALIDATION_ERROR');
  }
  if (note_type === 'debit_note' && !hasBill) {
    throw new AppError('debit_note must target a PurchaseBill (target_bill_id)', 400, 'VALIDATION_ERROR');
  }

  const baseAmount = assertPositiveAmount(subtotal ?? payload.amount, 'subtotal');
  const rate = Number(tax_rate || 0);
  const taxAmount = round2((baseAmount * rate) / 100);
  const totalAmount = round2(baseAmount + taxAmount);

  return withTransaction(async (session) => {
    const settings = await getOrCreateTenantSettings(tenantId);
    const createOpts = session ? { session } : undefined;

    if (note_type === 'credit_note') {
      if (!isValidObjectId(target_invoice_id)) {
        throw new AppError('Invalid target_invoice_id', 400, 'INVALID_OBJECT_ID');
      }
      const iq = SalesInvoice.findOne({
        _id: toObjectId(target_invoice_id),
        tenant_id: toObjectId(tenantId),
      });
      if (session) iq.session(session);
      const invoice = await iq;

      if (!invoice) {
        throw new AppError('Target sales invoice not found in this tenant', 404, 'INVOICE_NOT_FOUND');
      }
      if (branchScope && !sameObjectId(invoice.branch_id, branchScope)) {
        throw new AppError('Forbidden: target invoice belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
      }
      if (payload.party_id && !sameObjectId(payload.party_id, invoice.party_id)) {
        throw new AppError('party_id does not match the target invoice customer', 400, 'PARTY_MISMATCH');
      }
      if (invoice.invoice_status === 'draft' || invoice.invoice_status === 'cancelled') {
        throw new AppError('Cannot issue credit note against a draft or cancelled invoice', 400, 'INVALID_TARGET_STATUS');
      }
      if (totalAmount > round2(invoice.outstanding_amount + 0.01)) {
        throw new AppError(
          `Credit note amount (${totalAmount}) exceeds invoice outstanding balance (${invoice.outstanding_amount})`,
          400,
          'ADJUSTMENT_EXCEEDS_BALANCE'
        );
      }

      const cgst = invoice.is_intra_state ? round2(taxAmount / 2) : 0;
      const sgst = invoice.is_intra_state ? round2(taxAmount - cgst) : 0;
      const igst = invoice.is_intra_state ? 0 : taxAmount;

      const prefix = settings.number_prefixes?.credit_note || 'CN-';
      const noteNumber = await generateDocumentNumber(tenantId, 'credit_note', prefix, session);

      const [note] = await AdjustmentNote.create(
        [
          {
            tenant_id: toObjectId(tenantId),
            branch_id: invoice.branch_id,
            note_type: 'credit_note',
            target_type: 'SalesInvoice',
            target_invoice_id: invoice._id,
            party_id: invoice.party_id,
            note_number: noteNumber,
            note_date: payload.note_date || new Date(),
            reason: String(reason).trim(),
            subtotal: baseAmount,
            cgst_amount: cgst,
            sgst_amount: sgst,
            igst_amount: igst,
            tax_amount: taxAmount,
            total_amount: totalAmount,
            status: 'posted',
            created_by: toObjectId(actorUserId),
          },
        ],
        createOpts
      );

      invoice.credited_amount = round2(invoice.credited_amount + totalAmount);
      invoice.outstanding_amount = round2(Math.max(0, invoice.outstanding_amount - totalAmount));
      if (invoice.outstanding_amount <= 0.01) {
        invoice.outstanding_amount = 0;
        invoice.invoice_status = 'paid';
      } else if (invoice.amount_paid > 0 || invoice.credited_amount > 0) {
        invoice.invoice_status = 'partially_paid';
      }
      await invoice.save(createOpts);

      const journalLines = [
        {
          account_code: '4001',
          debit_amount: baseAmount,
          credit_amount: 0,
          description: `Sales return / credit note ${noteNumber}`,
        },
        {
          account_code: '1101',
          debit_amount: 0,
          credit_amount: totalAmount,
          description: `Credit note ${noteNumber} adjusted against ${invoice.invoice_number}`,
          party_id: invoice.party_id,
        },
      ];
      if (taxAmount > 0) {
        journalLines.push({
          account_code: '2002',
          debit_amount: taxAmount,
          credit_amount: 0,
          description: `Output GST reversal - ${noteNumber}`,
        });
      }

      await createAndPostSystemJournal({
        tenantId,
        branchId: invoice.branch_id,
        entryDate: note.note_date,
        voucherType: 'CreditNote',
        narration: `Credit Note ${noteNumber} against ${invoice.invoice_number}`,
        sourceType: 'AdjustmentNote',
        sourceId: note._id,
        actorUserId,
        lines: journalLines,
        session,
      });

      await recordAuditLog({
        tenantId,
        branchId: invoice.branch_id,
        userId: actorUserId,
        module: 'sales_purchases',
        action: 'create_credit_note',
        entityType: 'AdjustmentNote',
        entityId: note._id,
        summary: `Issued credit note ${noteNumber} (${totalAmount}) against ${invoice.invoice_number}`,
        session,
      });

      return note.toJSON();
    }

    // Debit Note against Purchase Bill
    if (!isValidObjectId(target_bill_id)) {
      throw new AppError('Invalid target_bill_id', 400, 'INVALID_OBJECT_ID');
    }
    const bq = PurchaseBill.findOne({
      _id: toObjectId(target_bill_id),
      tenant_id: toObjectId(tenantId),
    });
    if (session) bq.session(session);
    const bill = await bq;

    if (!bill) {
      throw new AppError('Target purchase bill not found in this tenant', 404, 'BILL_NOT_FOUND');
    }
    if (branchScope && !sameObjectId(bill.branch_id, branchScope)) {
      throw new AppError('Forbidden: target bill belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (payload.party_id && !sameObjectId(payload.party_id, bill.party_id)) {
      throw new AppError('party_id does not match the target bill vendor', 400, 'PARTY_MISMATCH');
    }
    if (bill.status === 'draft' || bill.status === 'cancelled') {
      throw new AppError('Cannot issue debit note against a draft or cancelled bill', 400, 'INVALID_TARGET_STATUS');
    }
    if (totalAmount > round2(bill.outstanding_amount + 0.01)) {
      throw new AppError(
        `Debit note amount (${totalAmount}) exceeds bill outstanding balance (${bill.outstanding_amount})`,
        400,
        'ADJUSTMENT_EXCEEDS_BALANCE'
      );
    }

    const cgst = bill.is_intra_state ? round2(taxAmount / 2) : 0;
    const sgst = bill.is_intra_state ? round2(taxAmount - cgst) : 0;
    const igst = bill.is_intra_state ? 0 : taxAmount;

    const prefix = settings.number_prefixes?.debit_note || 'DN-';
    const noteNumber = await generateDocumentNumber(tenantId, 'debit_note', prefix, session);

    const [note] = await AdjustmentNote.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          branch_id: bill.branch_id,
          note_type: 'debit_note',
          target_type: 'PurchaseBill',
          target_bill_id: bill._id,
          party_id: bill.party_id,
          note_number: noteNumber,
          note_date: payload.note_date || new Date(),
          reason: String(reason).trim(),
          subtotal: baseAmount,
          cgst_amount: cgst,
          sgst_amount: sgst,
          igst_amount: igst,
          tax_amount: taxAmount,
          total_amount: totalAmount,
          status: 'posted',
          created_by: toObjectId(actorUserId),
        },
      ],
      createOpts
    );

    bill.debited_amount = round2(bill.debited_amount + totalAmount);
    bill.outstanding_amount = round2(Math.max(0, bill.outstanding_amount - totalAmount));
    if (bill.outstanding_amount <= 0.01) {
      bill.outstanding_amount = 0;
      bill.status = 'paid';
    } else if (bill.paid_amount > 0 || bill.debited_amount > 0) {
      bill.status = 'partially_paid';
    }
    await bill.save(createOpts);

    const journalLines = [
      {
        account_code: '2001',
        debit_amount: totalAmount,
        credit_amount: 0,
        description: `Debit note ${noteNumber} adjusted against ${bill.bill_number}`,
        party_id: bill.party_id,
      },
      {
        account_code: '5001',
        debit_amount: 0,
        credit_amount: baseAmount,
        description: `Purchase cost reversal - ${noteNumber}`,
      },
    ];
    if (taxAmount > 0) {
      journalLines.push({
        account_code: '1103',
        debit_amount: 0,
        credit_amount: taxAmount,
        description: `Input GST (ITC) reversal - ${noteNumber}`,
      });
    }

    await createAndPostSystemJournal({
      tenantId,
      branchId: bill.branch_id,
      entryDate: note.note_date,
      voucherType: 'DebitNote',
      narration: `Debit Note ${noteNumber} against ${bill.bill_number}`,
      sourceType: 'AdjustmentNote',
      sourceId: note._id,
      actorUserId,
      lines: journalLines,
      session,
    });

    await recordAuditLog({
      tenantId,
      branchId: bill.branch_id,
      userId: actorUserId,
      module: 'sales_purchases',
      action: 'create_debit_note',
      entityType: 'AdjustmentNote',
      entityId: note._id,
      summary: `Issued debit note ${noteNumber} (${totalAmount}) against ${bill.bill_number}`,
      session,
    });

    return note.toJSON();
  });
}

/**
 * Lists adjustment notes for a tenant (optionally scoped to a branch and `note_type`),
 * sorted newest first with party and target invoice/bill references populated.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch filter for branch-restricted users.
 * @param {object} [params.queryParams={}] - Optional query filters (`note_type`).
 * @returns {Promise<Array<object>>} Serialized AdjustmentNote records.
 */
export async function listAdjustmentNotes({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  if (queryParams.note_type) filter.note_type = queryParams.note_type;

  const notes = await AdjustmentNote.find(filter)
    .populate({ path: 'party_id', select: 'party_name party_type GSTIN PAN state' })
    .populate({ path: 'target_invoice_id', select: 'invoice_number grand_total' })
    .populate({ path: 'target_bill_id', select: 'bill_number grand_total' })
    .sort({ note_date: -1, createdAt: -1 });

  return notes.map((n) => n.toJSON());
}
