import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorizePermission } from '../../middlewares/authorizePermission.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { listCommissionSettlements, settleCommission } from './commissionSettlement.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess);

router.post(
  '/',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const result = await settleCommission({
        tenantId: req.user.tenant_id,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: result });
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
      const items = await listCommissionSettlements({
        tenantId: req.user.tenant_id,
        queryParams: req.query,
      });
      res.status(200).json({ success: true, data: items });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
