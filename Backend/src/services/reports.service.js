/**
 * @file Reporting service providing operational travel reports, sales/purchase registers,
 * financial transaction/commission summaries, double-entry accounting statements (Trial Balance,
 * P&L, Balance Sheet, Cash/Bank, Account Ledger) reconciled strictly from posted journals,
 * and GST / TCS / TDS tax compliance reports, plus RFC-4180 CSV serialization.
 */

import { AppError } from '../utils/AppError.js';
import { buildDateRangeFilter } from '../utils/financialYear.js';
import { round2 } from '../utils/numbers.js';
import { isValidObjectId, toObjectId } from '../utils/objectId.js';
import { Account } from '../models/account.model.js';
import { AdjustmentNote } from '../models/adjustmentNote.model.js';
import { Booking } from '../models/booking.model.js';
import { BookingPassenger } from '../models/bookingPassenger.model.js';
import { BookingService } from '../models/bookingService.model.js';
import { Commission } from '../models/commission.model.js';
import { Enquiry } from '../models/enquiry.model.js';
import { FinancialTransaction } from '../models/financialTransaction.model.js';
import { JournalLine } from '../models/journalLine.model.js';
import { PurchaseBill } from '../models/purchaseBill.model.js';
import { Quotation } from '../models/quotation.model.js';
import { SalesInvoice } from '../models/salesInvoice.model.js';

/**
 * Build a standard tenant/branch/date-range MongoDB `$match` filter for report aggregations.
 * Branch-scoped users are pinned to `branchScope`; multi-branch users may optionally filter
 * by `queryParams.branch_id`.
 *
 * @param {string} tenantId - Tenant identifier.
 * @param {string|null} branchScope - Enforced branch restriction.
 * @param {object} [queryParams={}] - Query parameters containing optional `branch_id` and date bounds.
 * @param {string|null} [dateField=null] - Document date field name to apply date range filtering on.
 * @returns {object} MongoDB filter object.
 */
function buildScope(tenantId, branchScope, queryParams = {}, dateField = null) {
  const match = { tenant_id: toObjectId(tenantId) };
  if (branchScope) {
    match.branch_id = toObjectId(branchScope);
  } else if (queryParams.branch_id && isValidObjectId(queryParams.branch_id)) {
    match.branch_id = toObjectId(queryParams.branch_id);
  }
  if (dateField) {
    const range = buildDateRangeFilter(queryParams);
    if (range) match[dateField] = range;
  }
  return match;
}

/**
 * Serialize an array of flat report row objects into an RFC-4180 CSV string, escaping commas,
 * double-quotes, and newlines.
 *
 * @param {Array<object>} [rows=[]] - Report rows sharing consistent keys.
 * @returns {string} CSV content or empty string when `rows` is empty.
 */
export function rowsToCsv(rows = []) {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const escape = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escape(row[h])).join(','));
  }
  return lines.join('\n');
}

// ---------- Travel Reports ----------
/**
 * Generate the Enquiry pipeline report with customer names and passenger counts.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[], total_count: number }>}
 */
export async function getEnquiryReport({ tenantId, branchScope, queryParams }) {
  const match = buildScope(tenantId, branchScope, queryParams, 'enquiry_date');
  const rows = await Enquiry.aggregate([
    { $match: match },
    { $lookup: { from: 'parties', localField: 'party_id', foreignField: '_id', as: 'party' } },
    { $unwind: { path: '$party', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        enquiry_id: '$_id',
        enquiry_number: 1,
        enquiry_date: 1,
        customer_name: '$party.party_name',
        destination: 1,
        enquiry_status: 1,
        adult_count: 1,
        child_count: 1,
      },
    },
    { $sort: { enquiry_date: -1 } },
  ]);
  return { rows, total_count: rows.length };
}

/**
 * Generate the Quotation summary report with customer names, tax totals, and aggregate value.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[], total_count: number, total_value: number }>}
 */
export async function getQuotationReport({ tenantId, branchScope, queryParams }) {
  const match = buildScope(tenantId, branchScope, queryParams, 'quotation_date');
  const rows = await Quotation.aggregate([
    { $match: match },
    { $lookup: { from: 'parties', localField: 'party_id', foreignField: '_id', as: 'party' } },
    { $unwind: { path: '$party', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        quotation_id: '$_id',
        quotation_number: 1,
        revision_number: 1,
        quotation_date: 1,
        customer_name: '$party.party_name',
        quotation_status: 1,
        subtotal: 1,
        total_tax: 1,
        total_amount: 1,
      },
    },
    { $sort: { quotation_date: -1 } },
  ]);
  const totalValue = round2(rows.reduce((s, r) => s + Number(r.total_amount || 0), 0));
  return { rows, total_count: rows.length, total_value: totalValue };
}

/**
 * Generate the Booking register report with optional `booking_status` filtering and total value.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[], total_count: number, total_booking_value: number }>}
 */
