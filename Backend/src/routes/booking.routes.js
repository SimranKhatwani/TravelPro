import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { requireActiveSubscription } from '../middlewares/subscription.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { listBookingPayments } from '../services/payment.service.js';
import {
  addBookingPassenger,
  addBookingService,
  createBooking,
  getBookingById,
  getBookingHistory,
  listBookings,
  removeBookingPassenger,
  updateBookingServiceStatus,
  updateBookingStatus,
} from '../services/booking.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

router.post(
  '/',
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.CREATE),
  requireActiveSubscription,
  async (req, res, next) => {
    try {
      const booking = await createBooking({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: booking });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const result = await listBookings({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        queryParams: req.query,
      });
      res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const booking = await getBookingById({
        tenantId: req.user.tenant_id,
        bookingId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: booking });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id/payments',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const result = await listBookingPayments({
        tenantId: req.user.tenant_id,
        bookingId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id/history',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const history = await getBookingHistory({
        tenantId: req.user.tenant_id,
        bookingId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: history });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const booking = await updateBookingStatus({
        tenantId: req.user.tenant_id,
        bookingId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        status: req.body?.status,
        remark: req.body?.remark || '',
      });
      res.status(200).json({ success: true, data: booking });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/services',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const service = await addBookingService({
        tenantId: req.user.tenant_id,
        bookingId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: service });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/services/:serviceId/status',
  validateObjectId('id'),
  validateObjectId('serviceId'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const service = await updateBookingServiceStatus({
        tenantId: req.user.tenant_id,
        bookingId: req.params.id,
        serviceId: req.params.serviceId,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        service_status: req.body?.service_status,
      });
      res.status(200).json({ success: true, data: service });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/passengers',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const passenger = await addBookingPassenger({
        tenantId: req.user.tenant_id,
        bookingId: req.params.id,
        branchScope: req.branchScope || null,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: passenger });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id/passengers/:passengerId',
  validateObjectId('id'),
  validateObjectId('passengerId'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const result = await removeBookingPassenger({
        tenantId: req.user.tenant_id,
        bookingId: req.params.id,
        passengerId: req.params.passengerId,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
