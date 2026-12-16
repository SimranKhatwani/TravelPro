import { Router } from 'express';
import { ACTIONS, MODULES } from '../../constants/permissions.js';
import { authenticate } from '../../middlewares/authenticate.js';
import {
  authorizeAnyPermission,
  authorizePermission,
} from '../../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { validateObjectId } from '../../middlewares/validateObjectId.js';
import {
  createEmployee,
  getEmployeeById,
  listEmployees,
  updateEmployee,
} from './employee.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

const canRead = authorizeAnyPermission([
  [MODULES.ADMINISTRATION, ACTIONS.VIEW],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE],
  [MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW],
  [MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW],
]);

const canManage = authorizeAnyPermission([
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE_USERS],
]);

router.post('/', canManage, async (req, res, next) => {
  try {
    const employee = await createEmployee({
      tenantId: req.user.tenant_id,
      branchScope: req.branchScope || null,
      actorUserId: req.user.user_id,
      payload: req.body,
    });
    res.status(201).json({ success: true, data: employee });
  } catch (err) {
    next(err);
  }
});

router.get('/', canRead, async (req, res, next) => {
  try {
    const result = await listEmployees({
      tenantId: req.user.tenant_id,
      branchScope: req.branchScope || null,
      queryParams: req.query,
    });
    res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', validateObjectId('id'), canRead, async (req, res, next) => {
  try {
    const employee = await getEmployeeById({
      tenantId: req.user.tenant_id,
      employeeId: req.params.id,
      branchScope: req.branchScope || null,
    });
    res.status(200).json({ success: true, data: employee });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateObjectId('id'), canManage, async (req, res, next) => {
  try {
    const employee = await updateEmployee({
      tenantId: req.user.tenant_id,
      employeeId: req.params.id,
      branchScope: req.branchScope || null,
      actorUserId: req.user.user_id,
      payload: req.body,
    });
    res.status(200).json({ success: true, data: employee });
  } catch (err) {
    next(err);
  }
});

export default router;
