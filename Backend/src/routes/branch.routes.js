/**
 * @file Tenant Branch Management routes.
 * @module routes/branch
 *
 * Mount path: `/api/v1/branches`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation.
 * - Branch-level isolation (`enforceBranchAccess`) is applied per route (using `{ paramName: 'id' }`
 *   on single-branch endpoints so branch-restricted users cannot read or mutate other branches).
 *
 * RBAC permission boundaries & subscription quotas:
 * - List / Read (`GET /`, `GET /:id`): Any authenticated tenant user within their branch scope.
 * - Create (`POST /`): `administration.manage_branches`, `requireActiveSubscription`, and
 *   `enforceBranchQuota` (checks active branch count against `plan.branch_limit`).
 * - Update / Delete (`PUT /:id`, `DELETE /:id`): `administration.manage_branches` + branch access guard.
 */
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

// Create a new branch (`administration.manage_branches`, active subscription, and branch quota required)
router.post(
  '/',
  canManageBranches,
  requireActiveSubscription,
  enforceBranchQuota,
  enforceBranchAccess(),
  createBranchHandler
);
// List branches visible to the caller within tenant/branch scope
router.get('/', enforceBranchAccess(), listBranchesHandler);
// Retrieve a single branch by ObjectId (`id`), verifying tenant ownership and branch scope
router.get(
  '/:id',
  validateObjectId('id'),
  enforceBranchAccess({ paramName: 'id' }),
  getBranchByIdHandler
);
// Update branch details (`administration.manage_branches` + target branch scope required)
router.put(
  '/:id',
  validateObjectId('id'),
  canManageBranches,
  enforceBranchAccess({ paramName: 'id' }),
  updateBranchHandler
);
// Delete or deactivate a branch (`administration.manage_branches` + target branch scope required)
router.delete(
  '/:id',
  validateObjectId('id'),
  canManageBranches,
  enforceBranchAccess({ paramName: 'id' }),
  deleteBranchHandler
);

export default router;
