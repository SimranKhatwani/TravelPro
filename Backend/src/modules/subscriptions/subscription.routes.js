import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import {
  authorizeAnyPermission,
  authorizePermission,
} from '../../middlewares/authorizePermission.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { validateObjectId } from '../../middlewares/validateObjectId.js';
import {
  cancelSubscriptionHandler,
  createSubscriptionHandler,
  getCurrentSubscriptionHandler,
  listSubscriptionsHandler,
} from './subscription.controller.js';

const router = Router();

router.use(authenticate, enforceTenantAccess);

const canViewAdmin = authorizeAnyPermission([
  [MODULES.ADMINISTRATION, ACTIONS.VIEW],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE],
]);
const canManageAdmin = authorizePermission(MODULES.ADMINISTRATION, ACTIONS.MANAGE);

router.get('/current', canViewAdmin, getCurrentSubscriptionHandler);
router.get('/', canViewAdmin, listSubscriptionsHandler);
router.post('/', canManageAdmin, createSubscriptionHandler);
router.patch('/:id/cancel', validateObjectId('id'), canManageAdmin, cancelSubscriptionHandler);

export default router;
