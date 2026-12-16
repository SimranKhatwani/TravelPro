import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import {
  activateSubscriptionHandler,
  cancelSubscriptionHandler,
  createSubscriptionHandler,
  getCurrentSubscriptionHandler,
  listSubscriptionsHandler,
  requestSubscriptionHandler,
} from '../controllers/subscription.controller.js';
import { authenticate } from '../middlewares/authenticate.js';
import {
  authorizeAnyPermission,
  authorizePermission,
} from '../middlewares/authorizePermission.js';
import { authenticatePlatformAdmin } from '../middlewares/platformAdmin.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';

const router = Router();

const canViewAdmin = authorizeAnyPermission([
  [MODULES.ADMINISTRATION, ACTIONS.VIEW],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE],
]);
const canManageAdmin = authorizePermission(MODULES.ADMINISTRATION, ACTIONS.MANAGE);

// Tenant-scoped read, request (pending only), and cancel endpoints
router.get('/current', authenticate, enforceTenantAccess, canViewAdmin, getCurrentSubscriptionHandler);
router.get('/', authenticate, enforceTenantAccess, canViewAdmin, listSubscriptionsHandler);
router.post('/request', authenticate, enforceTenantAccess, canManageAdmin, requestSubscriptionHandler);
router.patch(
  '/:id/cancel',
  authenticate,
  enforceTenantAccess,
  validateObjectId('id'),
  canManageAdmin,
  cancelSubscriptionHandler
);

// Platform Super Admin-only subscription provisioning & activation
router.post('/', authenticatePlatformAdmin, createSubscriptionHandler);
router.patch(
  '/:id/activate',
  authenticatePlatformAdmin,
  validateObjectId('id'),
  activateSubscriptionHandler
);

export default router;
