/**
 * @fileoverview HTTP request handlers for tenant user authentication and session management.
 * Protected endpoints (`logout`, `me`, `changePassword`) expect `authenticate` middleware
 * to have populated `req.user`, `req.tenant`, `req.branch`, `req.role`, and `req.permissions`.
 */

import {
  changeUserPassword,
  loginUser,
  logoutUser,
} from '../services/auth.service.js';

/**
 * Authenticate a tenant user with email and password and return a signed JWT plus session context.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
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

/**
 * Invalidate the current user's active JWT sessions by incrementing their `token_version`.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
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

/**
 * Return the live authenticated user profile, tenant, branch, role, and expanded permission keys
 * resolved by the `authenticate` middleware.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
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

/**
 * Change the authenticated user's password and revoke prior tokens via `token_version` rotation.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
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