export async function getBookingReport({ tenantId, branchScope, queryParams }) {
  const match = buildScope(tenantId, branchScope, queryParams, 'booking_date');
  if (queryParams.booking_status) match.booking_status = queryParams.booking_status;
  const rows = await Booking.aggregate([
    { $match: match },
    { $lookup: { from: 'parties', localField: 'party_id', foreignField: '_id', as: 'party' } },
    { $unwind: { path: '$party', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        booking_id: '$_id',
        booking_number: 1,
        booking_date: 1,
        customer_name: '$party.party_name',
        destination: 1,
        booking_status: 1,
        total_amount: 1,
        amount_paid: 1,
        balance_amount: 1,
      },
    },
    { $sort: { booking_date: -1 } },
  ]);
  return {
    rows,
    total_count: rows.length,
    total_booking_value: round2(rows.reduce((s, r) => s + Number(r.total_amount || 0), 0)),
  };
}

/**
 * Aggregate booking counts, gross value, paid amounts, and balances grouped by `booking_status`.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[] }>}
 */
export async function getBookingStatusReport({ tenantId, branchScope, queryParams }) {
  const match = buildScope(tenantId, branchScope, queryParams, 'booking_date');
  const rows = await Booking.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$booking_status',
        count: { $sum: 1 },
        total_amount: { $sum: '$total_amount' },
        amount_paid: { $sum: '$amount_paid' },
        balance_amount: { $sum: '$balance_amount' },
      },
    },
    {
      $project: {
        _id: 0,
        booking_status: '$_id',
        count: 1,
        total_amount: { $round: ['$total_amount', 2] },
        amount_paid: { $round: ['$amount_paid', 2] },
        balance_amount: { $round: ['$balance_amount', 2] },
      },
    },
  ]);
  return { rows };
}

/**
 * Aggregate booking services by `service_type`, comparing total cost against selling total
 * and tax to estimate service-category margins.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[] }>}
 */
export async function getServiceWiseBookingReport({ tenantId, branchScope, queryParams }) {
  const bookingMatch = buildScope(tenantId, branchScope, queryParams, 'booking_date');
  const rows = await BookingService.aggregate([
    {
      $lookup: {
        from: 'bookings',
        localField: 'booking_id',
        foreignField: '_id',
        as: 'booking',
      },
    },
    { $unwind: '$booking' },
    {
      $match: {
        'booking.tenant_id': bookingMatch.tenant_id,
        ...(bookingMatch.branch_id ? { 'booking.branch_id': bookingMatch.branch_id } : {}),
        ...(bookingMatch.booking_date ? { 'booking.booking_date': bookingMatch.booking_date } : {}),
      },
    },
    {
      $group: {
        _id: '$service_type',
        service_count: { $sum: 1 },
        total_cost: { $sum: { $multiply: ['$cost_price', '$quantity'] } },
        total_selling: { $sum: '$total_amount' },
        total_tax: { $sum: '$tax_amount' },
      },
    },
    {
      $project: {
        _id: 0,
        service_type: '$_id',
        service_count: 1,
        total_cost: { $round: ['$total_cost', 2] },
        total_selling: { $round: ['$total_selling', 2] },
        total_tax: { $round: ['$total_tax', 2] },
        estimated_margin: { $round: [{ $subtract: ['$total_selling', '$total_cost'] }, 2] },
      },
    },
    { $sort: { total_selling: -1 } },
  ]);
  return { rows };
}

/**
 * List passenger manifest details joined with booking numbers across filtered bookings.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[], total_count: number }>}
 */
export async function getPassengerReport({ tenantId, branchScope, queryParams }) {
  const bookingMatch = buildScope(tenantId, branchScope, queryParams, 'booking_date');
  const rows = await BookingPassenger.aggregate([
    {
      $lookup: {
        from: 'bookings',
        localField: 'booking_id',
        foreignField: '_id',
        as: 'booking',
      },
    },
    { $unwind: '$booking' },
    {
      $match: {
        'booking.tenant_id': bookingMatch.tenant_id,
        ...(bookingMatch.branch_id ? { 'booking.branch_id': bookingMatch.branch_id } : {}),
        ...(bookingMatch.booking_date ? { 'booking.booking_date': bookingMatch.booking_date } : {}),
      },
    },
    {
      $project: {
        _id: 0,
        passenger_id: '$_id',
        booking_number: '$booking.booking_number',
        passenger_name: 1,
        passenger_type: 1,
        nationality: 1,
        passport_number: 1,
        passport_expiry: 1,
      },
    },
  ]);
  return { rows, total_count: rows.length };
}

/**
 * Aggregate monthly booking revenue, taxes, and collections excluding cancelled bookings.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[] }>}
 */
export async function getTravelRevenueReport({ tenantId, branchScope, queryParams }) {
  const match = buildScope(tenantId, branchScope, queryParams, 'booking_date');
  match.booking_status = { $ne: 'cancelled' };
  const rows = await Booking.aggregate([
    { $match: match },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m', date: '$booking_date' } },
        booking_count: { $sum: 1 },
        gross_revenue: { $sum: '$total_amount' },
        taxes: { $sum: '$taxes' },
        collected: { $sum: '$amount_paid' },
      },
    },
    {
      $project: {
        _id: 0,
        month: '$_id',
        booking_count: 1,
        gross_revenue: { $round: ['$gross_revenue', 2] },
        taxes: { $round: ['$taxes', 2] },
        collected: { $round: ['$collected', 2] },
      },
    },
    { $sort: { month: 1 } },
  ]);
  return { rows };
}

