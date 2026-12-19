/**
 * @file Travel Booking lifecycle routes.
 * @module routes/booking
 *
 * Mount path: `/api/v1/bookings`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation.
 * - `enforceBranchAccess()`: Restricts branch-scoped users to bookings within their branch.
 *
 * RBAC permission boundaries & subscription gates:
 * - Create booking (`POST /`): Requires `travel_operations.create` and `requireActiveSubscription`.
 * - Read booking / history (`GET /`, `GET /:id`, `GET /:id/history`): `travel_operations.view`.
 * - Read booking payments (`GET /:id/payments`): `financial_management.view`.
 * - Mutate status, services, and passengers (`PATCH /:id/status`, `POST /:id/services`,
 *   `PATCH /:id/services/:serviceId/status`, `POST /:id/passengers`, `DELETE /:id/passengers/:passengerId`):
 *   `travel_operations.edit`.
 */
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

// Create a travel booking (`travel_operations.create` + active subscription required)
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

// Paginated list of bookings within tenant and branch scope (`travel_operations.view`)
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

// Retrieve full booking details, services, and passengers by ObjectId (`id`)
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

// List payment records linked to a booking (`financial_management.view` required)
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

// Retrieve chronological status/audit history for a booking (`travel_operations.view`)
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

// Transition booking workflow status with optional `body.remark` (`travel_operations.edit`)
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

// Append a travel service line item (flight, hotel, visa, etc.) to a booking (`travel_operations.edit`)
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

// Update fulfillment status (`body.service_status`) of a booking service (`serviceId`)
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

// Attach a passenger record to an existing booking (`travel_operations.edit`)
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

// Detach a passenger (`passengerId`) from a booking (`travel_operations.edit`)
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
