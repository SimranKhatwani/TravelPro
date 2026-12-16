import { Navigate, Route, Routes } from 'react-router-dom';
import { ERPProvider, useERP } from './context/ERPContext.jsx';
import AppLayout from './components/layout/AppLayout.jsx';
import Login from './pages/auth/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';

import Enquiries from './pages/travel/Enquiries.jsx';
import Quotations from './pages/travel/Quotations.jsx';
import Bookings from './pages/travel/Bookings.jsx';
import TravelDocuments from './pages/travel/TravelDocuments.jsx';
import BookingProviders from './pages/travel/BookingProviders.jsx';
import Integrations from './pages/travel/Integrations.jsx';

import SalesInvoices from './pages/billing/SalesInvoices.jsx';
import PurchaseBills from './pages/billing/PurchaseBills.jsx';
import CreditNotes from './pages/billing/CreditNotes.jsx';
import DebitNotes from './pages/billing/DebitNotes.jsx';

import CustomerReceipts from './pages/transactions/CustomerReceipts.jsx';
import VendorPayments from './pages/transactions/VendorPayments.jsx';
import Expenses from './pages/transactions/Expenses.jsx';
import Refunds from './pages/transactions/Refunds.jsx';
import Commissions from './pages/transactions/Commissions.jsx';

import ChartOfAccounts from './pages/masters/ChartOfAccounts.jsx';
import AccountingBooks from './pages/accounting/AccountingBooks.jsx';
import JournalEntries from './pages/accounting/JournalEntries.jsx';

import Reports from './pages/reports/Reports.jsx';

import TenantProfile from './pages/admin/TenantProfile.jsx';
import Branches from './pages/admin/Branches.jsx';
import Subscriptions from './pages/admin/Subscriptions.jsx';
import Customers from './pages/masters/Customers.jsx';
import Vendors from './pages/masters/Vendors.jsx';
import EmployeesAgents from './pages/masters/EmployeesAgents.jsx';
import { UserManagement, RolesPermissions } from './pages/admin/UsersRoles.jsx';
import { NotificationsPage, AuditLogsPage } from './pages/admin/NotificationsLogs.jsx';
import SettingsPage from './pages/admin/SettingsPage.jsx';

function PermissionRoute({ permission, platformAllowed = false, children }) {
  const { hasPermission, isPlatformAdmin } = useERP();
  if (isPlatformAdmin) {
    if (platformAllowed) return children;
    return <Navigate to="/admin/subscriptions" replace />;
  }
  if (!hasPermission(permission)) {
    return (
      <div className="bg-white border border-red-200 rounded-lg p-6 text-xs text-red-800">
        <div className="font-semibold text-sm mb-1">403 — Access Restricted</div>
        Your current role does not hold the required permission ({Array.isArray(permission) ? permission.join(' or ') : permission}) to view this page.
      </div>
    );
  }
  return children;
}

