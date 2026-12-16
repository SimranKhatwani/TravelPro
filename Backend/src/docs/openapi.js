export function buildOpenApiSpec() {
  const errResp = (description) => ({
    description,
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/ErrorResponse' },
      },
    },
  });

  const stdResponses = (okDesc = 'Success', okSchema = null) => ({
    200: okSchema
      ? {
          description: okDesc,
          content: { 'application/json': { schema: okSchema } },
        }
      : { description: okDesc },
    400: errResp('Validation error or invalid business state transition'),
    401: errResp('Unauthorized (missing or invalid token)'),
    403: errResp('Forbidden (missing RBAC permission, cross-tenant denial, branch restriction, or quota exceeded)'),
    404: errResp('Resource not found'),
    409: errResp('Conflict (duplicate record or immutable/active reference)'),
  });

  const ep = (
    method,
    summary,
    tag,
    permission,
    {
      requestBody = null,
      multipart = false,
      parameters = [],
      okCode = 200,
      okSchema = null,
      binaryContentType = null,
      security = null,
    } = {}
  ) => {
    const resolvedSecurity =
      security !== null
        ? security
        : permission === 'public'
          ? []
          : permission === 'platform_super_admin'
            ? [{ bearerAuth: [] }, { platformApiKey: [] }]
            : [{ bearerAuth: [] }];

    const responses = {
      ...stdResponses(summary, okSchema),
      [okCode]: binaryContentType
        ? {
            description: summary,
            content: {
              [binaryContentType]: {
                schema: { type: 'string', format: 'binary' },
              },
            },
          }
        : okSchema
          ? {
              description: summary,
              content: { 'application/json': { schema: okSchema } },
            }
          : { description: summary },
    };

    return {
      [method]: {
        tags: [tag],
        summary,
        description: `Authorization: \`${permission}\``,
        security: resolvedSecurity,
        ...(parameters.length ? { parameters } : {}),
        ...(requestBody
          ? {
              requestBody: {
                required: true,
                content: {
                  [multipart ? 'multipart/form-data' : 'application/json']: {
                    schema: requestBody,
                  },
                },
              },
            }
          : {}),
        responses,
      },
    };
  };

  const mergePath = (...methodObjs) => Object.assign({}, ...methodObjs);

  const idParam = (name = 'id', description = 'Resource ObjectId') => ({
    name,
    in: 'path',
    required: true,
    description,
    schema: { type: 'string', example: '665f1a2b3c4d5e6f7a8b9c0d' },
  });

  const paginationParams = [
    { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
    { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
    { name: 'search', in: 'query', schema: { type: 'string' } },
    { name: 'branch_id', in: 'query', schema: { type: 'string' } },
    { name: 'start_date', in: 'query', schema: { type: 'string', format: 'date' } },
    { name: 'end_date', in: 'query', schema: { type: 'string', format: 'date' } },
    { name: 'financial_year', in: 'query', schema: { type: 'string', example: '2026-27' } },
  ];

  const reportParams = [
    ...paginationParams,
    {
      name: 'format',
      in: 'query',
      required: false,
      schema: { type: 'string', enum: ['json', 'csv', 'pdf', 'xlsx'], default: 'json' },
      description: 'Export format (`csv`, `pdf`, `xlsx` require `reports.export` permission)',
    },
  ];

  return {
    openapi: '3.0.3',
    info: {
      title: 'TravelPro SaaS ERP Backend API',
      version: '1.1.0',
      description:
        'Multi-tenant Travel Agency Operations & Double-Entry Accounting ERP API with RBAC, Platform Super Admin Subscription Control, Demo Payment Mode, Auto-Invoicing, PDF/XLSX/CSV Exports, Cloud/Local Storage, and Email/SMS Sandbox Notifications.\n\n**Deprecation Notice:** Legacy unversioned `/api/auth`, `/api/users`, `/api/roles`, and `/api/branches` routes emit `Deprecation: true` headers; new integrations must use `/api/v1/*`.',
    },
    servers: [{ url: '/api/v1', description: 'TravelPro REST API v1' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Tenant User JWT or Platform Super Admin JWT',
        },
        platformApiKey: {
          type: 'apiKey',
          in: 'header',
          name: 'x-platform-admin-key',
          description: 'Optional Platform Super Admin API key for automation scripts',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            code: { type: 'string', example: 'VALIDATION_ERROR' },
            message: { type: 'string' },
          },
        },
        PaginationMeta: {
          type: 'object',
          properties: {
            total: { type: 'integer', example: 42 },
            page: { type: 'integer', example: 1 },
            limit: { type: 'integer', example: 20 },
            total_pages: { type: 'integer', example: 3 },
          },
        },
        DemoPayment: {
          type: 'object',
          properties: {
            payment_id: { type: 'string' },
            tenant_id: { type: 'string' },
            booking_id: { type: 'string' },
            invoice_id: { type: 'string', nullable: true },
            payment_reference: { type: 'string', example: 'DMP-2026-0001' },
            receipt_number: { type: 'string', nullable: true, example: 'RCPT-0001' },
            amount: { type: 'number', example: 15000 },
            refunded_amount: { type: 'number', example: 0 },
            currency: { type: 'string', example: 'INR' },
            payment_method: {
              type: 'string',
              enum: ['UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Cash', 'Bank Transfer'],
            },
            status: {
              type: 'string',
              enum: ['PENDING', 'SUCCESS', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED'],
            },
            is_demo: { type: 'boolean', example: true },
          },
        },
        SalesInvoice: {
          type: 'object',
          properties: {
            invoice_id: { type: 'string' },
            invoice_number: { type: 'string', example: 'INV-0001' },
            party_id: { type: 'string' },
            booking_id: { type: 'string', nullable: true },
            grand_total: { type: 'number' },
            amount_paid: { type: 'number' },
            outstanding_amount: { type: 'number' },
            invoice_status: {
              type: 'string',
              enum: ['draft', 'issued', 'partially_paid', 'paid', 'overdue', 'cancelled'],
            },
          },
        },
        PurchaseBill: {
          type: 'object',
          properties: {
            bill_id: { type: 'string' },
            bill_number: { type: 'string', example: 'BILL-0001' },
            party_id: { type: 'string' },
            net_payable_amount: { type: 'number' },
            paid_amount: { type: 'number' },
            outstanding_amount: { type: 'number' },
            status: { type: 'string', enum: ['draft', 'posted', 'partially_paid', 'paid', 'cancelled'] },
          },
        },
        JournalEntry: {
          type: 'object',
          properties: {
            journal_entry_id: { type: 'string' },
            entry_number: { type: 'string', example: 'JV-0001' },
            total_debit: { type: 'number' },
            total_credit: { type: 'number' },
            status: { type: 'string', enum: ['draft', 'posted', 'reversed'] },
          },
        },
      },
    },
    paths: {
      // ---------- System & Platform ----------
      '/health': ep('get', 'Service, database, storage, and demo payment readiness health check', 'System', 'public'),
      '/docs.json': ep('get', 'Download raw OpenAPI 3.0.3 JSON specification', 'System', 'public'),
      '/platform/auth/login': ep('post', 'Authenticate Platform Super Admin and issue platform-scoped JWT', 'Platform Admin', 'public', {
        requestBody: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', example: 'superadmin@travelpro.platform' },
            password: { type: 'string' },
          },
        },
      }),
      '/platform/auth/me': ep('get', 'Get authenticated Platform Super Admin profile', 'Platform Admin', 'platform_super_admin'),
      '/platform/auth/logout': ep('post', 'Sign out Platform Super Admin session', 'Platform Admin', 'platform_super_admin'),
      '/platform/dashboard': ep('get', 'Platform-wide KPIs, tenant growth, plan metrics, and recent activity', 'Platform Admin', 'platform_super_admin'),
      '/platform/tenants': mergePath(
        ep('get', 'List all tenants across platform with branch counts and active subscription', 'Platform Admin', 'platform_super_admin', {
          parameters: [{ name: 'search', in: 'query', schema: { type: 'string' } }, { name: 'status', in: 'query', schema: { type: 'string' } }],
        }),
        ep('post', 'Onboard a new tenant organization with optional initial branch and admin user', 'Platform Admin', 'platform_super_admin', {
          okCode: 201,
          requestBody: { type: 'object', required: ['tenant_code', 'tenant_name', 'email'] },
        })
      ),
      '/platform/tenants/{id}': ep('get', 'Get tenant details, branches, subscription history, and user count', 'Platform Admin', 'platform_super_admin', {
        parameters: [idParam()],
      }),
      '/platform/tenants/{id}/status': ep('patch', 'Activate, deactivate, or suspend a tenant', 'Platform Admin', 'platform_super_admin', {
        parameters: [idParam()],
        requestBody: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['active', 'inactive', 'suspended'] } } },
      }),
      '/platform/plans': mergePath(
        ep('get', 'List all SaaS plans for Platform Super Admin', 'Platform Admin', 'platform_super_admin'),
        ep('post', 'Create SaaS subscription plan (Platform Super Admin)', 'Platform Admin', 'platform_super_admin', { okCode: 201 })
      ),
      '/platform/plans/{id}': ep('put', 'Update SaaS subscription plan (Platform Super Admin)', 'Platform Admin', 'platform_super_admin', { parameters: [idParam()] }),
      '/platform/plans/{id}/status': ep('patch', 'Activate or deactivate SaaS plan', 'Platform Admin', 'platform_super_admin', { parameters: [idParam()] }),
      '/platform/subscriptions': mergePath(
        ep('get', 'List subscriptions across all tenants', 'Platform Admin', 'platform_super_admin'),
        ep('post', 'Assign or provision a tenant subscription', 'Platform Admin', 'platform_super_admin', { okCode: 201 })
      ),
      '/platform/subscriptions/{id}/activate': ep('patch', 'Activate a pending subscription request', 'Platform Admin', 'platform_super_admin', { parameters: [idParam()] }),
      '/platform/subscriptions/{id}/status': ep('patch', 'Update subscription status (active, suspended, cancelled, expired)', 'Platform Admin', 'platform_super_admin', { parameters: [idParam()] }),
      '/platform/providers': mergePath(
        ep('get', 'List global booking providers (Platform Super Admin)', 'Platform Admin', 'platform_super_admin'),
        ep('post', 'Register global booking provider (Platform Super Admin)', 'Platform Admin', 'platform_super_admin', { okCode: 201 })
      ),
      '/platform/providers/{id}': ep('put', 'Update global booking provider (Platform Super Admin)', 'Platform Admin', 'platform_super_admin', { parameters: [idParam()] }),
      '/platform/providers/{id}/status': ep('patch', 'Enable or disable global booking provider', 'Platform Admin', 'platform_super_admin', { parameters: [idParam()] }),
      '/platform/audit-logs': ep('get', 'List platform and cross-tenant audit logs', 'Platform Admin', 'platform_super_admin', {
        parameters: [
          { name: 'scope', in: 'query', schema: { type: 'string', enum: ['platform', 'tenant'] } },
          { name: 'tenant_id', in: 'query', schema: { type: 'string' } },
          { name: 'action', in: 'query', schema: { type: 'string' } },
          { name: 'entity_type', in: 'query', schema: { type: 'string' } },
        ],
      }),

      // ---------- Auth ----------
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
      '/auth/me': ep('get', 'Get authenticated user profile, tenant, branch, role, and permissions', 'Auth', 'authenticated'),
      '/auth/logout': ep('post', 'Revoke active JWT session by incrementing token_version', 'Auth', 'authenticated'),
      '/auth/change-password': ep('patch', 'Change current user password and rotate active JWT', 'Auth', 'authenticated', {
        requestBody: {
          type: 'object',
          required: ['current_password', 'new_password'],
          properties: {
            current_password: { type: 'string' },
            new_password: { type: 'string' },
          },
        },
      }),

      // ---------- RBAC & Administration ----------
      '/tenants/profile': mergePath(
        ep('get', 'Get authenticated tenant profile', 'Administration', 'administration.view'),
        ep('put', 'Update authenticated tenant profile', 'Administration', 'administration.manage', {
          requestBody: { type: 'object', properties: { tenant_name: { type: 'string' }, GSTIN: { type: 'string' }, PAN: { type: 'string' } } },
        })
      ),
      '/branches': mergePath(
        ep('get', 'List tenant branches (branch-scoped)', 'Administration', 'authenticated'),
        ep('post', 'Create branch (enforces plan branch_limit)', 'Administration', 'administration.manage_branches', {
          okCode: 201,
          requestBody: {
            type: 'object',
            required: ['branch_code', 'branch_name'],
            properties: {
              branch_code: { type: 'string', example: 'DEL01' },
              branch_name: { type: 'string', example: 'Delhi NCR' },
              city: { type: 'string' },
              state: { type: 'string' },
            },
          },
        })
      ),
      '/branches/{id}': mergePath(
        ep('get', 'Get branch by ID', 'Administration', 'authenticated', { parameters: [idParam()] }),
        ep('put', 'Update branch', 'Administration', 'administration.manage_branches', {
          parameters: [idParam()],
          requestBody: { type: 'object' },
        })
      ),
      '/roles/permissions/modules': ep('get', 'Get centralized 8-module permission catalog', 'RBAC', 'administration.manage_roles | administration.view'),
      '/roles': mergePath(
        ep('get', 'List tenant roles', 'RBAC', 'administration.manage_roles | administration.view'),
        ep('post', 'Create custom role within authenticated tenant', 'RBAC', 'administration.manage_roles', {
          okCode: 201,
          requestBody: {
            type: 'object',
            required: ['role_name'],
            properties: {
              role_name: { type: 'string' },
              description: { type: 'string' },
              permissions: { type: 'array', items: { type: 'string', example: 'travel_operations.view' } },
            },
          },
        })
      ),
      '/roles/{id}': mergePath(
        ep('get', 'Get role details by ID', 'RBAC', 'administration.manage_roles | administration.view', { parameters: [idParam()] }),
        ep('put', 'Update custom role metadata', 'RBAC', 'administration.manage_roles', {
          parameters: [idParam()],
          requestBody: { type: 'object' },
        }),
        ep('delete', 'Delete unused custom role', 'RBAC', 'administration.manage_roles', { parameters: [idParam()] })
      ),
      '/roles/{id}/status': ep('patch', 'Activate or deactivate custom role', 'RBAC', 'administration.manage_roles', {
        parameters: [idParam()],
        requestBody: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['active', 'inactive'] } } },
      }),
      '/roles/{id}/permissions': mergePath(
        ep('get', 'Get Permission documents assigned to role', 'RBAC', 'administration.manage_roles | administration.view', { parameters: [idParam()] }),
        ep('put', 'Replace role Permission documents (anti-escalation validated)', 'RBAC', 'administration.manage_roles', {
          parameters: [idParam()],
          requestBody: {
            type: 'object',
            required: ['permissions'],
            properties: { permissions: { type: 'array', items: { type: 'string' } } },
          },
        })
      ),
      '/users': mergePath(
        ep('get', 'List tenant users (never exposes password hashes)', 'RBAC', 'administration.manage_users | administration.view', { parameters: paginationParams }),
        ep('post', 'Create tenant user (enforces plan user_limit & branch scope)', 'RBAC', 'administration.manage_users', {
          okCode: 201,
          requestBody: {
            type: 'object',
            required: ['full_name', 'email', 'password', 'role_id'],
            properties: {
              full_name: { type: 'string' },
              email: { type: 'string' },
              password: { type: 'string' },
              role_id: { type: 'string' },
              branch_id: { type: 'string', nullable: true },
            },
          },
        })
      ),
      '/users/{id}': mergePath(
        ep('get', 'Get user by ID', 'RBAC', 'administration.manage_users | administration.view', { parameters: [idParam()] }),
        ep('put', 'Update user profile (self role escalation blocked)', 'RBAC', 'administration.manage_users', {
          parameters: [idParam()],
          requestBody: { type: 'object' },
        }),
        ep('delete', 'Deactivate/delete user', 'RBAC', 'administration.manage_users', { parameters: [idParam()] })
      ),
      '/users/{id}/status': ep('patch', 'Activate or deactivate user', 'RBAC', 'administration.manage_users', {
        parameters: [idParam()],
        requestBody: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['active', 'inactive'] } } },
      }),
      '/users/{id}/role': ep('patch', 'Assign user role within same tenant', 'RBAC', 'administration.manage_users', {
        parameters: [idParam()],
        requestBody: { type: 'object', required: ['role_id'], properties: { role_id: { type: 'string' } } },
      }),

      // ---------- SaaS Plans & Subscriptions ----------
      '/plans': mergePath(
        ep('get', 'List available SaaS subscription plans', 'Subscriptions', 'authenticated'),
        ep('post', 'Create global SaaS plan (Platform Super Admin only)', 'Subscriptions', 'platform_super_admin', {
          okCode: 201,
          requestBody: {
            type: 'object',
            required: ['plan_name', 'price'],
            properties: {
              plan_name: { type: 'string' },
              price: { type: 'number' },
              billing_cycle: { type: 'string', enum: ['monthly', 'yearly'] },
              branch_limit: { type: 'integer' },
              user_limit: { type: 'integer' },
              features: { type: 'array', items: { type: 'string' } },
            },
          },
        })
      ),
      '/plans/{id}': ep('put', 'Update global SaaS plan (Platform Super Admin only)', 'Subscriptions', 'platform_super_admin', {
        parameters: [idParam()],
        requestBody: { type: 'object' },
      }),
      '/subscriptions/current': ep('get', 'Get current active subscription and plan quotas', 'Subscriptions', 'administration.view'),
      '/subscriptions': mergePath(
        ep('get', 'List tenant subscription history', 'Subscriptions', 'administration.view'),
        ep('post', 'Provision or assign active subscription for a tenant (Platform Super Admin only)', 'Subscriptions', 'platform_super_admin', {
          okCode: 201,
          requestBody: {
            type: 'object',
            required: ['tenant_id', 'plan_id'],
            properties: {
              tenant_id: { type: 'string' },
              plan_id: { type: 'string' },
              replace_active: { type: 'boolean', default: true },
            },
          },
        })
      ),
      '/subscriptions/request': ep('post', 'Submit pending subscription/upgrade request for authenticated tenant', 'Subscriptions', 'administration.manage', {
        okCode: 201,
        requestBody: { type: 'object', required: ['plan_id'], properties: { plan_id: { type: 'string' } } },
      }),
      '/subscriptions/{id}/activate': ep('patch', 'Activate a pending subscription (Platform Super Admin only)', 'Subscriptions', 'platform_super_admin', {
        parameters: [idParam()],
        requestBody: { type: 'object', properties: { payment_status: { type: 'string' }, replace_active: { type: 'boolean' } } },
      }),
      '/subscriptions/{id}/cancel': ep('patch', 'Cancel tenant subscription', 'Subscriptions', 'administration.manage', {
        parameters: [idParam()],
      }),

      // ---------- Administration Master Data ----------
      '/parties': mergePath(
        ep('get', 'List customers, vendors, suppliers, and agents', 'Master Data', 'sales_purchases.view | travel_operations.view | administration.view', { parameters: paginationParams }),
        ep('post', 'Create party record', 'Master Data', 'sales_purchases.create | travel_operations.create | administration.manage', {
          okCode: 201,
          requestBody: {
            type: 'object',
            required: ['party_type', 'party_name'],
            properties: {
              party_type: { type: 'string', enum: ['customer', 'vendor', 'agent', 'corporate', 'supplier'] },
              party_name: { type: 'string' },
              email: { type: 'string' },
              phone: { type: 'string' },
              state: { type: 'string' },
              GSTIN: { type: 'string' },
            },
          },
        })
      ),
      '/parties/{id}': mergePath(
        ep('get', 'Get party by ID', 'Master Data', 'sales_purchases.view | travel_operations.view | administration.view', { parameters: [idParam()] }),
        ep('put', 'Update party by ID', 'Master Data', 'sales_purchases.create | travel_operations.create | administration.manage', {
          parameters: [idParam()],
          requestBody: { type: 'object' },
        })
      ),
      '/employees': mergePath(
        ep('get', 'List tenant employees', 'Master Data', 'administration.view | travel_operations.view', { parameters: paginationParams }),
        ep('post', 'Create employee', 'Master Data', 'administration.manage', {
          okCode: 201,
          requestBody: {
            type: 'object',
            required: ['employee_name'],
            properties: { employee_name: { type: 'string' }, branch_id: { type: 'string' }, designation: { type: 'string' } },
          },
        })
      ),
      '/employees/{id}': mergePath(
        ep('get', 'Get employee by ID', 'Master Data', 'administration.view | travel_operations.view', { parameters: [idParam()] }),
        ep('put', 'Update employee', 'Master Data', 'administration.manage', { parameters: [idParam()], requestBody: { type: 'object' } })
      ),
      '/settings': mergePath(
        ep('get', 'Get tenant financial year, GST, and numbering settings', 'Administration', 'administration.view'),
        ep('put', 'Update tenant financial year, GST, and numbering settings', 'Administration', 'administration.manage', { requestBody: { type: 'object' } })
      ),
      '/notifications': ep('get', 'List notifications (in-app, email, sms delivery logs)', 'Notifications', 'authenticated', { parameters: paginationParams }),
      '/notifications/dispatch': ep('post', 'Trigger sandbox/configured notification dispatch', 'Notifications', 'administration.manage | travel_operations.create', {
        okCode: 201,
        requestBody: { type: 'object', properties: { channels: { type: 'array', items: { type: 'string' } }, recipient_email: { type: 'string' } } },
      }),
      '/notifications/read-all': ep('patch', 'Mark all tenant notifications read', 'Notifications', 'authenticated'),
      '/notifications/{id}/read': ep('patch', 'Mark single notification read', 'Notifications', 'authenticated', { parameters: [idParam()] }),
      '/audit-logs': ep('get', 'List sanitized tenant audit trail entries', 'Administration', 'administration.view | administration.manage', { parameters: paginationParams }),

      // ---------- Travel Operations ----------
      '/enquiries': mergePath(
        ep('get', 'List travel enquiries', 'Travel Operations', 'travel_operations.view', { parameters: paginationParams }),
        ep('post', 'Create travel enquiry with requirement items', 'Travel Operations', 'travel_operations.create', {
          okCode: 201,
          requestBody: {
            type: 'object',
            required: ['party_id'],
            properties: {
              party_id: { type: 'string' },
              branch_id: { type: 'string' },
              destination: { type: 'string' },
              items: { type: 'array', items: { type: 'object' } },
            },
          },
        })
      ),
      '/enquiries/{id}': mergePath(
        ep('get', 'Get enquiry and items by ID', 'Travel Operations', 'travel_operations.view', { parameters: [idParam()] }),
        ep('put', 'Update enquiry details', 'Travel Operations', 'travel_operations.edit', { parameters: [idParam()], requestBody: { type: 'object' } }),
        ep('delete', 'Delete eligible draft/open enquiry without downstream records', 'Travel Operations', 'travel_operations.delete', { parameters: [idParam()] })
      ),
      '/enquiries/{id}/status': ep('patch', 'Transition enquiry status', 'Travel Operations', 'travel_operations.edit', {
        parameters: [idParam()],
        requestBody: { type: 'object', required: ['status'], properties: { status: { type: 'string' } } },
      }),
      '/enquiries/{id}/items': ep('post', 'Add requirement item to enquiry', 'Travel Operations', 'travel_operations.edit', {
        parameters: [idParam()],
        okCode: 201,
        requestBody: { type: 'object', required: ['service_type', 'description'] },
      }),
      '/enquiries/{id}/items/{itemId}': mergePath(
        ep('put', 'Update enquiry requirement item', 'Travel Operations', 'travel_operations.edit', {
          parameters: [idParam(), idParam('itemId', 'EnquiryItem ObjectId')],
          requestBody: { type: 'object' },
        }),
        ep('delete', 'Delete unused enquiry requirement item', 'Travel Operations', 'travel_operations.delete', {
          parameters: [idParam(), idParam('itemId', 'EnquiryItem ObjectId')],
        })
      ),
      '/quotations': mergePath(
        ep('get', 'List quotations', 'Travel Operations', 'travel_operations.view', { parameters: paginationParams }),
        ep('post', 'Create itemized quotation with GST calculation', 'Travel Operations', 'travel_operations.create', {
          okCode: 201,
          requestBody: { type: 'object', required: ['party_id', 'items'] },
        })
      ),
      '/quotations/{id}': mergePath(
        ep('get', 'Get quotation with itemized tax breakup', 'Travel Operations', 'travel_operations.view', { parameters: [idParam()] }),
        ep('delete', 'Delete eligible draft quotation not linked to a booking', 'Travel Operations', 'travel_operations.delete', { parameters: [idParam()] })
      ),
      '/quotations/{id}/pdf': ep('get', 'Download Travel Quotation PDF', 'Travel Operations', 'travel_operations.view', {
        parameters: [idParam()],
        binaryContentType: 'application/pdf',
      }),
      '/quotations/{id}/revise': ep('post', 'Create revision of quotation', 'Travel Operations', 'travel_operations.edit', {
        parameters: [idParam()],
        requestBody: { type: 'object' },
      }),
      '/quotations/{id}/status': ep('patch', 'Approve, reject, send, or expire quotation', 'Travel Operations', 'travel_operations.approve', {
        parameters: [idParam()],
        requestBody: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['sent', 'approved', 'rejected', 'expired'] } } },
      }),
      '/quotations/{id}/convert-to-booking': ep('post', 'Convert approved quotation into confirmed booking', 'Travel Operations', 'travel_operations.create', {
        parameters: [idParam()],
        okCode: 201,
        requestBody: { type: 'object' },
      }),
      '/bookings': mergePath(
        ep('get', 'List bookings (paginated & branch-scoped)', 'Travel Operations', 'travel_operations.view', { parameters: paginationParams }),
        ep('post', 'Create direct booking with services and passengers', 'Travel Operations', 'travel_operations.create', {
          okCode: 201,
          requestBody: { type: 'object', required: ['party_id', 'services'] },
        })
      ),
      '/bookings/{id}': ep('get', 'Get booking, services, and passengers', 'Travel Operations', 'travel_operations.view', { parameters: [idParam()] }),
      '/bookings/{id}/payments': ep('get', 'List demo payment history & balance summary for booking', 'Demo Payments', 'financial_management.view | travel_operations.view', { parameters: [idParam()] }),
      '/bookings/{id}/history': ep('get', 'Get booking status change audit history', 'Travel Operations', 'travel_operations.view', { parameters: [idParam()] }),
      '/bookings/{id}/status': ep('patch', 'Update booking lifecycle status', 'Travel Operations', 'travel_operations.approve', {
        parameters: [idParam()],
        requestBody: { type: 'object', required: ['status'] },
      }),
      '/bookings/{id}/services': ep('post', 'Add confirmed travel service line to booking', 'Travel Operations', 'travel_operations.edit', {
        parameters: [idParam()],
        okCode: 201,
        requestBody: { type: 'object' },
      }),
      '/bookings/{id}/services/{serviceId}/status': ep('patch', 'Update booking service status', 'Travel Operations', 'travel_operations.edit', {
        parameters: [idParam(), idParam('serviceId', 'BookingService ObjectId')],
        requestBody: { type: 'object', required: ['service_status'] },
      }),
      '/bookings/{id}/passengers': ep('post', 'Add passenger to booking', 'Travel Operations', 'travel_operations.edit', {
        parameters: [idParam()],
        okCode: 201,
        requestBody: { type: 'object', required: ['passenger_name'] },
      }),
      '/bookings/{id}/passengers/{passengerId}': ep('delete', 'Remove passenger from booking', 'Travel Operations', 'travel_operations.delete', {
        parameters: [idParam(), idParam('passengerId', 'BookingPassenger ObjectId')],
      }),
      '/travel-documents': mergePath(
        ep('get', 'List travel document metadata', 'Travel Operations', 'travel_operations.view', { parameters: paginationParams }),
        ep('post', 'Upload travel document file to configured local/S3 storage', 'Travel Operations', 'travel_operations.create', {
          okCode: 201,
          multipart: true,
          requestBody: {
            type: 'object',
            properties: {
              booking_id: { type: 'string' },
              document_type: { type: 'string', enum: ['passport', 'visa', 'ticket', 'hotel_voucher', 'insurance', 'other'] },
              file: { type: 'string', format: 'binary' },
            },
          },
        })
      ),
      '/travel-documents/{id}': mergePath(
        ep('get', 'Get travel document metadata', 'Travel Operations', 'travel_operations.view', { parameters: [idParam()] }),
        ep('delete', 'Safely delete travel document record and underlying storage object', 'Travel Operations', 'travel_operations.delete', { parameters: [idParam()] })
      ),
      '/travel-documents/{id}/download': ep('get', 'Authorized download of private tenant travel document', 'Travel Operations', 'travel_operations.view', {
        parameters: [idParam()],
        binaryContentType: 'application/octet-stream',
      }),
      '/travel-documents/{id}/status': ep('patch', 'Verify/archive/expire travel document', 'Travel Operations', 'travel_operations.edit', {
        parameters: [idParam()],
        requestBody: { type: 'object', required: ['status'] },
      }),

      // ---------- Booking Integrations ----------
      '/providers': mergePath(
        ep('get', 'List global booking providers', 'Booking Integrations', 'booking_integrations.view'),
        ep('post', 'Register global booking provider (Platform Super Admin only)', 'Booking Integrations', 'platform_super_admin', {
          okCode: 201,
          requestBody: { type: 'object', required: ['provider_code', 'provider_name', 'provider_type'] },
        })
      ),
      '/providers/{id}': ep('put', 'Update global booking provider (Platform Super Admin only)', 'Booking Integrations', 'platform_super_admin', {
        parameters: [idParam()],
        requestBody: { type: 'object' },
      }),
      '/integrations': mergePath(
        ep('get', 'List tenant integrations (secrets masked)', 'Booking Integrations', 'booking_integrations.view'),
        ep('post', 'Create encrypted tenant booking provider integration', 'Booking Integrations', 'booking_integrations.create', {
          okCode: 201,
          requestBody: { type: 'object', required: ['provider_id'] },
        })
      ),
      '/integrations/{id}/status': ep('patch', 'Enable or disable tenant integration', 'Booking Integrations', 'booking_integrations.manage', {
        parameters: [idParam()],
        requestBody: { type: 'object', required: ['status'] },
      }),
      '/integrations/{id}/test': ep('post', 'Test provider adapter connection', 'Booking Integrations', 'booking_integrations.manage', { parameters: [idParam()] }),
      '/integrations/{id}/search': ep('post', 'Search availability via provider adapter', 'Booking Integrations', 'booking_integrations.view', {
        parameters: [idParam()],
        requestBody: { type: 'object' },
      }),
      '/provider-bookings': mergePath(
        ep('get', 'List external provider bookings', 'Booking Integrations', 'booking_integrations.view'),
        ep('post', 'Create idempotent external provider booking', 'Booking Integrations', 'booking_integrations.manage', {
          okCode: 201,
          requestBody: { type: 'object', required: ['integration_id', 'booking_id'] },
        })
      ),
      '/provider-bookings/{id}/sync': ep('post', 'Sync external provider booking status', 'Booking Integrations', 'booking_integrations.manage', { parameters: [idParam()] }),
      '/provider-bookings/{id}/cancel': ep('post', 'Cancel external provider booking', 'Booking Integrations', 'booking_integrations.manage', { parameters: [idParam()] }),

      // ---------- Sales & Purchases ----------
      '/sales-invoices': mergePath(
        ep('get', 'List sales invoices', 'Sales & Purchases', 'sales_purchases.view', { parameters: paginationParams }),
        ep('post', 'Create sales invoice (draft or issued with auto-posted Sales journal)', 'Sales & Purchases', 'sales_purchases.create', {
          okCode: 201,
          okSchema: { $ref: '#/components/schemas/SalesInvoice' },
          requestBody: { type: 'object', required: ['items'] },
        })
      ),
      '/sales-invoices/{id}': mergePath(
        ep('get', 'Get sales invoice and line items', 'Sales & Purchases', 'sales_purchases.view', { parameters: [idParam()] }),
        ep('put', 'Edit draft sales invoice and recalculate GST', 'Sales & Purchases', 'sales_purchases.edit', {
          parameters: [idParam()],
          requestBody: { type: 'object' },
        })
      ),
      '/sales-invoices/{id}/issue': ep('post', 'Issue draft sales invoice and post balanced Sales journal', 'Sales & Purchases', 'sales_purchases.approve', { parameters: [idParam()] }),
      '/sales-invoices/{id}/cancel': ep('patch', 'Cancel unpaid sales invoice and reverse posted Sales journal', 'Sales & Purchases', 'sales_purchases.approve', {
        parameters: [idParam()],
        requestBody: { type: 'object', properties: { reason: { type: 'string' } } },
      }),
      '/sales-invoices/{id}/pdf': ep('get', 'Download Sales Tax Invoice PDF', 'Sales & Purchases', 'sales_purchases.view', {
        parameters: [idParam()],
        binaryContentType: 'application/pdf',
      }),
      '/purchase-bills': mergePath(
        ep('get', 'List purchase bills', 'Sales & Purchases', 'sales_purchases.view', { parameters: paginationParams }),
        ep('post', 'Create purchase bill (draft or posted with ITC/TDS journal)', 'Sales & Purchases', 'sales_purchases.create', {
          okCode: 201,
          okSchema: { $ref: '#/components/schemas/PurchaseBill' },
          requestBody: { type: 'object', required: ['party_id', 'items'] },
        })
      ),
      '/purchase-bills/{id}': mergePath(
        ep('get', 'Get purchase bill and items', 'Sales & Purchases', 'sales_purchases.view', { parameters: [idParam()] }),
        ep('put', 'Edit draft purchase bill and recalculate GST/TDS', 'Sales & Purchases', 'sales_purchases.edit', {
          parameters: [idParam()],
          requestBody: { type: 'object' },
        })
      ),
      '/purchase-bills/{id}/issue': ep('post', 'Issue draft purchase bill and post balanced Purchase journal', 'Sales & Purchases', 'sales_purchases.approve', { parameters: [idParam()] }),
      '/purchase-bills/{id}/pdf': ep('get', 'Download Purchase Bill PDF', 'Sales & Purchases', 'sales_purchases.view', {
        parameters: [idParam()],
        binaryContentType: 'application/pdf',
      }),
      '/adjustment-notes': mergePath(
        ep('get', 'List credit and debit adjustment notes', 'Sales & Purchases', 'sales_purchases.view', { parameters: paginationParams }),
        ep('post', 'Create credit note or debit note targeting one document', 'Sales & Purchases', 'sales_purchases.create', {
          okCode: 201,
          requestBody: { type: 'object', required: ['note_type', 'amount'] },
        })
      ),

      // ---------- Financial Management & Demo Payments ----------
      '/payments': ep('get', 'List demo payments (paginated, filterable by booking/status/method/date)', 'Demo Payments', 'financial_management.view', {
        parameters: [
          ...paginationParams,
          { name: 'booking_id', in: 'query', schema: { type: 'string' } },
          { name: 'invoice_id', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['PENDING', 'SUCCESS', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED'] } },
          { name: 'payment_method', in: 'query', schema: { type: 'string' } },
        ],
      }),
      '/payments/initiate': ep('post', 'Initiate PENDING demo payment (requires PAYMENT_MODE=demo)', 'Demo Payments', 'financial_management.create', {
        okCode: 201,
        okSchema: { $ref: '#/components/schemas/DemoPayment' },
        requestBody: {
          type: 'object',
          required: ['booking_id', 'amount', 'payment_method'],
          properties: {
            booking_id: { type: 'string' },
            amount: { type: 'number', example: 5000 },
            payment_method: { type: 'string', enum: ['UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Cash', 'Bank Transfer'] },
            currency: { type: 'string', default: 'INR' },
            idempotency_key: { type: 'string' },
          },
        },
      }),
      '/payments/{id}': ep('get', 'Get demo payment details with linked booking & invoice', 'Demo Payments', 'financial_management.view', {
        parameters: [idParam()],
        okSchema: { $ref: '#/components/schemas/DemoPayment' },
      }),
      '/payments/{id}/process-demo': ep('post', 'Process simulated demo payment (SUCCESS or FAILED) with atomic auto-invoice & journal', 'Demo Payments', 'financial_management.create', {
        parameters: [idParam()],
        requestBody: {
          type: 'object',
          properties: {
            simulate_failure: { type: 'boolean', default: false },
            failure_reason: { type: 'string' },
          },
        },
      }),
      '/payments/{id}/refund': ep('post', 'Refund demo payment (creates refund journal & negative TransactionAllocation offset)', 'Demo Payments', 'financial_management.approve', {
        parameters: [idParam()],
        requestBody: {
          type: 'object',
          properties: { amount: { type: 'number' }, reason: { type: 'string' } },
        },
      }),
      '/payments/{id}/receipt-pdf': ep('get', 'Download official Demo Payment Receipt PDF', 'Demo Payments', 'financial_management.view', {
        parameters: [idParam()],
        binaryContentType: 'application/pdf',
      }),
      '/transactions/summary': ep('get', 'Financial totals summary by transaction type', 'Financial Management', 'financial_management.view'),
      '/transactions': mergePath(
        ep('get', 'List financial transactions', 'Financial Management', 'financial_management.view', { parameters: paginationParams }),
        ep('post', 'Record receipt, vendor payment, expense, refund, or advance', 'Financial Management', 'financial_management.create', {
          okCode: 201,
          requestBody: { type: 'object', required: ['transaction_type', 'amount'] },
        })
      ),
      '/transactions/{id}': ep('delete', 'Reject destructive deletion of posted financial transactions (403 FINANCIAL_RECORD_IMMUTABLE)', 'Financial Management', 'financial_management.delete', {
        parameters: [idParam()],
      }),
      '/allocations': mergePath(
        ep('get', 'List transaction allocations (including refund reversals)', 'Financial Management', 'financial_management.view', { parameters: paginationParams }),
        ep('post', 'Allocate posted receipt/payment against invoice or purchase bill', 'Financial Management', 'financial_management.create', {
          okCode: 201,
          requestBody: { type: 'object', required: ['transaction_id', 'target_type', 'allocated_amount'] },
        })
      ),
      '/commissions/rules': mergePath(
        ep('get', 'List commission rules (alias)', 'Financial Management', 'financial_management.view'),
        ep('post', 'Create commission rule (alias)', 'Financial Management', 'financial_management.create', { okCode: 201, requestBody: { type: 'object' } })
      ),
      '/commissions/rules/{id}': ep('put', 'Update commission rule (alias)', 'Financial Management', 'financial_management.edit', {
        parameters: [idParam()],
        requestBody: { type: 'object' },
      }),
      '/commission-rules': mergePath(
        ep('get', 'List commission calculation rules', 'Financial Management', 'financial_management.view'),
        ep('post', 'Create commission rule', 'Financial Management', 'financial_management.create', { okCode: 201, requestBody: { type: 'object' } })
      ),
      '/commission-rules/{id}': ep('put', 'Update commission calculation rule', 'Financial Management', 'financial_management.edit', {
        parameters: [idParam()],
        requestBody: { type: 'object' },
      }),
      '/commissions': mergePath(
        ep('get', 'List commissions', 'Financial Management', 'financial_management.view'),
        ep('post', 'Calculate and post commission for booking', 'Financial Management', 'financial_management.create', {
          okCode: 201,
          requestBody: { type: 'object', required: ['booking_id'] },
        })
      ),
      '/commissions/{id}': ep('get', 'Get commission details by ID', 'Financial Management', 'financial_management.view', { parameters: [idParam()] }),
      '/commissions/{id}/status': ep('patch', 'Update commission status (reverses journal on approved->cancelled)', 'Financial Management', 'financial_management.approve', {
        parameters: [idParam()],
        requestBody: { type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['approved', 'cancelled'] }, reason: { type: 'string' } } },
      }),
      '/commission-settlements': mergePath(
        ep('get', 'List commission settlements', 'Financial Management', 'financial_management.view'),
        ep('post', 'Settle commission partially or fully', 'Financial Management', 'financial_management.approve', {
          okCode: 201,
          requestBody: { type: 'object', required: ['commission_id', 'amount'] },
        })
      ),

      // ---------- Accounting & Taxation ----------
      '/accounts': mergePath(
        ep('get', 'List Chart of Accounts (auto-seeds standard hierarchy)', 'Accounting', 'accounting_taxation.view'),
        ep('post', 'Create custom ledger account', 'Accounting', 'accounting_taxation.manage', {
          okCode: 201,
          requestBody: { type: 'object', required: ['account_code', 'account_name', 'account_type'] },
        })
      ),
      '/accounts/{id}': mergePath(
        ep('get', 'Get ledger account by ID', 'Accounting', 'accounting_taxation.view', { parameters: [idParam()] }),
        ep('put', 'Update non-system ledger account', 'Accounting', 'accounting_taxation.manage', { parameters: [idParam()], requestBody: { type: 'object' } })
      ),
      '/journal-entries': mergePath(
        ep('get', 'List journal entries', 'Accounting', 'accounting_taxation.view', { parameters: paginationParams }),
        ep('post', 'Create manual journal entry (draft or immediate balanced post)', 'Accounting', 'accounting_taxation.create', {
          okCode: 201,
          okSchema: { $ref: '#/components/schemas/JournalEntry' },
          requestBody: { type: 'object', required: ['lines'] },
        })
      ),
      '/journal-entries/{id}': mergePath(
        ep('get', 'Get journal entry and lines', 'Accounting', 'accounting_taxation.view', { parameters: [idParam()] }),
        ep('put', 'Edit draft journal entry (posted journals immutable)', 'Accounting', 'accounting_taxation.edit', { parameters: [idParam()], requestBody: { type: 'object' } }),
        ep('delete', 'Reject deletion of journal entries (403 JOURNAL_DELETION_FORBIDDEN)', 'Accounting', 'accounting_taxation.delete', { parameters: [idParam()] })
      ),
      '/journal-entries/{id}/post': ep('post', 'Post balanced draft journal entry', 'Accounting', 'accounting_taxation.approve', { parameters: [idParam()] }),
      '/journal-entries/{id}/reverse': ep('post', 'Create immutable reversal journal for posted entry', 'Accounting', 'accounting_taxation.approve', {
        parameters: [idParam()],
        okCode: 201,
        requestBody: { type: 'object', properties: { reason: { type: 'string' } } },
      }),
      '/bank-reconciliations': mergePath(
        ep('get', 'List bank reconciliations', 'Accounting', 'accounting_taxation.view', { parameters: paginationParams }),
        ep('post', 'Create bank reconciliation with statement items', 'Accounting', 'accounting_taxation.create', { okCode: 201, requestBody: { type: 'object' } })
      ),
      '/bank-reconciliations/{id}': ep('get', 'Get bank reconciliation and statement items', 'Accounting', 'accounting_taxation.view', { parameters: [idParam()] }),
      '/bank-reconciliations/{id}/items/{itemId}/match': ep('patch', 'Match statement item to tenant financial transaction', 'Accounting', 'accounting_taxation.edit', {
        parameters: [idParam(), idParam('itemId', 'ReconciliationItem ObjectId')],
        requestBody: { type: 'object', required: ['matched_transaction_id'] },
      }),
      '/bank-reconciliations/{id}/complete': ep('post', 'Finalize bank reconciliation', 'Accounting', 'accounting_taxation.approve', { parameters: [idParam()] }),

      // ---------- Dashboard & Reports ----------
      '/dashboard': ep('get', 'Get live tenant/branch-scoped KPI dashboard metrics', 'Dashboard', 'dashboard.view', { parameters: paginationParams }),
      '/reports/travel/enquiries': ep('get', 'Enquiry Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/travel/quotations': ep('get', 'Quotation Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/travel/bookings': ep('get', 'Booking Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/travel/booking-statuses': ep('get', 'Booking Status Breakdown Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/travel/service-wise': ep('get', 'Service-wise Booking Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/travel/passengers': ep('get', 'Passenger Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/travel/revenue': ep('get', 'Travel Revenue Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/sales-register': ep('get', 'Sales Register (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/purchase-register': ep('get', 'Purchase Register (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/customer-sales': ep('get', 'Customer-wise Sales Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/vendor-purchases': ep('get', 'Vendor-wise Purchases Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/invoice-outstanding': ep('get', 'Invoice Outstanding / Aging Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/bill-outstanding': ep('get', 'Bill Outstanding Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/financial/transactions': ep('get', 'Financial Transactions Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/financial/commissions': ep('get', 'Commission Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/financial/cash-bank-summary': ep('get', 'Cash & Bank Summary Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/accounting/chart-of-accounts': ep('get', 'Chart of Accounts Report (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/accounting/account-ledger/{accountId}': ep('get', 'Account Ledger Statement (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', {
        parameters: [idParam('accountId', 'Account ObjectId'), ...reportParams],
      }),
      '/reports/accounting/trial-balance': ep('get', 'Trial Balance with opening rollforward & closing verification (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/accounting/profit-loss': ep('get', 'Profit & Loss Statement (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/accounting/balance-sheet': ep('get', 'Balance Sheet with Retained Earnings carry-forward (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/accounting/cash-flow': ep('get', 'Cash Flow Summary (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/tax/gst-summary': ep('get', 'Output/Input/Net GST Summary (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
      '/reports/tax/tcs-tds-summary': ep('get', 'TCS & TDS Summary (JSON/CSV/PDF/XLSX)', 'Reports', 'reports.view', { parameters: reportParams }),
    },
  };
}
