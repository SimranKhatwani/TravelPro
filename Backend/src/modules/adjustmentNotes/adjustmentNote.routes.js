import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorizePermission } from '../../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { createAdjustmentNote, listAdjustmentNotes } from './adjustmentNote.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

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
