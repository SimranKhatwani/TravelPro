/**
 * @file External Provider Booking Execution routes.
 * @module routes/providerBooking
 *
 * Mount path: `/api/v1/provider-bookings`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation.
 * - `requireFeature(PLAN_FEATURES.BOOKING_INTEGRATIONS)`: Subscription plan feature gate;
 *   rejects tenants whose active plan does not include external booking integrations.
 *
 * RBAC permission boundaries (`booking_integrations` module):
 * - Create, sync, or cancel external provider bookings (`POST /`, `POST /:id/sync`,
 *   `POST /:id/cancel`): `booking_integrations.manage`.
 * - List external provider bookings (`GET /`): `booking_integrations.view`.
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
  cancelExternalProviderBooking,
  createExternalProviderBooking,
  listProviderBookings,
  syncProviderBooking,
} from '../services/providerBooking.service.js';

const router = Router();

router.use(
  authenticate,
  enforceTenantAccess,
  requireFeature(PLAN_FEATURES.BOOKING_INTEGRATIONS)
);

// Place an external booking with a configured provider integration (`booking_integrations.manage`)
router.post(
  '/',
  authorizePermission(MODULES.BOOKING_INTEGRATIONS, ACTIONS.MANAGE),
  async (req, res, next) => {
    try {
      const result = await createExternalProviderBooking({
        tenantId: req.user.tenant_id,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// List external provider booking records for the tenant (`booking_integrations.view`)
router.get(
  '/',
  authorizePermission(MODULES.BOOKING_INTEGRATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const items = await listProviderBookings({
        tenantId: req.user.tenant_id,
        queryParams: req.query,
      });
      res.status(200).json({ success: true, data: items });
    } catch (err) {
      next(err);
    }
  }
);

// Synchronize external booking status/PNR state from the upstream provider (`booking_integrations.manage`)
router.post(
  '/:id/sync',
  validateObjectId('id'),
  authorizePermission(MODULES.BOOKING_INTEGRATIONS, ACTIONS.MANAGE),
  async (req, res, next) => {
    try {
      const result = await syncProviderBooking({
        tenantId: req.user.tenant_id,
        providerBookingId: req.params.id,
        actorUserId: req.user.user_id,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// Cancel an external provider booking with optional `body.reason` (`booking_integrations.manage`)
router.post(
  '/:id/cancel',
  validateObjectId('id'),
  authorizePermission(MODULES.BOOKING_INTEGRATIONS, ACTIONS.MANAGE),
  async (req, res, next) => {
    try {
      const result = await cancelExternalProviderBooking({
        tenantId: req.user.tenant_id,
        providerBookingId: req.params.id,
        actorUserId: req.user.user_id,
        reason: req.body?.reason || '',
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
