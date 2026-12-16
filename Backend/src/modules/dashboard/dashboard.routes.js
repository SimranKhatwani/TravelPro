import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorizePermission } from '../../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { getDashboardMetrics } from './dashboard.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

router.get(
  '/',
  authorizePermission(MODULES.DASHBOARD, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const metrics = await getDashboardMetrics({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        queryParams: req.query,
      });
      res.status(200).json({ success: true, data: metrics });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
