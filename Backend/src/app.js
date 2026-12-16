import cors from 'cors';
import express from 'express';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import accountRoutes from './modules/accounts/account.routes.js';
import adjustmentNoteRoutes from './modules/adjustmentNotes/adjustmentNote.routes.js';
import auditLogRoutes from './modules/auditLogs/auditLog.routes.js';
import authRoutes from './modules/auth/auth.routes.js';
import bankReconciliationRoutes from './modules/bankReconciliations/bankReconciliation.routes.js';
import bookingProviderRoutes from './modules/bookingProviders/bookingProvider.routes.js';
import bookingRoutes from './modules/bookings/booking.routes.js';
import branchRoutes, { createBranchRouter } from './modules/branches/branch.routes.js';
import commissionRoutes from './modules/commissions/commission.routes.js';
import commissionSettlementRoutes from './modules/commissionSettlements/commissionSettlement.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import employeeRoutes from './modules/employees/employee.routes.js';
import enquiryRoutes from './modules/enquiries/enquiry.routes.js';
import financialTransactionRoutes from './modules/financialTransactions/financialTransaction.routes.js';
import integrationRoutes from './modules/integrations/integration.routes.js';
import journalEntryRoutes from './modules/journalEntries/journalEntry.routes.js';
import notificationRoutes from './modules/notifications/notification.routes.js';
import partyRoutes from './modules/parties/party.routes.js';
import planRoutes from './modules/plans/plan.routes.js';
import providerBookingRoutes from './modules/providerBookings/providerBooking.routes.js';
import purchaseBillRoutes from './modules/purchaseBills/purchaseBill.routes.js';
import quotationRoutes from './modules/quotations/quotation.routes.js';
import reportRoutes from './modules/reports/reports.routes.js';
import roleRoutes from './modules/roles/role.routes.js';
import salesInvoiceRoutes from './modules/salesInvoices/salesInvoice.routes.js';
import settingRoutes from './modules/settings/setting.routes.js';
import subscriptionRoutes from './modules/subscriptions/subscription.routes.js';
import tenantRoutes from './modules/tenants/tenant.routes.js';
import transactionAllocationRoutes from './modules/transactionAllocations/transactionAllocation.routes.js';
import travelDocumentRoutes from './modules/travelDocuments/travelDocument.routes.js';
import userRoutes, { createUserRouter } from './modules/users/user.routes.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN || '*',
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  const healthHandler = (req, res) => {
    res.status(200).json({
      success: true,
      service: 'travelpro-erp-backend',
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  };

  app.get('/api/health', healthHandler);
  app.get('/api/v1/health', healthHandler);

  // RBAC & Core routes (backward-compatible /api/* mounts)
  app.use('/api/auth', authRoutes);
  app.use('/api/roles', roleRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/branches', branchRoutes);

  // Versioned TravelPro ERP REST API (/api/v1/*)
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/roles', roleRoutes);
  app.use('/api/v1/users', createUserRouter({ enforceQuota: true }));
  app.use('/api/v1/tenants', tenantRoutes);
  app.use('/api/v1/branches', createBranchRouter({ enforceQuota: true }));
  app.use('/api/v1/plans', planRoutes);
  app.use('/api/v1/subscriptions', subscriptionRoutes);
  app.use('/api/v1/parties', partyRoutes);
  app.use('/api/v1/employees', employeeRoutes);
  app.use('/api/v1/accounts', accountRoutes);
  app.use('/api/v1/settings', settingRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/audit-logs', auditLogRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);
  app.use('/api/v1/enquiries', enquiryRoutes);
  app.use('/api/v1/quotations', quotationRoutes);
  app.use('/api/v1/bookings', bookingRoutes);
  app.use('/api/v1/travel-documents', travelDocumentRoutes);
  app.use('/api/v1/providers', bookingProviderRoutes);
  app.use('/api/v1/integrations', integrationRoutes);
  app.use('/api/v1/provider-bookings', providerBookingRoutes);
  app.use('/api/v1/sales-invoices', salesInvoiceRoutes);
  app.use('/api/v1/purchase-bills', purchaseBillRoutes);
  app.use('/api/v1/adjustment-notes', adjustmentNoteRoutes);
  app.use('/api/v1/transactions', financialTransactionRoutes);
  app.use('/api/v1/allocations', transactionAllocationRoutes);
  app.use('/api/v1/commissions', commissionRoutes);
  app.use('/api/v1/commission-settlements', commissionSettlementRoutes);
  app.use('/api/v1/journal-entries', journalEntryRoutes);
  app.use('/api/v1/bank-reconciliations', bankReconciliationRoutes);
  app.use('/api/v1/reports', reportRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
