/**
 * Tenant Profile routes (`/api/v1/tenants`).
 * Module: Administration.
 * Enforces JWT auth and tenant isolation; allows viewing/updating only the
 * authenticated user's own organization profile (business details, PAN, GSTIN).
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
  getTenantProfileHandler,
  updateTenantProfileHandler,
} from '../controllers/tenant.controller.js';

const router = Router();

router.use(authenticate, enforceTenantAccess);

router.get(
  '/profile',
  authorizeAnyPermission([
    [MODULES.ADMINISTRATION, ACTIONS.VIEW],
    [MODULES.ADMINISTRATION, ACTIONS.MANAGE],
  ]),
  getTenantProfileHandler
);

router.put(
  '/profile',
  authorizePermission(MODULES.ADMINISTRATION, ACTIONS.MANAGE),
  updateTenantProfileHandler
);

export default router;
