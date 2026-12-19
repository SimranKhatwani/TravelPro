/**
 * @file Travel Enquiry and Requirement Line-Item routes.
 * @module routes/enquiry
 *
 * Mount path: `/api/v1/enquiries`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation.
 * - `enforceBranchAccess()`: Scopes enquiry access to the user's assigned branch when restricted.
 *
 * RBAC permission boundaries (`travel_operations` module):
 * - Create enquiry (`POST /`): `travel_operations.create`.
 * - Read (`GET /`, `GET /:id`): `travel_operations.view`.
 * - Update enquiry, status, or items (`PUT /:id`, `PATCH /:id/status`, `POST /:id/items`,
 *   `PUT /:id/items/:itemId`): `travel_operations.edit`.
 * - Delete draft enquiry or item (`DELETE /:id`, `DELETE /:id/items/:itemId`): `travel_operations.delete`.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  addEnquiryItem,
  createEnquiry,
  deleteDraftEnquiry,
  deleteEnquiryItem,
  getEnquiryById,
  listEnquiries,
  updateEnquiry,
  updateEnquiryItem,
  updateEnquiryStatus,
} from '../services/enquiry.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

// Create a new customer travel enquiry (`travel_operations.create`)
router.post(
  '/',
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const enquiry = await createEnquiry({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: enquiry });
    } catch (err) {
      next(err);
    }
  }
);

// Paginated list of enquiries within tenant and branch scope (`travel_operations.view`)
router.get(
  '/',
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const result = await listEnquiries({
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

// Retrieve a single enquiry with its line items by ObjectId (`id`) (`travel_operations.view`)
router.get(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const enquiry = await getEnquiryById({
        tenantId: req.user.tenant_id,
        enquiryId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: enquiry });
    } catch (err) {
      next(err);
    }
  }
);

// Append a travel requirement line item to an enquiry (`travel_operations.edit`)
router.post(
  '/:id/items',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const item = await addEnquiryItem({
        tenantId: req.user.tenant_id,
        enquiryId: req.params.id,
        branchScope: req.branchScope || null,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: item });
    } catch (err) {
      next(err);
    }
  }
);

// Update enquiry header details by ObjectId (`id`) (`travel_operations.edit`)
router.put(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const enquiry = await updateEnquiry({
        tenantId: req.user.tenant_id,
        enquiryId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: enquiry });
    } catch (err) {
      next(err);
    }
  }
);

// Transition enquiry status (`body.status`) (`travel_operations.edit`)
router.patch(
  '/:id/status',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const enquiry = await updateEnquiryStatus({
        tenantId: req.user.tenant_id,
        enquiryId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        status: req.body?.status,
      });
      res.status(200).json({ success: true, data: enquiry });
    } catch (err) {
      next(err);
    }
  }
);

// Update a specific enquiry line item (`itemId`) (`travel_operations.edit`)
router.put(
  '/:id/items/:itemId',
  validateObjectId('id'),
  validateObjectId('itemId'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const item = await updateEnquiryItem({
        tenantId: req.user.tenant_id,
        enquiryId: req.params.id,
        itemId: req.params.itemId,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: item });
    } catch (err) {
      next(err);
    }
  }
);

// Remove a line item (`itemId`) from an enquiry (`travel_operations.delete`)
router.delete(
  '/:id/items/:itemId',
  validateObjectId('id'),
  validateObjectId('itemId'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.DELETE),
  async (req, res, next) => {
    try {
      const result = await deleteEnquiryItem({
        tenantId: req.user.tenant_id,
        enquiryId: req.params.id,
        itemId: req.params.itemId,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// Delete a draft enquiry by ObjectId (`id`) (`travel_operations.delete`)
router.delete(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.DELETE),
  async (req, res, next) => {
    try {
      const result = await deleteDraftEnquiry({
        tenantId: req.user.tenant_id,
        enquiryId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
