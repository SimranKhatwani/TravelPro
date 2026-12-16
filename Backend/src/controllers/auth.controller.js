import {
  changeUserPassword,
  loginUser,
  logoutUser,
} from '../services/auth.service.js';

export async function login(req, res, next) {
  try {
    const result = await loginUser(req.body || {});
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req, res, next) {
  try {
    const result = await logoutUser(req.user.user_id, req.user.tenant_id);
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

export async function me(req, res, next) {
  try {
    res.status(200).json({
      success: true,
      data: {
        user: req.user,
        tenant: req.tenant,
        branch: req.branch,
        role: req.role,
        permissions: req.permissions,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function changePassword(req, res, next) {
  try {
    const result = await changeUserPassword(
      req.user.user_id,
      req.user.tenant_id,
      req.body || {}
    );
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