// ---------- Sales & Purchase Reports ----------
/**
 * Generate the Sales Invoice register with optional `outstanding_only` filtering and totals.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[], totals: { grand_total: number, outstanding_amount: number } }>}
 */
export async function getSalesRegister({ tenantId, branchScope, queryParams }) {
  const match = buildScope(tenantId, branchScope, queryParams, 'invoice_date');
  if (queryParams.outstanding_only === 'true') {
    match.outstanding_amount = { $gt: 0 };
    match.invoice_status = { $nin: ['draft', 'cancelled'] };
  }
  const rows = await SalesInvoice.aggregate([
    { $match: match },
    { $lookup: { from: 'parties', localField: 'party_id', foreignField: '_id', as: 'party' } },
    { $unwind: { path: '$party', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        invoice_id: '$_id',
        invoice_number: 1,
        invoice_date: 1,
        due_date: 1,
        customer_name: '$party.party_name',
        taxable_amount: 1,
        total_tax: 1,
        tcs_amount: 1,
        grand_total: 1,
        amount_paid: 1,
        credited_amount: 1,
        outstanding_amount: 1,
        invoice_status: 1,
      },
    },
    { $sort: { invoice_date: -1 } },
  ]);
  return {
    rows,
    totals: {
      grand_total: round2(rows.reduce((s, r) => s + r.grand_total, 0)),
      outstanding_amount: round2(rows.reduce((s, r) => s + r.outstanding_amount, 0)),
    },
  };
}

/**
 * Generate the Purchase Bill register with optional `outstanding_only` filtering and totals.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[], totals: { grand_total: number, outstanding_amount: number } }>}
 */
export async function getPurchaseRegister({ tenantId, branchScope, queryParams }) {
  const match = buildScope(tenantId, branchScope, queryParams, 'bill_date');
  if (queryParams.outstanding_only === 'true') {
    match.outstanding_amount = { $gt: 0 };
    match.status = { $nin: ['draft', 'cancelled'] };
  }
  const rows = await PurchaseBill.aggregate([
    { $match: match },
    { $lookup: { from: 'parties', localField: 'party_id', foreignField: '_id', as: 'party' } },
    { $unwind: { path: '$party', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        bill_id: '$_id',
        bill_number: 1,
        bill_date: 1,
        due_date: 1,
        vendor_name: '$party.party_name',
        taxable_amount: 1,
        total_tax: 1,
        tds_amount: 1,
        grand_total: 1,
        net_payable_amount: 1,
        paid_amount: 1,
        debited_amount: 1,
        outstanding_amount: 1,
        status: 1,
      },
    },
    { $sort: { bill_date: -1 } },
  ]);
  return {
    rows,
    totals: {
      grand_total: round2(rows.reduce((s, r) => s + r.grand_total, 0)),
      outstanding_amount: round2(rows.reduce((s, r) => s + r.outstanding_amount, 0)),
    },
  };
}

/**
 * Aggregate non-cancelled invoice or purchase bill totals and outstanding balances per party.
 *
 * @param {object} params
 * @param {'customer'|'vendor'} params.kind - Selects `SalesInvoice` for `'customer'` or `PurchaseBill` otherwise.
 * @returns {Promise<{ rows: object[] }>}
 */
export async function getPartyWiseSummary({ tenantId, branchScope, queryParams, kind }) {
  const Model = kind === 'customer' ? SalesInvoice : PurchaseBill;
  const dateField = kind === 'customer' ? 'invoice_date' : 'bill_date';
  const match = buildScope(tenantId, branchScope, queryParams, dateField);
  if (kind === 'customer') match.invoice_status = { $ne: 'cancelled' };
  else match.status = { $ne: 'cancelled' };

  const rows = await Model.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$party_id',
        document_count: { $sum: 1 },
        total_amount: { $sum: '$grand_total' },
        outstanding_amount: { $sum: '$outstanding_amount' },
      },
    },
    { $lookup: { from: 'parties', localField: '_id', foreignField: '_id', as: 'party' } },
    { $unwind: { path: '$party', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        party_id: '$_id',
        party_name: '$party.party_name',
        document_count: 1,
        total_amount: { $round: ['$total_amount', 2] },
        outstanding_amount: { $round: ['$outstanding_amount', 2] },
      },
    },
    { $sort: { total_amount: -1 } },
  ]);
  return { rows };
}

// ---------- Financial Reports ----------
/**
 * List posted `FinancialTransaction` entries with allocated/unallocated balances and total amount.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[], total_amount: number }>}
 */
export async function getFinancialTransactionReport({ tenantId, branchScope, queryParams }) {
  const match = buildScope(tenantId, branchScope, queryParams, 'transaction_date');
  match.status = 'posted';
  if (queryParams.transaction_type) match.transaction_type = queryParams.transaction_type;

  const rows = await FinancialTransaction.aggregate([
    { $match: match },
    { $lookup: { from: 'parties', localField: 'party_id', foreignField: '_id', as: 'party' } },
    { $unwind: { path: '$party', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        transaction_id: '$_id',
        transaction_number: 1,
        transaction_type: 1,
        transaction_date: 1,
        party_name: '$party.party_name',
        payment_mode: 1,
        amount: 1,
        tax_amount: 1,
        total_amount: 1,
        allocated_amount: 1,
        unallocated_amount: 1,
      },
    },
    { $sort: { transaction_date: -1 } },
  ]);
  return {
    rows,
    total_amount: round2(rows.reduce((s, r) => s + r.total_amount, 0)),
  };
}

