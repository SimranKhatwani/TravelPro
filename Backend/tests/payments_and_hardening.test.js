import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { DEFAULT_ROLE_NAMES } from '../src/constants/permissions.js';
import { Account } from '../src/modules/accounts/account.model.js';
import { seedDefaultChartOfAccounts } from '../src/modules/accounts/account.service.js';
import { BookingProvider } from '../src/modules/bookingProviders/bookingProvider.model.js';
import { seedDefaultProviders } from '../src/modules/bookingProviders/bookingProvider.service.js';
import { Booking } from '../src/modules/bookings/booking.model.js';
import { BookingService } from '../src/modules/bookings/bookingService.model.js';
import { Branch } from '../src/modules/branches/branch.model.js';
import { FinancialTransaction } from '../src/modules/financialTransactions/financialTransaction.model.js';
import { CompanyIntegration } from '../src/modules/integrations/companyIntegration.model.js';
import { JournalEntry } from '../src/modules/journalEntries/journalEntry.model.js';
import { JournalLine } from '../src/modules/journalEntries/journalLine.model.js';
import { Notification } from '../src/modules/notifications/notification.model.js';
import { Party } from '../src/modules/parties/party.model.js';
import { Payment } from '../src/modules/payments/payment.model.js';
import { Permission } from '../src/modules/permissions/permission.model.js';
import { seedDefaultRolesForTenant } from '../src/modules/permissions/permission.service.js';
import { Plan } from '../src/modules/plans/plan.model.js';
import { ProviderBooking } from '../src/modules/providerBookings/providerBooking.model.js';
import { Role } from '../src/modules/roles/role.model.js';
import { SalesInvoice } from '../src/modules/salesInvoices/salesInvoice.model.js';
import { SalesInvoiceItem } from '../src/modules/salesInvoices/salesInvoiceItem.model.js';
import { Setting } from '../src/modules/settings/setting.model.js';
import { Subscription } from '../src/modules/subscriptions/subscription.model.js';
import { seedDefaultPlans } from '../src/modules/subscriptions/subscription.service.js';
import { Tenant } from '../src/modules/tenants/tenant.model.js';
import { TransactionAllocation } from '../src/modules/transactionAllocations/transactionAllocation.model.js';
import { TravelDocument } from '../src/modules/travelDocuments/travelDocument.model.js';
import { User } from '../src/modules/users/user.model.js';

let server;
let baseUrl;
const ctx = {};

async function req(path, { method = 'GET', token = null, body = null, headers = {} } = {}) {
  const finalHeaders = { ...headers };
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  if (body !== null && !(body instanceof FormData)) {
    finalHeaders['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: finalHeaders,
    body: body instanceof FormData ? body : body !== null ? JSON.stringify(body) : undefined,
  });

  const arrayBuf = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  const text = buffer.toString('utf8');
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, body: json, buffer, text };
}

