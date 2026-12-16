export const MODULES = Object.freeze({
  DASHBOARD: 'dashboard',
  TRAVEL_OPERATIONS: 'travel_operations',
  BOOKING_INTEGRATIONS: 'booking_integrations',
  SALES_PURCHASES: 'sales_purchases',
  FINANCIAL_MANAGEMENT: 'financial_management',
  ACCOUNTING_TAXATION: 'accounting_taxation',
  REPORTS: 'reports',
  ADMINISTRATION: 'administration',
});

export const MODULE_LIST = Object.freeze(Object.values(MODULES));

export const ACTIONS = Object.freeze({
  VIEW: 'view',
  CREATE: 'create',
  EDIT: 'edit',
  DELETE: 'delete',
  APPROVE: 'approve',
  REJECT: 'reject',
  EXPORT: 'export',
  MANAGE: 'manage',
  MANAGE_USERS: 'manage_users',
  MANAGE_ROLES: 'manage_roles',
  MANAGE_BRANCHES: 'manage_branches',
});

export const ACTION_LIST = Object.freeze(Object.values(ACTIONS));

/**
 * Centralized permission definitions across TravelPro's 8 finalized modules.
 * Only meaningful actions are defined per module.
 */
export const PERMISSION_MODULES = Object.freeze({
  [MODULES.DASHBOARD]: {
    module: MODULES.DASHBOARD,
    label: 'Dashboard',
    description: 'Executive and branch operational KPIs and financial overview',
    actions: {
      [ACTIONS.VIEW]: 'View dashboards and KPI summaries',
      [ACTIONS.EXPORT]: 'Export dashboard snapshots and summaries',
    },
  },
  [MODULES.TRAVEL_OPERATIONS]: {
    module: MODULES.TRAVEL_OPERATIONS,
    label: 'Travel Operations',
    description: 'Enquiries, quotations, bookings, passengers, and travel documents',
    actions: {
      [ACTIONS.VIEW]: 'View enquiries, quotations, bookings, passengers, and travel documents',
      [ACTIONS.CREATE]: 'Create enquiries, quotations, bookings, and travel documents',
      [ACTIONS.EDIT]: 'Edit enquiries, quotations, bookings, and travel documents',
      [ACTIONS.DELETE]: 'Delete or cancel draft travel operation records',
      [ACTIONS.APPROVE]: 'Approve quotations and confirm travel bookings',
      [ACTIONS.EXPORT]: 'Export travel itineraries, vouchers, and documents',
    },
  },
  [MODULES.BOOKING_INTEGRATIONS]: {
    module: MODULES.BOOKING_INTEGRATIONS,
    label: 'Booking Integrations',
    description: 'GDS, airline, hotel, and supplier API integrations',
    actions: {
      [ACTIONS.VIEW]: 'View booking integration settings and synchronization logs',
      [ACTIONS.CREATE]: 'Configure new booking integration connectors',
      [ACTIONS.EDIT]: 'Modify booking integration credentials and mappings',
      [ACTIONS.MANAGE]: 'Trigger sync jobs, toggle connectors, and manage integration health',
    },
  },
  [MODULES.SALES_PURCHASES]: {
    module: MODULES.SALES_PURCHASES,
    label: 'Sales & Purchases',
    description: 'Sales invoices, purchase bills, credit notes, debit notes, customers, and vendors',
    actions: {
      [ACTIONS.VIEW]: 'View sales invoices, purchase bills, credit notes, and debit notes',
      [ACTIONS.CREATE]: 'Create sales invoices, purchase bills, credit notes, and debit notes',
      [ACTIONS.EDIT]: 'Edit draft sales and purchase documents',
      [ACTIONS.DELETE]: 'Delete draft sales and purchase documents',
      [ACTIONS.APPROVE]: 'Approve sales invoices, purchase bills, and credit/debit notes',
      [ACTIONS.EXPORT]: 'Export sales and purchase registers',
    },
  },
  [MODULES.FINANCIAL_MANAGEMENT]: {
    module: MODULES.FINANCIAL_MANAGEMENT,
    label: 'Financial Management',
    description: 'Customer receipts, vendor payments, expenses, refunds, and commissions',
    actions: {
      [ACTIONS.VIEW]: 'View customer receipts, vendor payments, expenses, refunds, and commissions',
      [ACTIONS.CREATE]: 'Record customer receipts, vendor payments, expenses, refunds, and commissions',
      [ACTIONS.EDIT]: 'Edit pending financial transactions',
      [ACTIONS.DELETE]: 'Delete or void draft financial transactions',
      [ACTIONS.APPROVE]: 'Approve vendor payments, expenses, refunds, and commission payouts',
      [ACTIONS.REJECT]: 'Reject pending expense, refund, or payout requests',
      [ACTIONS.EXPORT]: 'Export financial transaction statements',
    },
  },
  [MODULES.ACCOUNTING_TAXATION]: {
    module: MODULES.ACCOUNTING_TAXATION,
    label: 'Accounting & Taxation',
    description: 'Chart of accounts, ledgers, journal entries, cash/bank books, GST, and TCS',
    actions: {
      [ACTIONS.VIEW]: 'View general/party ledgers, journals, cash/bank books, GST, and TCS data',
      [ACTIONS.CREATE]: 'Create journal entries and tax adjustment vouchers',
      [ACTIONS.EDIT]: 'Edit unposted journal entries and tax mappings',
      [ACTIONS.APPROVE]: 'Post journal entries and approve tax filings',
      [ACTIONS.EXPORT]: 'Export accounting books and GST/TCS returns',
      [ACTIONS.MANAGE]: 'Manage chart of accounts, fiscal periods, and taxation rules',
    },
  },
  [MODULES.REPORTS]: {
    module: MODULES.REPORTS,
    label: 'Reports',
    description: 'Financial statements, operational analytics, and statutory tax reports',
    actions: {
      [ACTIONS.VIEW]: 'View P&L, balance sheet, trial balance, cash flow, booking, and tax reports',
      [ACTIONS.EXPORT]: 'Export reports to PDF, CSV, or Excel',
    },
  },
  [MODULES.ADMINISTRATION]: {
    module: MODULES.ADMINISTRATION,
    label: 'Administration',
    description: 'Tenant users, roles, permissions, branches, audit logs, and settings',
    actions: {
      [ACTIONS.VIEW]: 'View tenant profile, branches, users, roles, notifications, and audit logs',
      [ACTIONS.MANAGE_USERS]: 'Create, edit, activate/deactivate, and assign roles to users',
      [ACTIONS.MANAGE_ROLES]: 'Create, edit, delete roles and assign role permissions',
      [ACTIONS.MANAGE_BRANCHES]: 'Create, update, and manage tenant branches',
      [ACTIONS.MANAGE]: 'Manage tenant-wide settings, policies, and system configuration',
    },
  },
});

