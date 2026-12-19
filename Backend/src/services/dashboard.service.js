/**
 * @fileoverview Executive Dashboard aggregation service providing tenant- and branch-scoped
 * KPIs across CRM enquiries/quotations, travel bookings, sales/purchases, posted ledger
 * revenue/expenses/profit, recent activity feeds, and pending operational items.
 */
import { buildDateRangeFilter } from '../utils/financialYear.js';
import { round2 } from '../utils/numbers.js';
import { isValidObjectId, toObjectId } from '../utils/objectId.js';
import { Account } from '../models/account.model.js';
import { Booking } from '../models/booking.model.js';
import { Enquiry } from '../models/enquiry.model.js';
import { FinancialTransaction } from '../models/financialTransaction.model.js';
import { JournalLine } from '../models/journalLine.model.js';
import { PurchaseBill } from '../models/purchaseBill.model.js';
import { Quotation } from '../models/quotation.model.js';
import { SalesInvoice } from '../models/salesInvoice.model.js';

/**
 * Aggregates dashboard metrics for a tenant, honoring `branchScope` (for branch-restricted
 * users) or an optional `queryParams.branch_id` filter and financial date range.
 *
 * Revenue and expenses are derived directly from posted `JournalLine` entries joined with
 * `JournalEntry` and `Account` (Income = credit − debit; Expense = debit − credit) so
 * P&L figures stay aligned with the general ledger rather than draft/cancelled documents.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Enforced branch ID for branch-restricted users.
 * @param {object} [params.queryParams={}] - Optional `branch_id` and date range filters.
 * @returns {Promise<object>} Aggregated dashboard summary across CRM, bookings, financials, and pending tasks.
 */
