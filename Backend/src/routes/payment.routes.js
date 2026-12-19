/**
 * @file Demo Payment Processing and Receipt routes.
 * @module routes/payment
 *
 * Mount path: `/api/v1/payments`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation.
 * - `enforceBranchAccess()`: Applies branch-level scoping on payment records and actions.
 *
 * RBAC permission boundaries (`financial_management` module):
 * - List / Read / Receipt PDF (`GET /`, `GET /:id`, `GET /:id/receipt-pdf`): `financial_management.view`.
 * - Initiate / Process demo payment (`POST /initiate`, `POST /:id/process-demo`):
 *   `financial_management.create`. `/initiate` supports idempotency via `Idempotency-Key` header
 *   or `body.idempotency_key` (returns `200` on replay, `201` on creation).
 * - Update demo payment (`PUT /:id`): `financial_management.edit` or `financial_management.create`.
 * - Refund demo payment (`POST /:id/refund`): `financial_management.approve`.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizeAnyPermission, authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  buildPaymentReceiptPdf,
  getPaymentById,
  initiateDemoPayment,
  listPayments,
  processDemoPayment,
  refundDemoPayment,
  updateDemoPayment,
} from '../services/payment.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

// Paginated list of payments within tenant and branch scope (`financial_management.view`)
router.get(
  '/',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const result = await listPayments({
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

// Initiate a demo payment; accepts `Idempotency-Key` header or `body.idempotency_key` (200 replay / 201 new)
router.post(
  '/initiate',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const result = await initiateDemoPayment({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        idempotencyKey: req.headers['idempotency-key'] || req.body?.idempotency_key || null,
        payload: req.body,
      });
      res.status(result.idempotent_replay ? 200 : 201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// Update mutable fields on a pending demo payment (`financial_management.edit` or `.create`)
router.put(
  '/:id',
  validateObjectId('id'),
  authorizeAnyPermission([
    [MODULES.FINANCIAL_MANAGEMENT, ACTIONS.EDIT],
    [MODULES.FINANCIAL_MANAGEMENT, ACTIONS.CREATE],
  ]),
  async (req, res, next) => {
    try {
      const result = await updateDemoPayment({
        tenantId: req.user.tenant_id,
        paymentId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// Simulate demo gateway settlement/completion for payment `id` (`financial_management.create`)
router.post(
  '/:id/process-demo',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const result = await processDemoPayment({
        tenantId: req.user.tenant_id,
        paymentId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// Issue a demo refund against a processed payment (`financial_management.approve`)
router.post(
  '/:id/refund',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const result = await refundDemoPayment({
        tenantId: req.user.tenant_id,
        paymentId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// Stream binary PDF payment receipt (`application/pdf`, attachment download) (`financial_management.view`)
router.get(
  '/:id/receipt-pdf',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const { buffer, filename } = await buildPaymentReceiptPdf({
        tenantId: req.user.tenant_id,
        paymentId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

// Retrieve a single payment record by ObjectId (`id`) (`financial_management.view`)
router.get(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const payment = await getPaymentById({
        tenantId: req.user.tenant_id,
        paymentId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: payment });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
