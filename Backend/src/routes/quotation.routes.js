/**
 * Quotation routes (`/api/v1/quotations`).
 * Module: Travel Operations.
 * Enforces JWT auth, tenant isolation, and branch scoping.
 * Supports draft CRUD, PDF export (`/:id/pdf`), revision creation, approval status
 * transitions, and atomic conversion into a confirmed `Booking`.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  buildQuotationPdf,
  convertQuotationToBooking,
  createQuotation,
  deleteDraftQuotation,
  getQuotationById,
  listQuotations,
  reviseQuotation,
  updateDraftQuotation,
  updateQuotationStatus,
} from '../services/quotation.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

router.post(
  '/',
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const quotation = await createQuotation({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: quotation });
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
      const result = await listQuotations({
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
  '/:id/pdf',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const { buffer, filename } = await buildQuotationPdf({
        tenantId: req.user.tenant_id,
        quotationId: req.params.id,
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

router.get(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const quotation = await getQuotationById({
        tenantId: req.user.tenant_id,
        quotationId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: quotation });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const quotation = await updateDraftQuotation({
        tenantId: req.user.tenant_id,
        quotationId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: quotation });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/revise',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const quotation = await reviseQuotation({
        tenantId: req.user.tenant_id,
        quotationId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: quotation });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const quotation = await updateQuotationStatus({
        tenantId: req.user.tenant_id,
        quotationId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        status: req.body?.status,
      });
      res.status(200).json({ success: true, data: quotation });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/convert-to-booking',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const result = await convertQuotationToBooking({
        tenantId: req.user.tenant_id,
        quotationId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.TRAVEL_OPERATIONS, ACTIONS.DELETE),
  async (req, res, next) => {
    try {
      const result = await deleteDraftQuotation({
        tenantId: req.user.tenant_id,
        quotationId: req.params.id,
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