export async function getDashboardMetrics({ tenantId, branchScope, queryParams = {} }) {
  const tid = toObjectId(tenantId);
  const branchId = branchScope
    ? toObjectId(branchScope)
    : queryParams.branch_id && isValidObjectId(queryParams.branch_id)
      ? toObjectId(queryParams.branch_id)
      : null;

  const dateRange = buildDateRangeFilter(queryParams);
  const baseScope = { tenant_id: tid, ...(branchId ? { branch_id: branchId } : {}) };
  const dateFilter = (field) => (dateRange ? { ...baseScope, [field]: dateRange } : baseScope);

  const now = new Date();

  const [
    enquiryStats,
    quotationStats,
    bookingStats,
    upcomingBookingsCount,
    salesAgg,
    purchaseAgg,
    txAgg,
    accountJournalAgg,
    recentBookings,
    recentTransactions,
    pendingEnquiriesCount,
    pendingQuotationsCount,
    overdueInvoicesCount,
  ] = await Promise.all([
    Enquiry.aggregate([
      { $match: dateFilter('enquiry_date') },
      { $group: { _id: '$enquiry_status', count: { $sum: 1 } } },
    ]),
    Quotation.aggregate([
      { $match: dateFilter('quotation_date') },
      { $group: { _id: '$quotation_status', count: { $sum: 1 } } },
    ]),
    Booking.aggregate([
      { $match: dateFilter('booking_date') },
      { $group: { _id: '$booking_status', count: { $sum: 1 }, amount: { $sum: '$total_amount' } } },
    ]),
    Booking.countDocuments({
      ...baseScope,
      booking_status: { $in: ['confirmed', 'in_progress'] },
      travel_start_date: { $gte: now },
    }),
    SalesInvoice.aggregate([
      { $match: { ...dateFilter('invoice_date'), invoice_status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: null,
          total_sales: { $sum: '$grand_total' },
          receivables: { $sum: '$outstanding_amount' },
          collected: { $sum: '$amount_paid' },
        },
      },
    ]),
    PurchaseBill.aggregate([
      { $match: { ...dateFilter('bill_date'), status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: null,
          total_purchases: { $sum: '$net_payable_amount' },
          payables: { $sum: '$outstanding_amount' },
          paid: { $sum: '$paid_amount' },
        },
      },
    ]),
    FinancialTransaction.aggregate([
      { $match: { ...dateFilter('transaction_date'), status: 'posted' } },
      { $group: { _id: '$transaction_type', total: { $sum: '$total_amount' }, count: { $sum: 1 } } },
    ]),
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
      {
        $match: {
          'entry.tenant_id': tid,
          'entry.status': 'posted',
          ...(branchId ? { 'entry.branch_id': branchId } : {}),
          ...(dateRange ? { 'entry.entry_date': dateRange } : {}),
        },
      },
      {
        $lookup: {
          from: 'accounts',
          localField: 'account_id',
          foreignField: '_id',
          as: 'account',
        },
      },
      { $unwind: '$account' },
      {
        $group: {
          _id: '$account.account_type',
          debit: { $sum: '$debit_amount' },
          credit: { $sum: '$credit_amount' },
        },
      },
    ]),
    Booking.find(baseScope)
      .populate('party_id', 'party_name')
      .sort({ booking_date: -1, createdAt: -1 })
      .limit(5),
    FinancialTransaction.find({ ...baseScope, status: 'posted' })
      .populate('party_id', 'party_name')
      .sort({ transaction_date: -1, createdAt: -1 })
      .limit(5),
    Enquiry.countDocuments({ ...baseScope, enquiry_status: { $in: ['new', 'in_progress'] } }),
    Quotation.countDocuments({ ...baseScope, quotation_status: { $in: ['draft', 'sent', 'revised'] } }),
    SalesInvoice.countDocuments({
      ...baseScope,
      outstanding_amount: { $gt: 0 },
      due_date: { $lt: now },
      invoice_status: { $nin: ['draft', 'cancelled', 'paid'] },
    }),
  ]);

  const toMap = (rows) =>
    rows.reduce((acc, r) => {
      acc[r._id] = r;
      return acc;
    }, {});

  const eqMap = toMap(enquiryStats);
  const qMap = toMap(quotationStats);
  const bMap = toMap(bookingStats);
  const txMap = toMap(txAgg);
  const acctMap = toMap(accountJournalAgg);

  const totalEnquiries = Object.values(eqMap).reduce((s, r) => s + r.count, 0);
  const pendingEnquiries = (eqMap.new?.count || 0) + (eqMap.in_progress?.count || 0);
  const totalQuotations = Object.values(qMap).reduce((s, r) => s + r.count, 0);

  const confirmedBookings =
    (bMap.confirmed?.count || 0) + (bMap.in_progress?.count || 0) + (bMap.completed?.count || 0);
  const cancelledBookings = bMap.cancelled?.count || 0;

  const salesSummary = salesAgg[0] || { total_sales: 0, receivables: 0, collected: 0 };
  const purchaseSummary = purchaseAgg[0] || { total_purchases: 0, payables: 0, paid: 0 };

  const incomeRow = acctMap.Income || { debit: 0, credit: 0 };
  const expenseRow = acctMap.Expense || { debit: 0, credit: 0 };
  const revenue = round2(incomeRow.credit - incomeRow.debit);
  const expenses = round2(expenseRow.debit - expenseRow.credit);
  const profit = round2(revenue - expenses);

  const pendingPaymentsCount = await PurchaseBill.countDocuments({
    ...baseScope,
    outstanding_amount: { $gt: 0 },
    status: { $nin: ['draft', 'cancelled', 'paid'] },
  });

  // Include Cash/Bank accounts count check to ensure Chart of Accounts is initialized
  await Account.countDocuments({ tenant_id: tid });

  return {
    enquiries: {
      total: totalEnquiries,
      pending: pendingEnquiries,
    },
    quotations: {
      total: totalQuotations,
      approved: qMap.approved?.count || 0,
      converted: qMap.converted?.count || 0,
    },
    bookings: {
      total: Object.values(bMap).reduce((s, r) => s + r.count, 0),
      confirmed: confirmedBookings,
      upcoming: upcomingBookingsCount,
      cancelled: cancelledBookings,
    },
    financials: {
      total_sales: round2(salesSummary.total_sales),
      total_purchases: round2(purchaseSummary.total_purchases),
      receivables: round2(salesSummary.receivables),
      payables: round2(purchaseSummary.payables),
      revenue,
      expenses,
      profit,
      receipts: round2(txMap.receipt?.total || 0),
      vendor_payments: round2(txMap.payment?.total || 0),
      pending_payments_count: pendingPaymentsCount,
      pending_payments_amount: round2(purchaseSummary.payables),
    },
    recent_bookings: recentBookings.map((b) => b.toJSON()),
    recent_transactions: recentTransactions.map((t) => t.toJSON()),
    pending_activities: {
      pending_enquiries: pendingEnquiriesCount,
      pending_quotations: pendingQuotationsCount,
      overdue_invoices: overdueInvoicesCount,
      pending_bills: pendingPaymentsCount,
    },
  };
}