/**
 * List agent/employee commission records with settled and pending amounts.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[] }>}
 */
export async function getCommissionReport({ tenantId, branchScope, queryParams }) {
  const match = buildScope(tenantId, branchScope, queryParams, 'createdAt');
  const rows = await Commission.aggregate([
    { $match: match },
    { $lookup: { from: 'bookings', localField: 'booking_id', foreignField: '_id', as: 'booking' } },
    { $unwind: { path: '$booking', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        commission_id: '$_id',
        commission_number: 1,
        booking_number: '$booking.booking_number',
        beneficiary_type: 1,
        commission_basis: 1,
        commission_amount: 1,
        settled_amount: 1,
        pending_amount: 1,
        status: 1,
      },
    },
    { $sort: { commission_number: -1 } },
  ]);
  return { rows };
}

// ---------- Accounting & Tax Reports (Reconciled from Posted Journals) ----------
/**
 * Compute opening, period-movement, and closing balances for every active account in the
 * Chart of Accounts strictly from `posted` `JournalLine`/`JournalEntry` records.
 * When a start date filter is active:
 * - Real accounts (Asset, Liability, Equity) roll prior-period posted movements into opening balances.
 * - Nominal accounts (Income, Expense) roll their net prior-period profit/loss into Retained Earnings (`3002`)
 *   so opening Trial Balance remains balanced across financial years.
 * - Any imbalance in static `opening_balance` entries is surfaced via a synthetic `3099` Opening Balance
 *   Equity offset row so double-entry totals reconcile transparently.
 *
 * @param {string} tenantId - Tenant identifier.
 * @param {string|null} branchScope - Enforced branch restriction.
 * @param {object} [queryParams={}] - Optional `branch_id` and date range filters.
 * @returns {Promise<Array<object>>} Per-account opening, period, and closing debit/credit rows.
 */
