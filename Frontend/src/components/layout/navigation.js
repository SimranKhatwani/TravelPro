/**
 * @fileoverview Central navigation registry mapping TravelPro's 8 modules to routes and RBAC permissions.
 */
import {
  LayoutDashboard,
  Compass,
  FileSpreadsheet,
  Plane,
  FolderOpen,
  PlugZap,
  Globe,
  FileCheck2,
  Receipt,
  FileDiff,
  Wallet,
  BookOpen,
  Library,
  BarChart3,
  Building2,
  GitBranch,
  CreditCard,
  Users,
  Bell,
  History,
  Settings,
  Scale,
  Briefcase,
} from 'lucide-react';

/**
 * Strictly ordered 8 finalized TravelPro business modules.
 * Single-destination modules render directly without sub-columns (Dashboard, Financial Management, Reports).
 */
export const NAV_GROUPS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    direct: true,
    icon: LayoutDashboard,
    items: [
      {
        label: 'Dashboard',
        path: '/',
        icon: LayoutDashboard,
        permission: ['dashboard.executive_dashboard.view', 'dashboard.view'],
      },
    ],
  },
  {
    id: 'travel_operations',
    label: 'Travel Operations',
    icon: Plane,
    items: [
      { label: 'Enquiries', path: '/enquiries', icon: Compass, permission: 'travel_operations.enquiries.view' },
      { label: 'Quotations', path: '/quotations', icon: FileSpreadsheet, permission: 'travel_operations.quotations.view' },
      { label: 'Bookings', path: '/bookings', icon: Plane, permission: 'travel_operations.bookings.view' },
      { label: 'Travel Documents', path: '/documents', icon: FolderOpen, permission: 'travel_operations.travel_documents.view' },
    ],
  },
  {
    id: 'sales_purchases',
    label: 'Sales & Purchases',
    icon: FileCheck2,
    items: [
      { label: 'Sales Invoices', path: '/invoices', icon: FileCheck2, permission: 'sales_purchases.sales_invoices.view' },
      { label: 'Purchase Bills', path: '/bills', icon: Receipt, permission: 'sales_purchases.purchase_bills.view' },
      { label: 'Adjustment Notes', path: '/adjustment-notes', icon: FileDiff, permission: 'sales_purchases.adjustment_notes.view' },
    ],
  },
  {
    id: 'financial_management',
    label: 'Financial Management',
    direct: true,
    icon: Wallet,
    items: [
      {
        label: 'Financial Management',
        path: '/financial',
        icon: Wallet,
        permission: [
          'financial_management.customer_receipts.view',
          'financial_management.vendor_payments.view',
          'financial_management.expenses.view',
          'financial_management.refunds.view',
          'financial_management.commissions.view',
        ],
      },
    ],
  },
  {
    id: 'accounting_taxation',
    label: 'Accounting & Taxation',
    icon: Scale,
    items: [
      { label: 'Chart of Accounts', path: '/accounting/chart-of-accounts', icon: BookOpen, permission: 'accounting_taxation.chart_of_accounts.view' },
      { label: 'Journal Entries', path: '/accounting/journal-entries', icon: BookOpen, permission: 'accounting_taxation.journal_entries.view' },
      { label: 'Ledgers & Books', path: '/accounting/books', icon: Library, permission: 'accounting_taxation.ledgers_books.view' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    direct: true,
    icon: BarChart3,
    items: [
      {
        label: 'Reports',
        path: '/reports',
        icon: BarChart3,
        permission: ['reports.financial_statements.view', 'reports.tax_operational_exports.view'],
      },
    ],
  },
  {
    id: 'booking_integrations',
    label: 'Booking Integrations',
    icon: PlugZap,
    items: [
      { label: 'Provider Integrations', path: '/integrations', icon: PlugZap, permission: 'booking_integrations.provider_integrations.view' },
      { label: 'Booking Providers', path: '/providers', icon: Globe, permission: 'booking_integrations.booking_providers.view' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    icon: Briefcase,
    items: [
      { label: 'Tenant Profile', path: '/tenant-profile', icon: Building2, permission: 'administration.tenant_profile.view' },
      { label: 'Branches', path: '/admin/branches', icon: GitBranch, permission: 'administration.branches.view' },
      {
        label: 'Staff Directory',
        path: '/admin/staff',
        icon: Users,
        permission: [
          'administration.staff_directory.view',
          'administration.manage_users',
          'administration.manage_roles',
          'travel_operations.view',
        ],
      },
      {
        label: 'Customers & Suppliers',
        path: '/admin/contacts',
        icon: Users,
        permission: [
          'administration.contacts.view',
          'sales_purchases.sales_invoices.view',
          'travel_operations.bookings.view',
        ],
      },
      { label: 'Subscriptions & Plans', path: '/admin/subscriptions', icon: CreditCard, permission: 'administration.subscriptions.view' },
      { label: 'Notifications', path: '/admin/notifications', icon: Bell, permission: 'administration.notifications.view' },
      { label: 'Audit Logs', path: '/admin/audit-logs', icon: History, permission: 'administration.audit_logs.view' },
      { label: 'Settings', path: '/settings', icon: Settings, permission: 'administration.settings.view' },
    ],
  },
];

/**
 * Flattened list of all navigation items with parent group labels for global topbar search.
 */
export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) =>
  g.items.map((item) => ({ ...item, group: g.label }))
);
