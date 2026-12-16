import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import {
  authorizeAnyPermission,
  authorizePermission,
} from '../../middlewares/authorizePermission.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { getOrCreateTenantSettings, updateTenantSettings } from './setting.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess);

router.get(
  '/',
  authorizeAnyPermission([
    [MODULES.ADMINISTRATION, ACTIONS.VIEW],
    [MODULES.ADMINISTRATION, ACTIONS.MANAGE],
    [MODULES.ACCOUNTING_TAXATION, ACTIONS.VIEW],
  ]),
  async (req, res, next) => {
    try {
      const setting = await getOrCreateTenantSettings(req.user.tenant_id);
      res.status(200).json({ success: true, data: setting.toJSON() });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/',
  authorizePermission(MODULES.ADMINISTRATION, ACTIONS.MANAGE),
  async (req, res, next) => {
    try {
      const updated = await updateTenantSettings({
        tenantId: req.user.tenant_id,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
