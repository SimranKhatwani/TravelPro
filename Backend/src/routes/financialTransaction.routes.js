/**
 * @file Financial Transaction Ledger routes.
 * @module routes/financialTransaction
 *
 * Mount path: `/api/v1/transactions`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation.
 * - `enforceBranchAccess()`: Applies branch-level scoping to queries, inserts, and guard checks.
 *
 * RBAC permission boundaries (`financial_management` module):
 * - Read summary & list (`GET /summary`, `GET /`): `financial_management.view`.
 * - Create receipt/payment/expense transaction (`POST /`): `financial_management.create`.
 * - Delete (`DELETE /:id`): Checks `financial_management.delete`, tenant/branch ownership, and
 *   always rejects deletion (`403 FINANCIAL_RECORD_IMMUTABLE`) to preserve ledger immutability.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { FinancialTransaction } from '../models/financialTransaction.model.js';
import {
  createFinancialTransaction,
  getFinancialSummary,
  listFinancialTransactions,
} from '../services/financialTransaction.service.js';
import { AppError } from '../utils/AppError.js';
import { sameObjectId, toObjectId } from '../utils/objectId.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

// Aggregated cashflow/transaction summary within tenant & branch scope (registered before `/:id`)
router.get(
  '/summary',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const summary = await getFinancialSummary({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        queryParams: req.query,
      });
      res.status(200).json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }
);

// Record a financial transaction (receipt, payout, expense, or refund) (`financial_management.create`)
router.post(
  '/',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const tx = await createFinancialTransaction({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: tx });
    } catch (err) {
      next(err);
    }
  }
);

// Paginated list of financial transactions (`financial_management.view`)
router.get(
  '/',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const result = await listFinancialTransactions({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        queryParams: req.query,
      });
      res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }
);

// Immutability guard: verifies record & branch ownership, then rejects deletion with 403
router.delete(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.DELETE),
  async (req, res, next) => {
    try {
      const tx = await FinancialTransaction.findOne({
        _id: toObjectId(req.params.id),
        tenant_id: toObjectId(req.user.tenant_id),
      });
      if (!tx) {
        return next(new AppError('Financial transaction not found', 404, 'TRANSACTION_NOT_FOUND'));
      }
      if (req.branchScope && !sameObjectId(tx.branch_id, req.branchScope)) {
        return next(
          new AppError(
            'Forbidden: transaction belongs to another branch',
            403,
            'BRANCH_ACCESS_DENIED'
          )
        );
      }
      return next(
        new AppError(
          'Posted or allocated financial transactions cannot be deleted; create a refund or reversal instead',
          403,
          'FINANCIAL_RECORD_IMMUTABLE'
        )
      );
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
