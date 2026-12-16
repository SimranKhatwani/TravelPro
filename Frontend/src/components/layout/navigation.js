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
  FileMinus2,
  FilePlus2,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  RotateCcw,
  Percent,
  BookOpen,
  Library,
  BookMarked,
  Landmark,
  CalendarDays,
  Scale,
  BadgePercent,
  BarChart3,
  PieChart,
  TrendingUp,
  Building2,
  GitBranch,
  CreditCard,
  Users,
  Truck,
  UserCheck,
  ShieldCheck,
  KeyRound,
  Bell,
  History,
  Settings,
} from 'lucide-react';

/**
 * Strictly follows TravelPro's 8 finalized business modules.
 * Each item carries backend RBAC permissions for menu visibility (backend remains authoritative).
 */
export const NAV_GROUPS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    items: [
      {
        label: 'Executive Dashboard',
        path: '/',
        icon: LayoutDashboard,
        permission: 'dashboard.view',
      },
    ],
  },
  {
    id: 'travel_operations',
    label: 'Travel Operations',
    items: [
      { label: 'Enquiries', path: '/enquiries', icon: Compass, permission: 'travel_operations.view' },
      { label: 'Quotations', path: '/quotations', icon: FileSpreadsheet, permission: 'travel_operations.view' },
      { label: 'Bookings', path: '/bookings', icon: Plane, permission: 'travel_operations.view' },
      { label: 'Travel Documents', path: '/documents', icon: FolderOpen, permission: 'travel_operations.view' },
    ],
  },
  {
    id: 'booking_integrations',
    label: 'Booking Integrations',
    items: [
      {
        label: 'Booking Providers',
        path: '/providers',
        icon: Globe,
        permission: ['booking_integrations.view', 'platform:manage'],
      },
      {
        label: 'Provider Integrations',
        path: '/integrations',
        icon: PlugZap,
        permission: 'booking_integrations.view',
      },
    ],
  },
  {
    id: 'sales_purchases',
    label: 'Sales & Purchases',
    items: [
      { label: 'Sales Invoices', path: '/invoices', icon: FileCheck2, permission: 'sales_purchases.view' },
      { label: 'Purchase Bills', path: '/bills', icon: Receipt, permission: 'sales_purchases.view' },
      { label: 'Credit Notes', path: '/credit-notes', icon: FileMinus2, permission: 'sales_purchases.view' },
      { label: 'Debit Notes', path: '/debit-notes', icon: FilePlus2, permission: 'sales_purchases.view' },
    ],
  },
  {
    id: 'financial_management',
    label: 'Financial Management',
    items: [
      { label: 'Customer Receipts', path: '/receipts', icon: ArrowDownLeft, permission: 'financial_management.view' },
      { label: 'Vendor Payments', path: '/payments', icon: ArrowUpRight, permission: 'financial_management.view' },
      { label: 'Expenses', path: '/expenses', icon: Wallet, permission: 'financial_management.view' },
      { label: 'Refunds', path: '/refunds', icon: RotateCcw, permission: 'financial_management.view' },
      { label: 'Commissions', path: '/commissions', icon: Percent, permission: 'financial_management.view' },
    ],
  },
  {
    id: 'accounting_taxation',
    label: 'Accounting & Taxation',
    items: [
      { label: 'Chart of Accounts', path: '/chart-of-accounts', icon: BookOpen, permission: 'accounting_taxation.view' },
      { label: 'General Ledger', path: '/accounting/general-ledger', icon: Library, permission: 'accounting_taxation.view' },
      { label: 'Customer Ledger', path: '/accounting/customer-ledger', icon: BookMarked, permission: 'accounting_taxation.view' },
      { label: 'Vendor Ledger', path: '/accounting/vendor-ledger', icon: BookMarked, permission: 'accounting_taxation.view' },
      { label: 'Journal Entries', path: '/accounting/journal-entries', icon: BookOpen, permission: 'accounting_taxation.view' },
      { label: 'Cash Book', path: '/accounting/cash-book', icon: Wallet, permission: 'accounting_taxation.view' },
      { label: 'Bank Book & Recon', path: '/accounting/bank-book', icon: Landmark, permission: 'accounting_taxation.view' },
      { label: 'Day Book', path: '/accounting/day-book', icon: CalendarDays, permission: 'accounting_taxation.view' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    items: [
      { label: 'Profit & Loss', path: '/reports/profit-loss', icon: TrendingUp, permission: 'reports.view' },
      { label: 'Balance Sheet', path: '/reports/balance-sheet', icon: Scale, permission: 'reports.view' },
      { label: 'Trial Balance', path: '/reports/trial-balance', icon: BarChart3, permission: 'reports.view' },
      { label: 'Cash Flow', path: '/reports/cash-flow', icon: Landmark, permission: 'reports.view' },
      { label: 'Sales Reports', path: '/reports/sales', icon: PieChart, permission: 'reports.view' },
      { label: 'Purchase Reports', path: '/reports/purchases', icon: PieChart, permission: 'reports.view' },
      { label: 'Booking Reports', path: '/reports/bookings', icon: Plane, permission: 'reports.view' },
      { label: 'Outstanding Reports', path: '/reports/outstanding', icon: BarChart3, permission: 'reports.view' },
      { label: 'GST Reports', path: '/reports/gst', icon: FileCheck2, permission: 'reports.view' },
      { label: 'TCS / TDS Reports', path: '/reports/tcs', icon: BadgePercent, permission: 'reports.view' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { label: 'Tenant Profile', path: '/tenant-profile', icon: Building2, permission: 'administration.view' },
      { label: 'Branches', path: '/admin/branches', icon: GitBranch, permission: 'authenticated' },
      {
        label: 'Subscriptions & Plans',
        path: '/admin/subscriptions',
        icon: CreditCard,
        permission: ['administration.view', 'platform:manage'],
      },
      {
        label: 'Customers',
        path: '/customers',
        icon: Users,
        permission: ['sales_purchases.view', 'travel_operations.view', 'administration.view'],
      },
      {
        label: 'Vendors & Suppliers',
        path: '/vendors',
        icon: Truck,
        permission: ['sales_purchases.view', 'travel_operations.view', 'administration.view'],
      },
      {
        label: 'Employees',
        path: '/employees-agents',
        icon: UserCheck,
        permission: ['administration.view', 'travel_operations.view'],
      },
      { label: 'User Management', path: '/admin/users', icon: ShieldCheck, permission: ['administration.manage_users', 'administration.view'] },
      { label: 'Roles & Permissions', path: '/admin/roles', icon: KeyRound, permission: ['administration.manage_roles', 'administration.view'] },
      { label: 'Notifications', path: '/admin/notifications', icon: Bell, permission: 'authenticated' },
      { label: 'Audit Logs', path: '/admin/audit-logs', icon: History, permission: ['administration.view', 'administration.manage'] },
      { label: 'Settings', path: '/settings', icon: Settings, permission: 'administration.view' },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) =>
  g.items.map((item) => ({ ...item, group: g.label }))
);
