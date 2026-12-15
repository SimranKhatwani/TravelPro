import { Navigate, Route, Routes } from 'react-router-dom';
import { ERPProvider } from './context/ERPContext.jsx';
import AppLayout from './components/layout/AppLayout.jsx';

import Dashboard from './pages/Dashboard.jsx';
import CompanyProfile from './pages/masters/CompanyProfile.jsx';
import Customers from './pages/masters/Customers.jsx';
import Vendors from './pages/masters/Vendors.jsx';
import EmployeesAgents from './pages/masters/EmployeesAgents.jsx';
import ChartOfAccounts from './pages/masters/ChartOfAccounts.jsx';

import Bookings from './pages/travel/Bookings.jsx';
import Quotations from './pages/travel/Quotations.jsx';
import TravelDocuments from './pages/travel/TravelDocuments.jsx';

import SalesInvoices from './pages/billing/SalesInvoices.jsx';
import PurchaseBills from './pages/billing/PurchaseBills.jsx';
import CreditNotes from './pages/billing/CreditNotes.jsx';
import DebitNotes from './pages/billing/DebitNotes.jsx';

import CustomerReceipts from './pages/transactions/CustomerReceipts.jsx';
import VendorPayments from './pages/transactions/VendorPayments.jsx';
import Expenses from './pages/transactions/Expenses.jsx';
import Refunds from './pages/transactions/Refunds.jsx';
import Commissions from './pages/transactions/Commissions.jsx';

import AccountingBooks from './pages/accounting/AccountingBooks.jsx';
import JournalEntries from './pages/accounting/JournalEntries.jsx';

import GstManagement from './pages/taxation/GstManagement.jsx';
import TcsManagement from './pages/taxation/TcsManagement.jsx';

import Reports from './pages/reports/Reports.jsx';
import { UserManagement, RolesPermissions } from './pages/admin/UsersRoles.jsx';
import { NotificationsPage, AuditLogsPage } from './pages/admin/NotificationsLogs.jsx';
import SettingsPage from './pages/admin/SettingsPage.jsx';

export default function App() {
  return (
    <ERPProvider>
      <AppLayout>
        <Routes>
          <Route path="/" element={<Dashboard />} />

          {/* Masters */}
          <Route path="/company-profile" element={<CompanyProfile />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/vendors" element={<Vendors />} />
          <Route path="/employees-agents" element={<EmployeesAgents />} />
          <Route path="/chart-of-accounts" element={<ChartOfAccounts />} />

          {/* Travel Operations */}
          <Route path="/bookings" element={<Bookings />} />
          <Route path="/quotations" element={<Quotations />} />
          <Route path="/documents" element={<TravelDocuments />} />

          {/* Sales & Purchases */}
          <Route path="/invoices" element={<SalesInvoices />} />
          <Route path="/bills" element={<PurchaseBills />} />
          <Route path="/credit-notes" element={<CreditNotes />} />
          <Route path="/debit-notes" element={<DebitNotes />} />

          {/* Financial Transactions */}
          <Route path="/receipts" element={<CustomerReceipts />} />
          <Route path="/payments" element={<VendorPayments />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/refunds" element={<Refunds />} />
          <Route path="/commissions" element={<Commissions />} />

          {/* Accounting */}
          <Route path="/accounting/general-ledger" element={<AccountingBooks mode="general-ledger" />} />
          <Route path="/accounting/customer-ledger" element={<AccountingBooks mode="customer-ledger" />} />
          <Route path="/accounting/vendor-ledger" element={<AccountingBooks mode="vendor-ledger" />} />
          <Route path="/accounting/journal-entries" element={<JournalEntries />} />
          <Route path="/accounting/cash-book" element={<AccountingBooks mode="cash-book" />} />
          <Route path="/accounting/bank-book" element={<AccountingBooks mode="bank-book" />} />
          <Route path="/accounting/day-book" element={<AccountingBooks mode="day-book" />} />

          {/* Taxation */}
          <Route path="/gst" element={<GstManagement />} />
          <Route path="/tcs" element={<TcsManagement />} />

          {/* Reports */}
          <Route path="/reports/profit-loss" element={<Reports reportType="profit-loss" />} />
          <Route path="/reports/balance-sheet" element={<Reports reportType="balance-sheet" />} />
          <Route path="/reports/trial-balance" element={<Reports reportType="trial-balance" />} />
          <Route path="/reports/cash-flow" element={<Reports reportType="cash-flow" />} />
          <Route path="/reports/sales" element={<Reports reportType="sales" />} />
          <Route path="/reports/purchases" element={<Reports reportType="purchases" />} />
          <Route path="/reports/bookings" element={<Reports reportType="bookings" />} />
          <Route path="/reports/outstanding" element={<Reports reportType="outstanding" />} />
          <Route path="/reports/gst" element={<Reports reportType="gst" />} />
          <Route path="/reports/tcs" element={<Reports reportType="tcs" />} />

          {/* Administration */}
          <Route path="/admin/users" element={<UserManagement />} />
          <Route path="/admin/roles" element={<RolesPermissions />} />
          <Route path="/admin/notifications" element={<NotificationsPage />} />
          <Route path="/admin/audit-logs" element={<AuditLogsPage />} />
          <Route path="/settings" element={<SettingsPage />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppLayout>
    </ERPProvider>
  );
}
