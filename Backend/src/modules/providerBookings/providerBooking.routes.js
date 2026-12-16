import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorizePermission } from '../../middlewares/authorizePermission.js';
import { requireFeature } from '../../middlewares/subscription.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { validateObjectId } from '../../middlewares/validateObjectId.js';
import { PLAN_FEATURES } from '../subscriptions/subscription.service.js';
import {
  cancelExternalProviderBooking,
  createExternalProviderBooking,
  listProviderBookings,
  syncProviderBooking,
} from './providerBooking.service.js';

const router = Router();

router.use(
  authenticate,
  enforceTenantAccess,
  requireFeature(PLAN_FEATURES.BOOKING_INTEGRATIONS)
);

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
