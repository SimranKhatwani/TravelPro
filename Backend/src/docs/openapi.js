export function buildOpenApiSpec() {
  const errResp = (description) => ({
    description,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            code: { type: 'string' },
            message: { type: 'string' },
          },
        },
      },
    },
  });

  const stdResponses = (okDesc = 'Success') => ({
    200: { description: okDesc },
    400: errResp('Validation error'),
    401: errResp('Unauthorized'),
    403: errResp('Forbidden (missing permission / cross-tenant / branch restriction / quota exceeded)'),
    404: errResp('Resource not found'),
  });

  const ep = (method, summary, tag, permission, { requestBody = null, parameters = [], okCode = 200 } = {}) => ({
    [method]: {
      tags: [tag],
      summary,
      description: `Required permission: \`${permission}\``,
      security: permission === 'public' ? [] : [{ bearerAuth: [] }],
      ...(parameters.length ? { parameters } : {}),
      ...(requestBody
        ? {
            requestBody: {
              required: true,
              content: { 'application/json': { schema: requestBody } },
            },
          }
        : {}),
      responses: {
        ...stdResponses(),
        [okCode]: { description: summary },
      },
    },
  });

  const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'string' } };
  const formatQuery = {
    name: 'format',
    in: 'query',
    required: false,
    schema: { type: 'string', enum: ['json', 'csv', 'pdf', 'xlsx'] },
    description: 'Export format (csv/pdf/xlsx require reports.export permission)',
  };

  return {
    openapi: '3.0.3',
    info: {
      title: 'TravelPro SaaS ERP Backend API',
      version: '1.0.0',
      description:
        'Multi-tenant Travel Agency Operations & Double-Entry Accounting ERP API with RBAC, Demo Payment Mode, Auto-Invoicing, PDF/XLSX exports, Cloud/Local Storage, and Email/SMS notifications.',
    },
    servers: [{ url: '/api/v1', description: 'TravelPro API v1' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    paths: {
      '/health': ep('get', 'Service and database health check', 'System', 'public'),
      '/auth/login': ep('post', 'Authenticate tenant user and issue JWT', 'Auth', 'public', {
        requestBody: {
          type: 'object',
          required: ['tenant_code', 'email', 'password'],
          properties: {
            tenant_code: { type: 'string', example: 'WANDERNEST' },
            email: { type: 'string', example: 'admin@wandernest.in' },
            password: { type: 'string', example: 'Password@123' },
          },
        },
      }),
      '/auth/me': ep('get', 'Get authenticated user profile, tenant, role, and permissions', 'Auth', 'authenticated'),
      '/auth/logout': ep('post', 'Revoke active JWT session', 'Auth', 'authenticated'),
      '/auth/change-password': ep('patch', 'Change password and rotate JWT session', 'Auth', 'authenticated'),

      '/tenants/profile': {
        ...ep('get', 'Get tenant profile', 'Administration', 'administration.view'),
        ...ep('put', 'Update tenant profile', 'Administration', 'administration.manage'),
      },
      '/branches': {
        ...ep('get', 'List tenant branches (branch-scoped)', 'Administration', 'authenticated'),
        ...ep('post', 'Create branch (enforces plan branch_limit)', 'Administration', 'administration.manage_branches', { okCode: 201 }),
      },
      '/roles': {
        ...ep('get', 'List tenant roles', 'RBAC', 'administration.view | administration.manage_roles'),
        ...ep('post', 'Create custom role', 'RBAC', 'administration.manage_roles', { okCode: 201 }),
      },
      '/users': {
        ...ep('get', 'List tenant users', 'RBAC', 'administration.view | administration.manage_users'),
        ...ep('post', 'Create user (enforces plan user_limit)', 'RBAC', 'administration.manage_users', { okCode: 201 }),
      },
      '/plans': ep('get', 'List SaaS subscription plans', 'Subscriptions', 'authenticated'),
      '/subscriptions/current': ep('get', 'Get active tenant subscription', 'Subscriptions', 'administration.view'),
      '/subscriptions': {
        ...ep('get', 'List tenant subscription history', 'Subscriptions', 'administration.view'),
        ...ep('post', 'Create non-overlapping subscription', 'Subscriptions', 'administration.manage', { okCode: 201 }),
      },

      '/parties': {
        ...ep('get', 'List customers, vendors, agents, and suppliers', 'Masters', 'sales_purchases.view | travel_operations.view'),
        ...ep('post', 'Create party', 'Masters', 'sales_purchases.create | travel_operations.create', { okCode: 201 }),
      },
      '/employees': {
        ...ep('get', 'List employees', 'Masters', 'administration.view'),
        ...ep('post', 'Create employee', 'Masters', 'administration.manage_users', { okCode: 201 }),
      },
      '/accounts': {
        ...ep('get', 'List Chart of Accounts', 'Accounting', 'accounting_taxation.view'),
        ...ep('post', 'Create account in hierarchy', 'Accounting', 'accounting_taxation.manage', { okCode: 201 }),
      },

      '/enquiries': {
        ...ep('get', 'List enquiries', 'Travel Operations', 'travel_operations.view'),
        ...ep('post', 'Create enquiry with items', 'Travel Operations', 'travel_operations.create', { okCode: 201 }),
      },
      '/quotations': {
        ...ep('get', 'List quotations', 'Travel Operations', 'travel_operations.view'),
        ...ep('post', 'Create quotation', 'Travel Operations', 'travel_operations.create', { okCode: 201 }),
      },
      '/quotations/{id}/convert-to-booking': ep(
        'post',
        'Convert approved quotation into confirmed booking',
        'Travel Operations',
        'travel_operations.create',
        { parameters: [idParam], okCode: 201 }
      ),
      '/bookings': {
        ...ep('get', 'List bookings (branch-scoped)', 'Travel Operations', 'travel_operations.view'),
        ...ep('post', 'Create booking', 'Travel Operations', 'travel_operations.create', { okCode: 201 }),
      },
      '/bookings/{id}/payments': ep(
        'get',
        'List payment history and balances for a booking',
        'Demo Payments',
        'financial_management.view',
        { parameters: [idParam] }
      ),
      '/travel-documents': {
        ...ep('get', 'List travel documents', 'Travel Operations', 'travel_operations.view'),
        ...ep('post', 'Upload travel document (Local/S3)', 'Travel Operations', 'travel_operations.create', { okCode: 201 }),
      },
      '/travel-documents/{id}/download': ep(
        'get',
        'Download authorized travel document',
        'Travel Operations',
        'travel_operations.view',
        { parameters: [idParam] }
      ),

      '/payments/initiate': ep(
        'post',
        'Initiate a Demo Payment (status PENDING, PAYMENT_MODE=demo required)',
        'Demo Payments',
        'financial_management.create',
        {
          okCode: 201,
          requestBody: {
            type: 'object',
            required: ['booking_id', 'amount', 'payment_method'],
            properties: {
              booking_id: { type: 'string' },
              amount: { type: 'number', example: 25000 },
              currency: { type: 'string', enum: ['INR', 'USD', 'EUR', 'GBP', 'AED'], default: 'INR' },
              payment_method: {
                type: 'string',
                enum: ['UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Cash', 'Bank Transfer'],
              },
              idempotency_key: { type: 'string' },
            },
          },
        }
      ),
      '/payments/{id}/process-demo': ep(
        'post',
        'Process initiated demo payment (SUCCESS or FAILED), auto-generate/reuse invoice, receipt, and double-entry journals',
        'Demo Payments',
        'financial_management.create',
        {
          parameters: [idParam],
          requestBody: {
            type: 'object',
            properties: {
              simulate_failure: { type: 'boolean', default: false },
              failure_reason: { type: 'string' },
            },
          },
        }
      ),
      '/payments/{id}': ep('get', 'Get payment details', 'Demo Payments', 'financial_management.view', {
        parameters: [idParam],
      }),
      '/payments/{id}/receipt-pdf': ep(
        'get',
        'Download Payment Receipt PDF',
        'Demo Payments',
        'financial_management.view',
        { parameters: [idParam] }
      ),
      '/payments/{id}/refund': ep(
        'post',
        'Refund full or partial successful payment with reversal journal entry',
        'Demo Payments',
        'financial_management.approve',
        {
          parameters: [idParam],
          requestBody: {
            type: 'object',
            required: ['amount'],
            properties: {
              amount: { type: 'number' },
              reason: { type: 'string' },
            },
          },
        }
      ),

      '/sales-invoices': {
        ...ep('get', 'List sales invoices', 'Sales & Purchases', 'sales_purchases.view'),
        ...ep('post', 'Create sales invoice', 'Sales & Purchases', 'sales_purchases.create', { okCode: 201 }),
      },
      '/sales-invoices/{id}/pdf': ep(
        'get',
        'Download Sales Invoice PDF',
        'Sales & Purchases',
        'sales_purchases.view',
        { parameters: [idParam] }
      ),
      '/purchase-bills': {
        ...ep('get', 'List purchase bills', 'Sales & Purchases', 'sales_purchases.view'),
        ...ep('post', 'Create purchase bill', 'Sales & Purchases', 'sales_purchases.create', { okCode: 201 }),
      },
      '/adjustment-notes': {
        ...ep('get', 'List credit/debit adjustment notes', 'Sales & Purchases', 'sales_purchases.view'),
        ...ep('post', 'Create credit or debit note', 'Sales & Purchases', 'sales_purchases.create', { okCode: 201 }),
      },

      '/providers': ep('get', 'List booking providers', 'Booking Integrations', 'booking_integrations.view'),
      '/integrations': {
        ...ep('get', 'List tenant integrations', 'Booking Integrations', 'booking_integrations.view'),
        ...ep('post', 'Configure encrypted tenant provider integration', 'Booking Integrations', 'booking_integrations.create', { okCode: 201 }),
      },
      '/integrations/{id}/test': ep('post', 'Test provider integration connection', 'Booking Integrations', 'booking_integrations.manage', {
        parameters: [idParam],
      }),
      '/integrations/{id}/search': ep('post', 'Search provider availability', 'Booking Integrations', 'booking_integrations.view', {
        parameters: [idParam],
      }),
      '/provider-bookings': {
        ...ep('get', 'List external provider bookings', 'Booking Integrations', 'booking_integrations.view'),
        ...ep('post', 'Create external provider booking', 'Booking Integrations', 'booking_integrations.manage', { okCode: 201 }),
      },
      '/provider-bookings/{id}/sync': ep('post', 'Synchronize external booking', 'Booking Integrations', 'booking_integrations.manage', {
        parameters: [idParam],
      }),
      '/provider-bookings/{id}/cancel': ep('post', 'Cancel external booking', 'Booking Integrations', 'booking_integrations.manage', {
        parameters: [idParam],
      }),

      '/transactions': {
        ...ep('get', 'List financial transactions', 'Financial Management', 'financial_management.view'),
        ...ep('post', 'Create receipt/payment/expense/refund/advance', 'Financial Management', 'financial_management.create', { okCode: 201 }),
      },
      '/allocations': ep('post', 'Allocate transaction against invoice or bill', 'Financial Management', 'financial_management.create', { okCode: 201 }),
      '/commissions': ep('post', 'Calculate and create booking commission', 'Financial Management', 'financial_management.create', { okCode: 201 }),
      '/commission-settlements': ep('post', 'Settle commission partially or fully', 'Financial Management', 'financial_management.approve', { okCode: 201 }),

      '/journal-entries': {
        ...ep('get', 'List journal entries', 'Accounting', 'accounting_taxation.view'),
        ...ep('post', 'Create manual journal entry', 'Accounting', 'accounting_taxation.create', { okCode: 201 }),
      },
      '/journal-entries/{id}/reverse': ep('post', 'Reverse a posted journal entry', 'Accounting', 'accounting_taxation.approve', {
        parameters: [idParam],
        okCode: 201,
      }),
      '/bank-reconciliations': ep('post', 'Create bank reconciliation', 'Accounting', 'accounting_taxation.create', { okCode: 201 }),

      '/dashboard': ep('get', 'Get tenant/branch-scoped live KPI dashboard', 'Dashboard', 'dashboard.view'),
      '/reports/travel/bookings': ep('get', 'Booking report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', {
        parameters: [formatQuery],
      }),
      '/reports/sales-register': ep('get', 'Sales register report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', {
        parameters: [formatQuery],
      }),
      '/reports/purchase-register': ep('get', 'Purchase register report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', {
        parameters: [formatQuery],
      }),
      '/reports/financial/transactions': ep('get', 'Financial transactions report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', {
        parameters: [formatQuery],
      }),
      '/reports/accounting/trial-balance': ep('get', 'Trial Balance (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', {
        parameters: [formatQuery],
      }),
      '/reports/accounting/profit-loss': ep('get', 'Profit & Loss statement (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', {
        parameters: [formatQuery],
      }),
      '/reports/accounting/balance-sheet': ep('get', 'Balance Sheet (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', {
        parameters: [formatQuery],
      }),
      '/reports/tax/gst-summary': ep('get', 'GST Summary report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', {
        parameters: [formatQuery],
      }),

      '/notifications': ep('get', 'List notifications (in-app, email, sms)', 'Notifications', 'authenticated'),
      '/audit-logs': ep('get', 'List sanitized audit logs', 'Administration', 'administration.view | administration.manage'),
      '/settings': {
        ...ep('get', 'Get tenant financial year & tax settings', 'Administration', 'administration.view'),
        ...ep('put', 'Update tenant settings', 'Administration', 'administration.manage'),
      },
    },
  };
}
