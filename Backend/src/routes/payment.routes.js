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
