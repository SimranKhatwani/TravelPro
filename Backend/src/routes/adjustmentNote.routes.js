/**
 * @file Credit and Debit Adjustment Note routes.
 * @module routes/adjustmentNote
 *
 * Mount path: `/api/v1/adjustment-notes`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation.
 * - `enforceBranchAccess()`: Scopes reads and writes to the user's assigned branch when branch-restricted.
 *
 * RBAC permission boundaries:
 * - Create (`POST /`): `sales_purchases.create`.
 * - List (`GET /`): `sales_purchases.view`.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { createAdjustmentNote, listAdjustmentNotes } from '../services/adjustmentNote.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

// Issue a new credit or debit adjustment note (`sales_purchases.create` required)
router.post(
  '/',
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const note = await createAdjustmentNote({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: note });
    } catch (err) {
      next(err);
    }
  }
);

// List adjustment notes within tenant and branch scope (`sales_purchases.view` required)
router.get(
  '/',
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const notes = await listAdjustmentNotes({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        queryParams: req.query,
      });
      res.status(200).json({ success: true, data: notes });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
