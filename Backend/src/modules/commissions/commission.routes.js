import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorizePermission } from '../../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import {
  calculateAndCreateCommission,
  createCommissionRule,
  listCommissionRules,
  listCommissions,
} from './commission.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

router.post(
  '/rules',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const rule = await createCommissionRule({
        tenantId: req.user.tenant_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: rule });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/rules',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const rules = await listCommissionRules({ tenantId: req.user.tenant_id });
      res.status(200).json({ success: true, data: rules });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const commission = await calculateAndCreateCommission({
        tenantId: req.user.tenant_id,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: commission });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const commissions = await listCommissions({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        queryParams: req.query,
      });
      res.status(200).json({ success: true, data: commissions });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
