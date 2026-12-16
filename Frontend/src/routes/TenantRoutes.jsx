import { Navigate, Route, Routes } from 'react-router-dom';
import { ERPProvider, useERP } from '../context/ERPContext.jsx';
import AppLayout from '../components/layout/AppLayout.jsx';
import LandingPage from '../pages/LandingPage.jsx';
import Login from '../pages/auth/Login.jsx';
import Dashboard from '../pages/Dashboard.jsx';

import Enquiries from '../pages/travel/Enquiries.jsx';
import Quotations from '../pages/travel/Quotations.jsx';
import Bookings from '../pages/travel/Bookings.jsx';
import TravelDocuments from '../pages/travel/TravelDocuments.jsx';
import BookingProviders from '../pages/travel/BookingProviders.jsx';
import Integrations from '../pages/travel/Integrations.jsx';

import SalesInvoices from '../pages/billing/SalesInvoices.jsx';
import PurchaseBills from '../pages/billing/PurchaseBills.jsx';
import AdjustmentNotes from '../pages/billing/AdjustmentNotes.jsx';

import FinancialManagement from '../pages/financial/FinancialManagement.jsx';

import ChartOfAccounts from '../pages/accounting/ChartOfAccounts.jsx';
import AccountingBooks from '../pages/accounting/AccountingBooks.jsx';
import JournalEntries from '../pages/accounting/JournalEntries.jsx';

import Reports from '../pages/reports/Reports.jsx';

import TenantProfile from '../pages/admin/TenantProfile.jsx';
import Branches from '../pages/admin/Branches.jsx';
import Subscriptions from '../pages/admin/Subscriptions.jsx';
import ContactsDirectory from '../pages/admin/ContactsDirectory.jsx';
import Employees from '../pages/admin/Employees.jsx';
import { UserManagement, RolesPermissions } from '../pages/admin/UsersRoles.jsx';
import { NotificationsPage, AuditLogsPage } from '../pages/admin/NotificationsLogs.jsx';
import SettingsPage from '../pages/admin/SettingsPage.jsx';

function PermissionRoute({ permission, children }) {
  const { hasPermission } = useERP();
  if (!hasPermission(permission)) {
    return (
      <div className="bg-white border border-red-200 rounded-lg p-6 text-xs text-red-800">
        <div className="font-semibold text-sm mb-1">403 — Access Restricted</div>
        Your current role does not hold the required permission (
        {Array.isArray(permission) ? permission.join(' or ') : permission}) to view this page.
      </div>
    );
  }
  return children;
}

function TenantShell() {
  const { authLoading, isAuthenticated } = useERP();

  if (authLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50 text-xs text-slate-500">
        <div className="text-center space-y-2">
          <div className="inline-block w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
          <div>Verifying TravelPro tenant session...</div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  return (
    <AppLayout>
      <Routes>
        {/* 1. Dashboard */}
        <Route path="/" element={<PermissionRoute permission="dashboard.view"><Dashboard /></PermissionRoute>} />

        {/* 2. Travel Operations */}
        <Route path="/enquiries" element={<PermissionRoute permission="travel_operations.view"><Enquiries /></PermissionRoute>} />
        <Route path="/quotations" element={<PermissionRoute permission="travel_operations.view"><Quotations /></PermissionRoute>} />
        <Route path="/bookings" element={<PermissionRoute permission="travel_operations.view"><Bookings /></PermissionRoute>} />
        <Route path="/documents" element={<PermissionRoute permission="travel_operations.view"><TravelDocuments /></PermissionRoute>} />

        {/* 3. Booking Integrations */}
        <Route path="/providers" element={<PermissionRoute permission="booking_integrations.view"><BookingProviders /></PermissionRoute>} />
        <Route path="/integrations" element={<PermissionRoute permission="booking_integrations.view"><Integrations /></PermissionRoute>} />

        {/* 4. Sales & Purchases */}
        <Route path="/invoices" element={<PermissionRoute permission="sales_purchases.view"><SalesInvoices /></PermissionRoute>} />
        <Route path="/bills" element={<PermissionRoute permission="sales_purchases.view"><PurchaseBills /></PermissionRoute>} />
        <Route path="/adjustment-notes" element={<PermissionRoute permission="sales_purchases.view"><AdjustmentNotes /></PermissionRoute>} />

        {/* 5. Financial Management */}
        <Route path="/financial" element={<PermissionRoute permission="financial_management.view"><FinancialManagement /></PermissionRoute>} />

        {/* 6. Accounting & Taxation */}
        <Route path="/accounting/chart-of-accounts" element={<PermissionRoute permission="accounting_taxation.view"><ChartOfAccounts /></PermissionRoute>} />
        <Route path="/accounting/journal-entries" element={<PermissionRoute permission="accounting_taxation.view"><JournalEntries /></PermissionRoute>} />
        <Route path="/accounting/books" element={<PermissionRoute permission="accounting_taxation.view"><AccountingBooks /></PermissionRoute>} />

        {/* 7. Reports */}
        <Route path="/reports" element={<PermissionRoute permission="reports.view"><Reports /></PermissionRoute>} />

        {/* 8. Administration */}
        <Route path="/tenant-profile" element={<PermissionRoute permission="administration.view"><TenantProfile /></PermissionRoute>} />
        <Route path="/admin/branches" element={<PermissionRoute permission="authenticated"><Branches /></PermissionRoute>} />
        <Route path="/admin/subscriptions" element={<PermissionRoute permission="administration.view"><Subscriptions /></PermissionRoute>} />
        <Route path="/admin/contacts" element={<PermissionRoute permission={['sales_purchases.view', 'travel_operations.view', 'administration.view']}><ContactsDirectory /></PermissionRoute>} />
        <Route path="/admin/employees" element={<PermissionRoute permission={['administration.view', 'travel_operations.view']}><Employees /></PermissionRoute>} />
        <Route path="/admin/users" element={<PermissionRoute permission={['administration.manage_users', 'administration.view']}><UserManagement /></PermissionRoute>} />
        <Route path="/admin/roles" element={<PermissionRoute permission={['administration.manage_roles', 'administration.view']}><RolesPermissions /></PermissionRoute>} />
        <Route path="/admin/notifications" element={<PermissionRoute permission="authenticated"><NotificationsPage /></PermissionRoute>} />
        <Route path="/admin/audit-logs" element={<PermissionRoute permission={['administration.view', 'administration.manage']}><AuditLogsPage /></PermissionRoute>} />
        <Route path="/settings" element={<PermissionRoute permission="administration.view"><SettingsPage /></PermissionRoute>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppLayout>
  );
}

export default function TenantRoutes() {
  return (
    <ERPProvider>
      <TenantShell />
    </ERPProvider>
  );
}