async function aggregatePostedAccountBalances(tenantId, branchScope, queryParams = {}) {
  const tid = toObjectId(tenantId);
  const branchId = branchScope
    ? toObjectId(branchScope)
    : queryParams.branch_id && isValidObjectId(queryParams.branch_id)
      ? toObjectId(queryParams.branch_id)
      : null;

  const dateRange = buildDateRangeFilter(queryParams);
  const entryMatch = {
    'entry.tenant_id': tid,
    'entry.status': 'posted',
    ...(branchId ? { 'entry.branch_id': branchId } : {}),
    ...(dateRange ? { 'entry.entry_date': dateRange } : {}),
  };

  const priorDateStart = dateRange?.$gte || null;
  const priorMatch = priorDateStart
    ? {
        'entry.tenant_id': tid,
        'entry.status': 'posted',
        ...(branchId ? { 'entry.branch_id': branchId } : {}),
        'entry.entry_date': { $lt: priorDateStart },
      }
    : null;

  const aggregateByEntryMatch = (matchFilter) =>
    JournalLine.aggregate([
      {
        $lookup: {
          from: 'journal_entries',
          localField: 'journal_entry_id',
          foreignField: '_id',
          as: 'entry',
        },
      },
      { $unwind: '$entry' },
      { $match: matchFilter },
      {
        $group: {
          _id: '$account_id',
          debit: { $sum: '$debit_amount' },
          credit: { $sum: '$credit_amount' },
        },
      },
    ]);

  const [accounts, movements, priorMovements] = await Promise.all([
    Account.find({ tenant_id: tid, status: 'active' }).sort({ account_code: 1 }),
    aggregateByEntryMatch(entryMatch),
    priorMatch ? aggregateByEntryMatch(priorMatch) : Promise.resolve([]),
  ]);

  const moveMap = new Map(movements.map((m) => [String(m._id), m]));
  const priorMap = new Map(priorMovements.map((m) => [String(m._id), m]));

  // Carry forward prior-period nominal (Income - Expense) profit/loss into Retained Earnings (3002)
  let priorNominalNetProfit = 0;
  let retainedEarningsAccId = null;
  let fallbackEquityAccId = null;

  for (const acc of accounts) {
    if (acc.account_code === '3002') retainedEarningsAccId = String(acc._id);
    if (!fallbackEquityAccId && acc.account_type === 'Equity') fallbackEquityAccId = String(acc._id);

    if (priorMatch && ['Income', 'Expense'].includes(acc.account_type)) {
      const pm = priorMap.get(String(acc._id));
      if (pm) {
        priorNominalNetProfit = round2(priorNominalNetProfit + (Number(pm.credit || 0) - Number(pm.debit || 0)));
      }
    }
  }
  const targetRetainedId = retainedEarningsAccId || fallbackEquityAccId;

  let totalStaticOpeningDr = 0;
  let totalStaticOpeningCr = 0;
  for (const acc of accounts) {
    const staticOpening = Number(acc.opening_balance || 0);
    if (staticOpening === 0) continue;
    if (acc.normal_balance === 'Debit') {
      totalStaticOpeningDr = round2(totalStaticOpeningDr + staticOpening);
    } else {
      totalStaticOpeningCr = round2(totalStaticOpeningCr + staticOpening);
    }
  }
  const staticOpeningDiff = round2(totalStaticOpeningDr - totalStaticOpeningCr);

  const mapped = accounts.map((acc) => {
    const accIdStr = String(acc._id);
    const mv = moveMap.get(accIdStr) || { debit: 0, credit: 0 };
    const pm = priorMap.get(accIdStr) || { debit: 0, credit: 0 };
    const staticOpening = Number(acc.opening_balance || 0);

    let openingDebit = acc.normal_balance === 'Debit' ? staticOpening : 0;
    let openingCredit = acc.normal_balance === 'Credit' ? staticOpening : 0;

    if (priorMatch && ['Asset', 'Liability', 'Equity'].includes(acc.account_type)) {
      openingDebit = round2(openingDebit + Number(pm.debit || 0));
      openingCredit = round2(openingCredit + Number(pm.credit || 0));
    }

    if (priorMatch && targetRetainedId === accIdStr && priorNominalNetProfit !== 0) {
      if (priorNominalNetProfit > 0) {
        openingCredit = round2(openingCredit + priorNominalNetProfit);
      } else {
        openingDebit = round2(openingDebit + Math.abs(priorNominalNetProfit));
      }
    }

    const netOpening = round2(openingDebit - openingCredit);
    const normalizedOpeningDebit = netOpening > 0 ? netOpening : 0;
    const normalizedOpeningCredit = netOpening < 0 ? round2(Math.abs(netOpening)) : 0;

    const periodDebit = round2(mv.debit || 0);
    const periodCredit = round2(mv.credit || 0);
    const totalDebit = round2(normalizedOpeningDebit + periodDebit);
    const totalCredit = round2(normalizedOpeningCredit + periodCredit);
    const net = round2(totalDebit - totalCredit);

    return {
      account_id: acc._id,
      account_code: acc.account_code,
      account_name: acc.account_name,
      account_type: acc.account_type,
      account_group: acc.account_group,
      normal_balance: acc.normal_balance,
      opening_balance:
        acc.normal_balance === 'Credit'
          ? round2(normalizedOpeningCredit - normalizedOpeningDebit)
          : round2(normalizedOpeningDebit - normalizedOpeningCredit),
      opening_debit: normalizedOpeningDebit,
      opening_credit: normalizedOpeningCredit,
      period_debit: periodDebit,
      period_credit: periodCredit,
      closing_debit: net > 0 ? net : 0,
      closing_credit: net < 0 ? round2(Math.abs(net)) : 0,
      net_balance: net,
    };
  });

  if (Math.abs(staticOpeningDiff) > 0.01) {
    const offsetDr = staticOpeningDiff < 0 ? round2(Math.abs(staticOpeningDiff)) : 0;
    const offsetCr = staticOpeningDiff > 0 ? staticOpeningDiff : 0;
    mapped.push({
      account_id: 'opening-balance-equity',
      account_code: '3099',
      account_name: 'Opening Balance Equity',
      account_type: 'Equity',
      account_group: 'Capital Account',
      normal_balance: 'Credit',
      opening_balance: staticOpeningDiff,
      opening_debit: offsetDr,
      opening_credit: offsetCr,
      period_debit: 0,
      period_credit: 0,
      closing_debit: offsetDr,
      closing_credit: offsetCr,
      net_balance: round2(offsetDr - offsetCr),
    });
  }

  return mapped;
}

/**
 * Generate the Trial Balance report from non-zero posted account balances and verify
 * opening, period, and closing debit/credit equilibrium within a 0.05 rounding tolerance.
 *
 * @param {object} params
 * @returns {Promise<{ rows: object[], totals: object }>}
 */
export async function getTrialBalanceReport({ tenantId, branchScope, queryParams }) {
  const rows = await aggregatePostedAccountBalances(tenantId, branchScope, queryParams);
  const nonZero = rows.filter(
    (r) =>
      r.opening_debit !== 0 ||
      r.opening_credit !== 0 ||
      r.period_debit !== 0 ||
      r.period_credit !== 0 ||
      r.closing_debit !== 0 ||
      r.closing_credit !== 0
  );
  const totalOpeningDebit = round2(nonZero.reduce((s, r) => s + r.opening_debit, 0));
  const totalOpeningCredit = round2(nonZero.reduce((s, r) => s + r.opening_credit, 0));
  const totalPeriodDebit = round2(nonZero.reduce((s, r) => s + r.period_debit, 0));
  const totalPeriodCredit = round2(nonZero.reduce((s, r) => s + r.period_credit, 0));
  const totalClosingDebit = round2(nonZero.reduce((s, r) => s + r.closing_debit, 0));
  const totalClosingCredit = round2(nonZero.reduce((s, r) => s + r.closing_credit, 0));

  const isOpeningBalanced = Math.abs(totalOpeningDebit - totalOpeningCredit) <= 0.05;
  const isPeriodBalanced = Math.abs(totalPeriodDebit - totalPeriodCredit) <= 0.05;
  const isClosingBalanced = Math.abs(totalClosingDebit - totalClosingCredit) <= 0.05;

  return {
    rows: nonZero,
    totals: {
      opening_debit: totalOpeningDebit,
      opening_credit: totalOpeningCredit,
      period_debit: totalPeriodDebit,
      period_credit: totalPeriodCredit,
      closing_debit: totalClosingDebit,
      closing_credit: totalClosingCredit,
      is_opening_balanced: isOpeningBalanced,
      is_period_balanced: isPeriodBalanced,
      is_closing_balanced: isClosingBalanced,
      is_balanced: isOpeningBalanced && isPeriodBalanced && isClosingBalanced,
    },
  };
}

