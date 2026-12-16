import { isValidPermission } from '../constants/permissions.js';
import { AppError } from '../utils/AppError.js';

/**
 * Require the authenticated user's role to hold a specific module + action permission.
 * @param {string} moduleName
 * @param {string} actionName
 */
export function authorizePermission(moduleName, actionName) {
  if (!isValidPermission(moduleName, actionName)) {
    throw new Error(`Invalid permission configured in route: ${moduleName}.${actionName}`);
  }

  const requiredKey = `${moduleName}.${actionName}`;

  return function permissionGuard(req, res, next) {
    if (!req.user || !req.permissionSet) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }

    if (!req.permissionSet.has(requiredKey)) {
      return next(
        new AppError(
          `Forbidden: missing required permission (${requiredKey})`,
          403,
          'FORBIDDEN'
        )
      );
    }

    return next();
  };
}

/**
 * Require the authenticated user's role to hold at least one of the listed [module, action] pairs.
 * @param {Array<[string, string]>} pairs
 */
export function authorizeAnyPermission(pairs) {
  const keys = pairs.map(([mod, act]) => {
    if (!isValidPermission(mod, act)) {
      throw new Error(`Invalid permission configured in route: ${mod}.${act}`);
    }
    return `${mod}.${act}`;
  });

  return function anyPermissionGuard(req, res, next) {
    if (!req.user || !req.permissionSet) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }

    const allowed = keys.some((key) => req.permissionSet.has(key));
    if (!allowed) {
      return next(
        new AppError(
          `Forbidden: requires one of [${keys.join(', ')}]`,
          403,
          'FORBIDDEN'
        )
      );
    }

    return next();
  };
}
