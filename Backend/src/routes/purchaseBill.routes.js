/**
 * @file Vendor Purchase Bill routes.
 * @module routes/purchaseBill
 *
 * Mount path: `/api/v1/purchase-bills`
 *
 * Global router middlewares:
 * - `authenticate`: Validates the tenant user's JWT access token.
 * - `enforceTenantAccess`: Enforces strict tenant isolation.
 * - `enforceBranchAccess()`: Applies branch-level scoping on all purchase bill endpoints.
 *
 * RBAC permission boundaries (`sales_purchases` module):
 * - Create draft/bill (`POST /`): `sales_purchases.create`.
 * - List, inspect, or download PDF (`GET /`, `GET /:id`, `GET /:id/pdf`): `sales_purchases.view`.
 * - Edit draft bill (`PUT /:id`): `sales_purchases.edit`.
 * - Issue/post draft bill (`POST /:id/issue`): `sales_purchases.approve`.
 * - Delete draft bill (`DELETE /:id`): `sales_purchases.delete`.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  buildPurchaseBillPdf,
  createPurchaseBill,
  deleteDraftPurchaseBill,
  getPurchaseBillById,
  issueDraftPurchaseBill,
  listPurchaseBills,
  updateDraftPurchaseBill,
} from '../services/purchaseBill.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

// Create a vendor purchase bill (`sales_purchases.create`)
router.post(
  '/',
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const bill = await createPurchaseBill({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: bill });
    } catch (err) {
      next(err);
    }
  }
);

// Paginated list of purchase bills within tenant and branch scope (`sales_purchases.view`)
router.get(
  '/',
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const result = await listPurchaseBills({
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

// Stream binary PDF rendering of purchase bill `id` (`application/pdf`, attachment download)
router.get(
  '/:id/pdf',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const { buffer, filename } = await buildPurchaseBillPdf({
        tenantId: req.user.tenant_id,
        billId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

// Retrieve a single purchase bill by ObjectId (`id`) (`sales_purchases.view`)
router.get(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const bill = await getPurchaseBillById({
        tenantId: req.user.tenant_id,
        billId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: bill });
    } catch (err) {
      next(err);
    }
  }
);

// Update an unissued draft purchase bill (`sales_purchases.edit`)
router.put(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const bill = await updateDraftPurchaseBill({
        tenantId: req.user.tenant_id,
        billId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: bill });
    } catch (err) {
      next(err);
    }
  }
);

// Issue/finalize a draft purchase bill and trigger ledger posting (`sales_purchases.approve`)
router.post(
  '/:id/issue',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const bill = await issueDraftPurchaseBill({
        tenantId: req.user.tenant_id,
        billId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
      });
      res.status(200).json({ success: true, data: bill });
    } catch (err) {
      next(err);
    }
  }
);

// Delete an unissued draft purchase bill by ObjectId (`id`) (`sales_purchases.delete`)
router.delete(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.DELETE),
  async (req, res, next) => {
    try {
      const result = await deleteDraftPurchaseBill({
        tenantId: req.user.tenant_id,
        billId: req.params.id,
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
