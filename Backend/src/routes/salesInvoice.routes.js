/**
 * Sales Invoice routes (`/api/v1/sales-invoices`).
 * Module: Sales & Purchases.
 * Enforces JWT auth, tenant isolation, and branch scoping.
 * Supports draft creation/edit/deletion, issuing (`/:id/issue` with balanced Dr/Cr
 * journal posting), PDF binary download (`/:id/pdf`), and reversal-safe cancellation.
 */
import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  buildSalesInvoicePdf,
  cancelSalesInvoice,
  createSalesInvoice,
  deleteDraftSalesInvoice,
  getSalesInvoiceById,
  issueDraftSalesInvoice,
  listSalesInvoices,
  updateDraftSalesInvoice,
} from '../services/salesInvoice.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

router.post(
  '/',
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const invoice = await createSalesInvoice({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const result = await listSalesInvoices({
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
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const { buffer, filename } = await buildSalesInvoicePdf({
        tenantId: req.user.tenant_id,
        invoiceId: req.params.id,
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
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const invoice = await getSalesInvoiceById({
        tenantId: req.user.tenant_id,
        invoiceId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/issue',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const invoice = await issueDraftSalesInvoice({
        tenantId: req.user.tenant_id,
        invoiceId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
      });
      res.status(200).json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const invoice = await updateDraftSalesInvoice({
        tenantId: req.user.tenant_id,
        invoiceId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/cancel',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const invoice = await cancelSalesInvoice({
        tenantId: req.user.tenant_id,
        invoiceId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        reason: req.body?.reason || '',
      });
      res.status(200).json({ success: true, data: invoice });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.SALES_PURCHASES, ACTIONS.DELETE),
  async (req, res, next) => {
    try {
      const result = await deleteDraftSalesInvoice({
        tenantId: req.user.tenant_id,
        invoiceId: req.params.id,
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
