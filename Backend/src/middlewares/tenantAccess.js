import { AppError } from '../utils/AppError.js';
import { sameObjectId } from '../utils/objectId.js';

/**
 * Enforce strict tenant isolation using the authenticated JWT user's tenant_id.
 * Rejects attempts to spoof another tenant_id via body, query, or params.
 */
export function enforceTenantAccess(req, res, next) {
  if (!req.user?.tenant_id) {
    return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
  }

  const authTenantId = req.user.tenant_id;
  const candidateSources = [
    req.body?.tenant_id,
    req.query?.tenant_id,
    req.params?.tenant_id,
  ];

  for (const candidate of candidateSources) {
    if (candidate !== undefined && candidate !== null && candidate !== '') {
      if (!sameObjectId(candidate, authTenantId)) {
        return next(
          new AppError(
            'Cross-tenant access denied: tenant_id mismatch',
            403,
            'CROSS_TENANT_ACCESS_DENIED'
          )
        );
      }
    }
  }

  req.tenantId = authTenantId;
  return next();
}
