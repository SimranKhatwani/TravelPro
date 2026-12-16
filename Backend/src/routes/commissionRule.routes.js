import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  createCommissionRule,
  listCommissionRules,
  updateCommissionRule,
} from '../services/commission.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess);

router.post(
  '/',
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
  '/',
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

router.put(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const rule = await updateCommissionRule({
        tenantId: req.user.tenant_id,
        ruleId: req.params.id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: rule });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
