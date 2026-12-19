/**
 * @file Tenant Booking Provider Integration routes.
 * @module routes/integration
 *
 * Mount path: `/api/v1/integrations`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation.
 * - `requireFeature(PLAN_FEATURES.BOOKING_INTEGRATIONS)`: Subscription plan feature gate;
 *   rejects tenants whose active plan does not include external booking integrations.
 *
 * RBAC permission boundaries (`booking_integrations` module):
 * - Configure integration (`POST /`): `booking_integrations.create`.
 * - List integrations & live availability search (`GET /`, `POST /:id/search`): `booking_integrations.view`.
 * - Toggle status & test connectivity (`PATCH /:id/status`, `POST /:id/test`): `booking_integrations.manage`.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { requireFeature } from '../middlewares/subscription.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { PLAN_FEATURES } from '../services/subscription.service.js';
import {
  configureIntegration,
  listIntegrations,
  searchProviderAvailability,
  testTenantIntegration,
  toggleIntegrationStatus,
} from '../services/integration.service.js';

const router = Router();

router.use(
  authenticate,
  enforceTenantAccess,
  requireFeature(PLAN_FEATURES.BOOKING_INTEGRATIONS)
);

// Configure/save tenant credentials for a global booking provider (`booking_integrations.create`)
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

// List configured provider integrations for the authenticated tenant (`booking_integrations.view`)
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

// Enable or disable an existing integration (`body.status`) (`booking_integrations.manage`)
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

// Verify provider credentials/connectivity for integration `id` (`booking_integrations.manage`)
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

// Execute an external availability search using criteria in `req.body` (`booking_integrations.view`)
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
