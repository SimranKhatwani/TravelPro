import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorizePermission } from '../../middlewares/authorizePermission.js';
import { requireFeature } from '../../middlewares/subscription.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { validateObjectId } from '../../middlewares/validateObjectId.js';
import { PLAN_FEATURES } from '../subscriptions/subscription.service.js';
import {
  configureIntegration,
  listIntegrations,
  searchProviderAvailability,
  testTenantIntegration,
  toggleIntegrationStatus,
} from './integration.service.js';

const router = Router();

router.use(
  authenticate,
  enforceTenantAccess,
  requireFeature(PLAN_FEATURES.BOOKING_INTEGRATIONS)
);

router.post(
  '/',
  authorizePermission(MODULES.BOOKING_INTEGRATIONS, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const integration = await configureIntegration({
        tenantId: req.user.tenant_id,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: integration });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  authorizePermission(MODULES.BOOKING_INTEGRATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const items = await listIntegrations({ tenantId: req.user.tenant_id });
      res.status(200).json({ success: true, data: items });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  validateObjectId('id'),
  authorizePermission(MODULES.BOOKING_INTEGRATIONS, ACTIONS.MANAGE),
  async (req, res, next) => {
    try {
      const integration = await toggleIntegrationStatus({
        tenantId: req.user.tenant_id,
        integrationId: req.params.id,
        actorUserId: req.user.user_id,
        status: req.body?.status,
      });
      res.status(200).json({ success: true, data: integration });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/test',
  validateObjectId('id'),
  authorizePermission(MODULES.BOOKING_INTEGRATIONS, ACTIONS.MANAGE),
  async (req, res, next) => {
    try {
      const result = await testTenantIntegration({
        tenantId: req.user.tenant_id,
        integrationId: req.params.id,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/search',
  validateObjectId('id'),
  authorizePermission(MODULES.BOOKING_INTEGRATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const result = await searchProviderAvailability({
        tenantId: req.user.tenant_id,
        integrationId: req.params.id,
        criteria: req.body,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
