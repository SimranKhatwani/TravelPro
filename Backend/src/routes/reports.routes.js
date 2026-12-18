import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { generateWorkbookBuffer } from '../utils/excelGenerator.js';
import { generateReportPdf } from '../utils/pdfGenerator.js';
import { listAccounts } from '../services/account.service.js';
import {
  getAccountLedgerReport,
  getBalanceSheetReport,
  getBookingReport,
  getBookingStatusReport,
  getCashBankSummaryReport,
  getCashFlowReport,
  getCommissionReport,
  getEnquiryReport,
  getFinancialTransactionReport,
  getGstSummaryReport,
  getPartyWiseSummary,
  getPassengerReport,
  getProfitAndLossReport,
  getPurchaseRegister,
  getQuotationReport,
  getSalesRegister,
  getServiceWiseBookingReport,
  getTcsTdsSummaryReport,
  getTravelRevenueReport,
  getTrialBalanceReport,
  rowsToCsv,
} from '../services/reports.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

const canView = authorizePermission(MODULES.REPORTS, ACTIONS.VIEW);
const canExport = authorizePermission(MODULES.REPORTS, ACTIONS.EXPORT);

function handleReport(
  fn,
  {
    title = 'TravelPro Report',
    rowsSelector = (data) => data.rows || [],
    sheetsSelector = null,
    summarySelector = (data) => data.totals || {},
  } = {}
) {
  return async (req, res, next) => {
    try {
      const format = String(req.query?.format || 'json').toLowerCase();
      if (['csv', 'pdf', 'xlsx'].includes(format) && !req.permissionSet.has(`${MODULES.REPORTS}.${ACTIONS.EXPORT}`)) {
        return canExport(req, res, next);
      }

      const data = await fn({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        queryParams: req.query,
        req,
      });

      const baseName = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');

      if (format === 'csv') {
        const csv = rowsToCsv(rowsSelector(data));
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.csv"`);
        return res.status(200).send(csv);
      }

      if (format === 'pdf') {
        const pdfBuffer = await generateReportPdf({
          tenant: req.tenant,
          branch: req.branch,
          reportTitle: title,
          financialYear: req.query?.financial_year || '',
          dateRange:
            req.query?.start_date || req.query?.end_date
              ? `${req.query.start_date || '...'} to ${req.query.end_date || '...'}`
              : '',
          rows: rowsSelector(data),
          summary: summarySelector(data),
        });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.pdf"`);
        return res.status(200).send(pdfBuffer);
      }

      if (format === 'xlsx') {
        const sheets = sheetsSelector
          ? sheetsSelector(data)
          : [{ name: title, rows: rowsSelector(data), totals: summarySelector(data) }];
        const xlsxBuffer = await generateWorkbookBuffer({ title, sheets });
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}.xlsx"`);
        return res.status(200).send(xlsxBuffer);
      }

      return res.status(200).json({ success: true, data });
    } catch (err) {
      return next(err);
    }
  };
}

// Travel Reports
router.get('/travel/enquiries', canView, handleReport(getEnquiryReport, { title: 'Enquiry Report' }));
router.get(
  '/travel/quotations',
  canView,
  handleReport(getQuotationReport, {
    title: 'Quotation Report',
    summarySelector: (d) => ({ Total_Count: d.total_count, Total_Value: d.total_value }),
  })
);
router.get(
  '/travel/bookings',
  canView,
  handleReport(getBookingReport, {
    title: 'Booking Report',
    summarySelector: (d) => ({ Total_Bookings: d.total_count, Total_Value: d.total_booking_value }),
  })
);
router.get(
  '/travel/booking-statuses',
  canView,
  handleReport(getBookingStatusReport, { title: 'Booking Status Report' })
);
router.get(
  '/travel/service-wise',
  canView,
  handleReport(getServiceWiseBookingReport, { title: 'Service Wise Booking Report' })
);
router.get(
  '/travel/passengers',
  canView,
  handleReport(getPassengerReport, { title: 'Passenger Report' })
);
router.get(
  '/travel/revenue',
  canView,
  handleReport(getTravelRevenueReport, { title: 'Travel Revenue Report' })
);

// Sales & Purchase Reports
router.get('/sales-register', canView, handleReport(getSalesRegister, { title: 'Sales Register' }));
router.get(
  '/purchase-register',
  canView,
  handleReport(getPurchaseRegister, { title: 'Purchase Register' })
);
router.get(
  '/customer-sales',
  canView,
  handleReport((args) => getPartyWiseSummary({ ...args, kind: 'customer' }), {
    title: 'Customer Wise Sales',
  })
);
router.get(
  '/vendor-purchases',
  canView,
  handleReport((args) => getPartyWiseSummary({ ...args, kind: 'vendor' }), {
    title: 'Vendor Wise Purchases',
  })
);
router.get(
  '/invoice-outstanding',
  canView,
  handleReport(
    (args) =>
      getSalesRegister({ ...args, queryParams: { ...args.queryParams, outstanding_only: 'true' } }),
    { title: 'Invoice Outstanding Report' }
  )
);
router.get(
  '/bill-outstanding',
  canView,
  handleReport(
    (args) =>
      getPurchaseRegister({ ...args, queryParams: { ...args.queryParams, outstanding_only: 'true' } }),
    { title: 'Bill Outstanding Report' }
  )
);

