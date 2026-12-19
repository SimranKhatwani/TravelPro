/**
 * @fileoverview HTTP request handlers for tenant branch management.
 * Relies on `authenticate`, `enforceTenantAccess`, and `enforceBranchAccess` middleware
 * to enforce tenant isolation (`req.user.tenant_id`) and optional branch-level scoping (`req.branchScope`).
 */

import {
  createBranch,
  deleteBranch,
  getBranchById,
  listBranches,
  updateBranch,
} from '../services/branch.service.js';

/**
 * Create a new branch under the authenticated tenant (subject to plan `branch_limit` quota).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function createBranchHandler(req, res, next) {
  try {
    const branch = await createBranch({
      tenantId: req.user.tenant_id,
      payload: req.body,
    });
    res.status(201).json({ success: true, data: branch });
  } catch (err) {
    next(err);
  }
}

/**
 * List branches visible to the authenticated user, narrowed to `req.branchScope` when branch-restricted.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function listBranchesHandler(req, res, next) {
  try {
    const branches = await listBranches({
      tenantId: req.user.tenant_id,
      branchScope: req.branchScope || null,
    });
    res.status(200).json({ success: true, data: branches });
  } catch (err) {
    next(err);
  }
}

/**
 * Fetch a single branch by ID within the tenant and user's branch scope.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function getBranchByIdHandler(req, res, next) {
  try {
    const branch = await getBranchById({
      tenantId: req.user.tenant_id,
      branchId: req.params.id,
      branchScope: req.branchScope || null,
    });
    res.status(200).json({ success: true, data: branch });
  } catch (err) {
    next(err);
  }
}

/**
 * Update branch details within the authenticated tenant and user's branch scope.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function updateBranchHandler(req, res, next) {
  try {
    const branch = await updateBranch({
      tenantId: req.user.tenant_id,
      branchId: req.params.id,
      branchScope: req.branchScope || null,
      payload: req.body,
    });
    res.status(200).json({ success: true, data: branch });
  } catch (err) {
    next(err);
  }
}

/**
 * Delete or deactivate a branch within the authenticated tenant and user's branch scope.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function deleteBranchHandler(req, res, next) {
  try {
    const result = await deleteBranch({
      tenantId: req.user.tenant_id,
      branchId: req.params.id,
      branchScope: req.branchScope || null,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
