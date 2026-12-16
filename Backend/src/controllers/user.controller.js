import {
  assignUserRole,
  createUser,
  deleteUser,
  getUserById,
  listUsers,
  updateUser,
  updateUserStatus,
} from '../services/user.service.js';

export async function createUserHandler(req, res, next) {
  try {
    const user = await createUser({
      tenantId: req.user.tenant_id,
      branchScope: req.branchScope || null,
      actingPermissionSet: req.permissionSet,
      payload: req.body,
    });
    res.status(201).json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

export async function listUsersHandler(req, res, next) {
  try {
    const users = await listUsers({
      tenantId: req.user.tenant_id,
      branchScope: req.branchScope || null,
      queryParams: req.query || {},
    });
    res.status(200).json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
}

export async function getUserByIdHandler(req, res, next) {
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
}

export async function updateUserHandler(req, res, next) {
  try {
    const user = await updateUser({
      tenantId: req.user.tenant_id,
      userId: req.params.id,
      branchScope: req.branchScope || null,
      payload: req.body,
    });
    res.status(200).json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

export async function updateUserStatusHandler(req, res, next) {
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
}

export async function assignUserRoleHandler(req, res, next) {
  try {
    const user = await assignUserRole({
      tenantId: req.user.tenant_id,
      userId: req.params.id,
      actorUserId: req.user.user_id,
      branchScope: req.branchScope || null,
      actingPermissionSet: req.permissionSet,
      role_id: req.body?.role_id,
    });
    res.status(200).json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

export async function deleteUserHandler(req, res, next) {
  try {
    const result = await deleteUser({
      tenantId: req.user.tenant_id,
      userId: req.params.id,
      actorUserId: req.user.user_id,
      branchScope: req.branchScope || null,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
