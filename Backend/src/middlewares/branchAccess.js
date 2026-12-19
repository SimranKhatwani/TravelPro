/**
 * @fileoverview Branch-level isolation middleware for multi-branch TravelPro tenants.
 * Should execute after `authenticate` and `enforceTenantAccess`. Populates `req.branchScope`
 * for downstream services and validates any explicitly requested `branch_id` against the tenant.
 */

import { DEFAULT_ROLE_NAMES } from '../constants/permissions.js';
import { Branch } from '../models/branch.model.js';
import { AppError } from '../utils/AppError.js';
import { isValidObjectId, sameObjectId } from '../utils/objectId.js';

/**
 * Enforce tenant ownership and branch-level isolation.
 * - Tenant Admin (or unrestricted tenant user with `branch_id === null`) gets `req.branchScope = null`
 *   and may access any active branch of their tenant.
 * - Branch-restricted users (`user.branch_id !== null` and not Tenant Admin) get `req.branchScope = userBranchId`
 *   and may only access their assigned branch.
 *
 * When a branch ID is provided via `options.paramName`, `req.params.branch_id`, `req.body.branch_id`,
 * or `req.query.branch_id`, this guard verifies the branch exists under `req.user.tenant_id`,
 * rejects cross-branch access for restricted users, and attaches `req.targetBranch`.
 *
 * @param {{ paramName?: string | null }} [options]
 * @returns {import('express').RequestHandler}
 */
export function enforceBranchAccess(options = {}) {
  const { paramName = null } = options;

  return async function branchAccessGuard(req, res, next) {
    try {
      if (!req.user?.tenant_id) {
        return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      }

      const isTenantAdmin = req.user.role_name === DEFAULT_ROLE_NAMES.TENANT_ADMIN;
      const userBranchId = req.user.branch_id || null;
      const isBranchRestricted = Boolean(userBranchId) && !isTenantAdmin;

      req.branchScope = isBranchRestricted ? userBranchId : null;

      // Precedence: explicit route param override > :branch_id param > body > query.
      const requestedBranchId =
        (paramName ? req.params?.[paramName] : null) ??
        req.params?.branch_id ??
        req.body?.branch_id ??
        req.query?.branch_id ??
        null;

      if (requestedBranchId === null || requestedBranchId === undefined || requestedBranchId === '') {
        return next();
      }

      if (!isValidObjectId(requestedBranchId)) {
        return next(new AppError('Invalid branch_id format', 400, 'INVALID_BRANCH_ID'));
      }

      // Always verify branch belongs to the authenticated tenant
      const branch = await Branch.findOne({
        _id: requestedBranchId,
        tenant_id: req.user.tenant_id,
      });

      if (!branch) {
        return next(
          new AppError(
            'Branch not found or does not belong to your tenant',
            404,
            'BRANCH_NOT_FOUND'
          )
        );
      }

      if (isBranchRestricted && !sameObjectId(branch._id, userBranchId)) {
        return next(
          new AppError(
            'Forbidden: branch-restricted user cannot access another branch',
            403,
            'BRANCH_ACCESS_DENIED'
          )
        );
      }

      req.targetBranch = branch;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
