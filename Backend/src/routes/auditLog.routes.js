/**
 * @file Tenant Audit Log routes.
 * @module routes/auditLog
 *
 * Mount path: `/api/v1/audit-logs`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation (platform audit logs live under `/api/v1/platform/audit-logs`).
 * - `enforceBranchAccess()`: Applies branch-level filtering when the caller is branch-restricted.
 *
 * RBAC permission boundaries:
 * - Read (`GET /`): `administration.view` or `administration.manage`.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizeAnyPermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { listAuditLogs } from '../services/auditLog.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

// Paginated list of tenant audit trail entries (`administration.view` or `administration.manage`)
router.get(
  '/',
  authorizeAnyPermission([
    [MODULES.ADMINISTRATION, ACTIONS.VIEW],
    [MODULES.ADMINISTRATION, ACTIONS.MANAGE],
  ]),
  async (req, res, next) => {
    try {
      const result = await listAuditLogs({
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

export default router;
