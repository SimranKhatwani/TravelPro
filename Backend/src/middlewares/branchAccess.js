import { DEFAULT_ROLE_NAMES } from '../constants/permissions.js';
import { Branch } from '../modules/branches/branch.model.js';
import { AppError } from '../utils/AppError.js';
import { isValidObjectId, sameObjectId } from '../utils/objectId.js';

/**
 * Enforce tenant ownership and branch-level isolation.
 * - Tenant Admin (or unrestricted tenant user with branch_id === null) may access any active branch of their tenant.
 * - Branch-restricted users (user.branch_id !== null and not Tenant Admin) may only access their assigned branch.
 *
 * @param {{ paramName?: string }} [options]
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
