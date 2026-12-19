import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceBranchQuota, requireActiveSubscription } from '../middlewares/subscription.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  createBranchHandler,
  deleteBranchHandler,
  getBranchByIdHandler,
  listBranchesHandler,
  updateBranchHandler,
} from '../controllers/branch.controller.js';

const router = Router();
router.use(authenticate, enforceTenantAccess);

const canManageBranches = authorizePermission(MODULES.ADMINISTRATION, ACTIONS.MANAGE_BRANCHES);

router.post(
  '/',
  canManageBranches,
  requireActiveSubscription,
  enforceBranchQuota,
  enforceBranchAccess(),
  createBranchHandler
);
router.get('/', enforceBranchAccess(), listBranchesHandler);
router.get(
  '/:id',
  validateObjectId('id'),
  enforceBranchAccess({ paramName: 'id' }),
  getBranchByIdHandler
);
router.put(
  '/:id',
  validateObjectId('id'),
  canManageBranches,
  enforceBranchAccess({ paramName: 'id' }),
  updateBranchHandler
);
router.delete(
  '/:id',
  validateObjectId('id'),
  canManageBranches,
  enforceBranchAccess({ paramName: 'id' }),
  deleteBranchHandler
);

export default router;
