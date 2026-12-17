import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  buildPurchaseBillPdf,
  createPurchaseBill,
  deleteDraftPurchaseBill,
  getPurchaseBillById,
  issueDraftPurchaseBill,
  listPurchaseBills,
  updateDraftPurchaseBill,
} from '../services/purchaseBill.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

router.post(
  '/',
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const bill = await createPurchaseBill({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: bill });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const result = await listPurchaseBills({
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

router.get(
  '/:id/pdf',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const { buffer, filename } = await buildPurchaseBillPdf({
        tenantId: req.user.tenant_id,
        billId: req.params.id,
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
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const bill = await getPurchaseBillById({
        tenantId: req.user.tenant_id,
        billId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: bill });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const bill = await updateDraftPurchaseBill({
        tenantId: req.user.tenant_id,
        billId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: bill });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/issue',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const bill = await issueDraftPurchaseBill({
        tenantId: req.user.tenant_id,
        billId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
      });
      res.status(200).json({ success: true, data: bill });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.DELETE),
  async (req, res, next) => {
    try {
      const result = await deleteDraftPurchaseBill({
        tenantId: req.user.tenant_id,
        billId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