function AuthenticatedShell() {
  const { authLoading, isAuthenticated } = useERP();

  if (authLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50 text-xs text-slate-500">
        <div className="text-center space-y-2">
          <div className="inline-block w-6 h-6 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
          <div>Verifying TravelPro session...</div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Login />;
  }

  return (
    <AppLayout>
      <Routes>
        {/* 1. Dashboard */}
        <Route path="/" element={<PermissionRoute permission="dashboard.view" platformAllowed><Dashboard /></PermissionRoute>} />

        {/* 2. Travel Operations */}
        <Route path="/enquiries" element={<PermissionRoute permission="travel_operations.view"><Enquiries /></PermissionRoute>} />
        <Route path="/quotations" element={<PermissionRoute permission="travel_operations.view"><Quotations /></PermissionRoute>} />
        <Route path="/bookings" element={<PermissionRoute permission="travel_operations.view"><Bookings /></PermissionRoute>} />
        <Route path="/documents" element={<PermissionRoute permission="travel_operations.view"><TravelDocuments /></PermissionRoute>} />

        {/* 3. Booking Integrations */}
        <Route
          path="/providers"
          element={
            <PermissionRoute permission={['booking_integrations.view', 'platform:manage']} platformAllowed>
              <BookingProviders />
            </PermissionRoute>
          }
        />
        <Route path="/integrations" element={<PermissionRoute permission="booking_integrations.view"><Integrations /></PermissionRoute>} />

        {/* 4. Sales & Purchases */}
        <Route path="/invoices" element={<PermissionRoute permission="sales_purchases.view"><SalesInvoices /></PermissionRoute>} />
        <Route path="/bills" element={<PermissionRoute permission="sales_purchases.view"><PurchaseBills /></PermissionRoute>} />
        <Route path="/credit-notes" element={<PermissionRoute permission="sales_purchases.view"><CreditNotes /></PermissionRoute>} />
        <Route path="/debit-notes" element={<PermissionRoute permission="sales_purchases.view"><DebitNotes /></PermissionRoute>} />

        {/* 5. Financial Management */}
        <Route path="/receipts" element={<PermissionRoute permission="financial_management.view"><CustomerReceipts /></PermissionRoute>} />
        <Route path="/payments" element={<PermissionRoute permission="financial_management.view"><VendorPayments /></PermissionRoute>} />
        <Route path="/expenses" element={<PermissionRoute permission="financial_management.view"><Expenses /></PermissionRoute>} />
        <Route path="/refunds" element={<PermissionRoute permission="financial_management.view"><Refunds /></PermissionRoute>} />
        <Route path="/commissions" element={<PermissionRoute permission="financial_management.view"><Commissions /></PermissionRoute>} />

        {/* 6. Accounting & Taxation */}
        <Route path="/chart-of-accounts" element={<PermissionRoute permission="accounting_taxation.view"><ChartOfAccounts /></PermissionRoute>} />
        <Route path="/accounting/general-ledger" element={<PermissionRoute permission="accounting_taxation.view"><AccountingBooks mode="general-ledger" /></PermissionRoute>} />
        <Route path="/accounting/customer-ledger" element={<PermissionRoute permission="accounting_taxation.view"><AccountingBooks mode="customer-ledger" /></PermissionRoute>} />
        <Route path="/accounting/vendor-ledger" element={<PermissionRoute permission="accounting_taxation.view"><AccountingBooks mode="vendor-ledger" /></PermissionRoute>} />
        <Route path="/accounting/journal-entries" element={<PermissionRoute permission="accounting_taxation.view"><JournalEntries /></PermissionRoute>} />
        <Route path="/accounting/cash-book" element={<PermissionRoute permission="accounting_taxation.view"><AccountingBooks mode="cash-book" /></PermissionRoute>} />
        <Route path="/accounting/bank-book" element={<PermissionRoute permission="accounting_taxation.view"><AccountingBooks mode="bank-book" /></PermissionRoute>} />
        <Route path="/accounting/day-book" element={<PermissionRoute permission="accounting_taxation.view"><AccountingBooks mode="day-book" /></PermissionRoute>} />

        {/* 7. Reports */}
        <Route path="/reports/profit-loss" element={<PermissionRoute permission="reports.view"><Reports reportType="profit-loss" /></PermissionRoute>} />
        <Route path="/reports/balance-sheet" element={<PermissionRoute permission="reports.view"><Reports reportType="balance-sheet" /></PermissionRoute>} />
        <Route path="/reports/trial-balance" element={<PermissionRoute permission="reports.view"><Reports reportType="trial-balance" /></PermissionRoute>} />
        <Route path="/reports/cash-flow" element={<PermissionRoute permission="reports.view"><Reports reportType="cash-flow" /></PermissionRoute>} />
        <Route path="/reports/sales" element={<PermissionRoute permission="reports.view"><Reports reportType="sales" /></PermissionRoute>} />
        <Route path="/reports/purchases" element={<PermissionRoute permission="reports.view"><Reports reportType="purchases" /></PermissionRoute>} />
        <Route path="/reports/bookings" element={<PermissionRoute permission="reports.view"><Reports reportType="bookings" /></PermissionRoute>} />
        <Route path="/reports/outstanding" element={<PermissionRoute permission="reports.view"><Reports reportType="outstanding" /></PermissionRoute>} />
        <Route path="/reports/gst" element={<PermissionRoute permission="reports.view"><Reports reportType="gst" /></PermissionRoute>} />
        <Route path="/reports/tcs" element={<PermissionRoute permission="reports.view"><Reports reportType="tcs" /></PermissionRoute>} />

        {/* 8. Administration */}
        <Route path="/tenant-profile" element={<PermissionRoute permission="administration.view"><TenantProfile /></PermissionRoute>} />
        <Route path="/admin/branches" element={<PermissionRoute permission="authenticated"><Branches /></PermissionRoute>} />
        <Route
          path="/admin/subscriptions"
          element={
            <PermissionRoute permission={['administration.view', 'platform:manage']} platformAllowed>
              <Subscriptions />
            </PermissionRoute>
          }
        />
        <Route path="/customers" element={<PermissionRoute permission={['sales_purchases.view', 'travel_operations.view', 'administration.view']}><Customers /></PermissionRoute>} />
        <Route path="/vendors" element={<PermissionRoute permission={['sales_purchases.view', 'travel_operations.view', 'administration.view']}><Vendors /></PermissionRoute>} />
        <Route path="/employees-agents" element={<PermissionRoute permission={['administration.view', 'travel_operations.view']}><EmployeesAgents /></PermissionRoute>} />
        <Route path="/admin/users" element={<PermissionRoute permission={['administration.manage_users', 'administration.view']}><UserManagement /></PermissionRoute>} />
        <Route path="/admin/roles" element={<PermissionRoute permission={['administration.manage_roles', 'administration.view']}><RolesPermissions /></PermissionRoute>} />
        <Route path="/admin/notifications" element={<PermissionRoute permission="authenticated"><NotificationsPage /></PermissionRoute>} />
        <Route path="/admin/audit-logs" element={<PermissionRoute permission={['administration.view', 'administration.manage']}><AuditLogsPage /></PermissionRoute>} />
        <Route path="/settings" element={<PermissionRoute permission="administration.view"><SettingsPage /></PermissionRoute>} />

        {/* Redirects from deprecated prototype routes */}
        <Route path="/company-profile" element={<Navigate to="/tenant-profile" replace />} />
        <Route path="/gst" element={<Navigate to="/reports/gst" replace />} />
        <Route path="/tcs" element={<Navigate to="/reports/tcs" replace />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppLayout>
  );
}

export default function App() {
  return (
    <ERPProvider>
      <AuthenticatedShell />
    </ERPProvider>
  );
}