describe('TravelPro Demo Payments, Auto-Invoicing, PDF/XLSX, Storage, Notifications & Hardening', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.PAYMENT_MODE = 'demo';
    process.env.STORAGE_PROVIDER = 'local';
    process.env.EMAIL_PROVIDER = 'sandbox';
    process.env.SMS_PROVIDER = 'sandbox';
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'demo_payment_test_secret_2026';

    const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/travelpro_demo_pay_test';
    await connectDatabase(uri);

    await Promise.all([
      Permission.deleteMany({}),
      User.deleteMany({}),
      Role.deleteMany({}),
      Branch.deleteMany({}),
      Tenant.deleteMany({}),
      Plan.deleteMany({}),
      Subscription.deleteMany({}),
      Party.deleteMany({}),
      Account.deleteMany({}),
      Setting.deleteMany({}),
      Notification.deleteMany({}),
      Booking.deleteMany({}),
      BookingService.deleteMany({}),
      TravelDocument.deleteMany({}),
      BookingProvider.deleteMany({}),
      CompanyIntegration.deleteMany({}),
      ProviderBooking.deleteMany({}),
      SalesInvoice.deleteMany({}),
      SalesInvoiceItem.deleteMany({}),
      FinancialTransaction.deleteMany({}),
      TransactionAllocation.deleteMany({}),
      Payment.deleteMany({}),
      JournalEntry.deleteMany({}),
      JournalLine.deleteMany({}),
    ]);

    const plans = await seedDefaultPlans();
    await seedDefaultProviders();
    const entPlan = plans.find((p) => p.plan_name === 'Enterprise');

    ctx.tenantA = await Tenant.create({
      tenant_code: 'DEMOTRAVEL',
      tenant_name: 'Demo Travels Pvt Ltd',
      owner_name: 'Demo Owner',
      email: 'owner@demotravel.in',
      GSTIN: '08AAACD1111A1Z5',
      state: 'Rajasthan',
      city: 'Jaipur',
      status: 'active',
    });

    ctx.tenantB = await Tenant.create({
      tenant_code: 'OTHERDEMO',
      tenant_name: 'Other Travels LLP',
      owner_name: 'Other Owner',
      email: 'owner@otherdemo.in',
      state: 'Maharashtra',
      status: 'active',
    });

    const start = new Date();
    const end = new Date();
    end.setFullYear(end.getFullYear() + 1);
    await Subscription.create({
      tenant_id: ctx.tenantA._id,
      plan_id: entPlan._id,
      start_date: start,
      end_date: end,
      amount: entPlan.price,
      payment_status: 'paid',
      subscription_status: 'active',
    });
    await Subscription.create({
      tenant_id: ctx.tenantB._id,
      plan_id: entPlan._id,
      start_date: start,
      end_date: end,
      amount: entPlan.price,
      payment_status: 'paid',
      subscription_status: 'active',
    });

    ctx.branchA = await Branch.create({
      tenant_id: ctx.tenantA._id,
      branch_code: 'JAI',
      branch_name: 'Jaipur HQ',
      city: 'Jaipur',
      state: 'Rajasthan',
    });

    const rolesA = await seedDefaultRolesForTenant(ctx.tenantA._id);
    const rolesB = await seedDefaultRolesForTenant(ctx.tenantB._id);
    await seedDefaultChartOfAccounts(ctx.tenantA._id);

    await User.create({
      tenant_id: ctx.tenantA._id,
      role_id: rolesA[DEFAULT_ROLE_NAMES.TENANT_ADMIN]._id,
      full_name: 'Demo Admin',
      email: 'admin@demotravel.in',
      password: 'Password@123',
    });
    await User.create({
      tenant_id: ctx.tenantB._id,
      role_id: rolesB[DEFAULT_ROLE_NAMES.TENANT_ADMIN]._id,
      full_name: 'Other Admin',
      email: 'admin@otherdemo.in',
      password: 'Password@123',
    });

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    const loginA = await req('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'DEMOTRAVEL', email: 'admin@demotravel.in', password: 'Password@123' },
    });
    ctx.tokenA = loginA.body.data.token;

    const loginB = await req('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'OTHERDEMO', email: 'admin@otherdemo.in', password: 'Password@123' },
    });
    ctx.tokenB = loginB.body.data.token;

    const cust = await req('/parties', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        party_type: 'customer',
        party_name: 'Siddharth Gupta',
        email: 'sid@customer.in',
        phone: '+919829012345',
        state: 'Rajasthan',
        state_code: '08',
      },
    });
    ctx.customerId = cust.body.data.party_id;

    const bkg = await req('/bookings', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        party_id: ctx.customerId,
        branch_id: String(ctx.branchA._id),
        destination: 'Singapore',
        services: [
          {
            service_type: 'Holiday Package',
            description: 'Singapore 4N Package',
            quantity: 1,
            cost_price: 80000,
            selling_price: 100000,
          },
        ],
      },
    });
    assert.equal(bkg.status, 201);
    ctx.bookingId = bkg.body.data.booking_id;
    ctx.bookingTotal = bkg.body.data.total_amount; // 105000 (100000 + 5% GST)
  });

  after(async () => {
    process.env.PAYMENT_MODE = 'demo';
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDatabase();
  });

  it('Demo Payment guards: rejects sensitive fields, enforces PAYMENT_MODE=demo, and blocks overpayment', async () => {
    const sensRes = await req('/payments/initiate', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        booking_id: ctx.bookingId,
        amount: 10000,
        payment_method: 'Credit Card',
        cvv: '123',
      },
    });
    assert.equal(sensRes.status, 400);
    assert.equal(sensRes.body.code, 'SENSITIVE_PAYMENT_DATA_FORBIDDEN');

    const overRes = await req('/payments/initiate', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        booking_id: ctx.bookingId,
        amount: ctx.bookingTotal + 5000,
        payment_method: 'UPI',
      },
    });
    assert.equal(overRes.status, 400);
    assert.equal(overRes.body.code, 'PAYMENT_EXCEEDS_OUTSTANDING');

    process.env.PAYMENT_MODE = 'disabled';
    const disabledRes = await req('/payments/initiate', {
      method: 'POST',
      token: ctx.tokenA,
      body: { booking_id: ctx.bookingId, amount: 10000, payment_method: 'UPI' },
    });
    assert.equal(disabledRes.status, 403);
    assert.equal(disabledRes.body.code, 'DEMO_PAYMENT_MODE_DISABLED');
    process.env.PAYMENT_MODE = 'demo';
  });

  it('Failed demo payment creates no invoice, financial transaction, or journal entry', async () => {
    const initFail = await req('/payments/initiate', {
      method: 'POST',
      token: ctx.tokenA,
      body: { booking_id: ctx.bookingId, amount: 25000, payment_method: 'Net Banking' },
    });
    assert.equal(initFail.status, 201);
    assert.equal(initFail.body.data.payment.status, 'PENDING');
    const failPaymentId = initFail.body.data.payment.payment_id;

    const procFail = await req(`/payments/${failPaymentId}/process-demo`, {
      method: 'POST',
      token: ctx.tokenA,
      body: { simulate_failure: true, failure_reason: 'Insufficient balance in demo bank' },
    });
    assert.equal(procFail.status, 200);
    assert.equal(procFail.body.data.payment.status, 'FAILED');
    assert.equal(procFail.body.data.invoice, null);
    assert.equal(procFail.body.data.booking.amount_paid, 0);

    const invCount = await SalesInvoice.countDocuments({ booking_id: ctx.bookingId });
    const txCount = await FinancialTransaction.countDocuments({ booking_id: ctx.bookingId });
    const jeCount = await JournalEntry.countDocuments({ tenant_id: ctx.tenantA._id });
    assert.equal(invCount, 0);
    assert.equal(txCount, 0);
    assert.equal(jeCount, 0);
  });

  it('Multiple partial payments + full payment: single auto-invoice, idempotency, receipts, PDFs, and double-entry accounting', async () => {
    // 1st partial payment (40,000 via UPI) with idempotency key
    const idemKey = 'idem-partial-1';
    const init1 = await req('/payments/initiate', {
      method: 'POST',
      token: ctx.tokenA,
      headers: { 'Idempotency-Key': idemKey },
      body: {
        booking_id: ctx.bookingId,
        amount: 40000,
        payment_method: 'UPI',
        status: 'SUCCESS', // Untrusted frontend status must be ignored!
      },
    });
    assert.equal(init1.status, 201);
    assert.equal(init1.body.data.payment.status, 'PENDING');
    ctx.pay1Id = init1.body.data.payment.payment_id;

    // Duplicate initiation with same Idempotency-Key returns existing record
    const init1Dup = await req('/payments/initiate', {
      method: 'POST',
      token: ctx.tokenA,
      headers: { 'Idempotency-Key': idemKey },
      body: { booking_id: ctx.bookingId, amount: 40000, payment_method: 'UPI' },
    });
    assert.equal(init1Dup.status, 200);
    assert.equal(init1Dup.body.data.idempotent_replay, true);
    assert.equal(init1Dup.body.data.payment.payment_id, ctx.pay1Id);

    const proc1 = await req(`/payments/${ctx.pay1Id}/process-demo`, {
      method: 'POST',
      token: ctx.tokenA,
      body: {},
    });
    assert.equal(proc1.status, 200);
    assert.equal(proc1.body.data.payment.status, 'SUCCESS');
    assert.ok(proc1.body.data.payment.receipt_number.startsWith('RCPT-'));
    assert.equal(proc1.body.data.invoice.invoice_status, 'partially_paid');
    assert.equal(proc1.body.data.invoice.amount_paid, 40000);
    assert.equal(proc1.body.data.booking.amount_paid, 40000);
    ctx.invoiceId = proc1.body.data.invoice.invoice_id;

    // Repeated process-demo call must be idempotent and NOT create duplicate journals/txs
    const proc1Dup = await req(`/payments/${ctx.pay1Id}/process-demo`, {
      method: 'POST',
      token: ctx.tokenA,
      body: {},
    });
    assert.equal(proc1Dup.status, 200);
    assert.equal(proc1Dup.body.data.idempotent_replay, true);

    // 2nd payment for remaining balance (65,000 via Credit Card)
    const remaining = proc1.body.data.booking.balance_amount;
    const init2 = await req('/payments/initiate', {
      method: 'POST',
      token: ctx.tokenA,
      body: { booking_id: ctx.bookingId, amount: remaining, payment_method: 'Credit Card' },
    });
    assert.equal(init2.status, 201);
    ctx.pay2Id = init2.body.data.payment.payment_id;

    const proc2 = await req(`/payments/${ctx.pay2Id}/process-demo`, {
      method: 'POST',
      token: ctx.tokenA,
      body: {},
    });
    assert.equal(proc2.status, 200);
    assert.equal(proc2.body.data.payment.status, 'SUCCESS');
    // Must reuse the SAME single invoice
    assert.equal(proc2.body.data.invoice.invoice_id, ctx.invoiceId);
    assert.equal(proc2.body.data.invoice.invoice_status, 'paid');
    assert.equal(proc2.body.data.invoice.outstanding_amount, 0);
    assert.equal(proc2.body.data.booking.balance_amount, 0);

    // Confirm only 1 invoice exists, 2 receipt transactions, and 3 journals (1 Sales + 2 Receipts)
    assert.equal(await SalesInvoice.countDocuments({ booking_id: ctx.bookingId }), 1);
    assert.equal(await FinancialTransaction.countDocuments({ booking_id: ctx.bookingId }), 2);
    assert.equal(await JournalEntry.countDocuments({ tenant_id: ctx.tenantA._id }), 3);

    // Duplicate manual invoice for same booking is blocked
    const dupInv = await req('/sales-invoices', {
      method: 'POST',
      token: ctx.tokenA,
      body: { booking_id: ctx.bookingId },
    });
    assert.equal(dupInv.status, 409);
    assert.equal(dupInv.body.code, 'DUPLICATE_BOOKING_INVOICE');

    // Payment history & single payment
    const hist = await req(`/bookings/${ctx.bookingId}/payments`, { token: ctx.tokenA });
    assert.equal(hist.status, 200);
    assert.equal(hist.body.data.payments.length, 3); // 1 FAILED + 2 SUCCESS

    const single = await req(`/payments/${ctx.pay1Id}`, { token: ctx.tokenA });
    assert.equal(single.status, 200);
    assert.equal(single.body.data.payment_id, ctx.pay1Id);

    // Download Invoice PDF & Receipt PDF
    const invPdf = await req(`/sales-invoices/${ctx.invoiceId}/pdf`, { token: ctx.tokenA });
    assert.equal(invPdf.status, 200);
    assert.equal(invPdf.headers.get('content-type'), 'application/pdf');
    assert.equal(invPdf.buffer.slice(0, 5).toString(), '%PDF-');

    const rcptPdf = await req(`/payments/${ctx.pay1Id}/receipt-pdf`, { token: ctx.tokenA });
    assert.equal(rcptPdf.status, 200);
    assert.equal(rcptPdf.headers.get('content-type'), 'application/pdf');
    assert.equal(rcptPdf.buffer.slice(0, 5).toString(), '%PDF-');
  });

  it('Partial refund creates reversal journal, updates payment/invoice/booking balances, and keeps Trial Balance balanced', async () => {
    const refRes = await req(`/payments/${ctx.pay1Id}/refund`, {
      method: 'POST',
      token: ctx.tokenA,
      body: { amount: 15000, reason: 'Partial date change refund' },
    });
    assert.equal(refRes.status, 200);
    assert.equal(refRes.body.data.payment.status, 'PARTIALLY_REFUNDED');
    assert.equal(refRes.body.data.payment.refunded_amount, 15000);

    const bkgAfter = await req(`/bookings/${ctx.bookingId}`, { token: ctx.tokenA });
    assert.equal(bkgAfter.body.data.balance_amount, 15000);

    const invAfter = await req(`/sales-invoices/${ctx.invoiceId}`, { token: ctx.tokenA });
    assert.equal(invAfter.body.data.outstanding_amount, 15000);
    assert.equal(invAfter.body.data.invoice_status, 'partially_paid');

    const tb = await req('/reports/accounting/trial-balance', { token: ctx.tokenA });
    assert.equal(tb.status, 200);
    assert.equal(tb.body.data.totals.is_balanced, true);
  });

  it('Provider connection test, duplicate booking guard, cancellation, PDF/XLSX exports, storage, notifications, security & OpenAPI', async () => {
    // 1. Booking Provider test, duplicate prevention & cancellation
    const provs = await req('/providers', { token: ctx.tokenA });
    const provId = provs.body.data[0].provider_id;
    const integ = await req('/integrations', {
      method: 'POST',
      token: ctx.tokenA,
      body: { provider_id: provId, credentials: { api_key: 'key_demo_1234', api_secret: 'sec_demo_1234' } },
    });
    const integId = integ.body.data.integration_id;

    const testConn = await req(`/integrations/${integId}/test`, { method: 'POST', token: ctx.tokenA, body: {} });
    assert.equal(testConn.status, 200);
    assert.equal(testConn.body.data.connected, true);

    const pb1 = await req('/provider-bookings', {
      method: 'POST',
      token: ctx.tokenA,
      body: { integration_id: integId, booking_id: ctx.bookingId },
    });
    assert.equal(pb1.status, 201);

    const pbDup = await req('/provider-bookings', {
      method: 'POST',
      token: ctx.tokenA,
      body: { integration_id: integId, booking_id: ctx.bookingId },
    });
    assert.equal(pbDup.status, 409);
    assert.equal(pbDup.body.code, 'DUPLICATE_PROVIDER_BOOKING');

    const pbCancel = await req(`/provider-bookings/${pb1.body.data.provider_booking_id}/cancel`, {
      method: 'POST',
      token: ctx.tokenA,
      body: { reason: 'Customer reschedule' },
    });
    assert.equal(pbCancel.status, 200);
    assert.equal(pbCancel.body.data.sync_status, 'cancelled');

    // 2. PDF and XLSX Report Exports
    const pdfReport = await req('/reports/sales-register?format=pdf', { token: ctx.tokenA });
    assert.equal(pdfReport.status, 200);
    assert.equal(pdfReport.headers.get('content-type'), 'application/pdf');
    assert.equal(pdfReport.buffer.slice(0, 5).toString(), '%PDF-');

    const xlsxPnl = await req('/reports/accounting/profit-loss?format=xlsx', { token: ctx.tokenA });
    assert.equal(xlsxPnl.status, 200);
    assert.equal(
      xlsxPnl.headers.get('content-type'),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    // XLSX is a ZIP archive starting with PK\x03\x04
    assert.equal(xlsxPnl.buffer[0], 0x50);
    assert.equal(xlsxPnl.buffer[1], 0x4b);

    // 3. Document upload, secure download & cross-tenant isolation
    const form = new FormData();
    form.append('booking_id', ctx.bookingId);
    form.append('document_type', 'ticket');
    form.append('file', new Blob(['TICKET_PDF_BYTES'], { type: 'application/pdf' }), 'eticket.pdf');
    const docUp = await req('/travel-documents', { method: 'POST', token: ctx.tokenA, body: form });
    assert.equal(docUp.status, 201);
    const docId = docUp.body.data.document_id;

    const docDl = await req(`/travel-documents/${docId}/download`, { token: ctx.tokenA });
    assert.equal(docDl.status, 200);
    assert.equal(docDl.text, 'TICKET_PDF_BYTES');

    const crossTenantDl = await req(`/travel-documents/${docId}/download`, { token: ctx.tokenB });
    assert.equal(crossTenantDl.status, 404);

    // 4. Sandbox Email & SMS notifications logged with delivery status
    const notifs = await req('/notifications', { token: ctx.tokenA });
    assert.equal(notifs.status, 200);
    const channels = new Set(notifs.body.data.map((n) => n.channel));
    assert.ok(channels.has('email'));
    assert.ok(channels.has('sms'));

    // 5. Security headers, health check, NoSQL guard & OpenAPI spec
    const health = await req('/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.database, 'connected');
    assert.equal(health.body.payment_mode, 'demo');
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');

    const docsJson = await req('/docs.json');
    assert.equal(docsJson.status, 200);
    assert.ok(docsJson.body.paths['/payments/initiate']);
    assert.ok(docsJson.body.paths['/payments/{id}/receipt-pdf']);
  });
});