/**
 * Generate the Profit & Loss statement for the filtered period from Income and Expense accounts.
 *
 * @param {object} params
 * @returns {Promise<{ income: object[], expenses: object[], total_income: number, total_expenses: number, net_profit: number }>}
 */
export async function getProfitAndLossReport({ tenantId, branchScope, queryParams }) {
  const rows = await aggregatePostedAccountBalances(tenantId, branchScope, queryParams);
  const incomeAccounts = rows
    .filter((r) => r.account_type === 'Income')
    .map((r) => ({ ...r, amount: round2(r.period_credit - r.period_debit) }));
  const expenseAccounts = rows
    .filter((r) => r.account_type === 'Expense')
    .map((r) => ({ ...r, amount: round2(r.period_debit - r.period_credit) }));

  const totalIncome = round2(incomeAccounts.reduce((s, r) => s + r.amount, 0));
  const totalExpenses = round2(expenseAccounts.reduce((s, r) => s + r.amount, 0));
  const netProfit = round2(totalIncome - totalExpenses);

  return {
    income: incomeAccounts,
    expenses: expenseAccounts,
    total_income: totalIncome,
    total_expenses: totalExpenses,
    net_profit: netProfit,
  };
}

/**
 * Generate the Balance Sheet statement combining closing Asset, Liability, and Equity balances
 * with current-period `net_profit` from P&L, and assert `Assets == Liabilities + Equity`.
 *
 * @param {object} params
 * @returns {Promise<object>} Balance sheet sections, totals, and `is_balanced` indicator.
 */
export async function getBalanceSheetReport({ tenantId, branchScope, queryParams }) {
  const rows = await aggregatePostedAccountBalances(tenantId, branchScope, queryParams);
  const pnl = await getProfitAndLossReport({ tenantId, branchScope, queryParams });

  const assets = rows
    .filter((r) => r.account_type === 'Asset')
    .map((r) => ({ ...r, balance: round2(r.closing_debit - r.closing_credit) }));
  const liabilities = rows
    .filter((r) => r.account_type === 'Liability')
    .map((r) => ({ ...r, balance: round2(r.closing_credit - r.closing_debit) }));
  const equity = rows
    .filter((r) => r.account_type === 'Equity')
    .map((r) => ({ ...r, balance: round2(r.closing_credit - r.closing_debit) }));

  const totalAssets = round2(assets.reduce((s, a) => s + a.balance, 0));
  const totalLiabilities = round2(liabilities.reduce((s, l) => s + l.balance, 0));
  const totalEquity = round2(equity.reduce((s, e) => s + e.balance, 0) + pnl.net_profit);

  return {
    assets,
    liabilities,
    equity,
    current_period_net_profit: pnl.net_profit,
    total_assets: totalAssets,
    total_liabilities: totalLiabilities,
    total_equity_and_profit: totalEquity,
    total_liabilities_and_equity: round2(totalLiabilities + totalEquity),
    is_balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) <= 0.05,
  };
}

/**
 * Summarize closing balances for active `Cash & Cash Equivalents` and `Bank Accounts` ledgers.
 *
 * @param {object} params
 * @returns {Promise<{ accounts: object[], total_balance: number }>}
 */
export async function getCashBankSummaryReport({ tenantId, branchScope, queryParams }) {
  const rows = await aggregatePostedAccountBalances(tenantId, branchScope, queryParams);
  const cashBankAccounts = rows.filter(
    (r) =>
      r.account_type === 'Asset' &&
      ['Cash & Cash Equivalents', 'Bank Accounts'].includes(r.account_group)
  );
  return {
    accounts: cashBankAccounts,
    total_balance: round2(
      cashBankAccounts.reduce((s, a) => s + (a.closing_debit - a.closing_credit), 0)
    ),
  };
}

/**
 * Compute operating cash inflows (receipts + customer advances) vs outflows (vendor payments,
 * vendor advances, expenses, refunds) alongside closing cash/bank balances.
 *
 * @param {object} params
 * @returns {Promise<{ operating_inflows: number, operating_outflows: number, net_cash_flow: number, closing_cash_and_bank: number }>}
 */
