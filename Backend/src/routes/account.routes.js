import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import {
  authorizeAnyPermission,
  authorizePermission,
} from '../middlewares/authorizePermission.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  createAccount,
  deleteAccount,
  getAccountById,
  listAccounts,
  updateAccount,
} from '../services/account.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess);

const canRead = authorizeAnyPermission([
  [MODULES.ACCOUNTING_TAXATION, ACTIONS.VIEW],
  [MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW],
  [MODULES.REPORTS, ACTIONS.VIEW],
]);
const canManage = authorizeAnyPermission([
  [MODULES.ACCOUNTING_TAXATION, ACTIONS.MANAGE],
  [MODULES.ACCOUNTING_TAXATION, ACTIONS.CREATE],
]);

router.post('/', canManage, async (req, res, next) => {
  try {
    const account = await createAccount({
      tenantId: req.user.tenant_id,
      actorUserId: req.user.user_id,
      payload: req.body,
    });
    res.status(201).json({ success: true, data: account });
  } catch (err) {
    next(err);
  }
});

router.get('/', canRead, async (req, res, next) => {
  try {
    const accounts = await listAccounts({
      tenantId: req.user.tenant_id,
      queryParams: req.query,
    });
    res.status(200).json({ success: true, data: accounts });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', validateObjectId('id'), canRead, async (req, res, next) => {
  try {
    const account = await getAccountById({
      tenantId: req.user.tenant_id,
      accountId: req.params.id,
    });
    res.status(200).json({ success: true, data: account });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateObjectId('id'), authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.MANAGE), async (req, res, next) => {
  try {
    const account = await updateAccount({
      tenantId: req.user.tenant_id,
      accountId: req.params.id,
      actorUserId: req.user.user_id,
      payload: req.body,
    });
    res.status(200).json({ success: true, data: account });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', validateObjectId('id'), authorizePermission(MODULES.ACCOUNTING_TAXATION, ACTIONS.MANAGE), async (req, res, next) => {
  try {
    const result = await deleteAccount({
      tenantId: req.user.tenant_id,
      accountId: req.params.id,
      actorUserId: req.user.user_id,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
