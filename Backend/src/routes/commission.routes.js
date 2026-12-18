import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  calculateAndCreateCommission,
  createCommissionRule,
  deleteCommissionRule,
  getCommissionById,
  listCommissionRules,
  listCommissions,
  listCommissionSettlements,
  settleCommission,
  updateCommission,
  updateCommissionRule,
  updateCommissionStatus,
} from '../services/commission.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

router.post(
  '/rules',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const rule = await createCommissionRule({
        tenantId: req.user.tenant_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: rule });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/rules',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const rules = await listCommissionRules({ tenantId: req.user.tenant_id });
      res.status(200).json({ success: true, data: rules });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/rules/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const rule = await updateCommissionRule({
        tenantId: req.user.tenant_id,
        ruleId: req.params.id,
        payload: req.body,
      });
      res.status(200).json({ success: true, data: rule });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/rules/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.DELETE),
  async (req, res, next) => {
    try {
      const result = await deleteCommissionRule({
        tenantId: req.user.tenant_id,
        ruleId: req.params.id,
      });
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const commission = await calculateAndCreateCommission({
        tenantId: req.user.tenant_id,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: commission });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const commissions = await listCommissions({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        queryParams: req.query,
      });
      res.status(200).json({ success: true, data: commissions });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/settlements',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const items = await listCommissionSettlements({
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
  '/settlements',
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const result = await settleCommission({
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
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const commission = await getCommissionById({
        tenantId: req.user.tenant_id,
        commissionId: req.params.id,
        branchScope: req.branchScope || null,
      });
      res.status(200).json({ success: true, data: commission });
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/:id',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.EDIT),
  async (req, res, next) => {
    try {
      const commission = await updateCommission({
        tenantId: req.user.tenant_id,
        commissionId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        payload: req.body || {},
      });
      res.status(200).json({ success: true, data: commission });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  validateObjectId('id'),
  authorizePermission(MODULES.FINANCIAL_MANAGEMENT, ACTIONS.APPROVE),
  async (req, res, next) => {
    try {
      const commission = await updateCommissionStatus({
        tenantId: req.user.tenant_id,
        commissionId: req.params.id,
        branchScope: req.branchScope || null,
        actorUserId: req.user.user_id,
        status: req.body?.status,
        reason: req.body?.reason || '',
      });
      res.status(200).json({ success: true, data: commission });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
