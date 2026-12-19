import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import swaggerUi from 'swagger-ui-express';
import { buildOpenApiSpec } from './docs/openapi.js';
import { createCorsOriginValidator } from './config/cors.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import {
  createApiRateLimiter,
  createSecurityHeaders,
  noSqlInjectionGuard,
  structuredRequestLogger,
} from './middlewares/security.js';
import accountRoutes from './routes/account.routes.js';
import adjustmentNoteRoutes from './routes/adjustmentNote.routes.js';
import auditLogRoutes from './routes/auditLog.routes.js';
import authRoutes from './routes/auth.routes.js';
import bankReconciliationRoutes from './routes/bankReconciliation.routes.js';
import bookingProviderRoutes from './routes/bookingProvider.routes.js';
import bookingRoutes from './routes/booking.routes.js';
import branchRoutes from './routes/branch.routes.js';
import commissionRoutes from './routes/commission.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import enquiryRoutes from './routes/enquiry.routes.js';
import financialTransactionRoutes from './routes/financialTransaction.routes.js';
import integrationRoutes from './routes/integration.routes.js';
import journalEntryRoutes from './routes/journalEntry.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import partyRoutes from './routes/party.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import platformRoutes from './routes/platform.routes.js';
import providerBookingRoutes from './routes/providerBooking.routes.js';
import purchaseBillRoutes from './routes/purchaseBill.routes.js';
import quotationRoutes from './routes/quotation.routes.js';
import reportRoutes from './routes/reports.routes.js';
import roleRoutes from './routes/role.routes.js';
import salesInvoiceRoutes from './routes/salesInvoice.routes.js';
import settingRoutes from './routes/setting.routes.js';
import staffRoutes from './routes/staff.routes.js';
import subscriptionRoutes from './routes/subscription.routes.js';
import tenantRoutes from './routes/tenant.routes.js';
import travelDocumentRoutes from './routes/travelDocument.routes.js';

/**
 * Configure and return the TravelPro Express 5 application.
 * Security middleware (Helmet, CORS, JSON size cap, NoSQL operator sanitization,
 * structured request logging, and rate limiting) runs ahead of all API routes, followed
 * by health/OpenAPI probes, Platform Super Admin (/api/v1/platform/*), Tenant ERP
 * routes (/api/v1/*), 404 fallback, and centralized error handling.
 * @returns {import('express').Express}
 */
export function createApp() {
  const app = express();

  app.use(createSecurityHeaders());
  app.use(
    cors({
      origin: createCorsOriginValidator(),
      credentials: true,
      exposedHeaders: ['Content-Disposition'],
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(noSqlInjectionGuard);
  app.use(structuredRequestLogger);
  app.use('/api', createApiRateLimiter());

  const healthHandler = (req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    res.status(dbReady ? 200 : 503).json({
      success: dbReady,
      service: 'travelpro-erp-backend',
      status: dbReady ? 'ok' : 'degraded',
      database: dbReady ? 'connected' : 'disconnected',
      payment_mode: process.env.PAYMENT_MODE || 'disabled',
      storage_provider: process.env.STORAGE_PROVIDER || 'local',
      timestamp: new Date().toISOString(),
    });
  };

  app.get('/api/health', healthHandler);
  app.get('/api/v1/health', healthHandler);

  // OpenAPI / Swagger documentation
  const openApiSpec = buildOpenApiSpec();
  app.get('/api/v1/docs.json', (req, res) => res.status(200).json(openApiSpec));
  app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Platform Super Admin API (/api/v1/platform/*)
  // Brute-force auth rate limiter is applied strictly to POST /auth/login inside platform.routes.js
  app.use('/api/v1/platform', platformRoutes);

  // Versioned TravelPro ERP REST API (/api/v1/*)
  // Brute-force auth rate limiter is applied strictly to POST /login inside auth.routes.js
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/roles', roleRoutes);
  app.use('/api/v1/staff', staffRoutes);
  app.use('/api/v1/tenants', tenantRoutes);
  app.use('/api/v1/branches', branchRoutes);
  app.use('/api/v1/subscriptions', subscriptionRoutes);
  app.use('/api/v1/parties', partyRoutes);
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
  app.use('/api/v1/payments', paymentRoutes);
  app.use('/api/v1/commissions', commissionRoutes);
  app.use('/api/v1/journal-entries', journalEntryRoutes);
  app.use('/api/v1/bank-reconciliations', bankReconciliationRoutes);
  app.use('/api/v1/reports', reportRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
