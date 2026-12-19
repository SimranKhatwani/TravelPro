/**
 * @file Bank Reconciliation routes.
 * @module routes/bankReconciliation
 *
 * Mount path: `/api/v1/bank-reconciliations`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation.
 * - `enforceBranchAccess()`: Applies branch-level scoping on reconciliation creation.
 * - `requireFeature(PLAN_FEATURES.BANK_RECONCILIATION)`: Subscription plan feature gate; rejects
 *   tenants whose active plan does not include bank reconciliation.
 *
 * RBAC permission boundaries:
 * - Create (`POST /`): `accounting_taxation.create`.
 * - Read (`GET /`, `GET /:id`): `accounting_taxation.view`.
 * - Match statement items (`PATCH /:id/items/:itemId/match`): `accounting_taxation.edit`.
 * - Complete reconciliation (`POST /:id/complete`): `accounting_taxation.approve`.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { requireFeature } from '../middlewares/subscription.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { PLAN_FEATURES } from '../services/subscription.service.js';
import {
  completeBankReconciliation,
  createBankReconciliation,
  getBankReconciliationById,
  listBankReconciliations,
  matchReconciliationItem,
} from '../services/bankReconciliation.service.js';

const router = Router();

router.use(
  authenticate,
  enforceTenantAccess,
  enforceBranchAccess(),
  requireFeature(PLAN_FEATURES.BANK_RECONCILIATION)
);

// Create a new bank reconciliation statement batch (`accounting_taxation.create`)
router.post(
  '/',
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const recon = await createBankReconciliation({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: recon });
    } catch (err) {
      next(err);
    }
  }
);

// List bank reconciliations for the authenticated tenant (`accounting_taxation.view`)
router.get(
  '/',
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const list = await listBankReconciliations({ tenantId: req.user.tenant_id });
      res.status(200).json({ success: true, data: list });
    } catch (err) {
      next(err);
    }
  }
);

// Retrieve a single bank reconciliation and its statement items by ObjectId (`id`)
router.get(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const recon = await getBankReconciliationById({
        tenantId: req.user.tenant_id,
        reconciliationId: req.params.id,
      });
      res.status(200).json({ success: true, data: recon });
    } catch (err) {
      next(err);
    }
  }
);

// Match a statement line item (`itemId`) against `body.matched_transaction_id` (`accounting_taxation.edit`)
router.patch(
  '/:id/items/:itemId/match',
  validateObjectId('id'),
  validateObjectId('itemId'),
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const result = await matchReconciliationItem({
        tenantId: req.user.tenant_id,
        reconciliationId: req.params.id,
        itemId: req.params.itemId,
        actorUserId: req.user.user_id,
        transactionId: req.body?.matched_transaction_id,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// Finalize and lock a bank reconciliation once items are reconciled (`accounting_taxation.approve`)
router.post(
  '/:id/complete',
  validateObjectId('id'),
  authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const recon = await completeBankReconciliation({
        tenantId: req.user.tenant_id,
        reconciliationId: req.params.id,
        actorUserId: req.user.user_id,
      });
      res.status(200).json({ success: true, data: recon });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
