import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import {
  authorizeAnyPermission,
  authorizePermission,
} from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceUserQuota, requireActiveSubscription } from '../middlewares/subscription.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  createEmployee,
  deleteEmployee,
  listEmployees,
  updateEmployee,
} from '../services/employee.service.js';
import {
  createStaffMember,
  deleteStaffMember,
  getStaffDirectoryOverview,
  getStaffMemberPermissions,
  updateStaffMember,
  updateStaffMemberPermissions,
} from '../services/staff.service.js';
import {
  getUserById,
  revealUserPassword,
  updateUserPassword,
  updateUserStatus,
} from '../services/user.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

const canReadStaff = authorizeAnyPermission([
  [MODULES.ADMINISTRATION, ACTIONS.VIEW],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE_USERS],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE_ROLES],
  [MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW],
]);

const canReadEmployees = authorizeAnyPermission([
  [MODULES.ADMINISTRATION, ACTIONS.VIEW],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE_USERS],
  [MODULES.TRAVEL_OPERATIONS, ACTIONS.VIEW],
  [MODULES.FINANCIAL_MANAGEMENT, ACTIONS.VIEW],
]);

const canManageEmployees = authorizeAnyPermission([
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE_USERS],
]);

const canManageUsers = authorizePermission(MODULES.ADMINISTRATION, ACTIONS.MANAGE_USERS);
const canReadRoles = authorizeAnyPermission([
  [MODULES.ADMINISTRATION, ACTIONS.VIEW],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE_ROLES],
]);
const canManageRoles = authorizePermission(MODULES.ADMINISTRATION, ACTIONS.MANAGE_ROLES);

router.get('/', canReadStaff, async (req, res, next) => {
  try {
    const overview = await getStaffDirectoryOverview({
      tenantId: req.user.tenant_id,
      branchScope: req.branchScope || null,
    });
    res.status(200).json({ success: true, data: overview });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  canManageUsers,
  requireActiveSubscription,
  enforceUserQuota,
  async (req, res, next) => {
    try {
      const result = await createStaffMember({
        tenantId: req.user.tenant_id,
        branchScope: req.branchScope || null,
        actingPermissionSet: req.permissionSet,
        actorUserId: req.user.user_id,
        payload: req.body,
      });
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// Employee profile lookup & management (registered before /:id)
router.get('/employees', canReadEmployees, async (req, res, next) => {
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

router.post('/employees', canManageEmployees, async (req, res, next) => {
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

router.put('/employees/:id', validateObjectId('id'), canManageEmployees, async (req, res, next) => {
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

router.delete('/employees/:id', validateObjectId('id'), canManageEmployees, async (req, res, next) => {
  try {
    const result = await deleteEmployee({
      tenantId: req.user.tenant_id,
      employeeId: req.params.id,
      branchScope: req.branchScope || null,
      actorUserId: req.user.user_id,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', validateObjectId('id'), canReadStaff, async (req, res, next) => {
  try {
    const user = await getUserById({
      tenantId: req.user.tenant_id,
      userId: req.params.id,
      branchScope: req.branchScope || null,
    });
    res.status(200).json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateObjectId('id'), canManageUsers, async (req, res, next) => {
  try {
    const result = await updateStaffMember({
      tenantId: req.user.tenant_id,
      branchScope: req.branchScope || null,
      actingPermissionSet: req.permissionSet,
      actorUserId: req.user.user_id,
      userId: req.params.id,
      payload: req.body,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/password', validateObjectId('id'), canManageUsers, async (req, res, next) => {
  try {
    const result = await revealUserPassword({
      tenantId: req.user.tenant_id,
      userId: req.params.id,
      branchScope: req.branchScope || null,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/password', validateObjectId('id'), canManageUsers, async (req, res, next) => {
  try {
    const user = await updateUserPassword({
      tenantId: req.user.tenant_id,
      userId: req.params.id,
      branchScope: req.branchScope || null,
      actorUserId: req.user.user_id,
      newPassword: req.body?.password,
    });
    res.status(200).json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', validateObjectId('id'), canManageUsers, async (req, res, next) => {
  try {
    const user = await updateUserStatus({
      tenantId: req.user.tenant_id,
      userId: req.params.id,
      actorUserId: req.user.user_id,
      branchScope: req.branchScope || null,
      status: req.body?.status,
    });
    res.status(200).json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', validateObjectId('id'), canManageUsers, async (req, res, next) => {
  try {
    const result = await deleteStaffMember({
      tenantId: req.user.tenant_id,
      userId: req.params.id,
      branchScope: req.branchScope || null,
      actorUserId: req.user.user_id,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/permissions', validateObjectId('id'), canReadRoles, async (req, res, next) => {
  try {
    const result = await getStaffMemberPermissions({
      tenantId: req.user.tenant_id,
      userId: req.params.id,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/permissions', validateObjectId('id'), canManageRoles, async (req, res, next) => {
  try {
    const result = await updateStaffMemberPermissions({
      tenantId: req.user.tenant_id,
      actorUserId: req.user.user_id,
      actingUserRoleName: req.user.role_name,
      actingPermissionSet: req.permissionSet,
      userId: req.params.id,
      permissions: req.body?.permissions || [],
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
