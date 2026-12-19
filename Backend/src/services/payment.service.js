/**
 * @file Payment service managing the demo payment gateway workflow, booking invoice
 * auto-generation, balanced journal posting via financial transactions, receipt PDF generation,
 * and refund reversals with negative allocation records.
 */

import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { assertPositiveAmount, round2 } from '../utils/numbers.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import { generatePaymentReceiptPdf } from '../utils/pdfGenerator.js';
import { generateDocumentNumber } from '../utils/sequence.js';
import { withTransaction } from '../utils/withTransaction.js';
import { recordAuditLog } from './auditLog.service.js';
import { Booking } from '../models/booking.model.js';
import { Branch } from '../models/branch.model.js';
import { createFinancialTransactionInSession } from './financialTransaction.service.js';
import { dispatchChannelNotifications } from './notificationDelivery.service.js';
import { Party } from '../models/party.model.js';
import { SalesInvoice } from '../models/salesInvoice.model.js';
import { ensureBookingSalesInvoiceInSession } from './salesInvoice.service.js';
import { TransactionAllocation } from '../models/transactionAllocation.model.js';
import { Tenant } from '../models/tenant.model.js';
import { DEMO_PAYMENT_METHODS, Payment } from '../models/payment.model.js';
import { buildDateRangeFilter } from '../utils/financialYear.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';

const FORBIDDEN_PAYMENT_SECRET_KEYS = [
  'card_number',
  'cardnumber',
  'cvv',
  'cvc',
  'upi_pin',
  'upipin',
  'bank_password',
  'pin',
];

/**
 * Guard ensuring demo payment endpoints cannot be invoked outside `PAYMENT_MODE=demo`.
 * Prevents simulated gateway flows from executing in production payment environments.
 *
 * @throws {AppError} 403 DEMO_PAYMENT_MODE_DISABLED when demo mode is inactive.
 */
function assertDemoModeEnabled() {
  if (String(process.env.PAYMENT_MODE || '').toLowerCase() !== 'demo') {
    throw new AppError(
      'Demo payment endpoints are disabled when PAYMENT_MODE is not set to "demo"',
      403,
      'DEMO_PAYMENT_MODE_DISABLED'
    );
  }
}

/**
 * Reject payloads containing raw card numbers, CVV/CVC, PINs, or banking passwords.
 * Enforces PCI-aligned hygiene even in demo mode so sensitive secrets are never logged or persisted.
 *
 * @param {object} [payload={}] - Request payload and nested `payment_details`.
 * @throws {AppError} 400 SENSITIVE_PAYMENT_DATA_FORBIDDEN if a forbidden key is present.
 */
function rejectSensitivePaymentData(payload = {}) {
  const inspectObj = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const key of Object.keys(obj)) {
      if (FORBIDDEN_PAYMENT_SECRET_KEYS.includes(String(key).toLowerCase())) {
        throw new AppError(
          `Sensitive payment field "${key}" is forbidden`,
          400,
          'SENSITIVE_PAYMENT_DATA_FORBIDDEN'
        );
      }
    }
  };
  inspectObj(payload);
  inspectObj(payload?.payment_details);
}

/**
 * Whitelist and trim non-sensitive payment metadata (e.g., payer name, masked last-4 digits, UTR/reference).
 * Strips empty values so only meaningful reference attributes are stored.
 *
 * @param {object} [details={}] - Raw `payment_details` object from the client.
 * @returns {object} Sanitized key-value map of safe display/reference attributes.
 * @throws {AppError} 400 VALIDATION_ERROR if `card_last4` is not strictly 4 digits.
 */
function sanitizeSafePaymentDetails(details = {}) {
  if (!details || typeof details !== 'object') return {};
  const cleanStr = (v, max = 120) => String(v || '').trim().slice(0, max);
  const rawLast4 = cleanStr(details.card_last4, 16).replace(/\s+/g, '');
  if (rawLast4 && !/^\d{4}$/.test(rawLast4)) {
    throw new AppError('card_last4 must be strictly 4 digits', 400, 'VALIDATION_ERROR');
  }
  const result = {
    payer_name: cleanStr(details.payer_name, 100),
    upi_id: cleanStr(details.upi_id, 100),
    card_network: cleanStr(details.card_network, 40),
    card_last4: rawLast4,
    bank_name: cleanStr(details.bank_name, 100),
    reference_number: cleanStr(details.reference_number, 100),
    notes: cleanStr(details.notes, 250),
  };
  return Object.fromEntries(Object.entries(result).filter(([, val]) => val !== ''));
}