// Financial Reports
router.get(
  '/financial/transactions',
  canView,
  handleReport(getFinancialTransactionReport, {
    title: 'Financial Transactions Report',
    summarySelector: (d) => ({ Total_Amount: d.total_amount }),
  })
);
router.get(
  '/financial/commissions',
  canView,
  handleReport(getCommissionReport, { title: 'Commission Report' })
);
router.get(
  '/financial/cash-bank-summary',
  canView,
  handleReport(getCashBankSummaryReport, {
    title: 'Cash & Bank Summary',
    rowsSelector: (d) => d.accounts || [],
    summarySelector: (d) => ({ Total_Balance: d.total_balance }),
  })
);

// Accounting & Tax Reports
router.get(
  '/accounting/chart-of-accounts',
  canView,
  handleReport(
    async ({ tenantId, queryParams }) => ({
      rows: await listAccounts({ tenantId, queryParams }),
    }),
    { title: 'Chart of Accounts' }
  )
);
router.get(
  '/accounting/account-ledger',
  canView,
  handleReport(
    ({ tenantId, branchScope, queryParams }) =>
      getAccountLedgerReport({
        tenantId,
        accountId: 'all',
        branchScope,
        queryParams,
      }),
    {
      title: 'General Ledger (All Accounts)',
      rowsSelector: (d) => d.entries || [],
      summarySelector: (d) => ({
        Total_Debit: d.total_debit,
        Total_Credit: d.total_credit,
      }),
    }
  )
);
router.get(
  '/accounting/account-ledger/:accountId',
  validateObjectId('accountId'),
  canView,
  handleReport(
    ({ tenantId, branchScope, queryParams, req }) =>
      getAccountLedgerReport({
        tenantId,
        accountId: req.params.accountId,
        branchScope,
        queryParams,
      }),
    {
      title: 'Account Ledger',
      rowsSelector: (d) => d.entries || [],
      summarySelector: (d) => ({
        Opening_Balance: d.opening_balance,
        Closing_Balance: d.closing_balance,
      }),
    }
  )
);
router.get(
  '/accounting/trial-balance',
  canView,
  handleReport(getTrialBalanceReport, { title: 'Trial Balance' })
);
router.get(
  '/accounting/profit-loss',
  canView,
  handleReport(getProfitAndLossReport, {
    title: 'Profit & Loss Statement',
    rowsSelector: (d) => [...(d.income || []), ...(d.expenses || [])],
    sheetsSelector: (d) => [
      { name: 'Income', rows: d.income || [] },
      { name: 'Expenses', rows: d.expenses || [] },
      {
        name: 'Summary',
        rows: [
          {
            total_income: d.total_income,
            total_expenses: d.total_expenses,
            net_profit: d.net_profit,
          },
        ],
      },
    ],
    summarySelector: (d) => ({
      Total_Income: d.total_income,
      Total_Expenses: d.total_expenses,
      Net_Profit: d.net_profit,
    }),
  })
);
router.get(
  '/accounting/balance-sheet',
  canView,
  handleReport(getBalanceSheetReport, {
    title: 'Balance Sheet',
    rowsSelector: (d) => [...(d.assets || []), ...(d.liabilities || []), ...(d.equity || [])],
    sheetsSelector: (d) => [
      { name: 'Assets', rows: d.assets || [] },
      { name: 'Liabilities', rows: d.liabilities || [] },
      { name: 'Equity', rows: d.equity || [] },
      {
        name: 'Summary',
        rows: [
          {
            total_assets: d.total_assets,
            total_liabilities: d.total_liabilities,
            total_equity_and_profit: d.total_equity_and_profit,
            is_balanced: d.is_balanced,
          },
        ],
      },
    ],
    summarySelector: (d) => ({
      Total_Assets: d.total_assets,
      Total_Liabilities_And_Equity: d.total_liabilities_and_equity,
      Balanced: d.is_balanced,
    }),
  })
);
router.get(
  '/accounting/cash-flow',
  canView,
  handleReport(getCashFlowReport, {
    title: 'Cash Flow Summary',
    rowsSelector: (d) => [d],
  })
);
router.get(
  '/tax/gst-summary',
  canView,
  handleReport(getGstSummaryReport, {
    title: 'GST Summary',
    rowsSelector: (d) => [
      { type: 'Output GST', ...d.output_gst },
      { type: 'Input ITC', ...d.input_itc },
    ],
    summarySelector: (d) => ({ Net_GST_Payable: d.net_gst_payable }),
  })
);
router.get(
  '/tax/tcs-tds-summary',
  canView,
  handleReport(getTcsTdsSummaryReport, {
    title: 'TCS & TDS Summary',
    rowsSelector: (d) => d.tcs_collected?.entries || [],
    sheetsSelector: (d) => [
      { name: 'TCS Collected', rows: d.tcs_collected?.entries || [] },
      { name: 'TDS Deducted', rows: d.tds_deducted?.entries || [] },
    ],
    summarySelector: (d) => ({
      Total_TCS: d.tcs_collected?.total_tcs || 0,
      Total_TDS: d.tds_deducted?.total_tds || 0,
    }),
  })
);

export default router;
