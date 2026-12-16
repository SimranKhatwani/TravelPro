# TravelPro — Frontend-to-Backend & Finalized ERD Mapping

This document maps every finalized database entity and SaaS workflow in **TravelPro** directly to its Mongoose model, versioned REST API endpoints (`/api/v1/*`), and React frontend page.

---

## 1. Architectural Alignment Decisions

1. **Multi-Tenant Ownership**: `Platform Super Admin → Tenant → Branch`. `CompanyProfile.jsx` has been renamed to `src/pages/admin/TenantProfile.jsx` backed by `Tenant` (`GET/PUT /api/v1/tenants/profile`). No separate `Company` collection exists.
2. **RBAC Collections**: `User` assigns one `Role` (`role_id`), and `Permission` records reference `role_id`. No separate `RolePermission`, `UserRole`, or `TenantUser` mapping collections exist.
3. **Parties (Customers & Suppliers)**: The backend implements `Party` (`party_type: customer | corporate | agent | vendor | supplier`) rather than duplicating identity tables. `Customers.jsx` and `Vendors.jsx` operate directly over `/api/v1/parties`.
4. **Adjustment Notes (Credit & Debit Notes)**: Backend models Credit Notes and Debit Notes inside `AdjustmentNote` (`/api/v1/adjustment-notes`) rather than creating separate collections. `CreditNotes.jsx` and `DebitNotes.jsx` filter and post directly via `AdjustmentNote`.
5. **Taxation Screens Merged**: Standalone `GstManagement.jsx` and `TcsManagement.jsx` prototype pages (and the extra top-level `Taxation` sidebar group) were removed. GST/TCS rules live in `SettingsPage.jsx` (`/api/v1/settings`), tax breakups in `SalesInvoices.jsx` / `PurchaseBills.jsx`, and statutory summaries/exports in `Reports.jsx` (`/api/v1/reports/tax/*`).
6. **Zero LocalStorage Business Data**: `src/data/demoData.js`, `src/services/accountingEngine.js`, and `src/services/storageService.js` were removed. All business state is fetched from Express/MongoDB via `src/services/apiClient.js`.

---

## 2. Complete Entity → Model → API → Frontend Page Mapping

