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
  assignUserRoleHandler,
  createUserHandler,
  deleteUserHandler,
  getUserByIdHandler,
  listUsersHandler,
  updateUserHandler,
  updateUserStatusHandler,
} from './user.controller.js';

const router = Router();

router.use(authenticate, enforceTenantAccess);

const canReadUsers = authorizeAnyPermission([
  [MODULES.ADMINISTRATION, ACTIONS.VIEW],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE_USERS],
]);
const canManageUsers = authorizePermission(MODULES.ADMINISTRATION, ACTIONS.MANAGE_USERS);
const branchGuard = enforceBranchAccess();

router.post('/', canManageUsers, branchGuard, createUserHandler);
router.get('/', canReadUsers, branchGuard, listUsersHandler);
router.get('/:id', validateObjectId('id'), canReadUsers, branchGuard, getUserByIdHandler);
router.put('/:id', validateObjectId('id'), canManageUsers, branchGuard, updateUserHandler);
router.patch('/:id/status', validateObjectId('id'), canManageUsers, branchGuard, updateUserStatusHandler);
router.patch('/:id/role', validateObjectId('id'), canManageUsers, branchGuard, assignUserRoleHandler);
router.delete('/:id', validateObjectId('id'), canManageUsers, branchGuard, deleteUserHandler);

export default router;