/**
 * Construct a compact, human-readable payment method summary for receipts and audit views.
 *
 * @param {string} paymentMethod - Selected payment mode (UPI, Credit Card, Net Banking, etc.).
 * @param {string} explicitHint - Optional caller-supplied hint overriding auto-formatting.
 * @param {object} [details={}] - Sanitized safe payment details.
 * @returns {string} Truncated display hint (max 80 chars) or empty string.
 */
function buildMethodHint(paymentMethod, explicitHint, details = {}) {
  if (explicitHint && String(explicitHint).trim()) {
    return String(explicitHint).trim().slice(0, 80);
  }
  if (paymentMethod === 'UPI' && details.upi_id) return `UPI: ${details.upi_id}`.slice(0, 80);
  if ((paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') && details.card_last4) {
    return `${details.card_network || paymentMethod} •••• ${details.card_last4}`.slice(0, 80);
  }
  if ((paymentMethod === 'Net Banking' || paymentMethod === 'Bank Transfer') && details.bank_name) {
    return `${details.bank_name}${details.reference_number ? ` · ${details.reference_number}` : ''}`.slice(0, 80);
  }
  if (details.reference_number) return `${paymentMethod} · ${details.reference_number}`.slice(0, 80);
  return '';
}

/**
 * Initiate a demo payment in `PENDING` state for a non-cancelled booking with an outstanding balance.
 * Enforces idempotency-key replay protection and 0.01 rounding tolerance against overpayments
 * so retries never create duplicate payment intents.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string|null} [params.branchScope=null] - Enforced branch restriction for branch-scoped actors.
 * @param {string} params.actorUserId - User initiating the payment.
 * @param {string|null} [params.idempotencyKey=null] - Optional client idempotency key.
 * @param {object} [params.payload={}] - Payment initiation payload (`booking_id`, `amount`, `currency`, `payment_method`, `payment_details`).
 * @returns {Promise<{ payment: object, idempotent_replay: boolean }>} Created or replayed payment record.
 */
export async function initiateDemoPayment({
  tenantId,
  branchScope = null,
  actorUserId,
  idempotencyKey = null,
  payload = {},
}) {
  assertDemoModeEnabled();
  rejectSensitivePaymentData(payload);

  const {
    booking_id,
    amount,
    currency = 'INR',
    payment_method,
    payment_method_hint = '',
    payment_details = {},
  } = payload;

  if (!isValidObjectId(booking_id)) {
    throw new AppError('Valid booking_id is required', 400, 'VALIDATION_ERROR');
  }
  if (!DEMO_PAYMENT_METHODS.includes(payment_method)) {
    throw new AppError(
      `payment_method must be one of: ${DEMO_PAYMENT_METHODS.join(', ')}`,
      400,
      'INVALID_PAYMENT_METHOD'
    );
  }

  const payAmount = assertPositiveAmount(amount, 'amount');
  const normCurrency = String(currency || 'INR').trim().toUpperCase();
  if (!['INR', 'USD', 'EUR', 'GBP', 'AED'].includes(normCurrency)) {
    throw new AppError('Unsupported currency', 400, 'INVALID_CURRENCY');
  }

  const effectiveIdemKey = idempotencyKey ? String(idempotencyKey).trim() : null;
  if (effectiveIdemKey) {
    const existing = await Payment.findOne({
      tenant_id: toObjectId(tenantId),
      idempotency_key: effectiveIdemKey,
    });
    if (existing) {
      return { payment: existing.toJSON(), idempotent_replay: true };
    }
  }

  const booking = await Booking.findOne({
    _id: toObjectId(booking_id),
    tenant_id: toObjectId(tenantId),
  });
  if (!booking) {
    throw new AppError('Booking not found in this tenant', 404, 'BOOKING_NOT_FOUND');
  }
  if (branchScope && !sameObjectId(booking.branch_id, branchScope)) {
    throw new AppError('Forbidden: booking belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  if (booking.booking_status === 'cancelled') {
    throw new AppError('Cannot initiate payment for a cancelled booking', 400, 'BOOKING_CANCELLED');
  }
  if (booking.balance_amount <= 0) {
    throw new AppError('Booking is already fully paid', 400, 'BOOKING_ALREADY_PAID');
  }
  if (payAmount > round2(booking.balance_amount + 0.01)) {
    throw new AppError(
      `Payment amount (${payAmount}) exceeds booking outstanding balance (${booking.balance_amount})`,
      400,
      'PAYMENT_EXCEEDS_OUTSTANDING'
    );
  }

  const safeDetails = sanitizeSafePaymentDetails(payment_details);
  const methodHint = buildMethodHint(payment_method, payment_method_hint, safeDetails);

  const seqRef = await generateDocumentNumber(tenantId, 'demo_payment', 'PAY-');
  const paymentReference = `${seqRef}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const payment = await Payment.create({
    tenant_id: toObjectId(tenantId),
    branch_id: booking.branch_id,
    booking_id: booking._id,
    party_id: booking.party_id,
    payment_reference: paymentReference,
    idempotency_key: effectiveIdemKey,
    payment_mode_env: 'demo',
    is_demo: true,
    payment_method,
    payment_method_hint: methodHint,
    payment_details: safeDetails,
    currency: normCurrency,
    amount: payAmount,
    refunded_amount: 0,
    status: 'PENDING', // Never trust frontend status on initiation
    created_by: toObjectId(actorUserId),
  });

  await recordAuditLog({
    tenantId,
    branchId: booking.branch_id,
    userId: actorUserId,
    module: 'financial_management',
    action: 'initiate_demo_payment',
    entityType: 'Payment',
    entityId: payment._id,
    summary: `Initiated payment ${payment.payment_reference} for booking ${booking.booking_number} (${payAmount} ${normCurrency})`,
  });

  return { payment: payment.toJSON(), idempotent_replay: false };
}

/**
 * Update a demo payment record.
 * Amount, currency, and payment method can only be changed while status is `PENDING`; once
 * finalized (`SUCCESS`, `FAILED`, `REFUNDED`), financial fields are locked and only safe reference
 * metadata/notes may be amended to preserve ledger consistency.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.paymentId - Target Payment ID.
 * @param {string|null} [params.branchScope=null] - Enforced branch restriction.
 * @param {string} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Updated payment fields and/or safe `payment_details`.
 * @returns {Promise<{ payment: object }>} Updated payment record.
 */
export async function updateDemoPayment({
  tenantId,
  paymentId,
  branchScope = null,
  actorUserId,
  payload = {},
}) {
  assertDemoModeEnabled();
  rejectSensitivePaymentData(payload);

  const payment = await Payment.findOne({
    _id: toObjectId(paymentId),
    tenant_id: toObjectId(tenantId),
  });
  if (!payment) {
    throw new AppError('Payment record not found in this tenant', 404, 'PAYMENT_NOT_FOUND');
  }
  if (branchScope && !sameObjectId(payment.branch_id, branchScope)) {
    throw new AppError('Forbidden: payment belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const isPending = payment.status === 'PENDING';

  if (!isPending) {
    if (
      (payload.amount !== undefined && round2(payload.amount) !== round2(payment.amount)) ||
      (payload.payment_method !== undefined && payload.payment_method !== payment.payment_method) ||
      (payload.status !== undefined && payload.status !== payment.status)
    ) {
      throw new AppError(
        `Cannot modify amount, mode, or status after payment is ${payment.status}; only safe reference details/notes may be edited`,
        400,
        'PAYMENT_LOCKED'
      );
    }
  }

  if (isPending) {
    if (payload.payment_method !== undefined) {
      if (!DEMO_PAYMENT_METHODS.includes(payload.payment_method)) {
        throw new AppError(
          `payment_method must be one of: ${DEMO_PAYMENT_METHODS.join(', ')}`,
          400,
          'INVALID_PAYMENT_METHOD'
        );
      }
      payment.payment_method = payload.payment_method;
    }

    if (payload.currency !== undefined) {
      const normCurrency = String(payload.currency || 'INR').trim().toUpperCase();
      if (!['INR', 'USD', 'EUR', 'GBP', 'AED'].includes(normCurrency)) {
        throw new AppError('Unsupported currency', 400, 'INVALID_CURRENCY');
      }
      payment.currency = normCurrency;
    }

    if (payload.amount !== undefined) {
      const booking = await Booking.findOne({
        _id: payment.booking_id,
        tenant_id: toObjectId(tenantId),
      });
      if (!booking || booking.booking_status === 'cancelled') {
        throw new AppError('Booking is missing or cancelled', 400, 'BOOKING_INELIGIBLE');
      }
      const nextAmount = assertPositiveAmount(payload.amount, 'amount');
      if (nextAmount > round2(booking.balance_amount + 0.01)) {
        throw new AppError(
          `Payment amount (${nextAmount}) exceeds booking outstanding balance (${booking.balance_amount})`,
          400,
          'PAYMENT_EXCEEDS_OUTSTANDING'
        );
      }
      payment.amount = nextAmount;
    }
  }

  if (payload.payment_details !== undefined) {
    payment.payment_details = sanitizeSafePaymentDetails({
      ...(payment.payment_details || {}),
      ...(payload.payment_details || {}),
    });
  }

  if (payload.payment_method_hint !== undefined || payload.payment_details !== undefined || payload.payment_method !== undefined) {
    payment.payment_method_hint = buildMethodHint(
      payment.payment_method,
      payload.payment_method_hint,
      payment.payment_details || {}
    );
  }

  await payment.save();

  await recordAuditLog({
    tenantId,
    branchId: payment.branch_id,
    userId: actorUserId,
    module: 'financial_management',
    action: 'update_demo_payment',
    entityType: 'Payment',
    entityId: payment._id,
    summary: `Updated payment ${payment.payment_reference} details (${payment.payment_method}, ${payment.amount} ${payment.currency})`,
  });

  return { payment: payment.toJSON() };
}

/**
 * Execute/finalize a `PENDING` demo payment inside a database transaction.
 * Workflow on success:
 * 1. Replay-protects already finalized payments (returns existing payment, invoice, and booking).
 * 2. Ensures a single active `SalesInvoice` exists for the booking (reusing an existing invoice on partial payments).
 * 3. Creates a `receipt` `FinancialTransaction`, allocates it to the invoice (updating invoice & booking
 *    balances), and posts a balanced Receipt journal entry.
 * 4. Marks the payment `SUCCESS` with a generated receipt number, then dispatches Email/SMS notifications
 *    outside the transaction so notification failures never roll back financial postings.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.paymentId - Target Payment ID.
 * @param {string|null} [params.branchScope=null] - Enforced branch restriction.
 * @param {string} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Simulation options (`simulate_failure`, `simulate_outcome`, `failure_reason`).
 * @returns {Promise<{ payment: object, invoice: object|null, booking: object|null, idempotent_replay: boolean }>}
 */
export async function processDemoPayment({
  tenantId,
  paymentId,
  branchScope = null,
  actorUserId,
  payload = {},
}) {
  assertDemoModeEnabled();
  rejectSensitivePaymentData(payload);

  const outcome = await withTransaction(async (session) => {
    const pq = Payment.findOne({ _id: toObjectId(paymentId), tenant_id: toObjectId(tenantId) });
    if (session) pq.session(session);
    const payment = await pq;

    if (!payment) {
      throw new AppError('Payment record not found in this tenant', 404, 'PAYMENT_NOT_FOUND');
    }
    if (branchScope && !sameObjectId(payment.branch_id, branchScope)) {
      throw new AppError('Forbidden: payment belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }

    // Idempotent replay protection for already finalized payments
    if (payment.status !== 'PENDING') {
      const existingInv = payment.invoice_id
        ? await SalesInvoice.findOne({ _id: payment.invoice_id, tenant_id: toObjectId(tenantId) })
        : null;
      const existingBooking = await Booking.findOne({
        _id: payment.booking_id,
        tenant_id: toObjectId(tenantId),
      });
      return {
        paymentDoc: payment,
        invoiceDoc: existingInv,
        bookingDoc: existingBooking,
        invoiceCreated: false,
        idempotentReplay: true,
      };
    }

    const bq = Booking.findOne({ _id: payment.booking_id, tenant_id: toObjectId(tenantId) });
    if (session) bq.session(session);
    const booking = await bq;

    if (!booking || booking.booking_status === 'cancelled') {
      throw new AppError('Booking is missing or cancelled', 400, 'BOOKING_INELIGIBLE');
    }

    const simulateFailure =
      payload?.simulate_failure === true ||
      String(payload?.simulate_outcome || '').toUpperCase() === 'FAILED';

    const opts = session ? { session } : undefined;

    if (simulateFailure) {
      payment.status = 'FAILED';
      payment.failure_reason = String(
        payload?.failure_reason || 'Payment gateway declined'
      ).trim();
      payment.processed_by = toObjectId(actorUserId);
      payment.gateway_simulation = {
        outcome: 'FAILED',
        simulated_at: new Date().toISOString(),
        demo_mode: true,
      };
      await payment.save(opts);

      await recordAuditLog({
        tenantId,
        branchId: booking.branch_id,
        userId: actorUserId,
        module: 'financial_management',
        action: 'demo_payment_failed',
        entityType: 'Payment',
        entityId: payment._id,
        summary: `Payment ${payment.payment_reference} failed (${payment.failure_reason})`,
        session,
      });

      return {
        paymentDoc: payment,
        invoiceDoc: null,
        bookingDoc: booking,
        invoiceCreated: false,
        idempotentReplay: false,
      };
    }

    if (payment.amount > round2(booking.balance_amount + 0.01)) {
      throw new AppError(
        `Payment amount (${payment.amount}) exceeds current booking outstanding (${booking.balance_amount})`,
        400,
        'PAYMENT_EXCEEDS_OUTSTANDING'
      );
    }

    // 1. Ensure single active SalesInvoice for booking (reuses existing on partial payments)
    const { invoiceDoc, created: invoiceCreated } = await ensureBookingSalesInvoiceInSession({
      tenantId,
      booking,
      actorUserId,
      session,
    });

    if (payment.amount > round2(invoiceDoc.outstanding_amount + 0.01)) {
      throw new AppError(
        `Payment amount (${payment.amount}) exceeds invoice outstanding (${invoiceDoc.outstanding_amount})`,
        400,
        'PAYMENT_EXCEEDS_INVOICE_OUTSTANDING'
      );
    }

    // 2. Create Receipt FinancialTransaction, allocate to invoice (updates invoice & booking balances), and post Receipt Journal
    const { transactionDoc } = await createFinancialTransactionInSession({
      tenantId,
      branchScope,
      actorUserId,
      payload: {
        transaction_type: 'receipt',
        party_id: booking.party_id,
        booking_id: booking._id,
        branch_id: booking.branch_id,
        payment_mode: payment.payment_method,
        amount: payment.amount,
        reference_number: payment.payment_reference,
        description: `Payment ${payment.payment_reference} for ${booking.booking_number}`,
        allocations: [
          {
            target_type: 'SalesInvoice',
            target_invoice_id: invoiceDoc._id,
            allocated_amount: payment.amount,
          },
        ],
      },
      session,
    });

    const receiptNumber = await generateDocumentNumber(tenantId, 'payment_receipt', 'RCPT-', session);

    payment.status = 'SUCCESS';
    payment.invoice_id = invoiceDoc._id;
    payment.financial_transaction_id = transactionDoc._id;
    payment.receipt_number = receiptNumber;
    payment.paid_at = new Date();
    payment.processed_by = toObjectId(actorUserId);
    payment.gateway_simulation = {
      outcome: 'SUCCESS',
      simulated_at: new Date().toISOString(),
      demo_mode: true,
    };
    await payment.save(opts);

    // Reload refreshed invoice & booking after allocation
    const refreshedInv = await (session
      ? SalesInvoice.findOne({ _id: invoiceDoc._id }).session(session)
      : SalesInvoice.findOne({ _id: invoiceDoc._id }));
    const refreshedBooking = await (session
      ? Booking.findOne({ _id: booking._id }).session(session)
      : Booking.findOne({ _id: booking._id }));

    await recordAuditLog({
      tenantId,
      branchId: booking.branch_id,
      userId: actorUserId,
      module: 'financial_management',
      action: 'demo_payment_success',
      entityType: 'Payment',
      entityId: payment._id,
      summary: `Payment ${payment.payment_reference} succeeded (${payment.amount} ${payment.currency}), Receipt ${receiptNumber}`,
      session,
    });

    return {
      paymentDoc: payment,
      invoiceDoc: refreshedInv,
      bookingDoc: refreshedBooking,
      invoiceCreated,
      idempotentReplay: false,
    };
  });

  // Dispatch Email & SMS notifications outside transaction on newly processed events
  if (!outcome.idempotentReplay) {
    const party = await Party.findOne({
      _id: outcome.paymentDoc.party_id,
      tenant_id: toObjectId(tenantId),
    });

    if (outcome.paymentDoc.status === 'SUCCESS') {
      if (outcome.invoiceCreated && outcome.invoiceDoc) {
        await dispatchChannelNotifications({
          tenantId,
          branchId: outcome.paymentDoc.branch_id,
          module: 'sales_purchases',
          templateKey: 'invoice_generated',
          eventKey: `invoice:${outcome.invoiceDoc._id}`,
          recipientEmail: party?.email || '',
          recipientPhone: party?.phone || '',
          entityType: 'SalesInvoice',
          entityId: outcome.invoiceDoc._id,
          data: {
            invoice_number: outcome.invoiceDoc.invoice_number,
            grand_total: outcome.invoiceDoc.grand_total,
            booking_number: outcome.bookingDoc?.booking_number || '-',
          },
        }).catch(() => null);
      }

      await dispatchChannelNotifications({
        tenantId,
        branchId: outcome.paymentDoc.branch_id,
        module: 'financial_management',
        templateKey: 'payment_success',
        eventKey: `payment_success:${outcome.paymentDoc._id}`,
        recipientEmail: party?.email || '',
        recipientPhone: party?.phone || '',
        entityType: 'Payment',
        entityId: outcome.paymentDoc._id,
        data: {
          receipt_number: outcome.paymentDoc.receipt_number,
          payment_reference: outcome.paymentDoc.payment_reference,
          amount: outcome.paymentDoc.amount,
          payment_method: outcome.paymentDoc.payment_method,
        },
      }).catch(() => null);
    } else if (outcome.paymentDoc.status === 'FAILED') {
      await dispatchChannelNotifications({
        tenantId,
        branchId: outcome.paymentDoc.branch_id,
        module: 'financial_management',
        templateKey: 'payment_failed',
        eventKey: `payment_failed:${outcome.paymentDoc._id}`,
        recipientEmail: party?.email || '',
        recipientPhone: party?.phone || '',
        entityType: 'Payment',
        entityId: outcome.paymentDoc._id,
        data: {
          payment_reference: outcome.paymentDoc.payment_reference,
          amount: outcome.paymentDoc.amount,
          failure_reason: outcome.paymentDoc.failure_reason,
        },
      }).catch(() => null);
    }
  }

  return {
    payment: outcome.paymentDoc.toJSON(),
    invoice: outcome.invoiceDoc ? outcome.invoiceDoc.toJSON() : null,
    booking: outcome.bookingDoc ? outcome.bookingDoc.toJSON() : null,
    idempotent_replay: outcome.idempotentReplay,
  };
}

/**
 * Refund part or all of a `SUCCESS` or `PARTIALLY_REFUNDED` payment inside a transaction.
 * Posts a `refund` `FinancialTransaction` (`refund_against_ar: true` to reverse AR/Bank), appends
 * negative `refund_reversal` `TransactionAllocation` rows against original allocations rather than
 * mutating historical rows, and recalculates invoice and booking paid/outstanding balances.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.paymentId - Payment ID to refund.
 * @param {string|null} [params.branchScope=null] - Enforced branch restriction.
 * @param {string} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Refund `amount` and `reason`.
 * @returns {Promise<{ payment: object, refund_transaction: object, refund_allocations: object[] }>}
 */
export async function refundDemoPayment({
  tenantId,
  paymentId,
  branchScope = null,
  actorUserId,
  payload = {},
}) {
  const refundAmt = assertPositiveAmount(payload.amount, 'amount');
  const reason = String(payload.reason || 'Payment refund').trim();

  return withTransaction(async (session) => {
    const pq = Payment.findOne({ _id: toObjectId(paymentId), tenant_id: toObjectId(tenantId) });
    if (session) pq.session(session);
    const payment = await pq;

    if (!payment) throw new AppError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
    if (branchScope && !sameObjectId(payment.branch_id, branchScope)) {
      throw new AppError('Forbidden: payment belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (!['SUCCESS', 'PARTIALLY_REFUNDED'].includes(payment.status)) {
      throw new AppError(
        'Only SUCCESS or PARTIALLY_REFUNDED payments can be refunded',
        400,
        'INVALID_PAYMENT_STATUS'
      );
    }

    const refundableRemaining = round2(payment.amount - payment.refunded_amount);
    if (refundAmt > round2(refundableRemaining + 0.01)) {
      throw new AppError(
        `Refund amount (${refundAmt}) exceeds remaining refundable amount (${refundableRemaining})`,
        400,
        'REFUND_EXCEEDS_PAYMENT'
      );
    }

    const opts = session ? { session } : undefined;
    const { transactionDoc } = await createFinancialTransactionInSession({
      tenantId,
      branchScope,
      actorUserId,
      payload: {
        transaction_type: 'refund',
        party_id: payment.party_id,
        booking_id: payment.booking_id,
        branch_id: payment.branch_id,
        payment_mode: payment.payment_method,
        amount: refundAmt,
        reference_number: `REF-${payment.payment_reference}`,
        description: `Refund for ${payment.payment_reference}: ${reason}`,
        refund_against_ar: true,
      },
      session,
    });

    payment.refunded_amount = round2(payment.refunded_amount + refundAmt);
    payment.status =
      payment.refunded_amount >= round2(payment.amount - 0.01)
        ? 'REFUNDED'
        : 'PARTIALLY_REFUNDED';
    await payment.save(opts);

    // Offset original TransactionAllocation records with negative refund_reversal records (preserving history)
    const createdRefundAllocations = [];
    if (payment.financial_transaction_id) {
      const origAllocQuery = TransactionAllocation.find({
        tenant_id: toObjectId(tenantId),
        transaction_id: payment.financial_transaction_id,
        allocation_type: { $ne: 'refund_reversal' },
      }).sort({ createdAt: 1 });
      if (session) origAllocQuery.session(session);
      const originalAllocations = await origAllocQuery;

      let remainingToReverse = refundAmt;
      for (const origAlloc of originalAllocations) {
        if (remainingToReverse <= 0) break;

        const existingForRefundQuery = TransactionAllocation.findOne({
          tenant_id: toObjectId(tenantId),
          source_refund_transaction_id: transactionDoc._id,
          parent_allocation_id: origAlloc._id,
        });
        if (session) existingForRefundQuery.session(session);
        const dupReversal = await existingForRefundQuery;
        if (dupReversal) continue;

        const priorRevQuery = TransactionAllocation.find({
          tenant_id: toObjectId(tenantId),
          parent_allocation_id: origAlloc._id,
          allocation_type: 'refund_reversal',
        });
        if (session) priorRevQuery.session(session);
        const priorReversals = await priorRevQuery;

        const alreadyReversed = round2(
          priorReversals.reduce((sum, rev) => sum + Math.abs(Number(rev.allocated_amount || 0)), 0)
        );
        const availableToReverse = round2(Math.max(0, origAlloc.allocated_amount - alreadyReversed));
        const reverseAmt = round2(Math.min(remainingToReverse, availableToReverse));
        if (reverseAmt <= 0) continue;

        const [revAlloc] = await TransactionAllocation.create(
          [
            {
              tenant_id: toObjectId(tenantId),
              transaction_id: origAlloc.transaction_id,
              target_type: origAlloc.target_type,
              target_invoice_id: origAlloc.target_invoice_id,
              target_bill_id: origAlloc.target_bill_id,
              allocation_type: 'refund_reversal',
              parent_allocation_id: origAlloc._id,
              source_refund_transaction_id: transactionDoc._id,
              allocated_amount: -reverseAmt,
              created_by: toObjectId(actorUserId),
            },
          ],
          opts
        );
        createdRefundAllocations.push(revAlloc.toJSON());
        remainingToReverse = round2(remainingToReverse - reverseAmt);
      }
    }

    if (payment.invoice_id) {
      const iq = SalesInvoice.findOne({ _id: payment.invoice_id, tenant_id: toObjectId(tenantId) });
      if (session) iq.session(session);
      const invoice = await iq;
      if (invoice) {
        invoice.amount_paid = round2(Math.max(0, invoice.amount_paid - refundAmt));
        invoice.outstanding_amount = round2(
          Math.max(0, invoice.grand_total - invoice.amount_paid - invoice.credited_amount)
        );
        invoice.invoice_status =
          invoice.outstanding_amount <= 0.01
            ? 'paid'
            : invoice.amount_paid > 0
              ? 'partially_paid'
              : 'issued';
        await invoice.save(opts);
      }
    }

    const bq = Booking.findOne({ _id: payment.booking_id, tenant_id: toObjectId(tenantId) });
    if (session) bq.session(session);
    const booking = await bq;
    if (booking) {
      booking.amount_paid = round2(Math.max(0, booking.amount_paid - refundAmt));
      booking.balance_amount = round2(Math.max(0, booking.total_amount - booking.amount_paid));
      await booking.save(opts);
    }

    await recordAuditLog({
      tenantId,
      branchId: payment.branch_id,
      userId: actorUserId,
      module: 'financial_management',
      action: 'refund_payment',
      entityType: 'Payment',
      entityId: payment._id,
      summary: `Refunded ${refundAmt} for payment ${payment.payment_reference} (${payment.status})`,
      session,
    });

    return {
      payment: payment.toJSON(),
      refund_transaction: transactionDoc.toJSON(),
      refund_allocations: createdRefundAllocations,
    };
  });
}

/**
 * List demo payments for a tenant with optional branch, booking, invoice, party, status, method,
 * search, and date-range filters.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string|null} [params.branchScope=null] - Enforced branch restriction.
 * @param {object} [params.queryParams={}] - Pagination, filter, and search parameters.
 * @returns {Promise<{ items: object[], pagination: object }>} Paginated payment records.
 */
export async function listPayments({ tenantId, branchScope = null, queryParams = {} }) {
  assertDemoModeEnabled();
  const filter = { tenant_id: toObjectId(tenantId) };

  if (branchScope) {
    filter.branch_id = toObjectId(branchScope);
  } else if (queryParams.branch_id && isValidObjectId(queryParams.branch_id)) {
    filter.branch_id = toObjectId(queryParams.branch_id);
  }

  if (queryParams.booking_id && isValidObjectId(queryParams.booking_id)) {
    filter.booking_id = toObjectId(queryParams.booking_id);
  }
  if (queryParams.invoice_id && isValidObjectId(queryParams.invoice_id)) {
    filter.invoice_id = toObjectId(queryParams.invoice_id);
  }
  if (queryParams.party_id && isValidObjectId(queryParams.party_id)) {
    filter.party_id = toObjectId(queryParams.party_id);
  }
  if (queryParams.status) {
    filter.status = String(queryParams.status).toUpperCase();
  }
  if (queryParams.payment_method) {
    filter.payment_method = String(queryParams.payment_method);
  }
  if (queryParams.search) {
    const regex = new RegExp(String(queryParams.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ payment_reference: regex }, { receipt_number: regex }];
  }

  const dateRange = buildDateRangeFilter(queryParams);
  if (dateRange) {
    filter.createdAt = dateRange;
  }

  const { page, limit, skip, sort } = parsePagination(queryParams, { createdAt: -1 });
  const [items, total] = await Promise.all([
    Payment.find(filter)
      .populate('booking_id', 'booking_number total_amount amount_paid balance_amount booking_status')
      .populate('invoice_id', 'invoice_number grand_total amount_paid outstanding_amount invoice_status')
      .populate('party_id', 'party_name email phone')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Payment.countDocuments(filter),
  ]);

  return {
    items: items.map((p) => p.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Fetch a single payment by ID within the tenant and optional branch scope, populated with
 * summary booking, invoice, and party references.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.paymentId - Payment ID.
 * @param {string|null} [params.branchScope=null] - Enforced branch restriction.
 * @returns {Promise<object>} Payment JSON representation.
 */
export async function getPaymentById({ tenantId, paymentId, branchScope = null }) {
  const payment = await Payment.findOne({
    _id: toObjectId(paymentId),
    tenant_id: toObjectId(tenantId),
  })
    .populate('booking_id', 'booking_number total_amount amount_paid balance_amount booking_status')
    .populate('invoice_id', 'invoice_number grand_total amount_paid outstanding_amount invoice_status')
    .populate('party_id', 'party_name email phone');

  if (!payment) throw new AppError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
  if (branchScope && !sameObjectId(payment.branch_id, branchScope)) {
    throw new AppError('Forbidden: payment belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  return payment.toJSON();
}

/**
 * List all payments recorded against a specific booking along with the booking's payment totals.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.bookingId - Booking ID.
 * @param {string|null} [params.branchScope=null] - Enforced branch restriction.
 * @returns {Promise<{ booking: object, payments: object[] }>} Booking balance summary and payment list.
 */
export async function listBookingPayments({ tenantId, bookingId, branchScope = null }) {
  const booking = await Booking.findOne({
    _id: toObjectId(bookingId),
    tenant_id: toObjectId(tenantId),
  });
  if (!booking) throw new AppError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  if (branchScope && !sameObjectId(booking.branch_id, branchScope)) {
    throw new AppError('Forbidden: booking belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const payments = await Payment.find({
    tenant_id: toObjectId(tenantId),
    booking_id: booking._id,
  })
    .populate('invoice_id', 'invoice_number grand_total outstanding_amount')
    .sort({ createdAt: -1 });

  return {
    booking: {
      booking_id: booking._id,
      booking_number: booking.booking_number,
      total_amount: booking.total_amount,
      amount_paid: booking.amount_paid,
      balance_amount: booking.balance_amount,
    },
    payments: payments.map((p) => p.toJSON()),
  };
}

/**
 * Render a downloadable PDF payment receipt for a settled payment (`SUCCESS`, `PARTIALLY_REFUNDED`,
 * or `REFUNDED`).
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.paymentId - Payment ID.
 * @param {string|null} [params.branchScope=null] - Enforced branch restriction.
 * @returns {Promise<{ buffer: Buffer, filename: string }>} PDF binary buffer and suggested filename.
 */
export async function buildPaymentReceiptPdf({ tenantId, paymentId, branchScope = null }) {
  const payment = await Payment.findOne({
    _id: toObjectId(paymentId),
    tenant_id: toObjectId(tenantId),
  });
  if (!payment) throw new AppError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
  if (branchScope && !sameObjectId(payment.branch_id, branchScope)) {
    throw new AppError('Forbidden: payment belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  if (!['SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(payment.status)) {
    throw new AppError(
      'Receipt PDF is only available for successful payments',
      400,
      'RECEIPT_UNAVAILABLE'
    );
  }

  const [tenant, branch, booking, invoice, party] = await Promise.all([
    Tenant.findOne({ _id: toObjectId(tenantId) }),
    payment.branch_id ? Branch.findOne({ _id: payment.branch_id, tenant_id: toObjectId(tenantId) }) : null,
    Booking.findOne({ _id: payment.booking_id, tenant_id: toObjectId(tenantId) }),
    payment.invoice_id
      ? SalesInvoice.findOne({ _id: payment.invoice_id, tenant_id: toObjectId(tenantId) })
      : null,
    Party.findOne({ _id: payment.party_id, tenant_id: toObjectId(tenantId) }),
  ]);

  const buffer = await generatePaymentReceiptPdf({
    tenant: tenant?.toJSON(),
    branch: branch?.toJSON() || null,
    payment: payment.toJSON(),
    booking: booking?.toJSON() || null,
    invoice: invoice?.toJSON() || null,
    party: party?.toJSON() || null,
  });

  return {
    buffer,
    filename: `${payment.receipt_number || payment.payment_reference}.pdf`,
  };
}