const registry = new Map();

for (const modConfig of Object.values(PERMISSION_MODULES)) {
  for (const [action, description] of Object.entries(modConfig.actions)) {
    const permission_key = `${modConfig.module}.${action}`;
    registry.set(
      permission_key,
      Object.freeze({
        permission_key,
        module: modConfig.module,
        action,
        description,
      })
    );
  }
}

export const PERMISSION_REGISTRY = registry;
export const ALL_PERMISSION_KEYS = Object.freeze([...registry.keys()]);

/**
 * Validate whether a (module, action) pair exists in the centralized configuration.
 * @param {string} moduleName
 * @param {string} actionName
 * @returns {boolean}
 */
export function isValidPermission(moduleName, actionName) {
  if (!moduleName || !actionName) return false;
  return registry.has(`${moduleName}.${actionName}`);
}

/**
 * Validate whether a permission_key exists in the centralized configuration.
 * @param {string} permissionKey
 * @returns {boolean}
 */
export function isValidPermissionKey(permissionKey) {
  if (typeof permissionKey !== 'string') return false;
  return registry.has(permissionKey.trim().toLowerCase());
}

/**
 * Resolve a permission_key into its canonical descriptor, or null if invalid.
 * @param {string} permissionKey
 * @returns {{ permission_key: string, module: string, action: string, description: string } | null}
 */