| ERD Entity | Backend Model | API Endpoint(s) | Frontend Page | Status |
|---|---|---|---|---|
| **Platform Super Admin** | Env/JWT Scope (no tenant collection) | `POST /api/v1/platform/auth/login` | `pages/auth/Login.jsx` | Complete |
| **TENANT** | `Tenant` (`tenant.model.js`) | `GET/PUT /api/v1/tenants/profile` | `pages/admin/TenantProfile.jsx` | Complete |
| **BRANCH** | `Branch` (`branch.model.js`) | `GET/POST /api/v1/branches`, `GET/PUT /api/v1/branches/:id` | `pages/admin/Branches.jsx` | Complete |
| **PLAN** | `Plan` (`plan.model.js`) | `GET /api/v1/plans`, `POST/PUT /api/v1/plans` (Platform) | `pages/admin/Subscriptions.jsx` | Complete |
| **SUBSCRIPTION** | `Subscription` (`subscription.model.js`) | `GET /api/v1/subscriptions/current`, `GET /api/v1/subscriptions`, `POST /api/v1/subscriptions/request`, `POST/PATCH /api/v1/subscriptions` (Platform) | `pages/admin/Subscriptions.jsx` | Complete |
| **USER** | `User` (`user.model.js`) | `POST /api/v1/auth/*`, `GET/POST/PUT/PATCH/DELETE /api/v1/users*` | `pages/auth/Login.jsx`, `pages/admin/UsersRoles.jsx`, `components/layout/Topbar.jsx` | Complete |
| **ROLE** | `Role` (`role.model.js`) | `GET/POST/PUT/PATCH/DELETE /api/v1/roles*` | `pages/admin/UsersRoles.jsx` | Complete |
| **PERMISSION** | `Permission` (`permission.model.js`) | `GET /api/v1/roles/permissions/modules`, `GET/PUT /api/v1/roles/:id/permissions` | `pages/admin/UsersRoles.jsx` | Complete |
| **PARTY** | `Party` (`party.model.js`) | `GET/POST/PUT /api/v1/parties*` | `pages/masters/Customers.jsx`, `pages/masters/Vendors.jsx` | Complete |
| **EMPLOYEE** | `Employee` (`employee.model.js`) | `GET/POST/PUT /api/v1/employees*` | `pages/masters/EmployeesAgents.jsx` | Complete |
| **ENQUIRY** | `Enquiry` (`enquiry.model.js`) | `GET/POST/PUT/DELETE /api/v1/enquiries*`, `PATCH /api/v1/enquiries/:id/status` | `pages/travel/Enquiries.jsx` | Complete |
| **ENQUIRY_ITEM** | `EnquiryItem` (`enquiryItem.model.js`) | `POST/PUT/DELETE /api/v1/enquiries/:id/items*` | `pages/travel/Enquiries.jsx` | Complete |
| **QUOTATION** | `Quotation` (`quotation.model.js`) | `GET/POST/DELETE /api/v1/quotations*`, `POST /:id/revise`, `PATCH /:id/status`, `POST /:id/convert-to-booking`, `GET /:id/pdf` | `pages/travel/Quotations.jsx` | Complete |
| **QUOTATION_ITEM** | `QuotationItem` (`quotationItem.model.js`) | Handled via `Quotation` endpoints | `pages/travel/Quotations.jsx` | Complete |
| **BOOKING** | `Booking` (`booking.model.js`) | `GET/POST /api/v1/bookings*`, `PATCH /:id/status`, `GET /:id/history`, `GET /:id/payments` | `pages/travel/Bookings.jsx` | Complete |
| **BOOKING_SERVICE** | `BookingService` (`bookingService.model.js`) | `POST /api/v1/bookings/:id/services`, `PATCH /:id/services/:serviceId/status` | `pages/travel/Bookings.jsx` | Complete |
| **BOOKING_PASSENGER** | `BookingPassenger` (`bookingPassenger.model.js`) | `POST/DELETE /api/v1/bookings/:id/passengers*` | `pages/travel/Bookings.jsx` | Complete |
| **TRAVEL_DOCUMENT** | `TravelDocument` (`travelDocument.model.js`) | `GET/POST/PATCH/DELETE /api/v1/travel-documents*`, `GET /:id/download` | `pages/travel/TravelDocuments.jsx` | Complete |
| **BOOKING_PROVIDER** | `BookingProvider` (`bookingProvider.model.js`) | `GET /api/v1/providers`, `POST/PUT /api/v1/providers` (Platform) | `pages/travel/BookingProviders.jsx` | Complete |
| **TENANT_INTEGRATION** | `CompanyIntegration` (`companyIntegration.model.js`) | `GET/POST /api/v1/integrations`, `PATCH /:id/status`, `POST /:id/test`, `POST /:id/search` | `pages/travel/Integrations.jsx` | Complete (Sandbox Adapter; live credentials external) |
| **PROVIDER_BOOKING** | `ProviderBooking` (`providerBooking.model.js`) | `GET/POST /api/v1/provider-bookings`, `POST /:id/sync`, `POST /:id/cancel` | `pages/travel/Integrations.jsx` | Complete (Sandbox Adapter) |
| **SALES_INVOICE / ITEMS** | `SalesInvoice`, `SalesInvoiceItem` | `GET/POST/PUT /api/v1/sales-invoices*`, `POST /:id/issue`, `PATCH /:id/cancel`, `GET /:id/pdf` | `pages/billing/SalesInvoices.jsx` | Complete |
| **PURCHASE_BILL / ITEMS** | `PurchaseBill`, `PurchaseBillItem` | `GET/POST/PUT /api/v1/purchase-bills*`, `POST /:id/issue`, `GET /:id/pdf` | `pages/billing/PurchaseBills.jsx` | Complete |
| **ADJUSTMENT_NOTE** | `AdjustmentNote` (`adjustmentNote.model.js`) | `GET/POST /api/v1/adjustment-notes` | `pages/billing/CreditNotes.jsx`, `pages/billing/DebitNotes.jsx`, `pages/billing/SalesInvoices.jsx` | Complete |
| **DEMO_PAYMENT** | `Payment` (`payment.model.js`) | `GET /api/v1/payments`, `POST /initiate`, `POST /:id/process-demo`, `POST /:id/refund`, `GET /:id/receipt-pdf` | `pages/travel/Bookings.jsx`, `pages/transactions/CustomerReceipts.jsx`, `pages/transactions/Refunds.jsx` | Complete (Demo Mode) |
| **FINANCIAL_TRANSACTION** | `FinancialTransaction` | `GET/POST /api/v1/transactions*`, `GET /summary` | `pages/transactions/CustomerReceipts.jsx`, `VendorPayments.jsx`, `Expenses.jsx`, `Refunds.jsx` | Complete |
| **TRANSACTION_ALLOCATION** | `TransactionAllocation` | `GET/POST /api/v1/allocations`, auto-reversed on refunds | `pages/transactions/CustomerReceipts.jsx`, `VendorPayments.jsx`, `Refunds.jsx` | Complete |
| **COMMISSION / RULE / SETTLEMENT** | `CommissionRule`, `Commission`, `CommissionSettlement` | `/api/v1/commission-rules*`, `/api/v1/commissions*`, `/api/v1/commission-settlements` | `pages/transactions/Commissions.jsx` | Complete |
| **ACCOUNT** | `Account` (`account.model.js`) | `GET/POST/PUT /api/v1/accounts*` | `pages/masters/ChartOfAccounts.jsx`, `pages/accounting/AccountingBooks.jsx` | Complete |
| **JOURNAL_ENTRY / LINE** | `JournalEntry`, `JournalLine` | `GET/POST/PUT /api/v1/journal-entries*`, `POST /:id/post`, `POST /:id/reverse` | `pages/accounting/JournalEntries.jsx`, `pages/accounting/AccountingBooks.jsx` | Complete |
| **BANK_RECONCILIATION / ITEMS** | `BankReconciliation`, `ReconciliationItem` | `GET/POST /api/v1/bank-reconciliations*`, `PATCH /:id/items/:itemId/match`, `POST /:id/complete` | `pages/accounting/AccountingBooks.jsx` (`bank-book` mode) | Complete |
| **SETTING** | `Setting` (`setting.model.js`) | `GET/PUT /api/v1/settings` | `pages/admin/SettingsPage.jsx` | Complete |
| **NOTIFICATION** | `Notification` (`notification.model.js`) | `GET /api/v1/notifications`, `POST /dispatch`, `PATCH /:id/read`, `PATCH /read-all` | `pages/admin/NotificationsLogs.jsx`, `components/layout/Topbar.jsx` | Complete |
| **AUDIT_LOG** | `AuditLog` (`auditLog.model.js`) | `GET /api/v1/audit-logs` | `pages/admin/NotificationsLogs.jsx` | Complete |
| **DASHBOARD & REPORTS** | Aggregations across collections | `GET /api/v1/dashboard`, `GET /api/v1/reports/*` (`json`, `csv`, `pdf`, `xlsx`) | `pages/Dashboard.jsx`, `pages/reports/Reports.jsx` | Complete |
