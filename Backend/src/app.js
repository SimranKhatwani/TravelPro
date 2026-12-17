import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import swaggerUi from 'swagger-ui-express';
import { buildOpenApiSpec } from './docs/openapi.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import {
  createApiRateLimiter,
  createAuthRateLimiter,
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
import { createBranchRouter } from './routes/branch.routes.js';
import commissionRoutes from './routes/commission.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import employeeRoutes from './routes/employee.routes.js';
import enquiryRoutes from './routes/enquiry.routes.js';
import financialTransactionRoutes from './routes/financialTransaction.routes.js';
import integrationRoutes from './routes/integration.routes.js';
import journalEntryRoutes from './routes/journalEntry.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import partyRoutes from './routes/party.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import planRoutes from './routes/plan.routes.js';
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
import transactionAllocationRoutes from './routes/transactionAllocation.routes.js';
import travelDocumentRoutes from './routes/travelDocument.routes.js';
import { createUserRouter } from './routes/user.routes.js';

export function createApp() {
  const app = express();

  app.use(createSecurityHeaders());
  const envOrigins = [
    process.env.CORS_ORIGIN,
    process.env.CLIENT_URL,
    process.env.TENANT_PORTAL_URL,
  ]
    .filter(Boolean)
    .flatMap((v) => String(v).split(','))
    .map((s) => s.trim())
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') {
    envOrigins.push(
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:5173',
      'http://127.0.0.1:5173'
    );
  }
  const allowedOriginSet = new Set(envOrigins);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOriginSet.size === 0 || allowedOriginSet.has(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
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

  const markDeprecatedApi = (req, res, next) => {
    res.setHeader('Deprecation', 'true');
    res.setHeader('Link', '</api/v1>; rel="successor-version"');
    next();
  };

  // RBAC & Core routes (backward-compatible /api/* mounts with identical quota & isolation rules)
  app.use('/api/auth', markDeprecatedApi, createAuthRateLimiter(), authRoutes);
  app.use('/api/roles', markDeprecatedApi, roleRoutes);
  app.use('/api/users', markDeprecatedApi, createUserRouter({ enforceQuota: true }));
  app.use('/api/branches', markDeprecatedApi, createBranchRouter({ enforceQuota: true }));

  // Platform Super Admin authentication
  app.use('/api/v1/platform', createAuthRateLimiter(), platformRoutes);

  // Versioned TravelPro ERP REST API (/api/v1/*)
  app.use('/api/v1/auth', createAuthRateLimiter(), authRoutes);
  app.use('/api/v1/roles', roleRoutes);
  app.use('/api/v1/users', createUserRouter({ enforceQuota: true }));
  app.use('/api/v1/staff', staffRoutes);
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