export async function getCashFlowReport({ tenantId, branchScope, queryParams }) {
  const tid = toObjectId(tenantId);
  const match = buildScope(tenantId, branchScope, queryParams, 'transaction_date');
  match.status = 'posted';

  const summary = await FinancialTransaction.aggregate([
    { $match: match },
    { $group: { _id: '$transaction_type', total: { $sum: '$total_amount' } } },
  ]);
  const map = new Map(summary.map((s) => [s._id, round2(s.total)]));

  const inflows = round2((map.get('receipt') || 0) + (map.get('advance_received') || 0));
  const outflows = round2(
    (map.get('payment') || 0) +
      (map.get('advance_paid') || 0) +
      (map.get('expense') || 0) +
      (map.get('refund') || 0)
  );
  const cashBank = await getCashBankSummaryReport({ tenantId: tid, branchScope, queryParams });

  return {
    operating_inflows: inflows,
    operating_outflows: outflows,
    net_cash_flow: round2(inflows - outflows),
    closing_cash_and_bank: cashBank.total_balance,
  };
}

/**
 * Generate a chronological General Ledger statement with running balances for either a single
 * account or all accounts (`accountId = 'all'`), derived strictly from posted journal lines.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} [params.accountId='all'] - Specific Account ID or `'all'`.
 * @param {string|null} params.branchScope - Enforced branch restriction.
 * @param {object} [params.queryParams={}] - Date range filter parameters.
 * @returns {Promise<object>} Ledger header balances and chronological journal line entries.
 */
export async function getAccountLedgerReport({ tenantId, accountId = 'all', branchScope, queryParams }) {
  const isAll = !accountId || String(accountId).toLowerCase() === 'all';
  let account = null;

  if (!isAll) {
    if (!isValidObjectId(accountId)) {
      throw new AppError('Invalid account_id', 400, 'INVALID_OBJECT_ID');
    }
    account = await Account.findOne({
      _id: toObjectId(accountId),
      tenant_id: toObjectId(tenantId),
    });
    if (!account) throw new AppError('Account not found', 404, 'ACCOUNT_NOT_FOUND');
  }

  const dateRange = buildDateRangeFilter(queryParams);
  const rows = await JournalLine.aggregate([
    ...(!isAll ? [{ $match: { account_id: account._id } }] : []),
    {
      $lookup: {
        from: 'journal_entries',
        localField: 'journal_entry_id',
        foreignField: '_id',
        as: 'entry',
      },
    },
    { $unwind: '$entry' },
    {
      $match: {
        'entry.tenant_id': toObjectId(tenantId),
        'entry.status': 'posted',
        ...(branchScope ? { 'entry.branch_id': toObjectId(branchScope) } : {}),
        ...(dateRange ? { 'entry.entry_date': dateRange } : {}),
      },
    },
    ...(isAll
      ? [
          {
            $lookup: {
              from: 'accounts',
              localField: 'account_id',
              foreignField: '_id',
              as: 'acc',
            },
          },
          { $unwind: { path: '$acc', preserveNullAndEmptyArrays: true } },
        ]
      : []),
    {
      $project: {
        _id: 0,
        journal_line_id: '$_id',
        account_id: 1,
        ...(isAll
          ? {
              account_code: '$acc.account_code',
              account_name: '$acc.account_name',
              account_type: '$acc.account_type',
              normal_balance: '$acc.normal_balance',
              account_opening_balance: '$acc.opening_balance',
            }
          : {}),
        entry_number: '$entry.entry_number',
        entry_date: '$entry.entry_date',
        voucher_type: '$entry.voucher_type',
        narration: '$entry.narration',
        description: 1,
        debit_amount: 1,
        credit_amount: 1,
      },
    },
    { $sort: { entry_date: 1, journal_line_id: 1 } },
  ]);

  if (isAll) {
    const runningMap = new Map();
    let totalDebit = 0;
    let totalCredit = 0;
    const ledgerRows = rows.map((r) => {
      const aid = String(r.account_id);
      if (!runningMap.has(aid)) {
        runningMap.set(aid, Number(r.account_opening_balance || 0));
      }
      const prev = runningMap.get(aid);
      const next =
        (r.normal_balance || 'Debit') === 'Debit'
          ? round2(prev + r.debit_amount - r.credit_amount)
          : round2(prev + r.credit_amount - r.debit_amount);
      runningMap.set(aid, next);
      totalDebit = round2(totalDebit + r.debit_amount);
      totalCredit = round2(totalCredit + r.credit_amount);
      return { ...r, running_balance: next };
    });

    return {
      is_all_accounts: true,
      account: { account_code: 'ALL', account_name: 'All Accounts' },
      opening_balance: 0,
      closing_balance: round2(totalDebit - totalCredit),
      total_debit: totalDebit,
      total_credit: totalCredit,
      entries: ledgerRows,
    };
  }

  let running = Number(account.opening_balance || 0);
  const ledgerRows = rows.map((r) => {
    running =
      account.normal_balance === 'Debit'
        ? round2(running + r.debit_amount - r.credit_amount)
        : round2(running + r.credit_amount - r.debit_amount);
    return { ...r, running_balance: running };
  });

  return {
    is_all_accounts: false,
    account: account.toJSON(),
    opening_balance: account.opening_balance,
    closing_balance: running,
    entries: ledgerRows,
  };
}

