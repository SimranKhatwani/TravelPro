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
  WRITE: 'write',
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
    submodules: [
      { submodule: 'executive_dashboard', label: 'Executive Dashboard & KPIs' },
    ],
    actions: {
      [ACTIONS.VIEW]: 'View dashboards and KPI summaries',
      [ACTIONS.EXPORT]: 'Export dashboard snapshots and summaries',
    },
  },
  [MODULES.TRAVEL_OPERATIONS]: {
    module: MODULES.TRAVEL_OPERATIONS,
    label: 'Travel Operations',
    description: 'Enquiries, quotations, bookings, passengers, and travel documents',
    submodules: [
      { submodule: 'enquiries', label: 'Enquiries' },
      { submodule: 'quotations', label: 'Quotations' },
      { submodule: 'bookings', label: 'Bookings' },
      { submodule: 'travel_documents', label: 'Travel Documents' },
    ],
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
    submodules: [
      { submodule: 'provider_integrations', label: 'Provider Integrations' },
      { submodule: 'booking_providers', label: 'Booking Providers Catalog' },
    ],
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
    submodules: [
      { submodule: 'sales_invoices', label: 'Sales Invoices' },
      { submodule: 'purchase_bills', label: 'Purchase Bills' },
      { submodule: 'adjustment_notes', label: 'Adjustment Notes' },
    ],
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
    submodules: [
      { submodule: 'customer_receipts', label: 'Customer Receipts' },
      { submodule: 'vendor_payments', label: 'Vendor Payments' },
      { submodule: 'expenses', label: 'Expenses' },
      { submodule: 'refunds', label: 'Refunds' },
      { submodule: 'commissions', label: 'Commissions' },
    ],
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
    submodules: [
      { submodule: 'chart_of_accounts', label: 'Chart of Accounts' },
      { submodule: 'journal_entries', label: 'Journal Entries' },
      { submodule: 'ledgers_books', label: 'Ledgers & Books (Cash, Bank, Day Book)' },
    ],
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
    submodules: [
      { submodule: 'financial_statements', label: 'Financial Statements (P&L, Balance Sheet, Trial Balance)' },
      { submodule: 'tax_operational_exports', label: 'Operational & Tax Reports (GST / TCS)' },
    ],
    actions: {
      [ACTIONS.VIEW]: 'View P&L, balance sheet, trial balance, cash flow, booking, and tax reports',
      [ACTIONS.EXPORT]: 'Export reports to PDF, CSV, or Excel',
    },
  },
  [MODULES.ADMINISTRATION]: {
    module: MODULES.ADMINISTRATION,
    label: 'Administration',
    description: 'Tenant users, roles, permissions, branches, audit logs, and settings',
    submodules: [
      { submodule: 'tenant_profile', label: 'Tenant Profile' },
      { submodule: 'branches', label: 'Branches' },
      { submodule: 'staff_directory', label: 'Staff Directory (Users, Roles & Employees)' },
      { submodule: 'contacts', label: 'Customers & Suppliers' },
      { submodule: 'subscriptions', label: 'Subscriptions' },
      { submodule: 'notifications', label: 'Notifications' },
      { submodule: 'audit_logs', label: 'Audit Logs' },
      { submodule: 'settings', label: 'Settings' },
    ],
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
        submodule: '',
        action,
        description,
      })
    );
  }

  for (const sub of modConfig.submodules || []) {
    const viewKey = `${modConfig.module}.${sub.submodule}.view`;
    const writeKey = `${modConfig.module}.${sub.submodule}.write`;
    registry.set(
      viewKey,
      Object.freeze({
        permission_key: viewKey,
        module: modConfig.module,
        submodule: sub.submodule,
        action: ACTIONS.VIEW,
        description: `Read-only access to ${sub.label}`,
      })
    );
    registry.set(
      writeKey,
      Object.freeze({
        permission_key: writeKey,
        module: modConfig.module,
        submodule: sub.submodule,
        action: ACTIONS.WRITE,
        description: `Read and write access to ${sub.label}`,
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
export function isValidPermission(moduleName, actionName, submoduleName = '') {
  if (!moduleName || !actionName) return false;
  const key = submoduleName ? `${moduleName}.${submoduleName}.${actionName}` : `${moduleName}.${actionName}`;
  return registry.has(key);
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
 * Resolve the list of module keys for which a permissionSet has view (or submodule view) access.
 */
export function resolveAllowedNotificationModules(permissionSet) {
  const perms = permissionSet || new Set();
  const allowed = [];

  for (const modConfig of Object.values(PERMISSION_MODULES)) {
    const mod = modConfig.module;
    const subs = modConfig.submodules || [];
    const hasSubConfig = subs.some(
      (s) => perms.has(`${mod}.${s.submodule}.view`) || perms.has(`${mod}.${s.submodule}.write`)
    );
    if (hasSubConfig) {
      if (subs.some((s) => perms.has(`${mod}.${s.submodule}.view`))) {
        allowed.push(mod);
      }
    } else if (perms.has(`${mod}.${ACTIONS.VIEW}`)) {
      allowed.push(mod);
    }
  }

  return allowed;
}

/**
 * Return the module/action matrix for API discovery and UI rendering.
 */
export function getModulePermissionsMatrix() {
  return Object.values(PERMISSION_MODULES).map((mod) => ({
    module: mod.module,
    label: mod.label,
    description: mod.description,
    submodules: (mod.submodules || []).map((sub) => ({
      submodule: sub.submodule,
      label: sub.label,
      view_key: `${mod.module}.${sub.submodule}.${ACTIONS.VIEW}`,
      write_key: `${mod.module}.${sub.submodule}.${ACTIONS.WRITE}`,
    })),
    permissions: Object.entries(mod.actions).map(([action, description]) => ({
      permission_key: `${mod.module}.${action}`,
      module: mod.module,
      action,
      description,
    })),
  }));
}

/**
 * Expand effective permissions for Tenant Admin and legacy roles that only have module-level keys.
 */
export function expandEffectivePermissions(rawKeys = [], roleName = '') {
  if (roleName === DEFAULT_ROLE_NAMES.TENANT_ADMIN) {
    return [...ALL_PERMISSION_KEYS];
  }

  const rawSet = new Set(rawKeys || []);
  const expanded = new Set(rawSet);

  if (rawSet.has('administration.audit_settings.view')) {
    expanded.add('administration.notifications.view');
    expanded.add('administration.audit_logs.view');
    expanded.add('administration.settings.view');
  }
  if (rawSet.has('administration.audit_settings.write')) {
    expanded.add('administration.notifications.write');
    expanded.add('administration.audit_logs.write');
    expanded.add('administration.settings.write');
  }

  for (const mod of Object.values(PERMISSION_MODULES)) {
    const subs = mod.submodules || [];
    const hasExplicitSub = subs.some(
      (s) =>
        rawSet.has(`${mod.module}.${s.submodule}.${ACTIONS.VIEW}`) ||
        rawSet.has(`${mod.module}.${s.submodule}.${ACTIONS.WRITE}`)
    );

    if (!hasExplicitSub) {
      const hasModView = rawSet.has(`${mod.module}.${ACTIONS.VIEW}`);
      const hasModWrite = Object.keys(mod.actions).some(
        (act) => act !== ACTIONS.VIEW && rawSet.has(`${mod.module}.${act}`)
      );
      for (const s of subs) {
        if (hasModView) expanded.add(`${mod.module}.${s.submodule}.${ACTIONS.VIEW}`);
        if (hasModWrite) expanded.add(`${mod.module}.${s.submodule}.${ACTIONS.WRITE}`);
      }
    }
  }

  return Array.from(expanded).sort();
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
    permission_keys: Object.freeze(
      expandEffectivePermissions([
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
      ])
    ),
  },
  {
    role_name: DEFAULT_ROLE_NAMES.ACCOUNTANT,
    description: 'Manages accounting books, taxation, invoices, receipts, payments, and financial reports',
    is_system_role: true,
    permission_keys: Object.freeze(
      expandEffectivePermissions([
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
      ])
    ),
  },
  {
    role_name: DEFAULT_ROLE_NAMES.TRAVEL_EXECUTIVE,
    description: 'Handles enquiries, quotations, bookings, passengers, and travel documents',
    is_system_role: true,
    permission_keys: Object.freeze(
      expandEffectivePermissions([
        'dashboard.view',
        'travel_operations.view',
        'travel_operations.create',
        'travel_operations.edit',
        'travel_operations.export',
        'booking_integrations.view',
        'sales_purchases.view',
        'sales_purchases.create',
        'reports.view',
      ])
    ),
  },
]);
