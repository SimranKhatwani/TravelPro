import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import { authorizePermission } from '../../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { validateObjectId } from '../../middlewares/validateObjectId.js';
import {
  buildSalesInvoicePdf,
  createSalesInvoice,
  getSalesInvoiceById,
  issueDraftSalesInvoice,
  listSalesInvoices,
} from './salesInvoice.service.js';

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

export default router;
