/**
 * @file Tenant Dashboard Metrics routes.
 * @module routes/dashboard
 *
 * Mount path: `/api/v1/dashboard`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation.
 * - `enforceBranchAccess()`: Scopes aggregated metrics to the user's branch when branch-restricted.
 *
 * RBAC permission boundaries:
 * - Read (`GET /`): `dashboard.view`.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { getDashboardMetrics } from '../services/dashboard.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

// Retrieve tenant/branch KPI summary metrics filtered by optional query params (`dashboard.view`)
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