/**
 * Compute the GST Summary (GSTR-3B style) reconciling Output GST from non-draft/non-cancelled
 * sales invoices minus Credit Notes against Input Tax Credit (ITC) from purchase bills minus
 * Debit Notes, yielding `net_gst_payable`.
 *
 * @param {object} params
 * @returns {Promise<{ output_gst: object, input_itc: object, net_gst_payable: number }>}
 */
export async function getGstSummaryReport({ tenantId, branchScope, queryParams }) {
  const invMatch = buildScope(tenantId, branchScope, queryParams, 'invoice_date');
  invMatch.invoice_status = { $nin: ['draft', 'cancelled'] };

  const billMatch = buildScope(tenantId, branchScope, queryParams, 'bill_date');
  billMatch.status = { $nin: ['draft', 'cancelled'] };

  const noteMatch = buildScope(tenantId, branchScope, queryParams, 'note_date');
  noteMatch.status = 'posted';

  const [outAgg, inAgg, cnAgg, dnAgg] = await Promise.all([
    SalesInvoice.aggregate([
      { $match: invMatch },
      {
        $group: {
          _id: null,
          taxable: { $sum: '$taxable_amount' },
          cgst: { $sum: '$cgst_amount' },
          sgst: { $sum: '$sgst_amount' },
          igst: { $sum: '$igst_amount' },
          total_gst: { $sum: '$total_tax' },
        },
      },
    ]),
    PurchaseBill.aggregate([
      { $match: billMatch },
      {
        $group: {
          _id: null,
          taxable: { $sum: '$taxable_amount' },
          cgst: { $sum: '$cgst_amount' },
          sgst: { $sum: '$sgst_amount' },
          igst: { $sum: '$igst_amount' },
          total_gst: { $sum: '$total_tax' },
        },
      },
    ]),
    AdjustmentNote.aggregate([
      { $match: { ...noteMatch, note_type: 'credit_note' } },
      { $group: { _id: null, cgst: { $sum: '$cgst_amount' }, sgst: { $sum: '$sgst_amount' }, igst: { $sum: '$igst_amount' }, total: { $sum: '$tax_amount' } } },
    ]),
    AdjustmentNote.aggregate([
      { $match: { ...noteMatch, note_type: 'debit_note' } },
      { $group: { _id: null, cgst: { $sum: '$cgst_amount' }, sgst: { $sum: '$sgst_amount' }, igst: { $sum: '$igst_amount' }, total: { $sum: '$tax_amount' } } },
    ]),
  ]);

  const out = outAgg[0] || { taxable: 0, cgst: 0, sgst: 0, igst: 0, total_gst: 0 };
  const input = inAgg[0] || { taxable: 0, cgst: 0, sgst: 0, igst: 0, total_gst: 0 };
  const cn = cnAgg[0] || { cgst: 0, sgst: 0, igst: 0, total: 0 };
  const dn = dnAgg[0] || { cgst: 0, sgst: 0, igst: 0, total: 0 };

  const netOutput = round2(out.total_gst - cn.total);
  const netInputItc = round2(input.total_gst - dn.total);

  return {
    output_gst: {
      taxable_value: round2(out.taxable),
      cgst: round2(out.cgst - cn.cgst),
      sgst: round2(out.sgst - cn.sgst),
      igst: round2(out.igst - cn.igst),
      total: netOutput,
    },
    input_itc: {
      taxable_value: round2(input.taxable),
      cgst: round2(input.cgst - dn.cgst),
      sgst: round2(input.sgst - dn.sgst),
      igst: round2(input.igst - dn.igst),
      total: netInputItc,
    },
    net_gst_payable: round2(netOutput - netInputItc),
  };
}

/**
 * Summarize TCS collected on issued sales invoices and TDS deducted on posted purchase bills.
 *
 * @param {object} params
 * @returns {Promise<{ tcs_collected: { entries: object[], total_tcs: number }, tds_deducted: { entries: object[], total_tds: number } }>}
 */
export async function getTcsTdsSummaryReport({ tenantId, branchScope, queryParams }) {
  const invMatch = buildScope(tenantId, branchScope, queryParams, 'invoice_date');
  invMatch.invoice_status = { $nin: ['draft', 'cancelled'] };
  invMatch.tcs_amount = { $gt: 0 };

  const billMatch = buildScope(tenantId, branchScope, queryParams, 'bill_date');
  billMatch.status = { $nin: ['draft', 'cancelled'] };
  billMatch.tds_amount = { $gt: 0 };

  const [tcsRows, tdsRows] = await Promise.all([
    SalesInvoice.find(invMatch)
      .populate('party_id', 'party_name PAN')
      .select('invoice_number invoice_date taxable_amount tcs_rate tcs_amount grand_total'),
    PurchaseBill.find(billMatch)
      .populate('party_id', 'party_name PAN')
      .select('bill_number bill_date taxable_amount tds_rate tds_amount net_payable_amount'),
  ]);

  return {
    tcs_collected: {
      entries: tcsRows.map((r) => r.toJSON()),
      total_tcs: round2(tcsRows.reduce((s, r) => s + r.tcs_amount, 0)),
    },
    tds_deducted: {
      entries: tdsRows.map((r) => r.toJSON()),
      total_tds: round2(tdsRows.reduce((s, r) => s + r.tds_amount, 0)),
    },
  };
}
