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
  UserCheck,
  ShieldCheck,
  KeyRound,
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
        permission: 'dashboard.view',
      },
    ],
  },
  {
    id: 'travel_operations',
    label: 'Travel Operations',
    icon: Plane,
    items: [
      { label: 'Enquiries', path: '/enquiries', icon: Compass, permission: 'travel_operations.view' },
      { label: 'Quotations', path: '/quotations', icon: FileSpreadsheet, permission: 'travel_operations.view' },
      { label: 'Bookings', path: '/bookings', icon: Plane, permission: 'travel_operations.view' },
      { label: 'Travel Documents', path: '/documents', icon: FolderOpen, permission: 'travel_operations.view' },
    ],
  },
  {
    id: 'sales_purchases',
    label: 'Sales & Purchases',
    icon: FileCheck2,
    items: [
      { label: 'Sales Invoices', path: '/invoices', icon: FileCheck2, permission: 'sales_purchases.view' },
      { label: 'Purchase Bills', path: '/bills', icon: Receipt, permission: 'sales_purchases.view' },
      { label: 'Adjustment Notes', path: '/adjustment-notes', icon: FileDiff, permission: 'sales_purchases.view' },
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
        permission: 'financial_management.view',
      },
    ],
  },
  {
    id: 'accounting_taxation',
    label: 'Accounting & Taxation',
    icon: Scale,
    items: [
      { label: 'Chart of Accounts', path: '/accounting/chart-of-accounts', icon: BookOpen, permission: 'accounting_taxation.view' },
      { label: 'Journal Entries', path: '/accounting/journal-entries', icon: BookOpen, permission: 'accounting_taxation.view' },
      { label: 'Ledgers & Books', path: '/accounting/books', icon: Library, permission: 'accounting_taxation.view' },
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
        permission: 'reports.view',
      },
    ],
  },
  {
    id: 'booking_integrations',
    label: 'Booking Integrations',
    icon: PlugZap,
    items: [
      { label: 'Provider Integrations', path: '/integrations', icon: PlugZap, permission: 'booking_integrations.view' },
      { label: 'Booking Providers', path: '/providers', icon: Globe, permission: 'booking_integrations.view' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    icon: Briefcase,
    items: [
      { label: 'Tenant Profile', path: '/tenant-profile', icon: Building2, permission: 'administration.view' },
      { label: 'Branches', path: '/admin/branches', icon: GitBranch, permission: 'authenticated' },
      { label: 'Users', path: '/admin/users', icon: ShieldCheck, permission: ['administration.manage_users', 'administration.view'] },
      { label: 'Roles & Permissions', path: '/admin/roles', icon: KeyRound, permission: ['administration.manage_roles', 'administration.view'] },
      { label: 'Employees', path: '/admin/employees', icon: UserCheck, permission: ['administration.view', 'travel_operations.view'] },
      {
        label: 'Customers & Suppliers',
        path: '/admin/contacts',
        icon: Users,
        permission: ['sales_purchases.view', 'travel_operations.view', 'administration.view'],
      },
      { label: 'Subscriptions & Plans', path: '/admin/subscriptions', icon: CreditCard, permission: 'administration.view' },
      { label: 'Notifications', path: '/admin/notifications', icon: Bell, permission: 'authenticated' },
      { label: 'Audit Logs', path: '/admin/audit-logs', icon: History, permission: ['administration.view', 'administration.manage'] },
      { label: 'Settings', path: '/settings', icon: Settings, permission: 'administration.view' },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) =>
  g.items.map((item) => ({ ...item, group: g.label }))
);
