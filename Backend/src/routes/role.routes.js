/**
 * Role & Permission routes (`/api/v1/roles`).
 * Module: Administration (RBAC).
 * Enforces JWT auth and tenant isolation. Separates `Role` CRUD from normalized
 * `Permission` matrix reads/updates and exposes the centralized 8-module catalog.
 */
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
  createRoleHandler,
  deleteRoleHandler,
  getRoleByIdHandler,
  getRolePermissionsHandler,
  listPermissionModulesHandler,
  listRolesHandler,
  updateRoleHandler,
  updateRolePermissionsHandler,
  updateRoleStatusHandler,
} from '../controllers/role.controller.js';

const router = Router();

router.use(authenticate, enforceTenantAccess);

const canReadRoles = authorizeAnyPermission([
  [MODULES.ADMINISTRATION, ACTIONS.VIEW],
  [MODULES.ADMINISTRATION, ACTIONS.MANAGE_ROLES],
]);
const canManageRoles = authorizePermission(MODULES.ADMINISTRATION, ACTIONS.MANAGE_ROLES);

router.get('/permissions/modules', canReadRoles, listPermissionModulesHandler);

router.post('/', canManageRoles, createRoleHandler);
router.get('/', canReadRoles, listRolesHandler);
router.get('/:id', validateObjectId('id'), canReadRoles, getRoleByIdHandler);
router.put('/:id', validateObjectId('id'), canManageRoles, updateRoleHandler);
router.patch('/:id/status', validateObjectId('id'), canManageRoles, updateRoleStatusHandler);
router.delete('/:id', validateObjectId('id'), canManageRoles, deleteRoleHandler);

router.get('/:id/permissions', validateObjectId('id'), canReadRoles, getRolePermissionsHandler);
router.put('/:id/permissions', validateObjectId('id'), canManageRoles, updateRolePermissionsHandler);

export default router;
