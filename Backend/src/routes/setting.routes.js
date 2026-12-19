/**
 * Tenant Settings routes (`/api/v1/settings`).
 * Module: Administration.
 * Enforces JWT auth and tenant isolation. Exposes available financial years
 * (dynamically derived from current year + existing records) and tenant-wide
 * GST/TCS, origin state, currency, and document numbering configuration.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import {
  authorizeAnyPermission,
  authorizePermission,
} from '../middlewares/authorizePermission.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import {
  getAvailableFinancialYears,
  getOrCreateTenantSettings,
  updateTenantSettings,
} from '../services/setting.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess);

router.get('/financial-years', async (req, res, next) => {
  try {
    const years = await getAvailableFinancialYears(req.user.tenant_id);
    res.status(200).json({ success: true, data: years });
  } catch (err) {
    next(err);
  }
});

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