export function getPermissionDescriptor(permissionKey) {
  if (typeof permissionKey !== 'string') return null;
  return registry.get(permissionKey.trim().toLowerCase()) || null;
}

/**
 * Return the module/action matrix for API discovery and UI rendering.
 */
export function getModulePermissionsMatrix() {
  return Object.values(PERMISSION_MODULES).map((mod) => ({
    module: mod.module,
    label: mod.label,
    description: mod.description,
    permissions: Object.entries(mod.actions).map(([action, description]) => ({
      permission_key: `${mod.module}.${action}`,
      module: mod.module,
      action,
      description,
    })),
  }));
}

/**
 * Default system roles provisioned for each onboarded tenant.
 */
export const DEFAULT_ROLE_NAMES = Object.freeze({
  TENANT_ADMIN: 'Tenant Admin',
  BRANCH_MANAGER: 'Branch Manager',
  ACCOUNTANT: 'Accountant',
  TRAVEL_EXECUTIVE: 'Travel Executive',
});

export const DEFAULT_ROLE_DEFINITIONS = Object.freeze([
  {
    role_name: DEFAULT_ROLE_NAMES.TENANT_ADMIN,
    description: 'Full authorized access across all modules and branches within the tenant',
    is_system_role: true,
    permission_keys: ALL_PERMISSION_KEYS,
  },
  {
    role_name: DEFAULT_ROLE_NAMES.BRANCH_MANAGER,
    description: 'Manages assigned branch travel operations, sales, financial approvals, and reports',
    is_system_role: true,
    permission_keys: [
      'dashboard.view',
      'dashboard.export',
      'travel_operations.view',
      'travel_operations.create',
      'travel_operations.edit',
      'travel_operations.delete',
      'travel_operations.approve',
      'travel_operations.export',
      'booking_integrations.view',
      'sales_purchases.view',
      'sales_purchases.create',
      'sales_purchases.edit',
      'sales_purchases.approve',
      'sales_purchases.export',
      'financial_management.view',
      'financial_management.create',
      'financial_management.edit',
      'financial_management.approve',
      'financial_management.reject',
      'financial_management.export',
      'accounting_taxation.view',
      'accounting_taxation.export',
      'reports.view',
      'reports.export',
      'administration.view',
    ],
  },
  {
    role_name: DEFAULT_ROLE_NAMES.ACCOUNTANT,
    description: 'Manages accounting books, taxation, invoices, receipts, payments, and financial reports',
    is_system_role: true,
    permission_keys: [
      'dashboard.view',
      'dashboard.export',
      'travel_operations.view',
      'sales_purchases.view',
      'sales_purchases.create',
      'sales_purchases.edit',
      'sales_purchases.approve',
      'sales_purchases.export',
      'financial_management.view',
      'financial_management.create',
      'financial_management.edit',
      'financial_management.approve',
      'financial_management.reject',
      'financial_management.export',
      'accounting_taxation.view',
      'accounting_taxation.create',
      'accounting_taxation.edit',
      'accounting_taxation.approve',
      'accounting_taxation.export',
      'accounting_taxation.manage',
      'reports.view',
      'reports.export',
    ],
  },
  {
    role_name: DEFAULT_ROLE_NAMES.TRAVEL_EXECUTIVE,
    description: 'Handles enquiries, quotations, bookings, passengers, and travel documents',
    is_system_role: true,
    permission_keys: [
      'dashboard.view',
      'travel_operations.view',
      'travel_operations.create',
      'travel_operations.edit',
      'travel_operations.export',
      'booking_integrations.view',
      'sales_purchases.view',
      'sales_purchases.create',
      'reports.view',
    ],
  },
]);
