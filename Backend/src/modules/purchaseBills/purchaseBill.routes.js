import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorizePermission } from '../../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { validateObjectId } from '../../middlewares/validateObjectId.js';
import {
  createPurchaseBill,
  getPurchaseBillById,
  listPurchaseBills,
} from './purchaseBill.service.js';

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

export default router;
