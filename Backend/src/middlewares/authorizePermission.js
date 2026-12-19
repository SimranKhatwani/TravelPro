/**
 * @fileoverview Role-Based Access Control (RBAC) middleware factories.
 * Must run after `authenticate` (which populates `req.permissionSet` and `req.rawPermissionSet`).
 * Supports two-tier permissions: coarse `module.action` keys and optional 3-segment
 * `module.submodule.action` keys mapped from `req.baseUrl` and transaction type.
 */

import { ACTIONS, isValidPermission, MODULES } from '../constants/permissions.js';
import { AppError } from '../utils/AppError.js';

const TX_TYPE_TO_SUBMODULE = {
  receipt: 'customer_receipts',
  payment: 'vendor_payments',
  expense: 'expenses',
  refund: 'refunds',
};

/**
 * Infer the RBAC submodule key corresponding to the mounted Express router (`req.baseUrl`).
 * Returns `null` when the route has no finer-grained submodule mapping.
 *
 * @param {import('express').Request} req
 * @param {string} moduleName
 * @returns {string | null}
 */
function resolveRequestSubmodule(req, moduleName) {
  const base = String(req.baseUrl || '').toLowerCase();

  if (moduleName === MODULES.DASHBOARD) return 'executive_dashboard';
  if (moduleName === MODULES.TRAVEL_OPERATIONS) {
    if (base.endsWith('/enquiries')) return 'enquiries';
    if (base.endsWith('/quotations')) return 'quotations';
    if (base.endsWith('/bookings')) return 'bookings';
    if (base.endsWith('/travel-documents')) return 'travel_documents';
  }
  if (moduleName === MODULES.SALES_PURCHASES) {
    if (base.endsWith('/sales-invoices')) return 'sales_invoices';
    if (base.endsWith('/purchase-bills')) return 'purchase_bills';
    if (base.endsWith('/adjustment-notes')) return 'adjustment_notes';
  }
  if (moduleName === MODULES.FINANCIAL_MANAGEMENT) {
    if (base.endsWith('/commissions')) return 'commissions';
    if (base.endsWith('/transactions')) {
      const txType = String(req.body?.transaction_type || req.query?.transaction_type || '').toLowerCase();
      return TX_TYPE_TO_SUBMODULE[txType] || null;
    }
    if (base.endsWith('/payments')) return 'customer_receipts';
  }
  if (moduleName === MODULES.ACCOUNTING_TAXATION) {
    if (base.endsWith('/accounts')) return 'chart_of_accounts';
    if (base.endsWith('/journal-entries')) return 'journal_entries';
    if (base.endsWith('/bank-reconciliations')) return 'ledgers_books';
  }
  if (moduleName === MODULES.BOOKING_INTEGRATIONS) {
    if (base.endsWith('/providers')) return 'booking_providers';
    if (base.endsWith('/integrations') || base.endsWith('/provider-bookings')) return 'provider_integrations';
  }
  if (moduleName === MODULES.ADMINISTRATION) {
    if (base.endsWith('/tenants')) return 'tenant_profile';
    if (base.endsWith('/branches')) return 'branches';
    if (
      base.endsWith('/staff') ||
      base.endsWith('/roles')
    )
      return 'staff_directory';
    if (base.endsWith('/parties')) return 'contacts';
    if (base.endsWith('/subscriptions')) return 'subscriptions';
    if (base.endsWith('/notifications')) return 'notifications';
    if (base.endsWith('/audit-logs')) return 'audit_logs';
    if (base.endsWith('/settings')) return 'settings';
  }
  return null;
}

/**
 * Evaluate submodule-level access when the role defines explicit 3-segment keys (`module.submodule.action`).
 * Roles with only coarse `module.action` keys are granted access across all submodules of that module.
 *
 * @param {import('express').Request} req
 * @param {string} moduleName
 * @param {string} actionName
 * @returns {boolean}
 */
function hasSubmoduleAccess(req, moduleName, actionName) {
  const rawSet = req.rawPermissionSet || req.permissionSet;
  const subPrefix = `${moduleName}.`;
  let hasExplicitSubConfig = false;
  for (const k of rawSet) {
    if (k.startsWith(subPrefix) && k.split('.').length === 3) {
      hasExplicitSubConfig = true;
      break;
    }
  }
  if (!hasExplicitSubConfig) return true;

  const submod = resolveRequestSubmodule(req, moduleName);
  if (!submod) return true;

  // Submodule permissions collapse create/update/delete/approve into `write` while preserving `view`.
  const requiredAction = actionName === ACTIONS.VIEW ? ACTIONS.VIEW : ACTIONS.WRITE;
  return req.permissionSet.has(`${moduleName}.${submod}.${requiredAction}`);
}

/**
 * Require the authenticated user's role to hold a specific module + action permission.
 * Fails fast at route registration time if an invalid permission pair is configured.
 * When submodule-level permissions are configured on the role, also enforces submodule access.
 *
 * @param {string} moduleName - Module identifier from `MODULES`.
 * @param {string} actionName - Action identifier from `ACTIONS`.
 * @returns {import('express').RequestHandler}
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

    if (!req.permissionSet.has(requiredKey) || !hasSubmoduleAccess(req, moduleName, actionName)) {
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
 * Require the authenticated user's role to hold at least one of the listed `[module, action]` pairs.
 * Useful for shared endpoints accessible by multiple functional roles.
 *
 * @param {Array<[string, string]>} pairs - Non-empty list of `[moduleName, actionName]` tuples.
 * @returns {import('express').RequestHandler}
 */
export function authorizeAnyPermission(pairs) {
  const normalizedPairs = pairs.map(([mod, act]) => {
    if (!isValidPermission(mod, act)) {
      throw new Error(`Invalid permission configured in route: ${mod}.${act}`);
    }
    return { mod, act, key: `${mod}.${act}` };
  });

  return function anyPermissionGuard(req, res, next) {
    if (!req.user || !req.permissionSet) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }

    const allowed = normalizedPairs.some(
      ({ mod, act, key }) => req.permissionSet.has(key) && hasSubmoduleAccess(req, mod, act)
    );
    if (!allowed) {
      return next(
        new AppError(
          `Forbidden: requires one of [${normalizedPairs.map((p) => p.key).join(', ')}]`,
          403,
          'FORBIDDEN'
        )
      );
    }

    return next();
  };
}
