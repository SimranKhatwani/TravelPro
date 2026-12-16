import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorizePermission } from '../../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { validateObjectId } from '../../middlewares/validateObjectId.js';
import { listAccounts } from '../accounts/account.service.js';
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
} from './reports.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

const canView = authorizePermission(MODULES.REPORTS, ACTIONS.VIEW);
const canExport = authorizePermission(MODULES.REPORTS, ACTIONS.EXPORT);

function handleReport(fn, csvRowsSelector = (data) => data.rows || []) {
  return async (req, res, next) => {
    try {
      const wantsCsv = String(req.query?.format || '').toLowerCase() === 'csv';
      if (wantsCsv && !req.permissionSet.has(`${MODULES.REPORTS}.${ACTIONS.EXPORT}`)) {
        return canExport(req, res, next);
      }

      const data = await fn({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        queryParams: req.query,
        req,
      });

      if (wantsCsv) {
        const csv = rowsToCsv(csvRowsSelector(data));
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="report.csv"');
        return res.status(200).send(csv);
      }

      return res.status(200).json({ success: true, data });
    } catch (err) {
      return next(err);
    }
  };
}

// Travel Reports
router.get('/travel/enquiries', canView, handleReport(getEnquiryReport));
router.get('/travel/quotations', canView, handleReport(getQuotationReport));
router.get('/travel/bookings', canView, handleReport(getBookingReport));
router.get('/travel/booking-statuses', canView, handleReport(getBookingStatusReport));
router.get('/travel/service-wise', canView, handleReport(getServiceWiseBookingReport));
router.get('/travel/passengers', canView, handleReport(getPassengerReport));
router.get('/travel/revenue', canView, handleReport(getTravelRevenueReport));

// Sales & Purchase Reports
router.get('/sales-register', canView, handleReport(getSalesRegister));
router.get('/purchase-register', canView, handleReport(getPurchaseRegister));
router.get(
  '/customer-sales',
  canView,
  handleReport((args) => getPartyWiseSummary({ ...args, kind: 'customer' }))
);
router.get(
  '/vendor-purchases',
  canView,
  handleReport((args) => getPartyWiseSummary({ ...args, kind: 'vendor' }))
);
router.get(
  '/invoice-outstanding',
  canView,
  handleReport((args) =>
    getSalesRegister({ ...args, queryParams: { ...args.queryParams, outstanding_only: 'true' } })
  )
);
router.get(
  '/bill-outstanding',
  canView,
  handleReport((args) =>
    getPurchaseRegister({ ...args, queryParams: { ...args.queryParams, outstanding_only: 'true' } })
  )
);

// Financial Reports
router.get('/financial/transactions', canView, handleReport(getFinancialTransactionReport));
router.get('/financial/commissions', canView, handleReport(getCommissionReport));
router.get(
  '/financial/cash-bank-summary',
  canView,
  handleReport(getCashBankSummaryReport, (d) => d.accounts || [])
);

// Accounting & Tax Reports
router.get(
  '/accounting/chart-of-accounts',
  canView,
  handleReport(
    async ({ tenantId, queryParams }) => ({
      rows: await listAccounts({ tenantId, queryParams }),
    }),
    (d) => d.rows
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
    (d) => d.entries || []
  )
);
router.get('/accounting/trial-balance', canView, handleReport(getTrialBalanceReport));
router.get(
  '/accounting/profit-loss',
  canView,
  handleReport(getProfitAndLossReport, (d) => [...(d.income || []), ...(d.expenses || [])])
);
router.get(
  '/accounting/balance-sheet',
  canView,
  handleReport(getBalanceSheetReport, (d) => [
    ...(d.assets || []),
    ...(d.liabilities || []),
    ...(d.equity || []),
  ])
);
router.get('/accounting/cash-flow', canView, handleReport(getCashFlowReport, (d) => [d]));
router.get('/tax/gst-summary', canView, handleReport(getGstSummaryReport, (d) => [d.output_gst, d.input_itc]));
router.get(
  '/tax/tcs-tds-summary',
  canView,
  handleReport(getTcsTdsSummaryReport, (d) => d.tcs_collected?.entries || [])
);

export default router;
