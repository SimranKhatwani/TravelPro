import {
  LayoutDashboard,
  Building2,
  Users,
  Truck,
  UserCheck,
  BookOpen,
  Plane,
  FileSpreadsheet,
  FolderOpen,
  FileCheck2,
  Receipt,
  FileMinus2,
  FilePlus2,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  RotateCcw,
  Percent,
  Library,
  BookMarked,
  Landmark,
  CalendarDays,
  Scale,
  BadgePercent,
  BarChart3,
  PieChart,
  TrendingUp,
  ShieldCheck,
  KeyRound,
  Bell,
  History,
  Settings,
} from 'lucide-react';

export const NAV_GROUPS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    items: [
      { label: 'Financial Dashboard', path: '/', icon: LayoutDashboard },
    ],
  },
  {
    id: 'masters',
    label: 'Masters',
    items: [
      { label: 'Company Profile', path: '/company-profile', icon: Building2 },
      { label: 'Customers', path: '/customers', icon: Users },
      { label: 'Vendors', path: '/vendors', icon: Truck },
      { label: 'Employees & Agents', path: '/employees-agents', icon: UserCheck },
      { label: 'Chart of Accounts', path: '/chart-of-accounts', icon: BookOpen },
    ],
  },
  {
    id: 'travel',
    label: 'Travel Operations',
    items: [
      { label: 'Bookings', path: '/bookings', icon: Plane },
      { label: 'Quotations', path: '/quotations', icon: FileSpreadsheet },
      { label: 'Travel Documents', path: '/documents', icon: FolderOpen },
    ],
  },
  {
    id: 'sales_purchases',
    label: 'Sales & Purchases',
    items: [
      { label: 'Sales Invoices', path: '/invoices', icon: FileCheck2 },
      { label: 'Purchase Bills', path: '/bills', icon: Receipt },
      { label: 'Credit Notes', path: '/credit-notes', icon: FileMinus2 },
      { label: 'Debit Notes', path: '/debit-notes', icon: FilePlus2 },
    ],
  },
  {
    id: 'transactions',
    label: 'Financial Transactions',
    items: [
      { label: 'Customer Receipts', path: '/receipts', icon: ArrowDownLeft },
      { label: 'Vendor Payments', path: '/payments', icon: ArrowUpRight },
      { label: 'Expenses', path: '/expenses', icon: Wallet },
      { label: 'Refunds', path: '/refunds', icon: RotateCcw },
      { label: 'Commissions', path: '/commissions', icon: Percent },
    ],
  },
  {
    id: 'accounting',
    label: 'Accounting',
    items: [
      { label: 'General Ledger', path: '/accounting/general-ledger', icon: Library },
      { label: 'Customer Ledger', path: '/accounting/customer-ledger', icon: BookMarked },
      { label: 'Vendor Ledger', path: '/accounting/vendor-ledger', icon: BookMarked },
      { label: 'Journal Entries', path: '/accounting/journal-entries', icon: BookOpen },
      { label: 'Cash Book', path: '/accounting/cash-book', icon: Wallet },
      { label: 'Bank Book', path: '/accounting/bank-book', icon: Landmark },
      { label: 'Day Book', path: '/accounting/day-book', icon: CalendarDays },
    ],
  },
  {
    id: 'taxation',
    label: 'Taxation',
    items: [
      { label: 'GST Management', path: '/gst', icon: Scale },
      { label: 'TCS Management', path: '/tcs', icon: BadgePercent },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    items: [
      { label: 'Profit & Loss', path: '/reports/profit-loss', icon: TrendingUp },
      { label: 'Balance Sheet', path: '/reports/balance-sheet', icon: Scale },
      { label: 'Trial Balance', path: '/reports/trial-balance', icon: BarChart3 },
      { label: 'Cash Flow', path: '/reports/cash-flow', icon: Landmark },
      { label: 'Sales Reports', path: '/reports/sales', icon: PieChart },
      { label: 'Purchase Reports', path: '/reports/purchases', icon: PieChart },
      { label: 'Booking Reports', path: '/reports/bookings', icon: Plane },
      { label: 'Outstanding Reports', path: '/reports/outstanding', icon: BarChart3 },
      { label: 'GST Reports', path: '/reports/gst', icon: FileCheck2 },
      { label: 'TCS Reports', path: '/reports/tcs', icon: BadgePercent },
    ],
  },
  {
    id: 'admin',
    label: 'Administration',
    items: [
      { label: 'User Management', path: '/admin/users', icon: ShieldCheck },
      { label: 'Roles & Permissions', path: '/admin/roles', icon: KeyRound },
      { label: 'Notifications', path: '/admin/notifications', icon: Bell },
      { label: 'Audit Logs', path: '/admin/audit-logs', icon: History },
      { label: 'Settings', path: '/settings', icon: Settings },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) =>
  g.items.map((item) => ({ ...item, group: g.label }))
);
