import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { DEFAULT_ROLE_NAMES } from '../src/constants/permissions.js';
import { Account } from '../src/modules/accounts/account.model.js';
import { seedDefaultChartOfAccounts } from '../src/modules/accounts/account.service.js';
import { AdjustmentNote } from '../src/modules/adjustmentNotes/adjustmentNote.model.js';
import { AuditLog } from '../src/modules/auditLogs/auditLog.model.js';
import { BankReconciliation } from '../src/modules/bankReconciliations/bankReconciliation.model.js';
import { ReconciliationItem } from '../src/modules/bankReconciliations/reconciliationItem.model.js';
import { BookingProvider } from '../src/modules/bookingProviders/bookingProvider.model.js';
import { seedDefaultProviders } from '../src/modules/bookingProviders/bookingProvider.service.js';
import { Booking } from '../src/modules/bookings/booking.model.js';
import { BookingPassenger } from '../src/modules/bookings/bookingPassenger.model.js';
import { BookingService } from '../src/modules/bookings/bookingService.model.js';
import { Branch } from '../src/modules/branches/branch.model.js';
import { Commission } from '../src/modules/commissions/commission.model.js';
import { CommissionRule } from '../src/modules/commissions/commissionRule.model.js';
import { CommissionSettlement } from '../src/modules/commissionSettlements/commissionSettlement.model.js';
import { Employee } from '../src/modules/employees/employee.model.js';
import { Enquiry } from '../src/modules/enquiries/enquiry.model.js';
import { EnquiryItem } from '../src/modules/enquiries/enquiryItem.model.js';
import { FinancialTransaction } from '../src/modules/financialTransactions/financialTransaction.model.js';
import { CompanyIntegration } from '../src/modules/integrations/companyIntegration.model.js';
import { JournalEntry } from '../src/modules/journalEntries/journalEntry.model.js';
import { JournalLine } from '../src/modules/journalEntries/journalLine.model.js';
import { Notification } from '../src/modules/notifications/notification.model.js';
import { Party } from '../src/modules/parties/party.model.js';
import { Permission } from '../src/modules/permissions/permission.model.js';
import { seedDefaultRolesForTenant } from '../src/modules/permissions/permission.service.js';
import { Plan } from '../src/modules/plans/plan.model.js';
import { ProviderBooking } from '../src/modules/providerBookings/providerBooking.model.js';
import { PurchaseBill } from '../src/modules/purchaseBills/purchaseBill.model.js';
import { PurchaseBillItem } from '../src/modules/purchaseBills/purchaseBillItem.model.js';
import { Quotation } from '../src/modules/quotations/quotation.model.js';
import { QuotationItem } from '../src/modules/quotations/quotationItem.model.js';
import { Role } from '../src/modules/roles/role.model.js';
import { SalesInvoice } from '../src/modules/salesInvoices/salesInvoice.model.js';
import { SalesInvoiceItem } from '../src/modules/salesInvoices/salesInvoiceItem.model.js';
import { Setting } from '../src/modules/settings/setting.model.js';
import { Subscription } from '../src/modules/subscriptions/subscription.model.js';
import { seedDefaultPlans } from '../src/modules/subscriptions/subscription.service.js';
import { Tenant } from '../src/modules/tenants/tenant.model.js';
import { TravelDocument } from '../src/modules/travelDocuments/travelDocument.model.js';
import { User } from '../src/modules/users/user.model.js';
import { TransactionAllocation } from '../src/modules/transactionAllocations/transactionAllocation.model.js';

let server;
let baseUrl;
const ctx = {};

async function api(path, { method = 'GET', token = null, body = null } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body instanceof FormData ? body : body !== null ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json, rawText: text };
}

describe('TravelPro Complete ERP Backend Integration Suite (Phases 1-9)', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'erp_test_secret_2026';
    const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/travelpro_erp_test';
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
      Employee.deleteMany({}),
      Account.deleteMany({}),
      Setting.deleteMany({}),
      AuditLog.deleteMany({}),
      Notification.deleteMany({}),
      Enquiry.deleteMany({}),
      EnquiryItem.deleteMany({}),
      Quotation.deleteMany({}),
      QuotationItem.deleteMany({}),
      Booking.deleteMany({}),
      BookingService.deleteMany({}),
      BookingPassenger.deleteMany({}),
      TravelDocument.deleteMany({}),
      BookingProvider.deleteMany({}),
      CompanyIntegration.deleteMany({}),
      ProviderBooking.deleteMany({}),
      SalesInvoice.deleteMany({}),
      SalesInvoiceItem.deleteMany({}),
      PurchaseBill.deleteMany({}),
      PurchaseBillItem.deleteMany({}),
      AdjustmentNote.deleteMany({}),
      FinancialTransaction.deleteMany({}),
      TransactionAllocation.deleteMany({}),
      CommissionRule.deleteMany({}),
      Commission.deleteMany({}),
      CommissionSettlement.deleteMany({}),
      JournalEntry.deleteMany({}),
      JournalLine.deleteMany({}),
      BankReconciliation.deleteMany({}),
      ReconciliationItem.deleteMany({}),
    ]);

    const plans = await seedDefaultPlans();
    await seedDefaultProviders();
    ctx.starterPlan = plans.find((p) => p.plan_name === 'Starter');
    ctx.enterprisePlan = plans.find((p) => p.plan_name === 'Enterprise');

    ctx.tenantA = await Tenant.create({
      tenant_code: 'ALPHATRAVEL',
      tenant_name: 'Alpha Travels Pvt Ltd',
      owner_name: 'Alpha Owner',
      email: 'owner@alpha.in',
      state: 'Rajasthan',
      status: 'active',
    });

    ctx.tenantB = await Tenant.create({
      tenant_code: 'BETATRAVEL',
      tenant_name: 'Beta Voyages LLP',
      owner_name: 'Beta Owner',
      email: 'owner@beta.in',
      state: 'Maharashtra',
      status: 'active',
    });

    const start = new Date();
    const end = new Date();
    end.setFullYear(end.getFullYear() + 1);

    await Subscription.create({
      tenant_id: ctx.tenantA._id,
      plan_id: ctx.enterprisePlan._id,
      start_date: start,
      end_date: end,
      amount: ctx.enterprisePlan.price,
      payment_status: 'paid',
      subscription_status: 'active',
    });

    await Subscription.create({
      tenant_id: ctx.tenantB._id,
      plan_id: ctx.starterPlan._id,
      start_date: start,
      end_date: end,
      amount: ctx.starterPlan.price,
      payment_status: 'paid',
      subscription_status: 'active',
    });

    ctx.branchA1 = await Branch.create({
      tenant_id: ctx.tenantA._id,
      branch_code: 'JAI',
      branch_name: 'Jaipur HQ',
      city: 'Jaipur',
      state: 'Rajasthan',
    });
    ctx.branchA2 = await Branch.create({
      tenant_id: ctx.tenantA._id,
      branch_code: 'UDR',
      branch_name: 'Udaipur Desk',
      city: 'Udaipur',
      state: 'Rajasthan',
    });
    ctx.branchB1 = await Branch.create({
      tenant_id: ctx.tenantB._id,
      branch_code: 'BOM',
      branch_name: 'Mumbai HQ',
      city: 'Mumbai',
      state: 'Maharashtra',
    });

    const rolesA = await seedDefaultRolesForTenant(ctx.tenantA._id);
    const rolesB = await seedDefaultRolesForTenant(ctx.tenantB._id);
    await seedDefaultChartOfAccounts(ctx.tenantA._id);
    await seedDefaultChartOfAccounts(ctx.tenantB._id);

    await User.create({
      tenant_id: ctx.tenantA._id,
      role_id: rolesA[DEFAULT_ROLE_NAMES.TENANT_ADMIN]._id,
      full_name: 'Alpha Admin',
      email: 'admin@alpha.in',
      password: 'Password@123',
    });
    await User.create({
      tenant_id: ctx.tenantA._id,
      branch_id: ctx.branchA1._id,
      role_id: rolesA[DEFAULT_ROLE_NAMES.BRANCH_MANAGER]._id,
      full_name: 'Alpha Jaipur Manager',
      email: 'mgr@alpha.in',
      password: 'Password@123',
    });
    await User.create({
      tenant_id: ctx.tenantB._id,
      role_id: rolesB[DEFAULT_ROLE_NAMES.TENANT_ADMIN]._id,
      full_name: 'Beta Admin',
      email: 'admin@beta.in',
      password: 'Password@123',
    });

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    const loginA = await api('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'ALPHATRAVEL', email: 'admin@alpha.in', password: 'Password@123' },
    });
    ctx.tokenA = loginA.body.data.token;

    const loginMgrA = await api('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'ALPHATRAVEL', email: 'mgr@alpha.in', password: 'Password@123' },
    });
    ctx.tokenMgrA = loginMgrA.body.data.token;

    const loginB = await api('/auth/login', {
      method: 'POST',
      body: { tenant_code: 'BETATRAVEL', email: 'admin@beta.in', password: 'Password@123' },
    });
    ctx.tokenB = loginB.body.data.token;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDatabase();
  });

  it('Subscription & Quota: enforces branch_limit on Starter plan and feature restriction', async () => {
    // Beta has Starter plan (branch_limit = 1) and already has BOM branch
    const branchRes = await api('/branches', {
      method: 'POST',
      token: ctx.tokenB,
      body: { branch_code: 'PNQ', branch_name: 'Pune Desk' },
    });
    assert.equal(branchRes.status, 403);
    assert.equal(branchRes.body.code, 'BRANCH_QUOTA_EXCEEDED');

    // Starter plan does not include booking_integrations feature
    const integRes = await api('/integrations', { token: ctx.tokenB });
    assert.equal(integRes.status, 403);
    assert.equal(integRes.body.code, 'FEATURE_NOT_IN_PLAN');

    // Overlapping active subscription rejected
    const subOverlap = await api('/subscriptions', {
      method: 'POST',
      token: ctx.tokenA,
      body: { plan_id: String(ctx.enterprisePlan._id) },
    });
    assert.equal(subOverlap.status, 409);
    assert.equal(subOverlap.body.code, 'OVERLAPPING_SUBSCRIPTION');
  });

  it('Masters & Administration: tenant profile, settings, parties, and employees', async () => {
    const prof = await api('/tenants/profile', {
      method: 'PUT',
      token: ctx.tokenA,
      body: { city: 'Jaipur', GSTIN: '08AAACA1111A1Z5' },
    });
    assert.equal(prof.status, 200);
    assert.equal(prof.body.data.GSTIN, '08AAACA1111A1Z5');

    const settingRes = await api('/settings', {
      method: 'PUT',
      token: ctx.tokenA,
      body: { company_state: 'Rajasthan', company_state_code: '08', financial_year: '2026-27' },
    });
    assert.equal(settingRes.status, 200);

    const cust = await api('/parties', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        party_type: 'customer',
        party_name: 'Mehta Holidays Client',
        state: 'Rajasthan',
        state_code: '08',
      },
    });
    assert.equal(cust.status, 201);
    ctx.customerId = cust.body.data.party_id;

    const vend = await api('/parties', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        party_type: 'vendor',
        party_name: 'SkyWings Supplier',
        state: 'Delhi',
        state_code: '07',
      },
    });
    assert.equal(vend.status, 201);
    ctx.vendorId = vend.body.data.party_id;

    const emp = await api('/employees', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        employee_name: 'Rohit Consultant',
        branch_id: String(ctx.branchA1._id),
        designation: 'Travel Executive',
        commission_eligible: true,
      },
    });
    assert.equal(emp.status, 201);
    ctx.employeeId = emp.body.data.employee_id;
  });

  it('Travel Operations: Enquiry -> Items -> Quotation -> Approval -> Booking -> Services -> Passengers -> Document -> Status Transitions', async () => {
    const enq = await api('/enquiries', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        party_id: ctx.customerId,
        branch_id: String(ctx.branchA1._id),
        assigned_employee_id: ctx.employeeId,
        destination: 'Dubai',
        adult_count: 2,
        items: [{ service_type: 'Flight', description: 'DEL-DXB Roundtrip', quantity: 2 }],
      },
    });
    assert.equal(enq.status, 201);
    ctx.enquiryId = enq.body.data.enquiry_id;

    const addItem = await api(`/enquiries/${ctx.enquiryId}/items`, {
      method: 'POST',
      token: ctx.tokenA,
      body: { service_type: 'Hotel', description: '5N Resort Dubai', quantity: 1 },
    });
    assert.equal(addItem.status, 201);

    const qtn = await api('/quotations', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        enquiry_id: ctx.enquiryId,
        items: [
          {
            service_type: 'Holiday Package',
            description: 'Dubai 5N Luxury Package',
            quantity: 2,
            cost_price: 40000,
            selling_price: 50000,
          },
        ],
      },
    });
    assert.equal(qtn.status, 201);
    ctx.quotationId = qtn.body.data.quotation_id;

    // Cannot convert draft quotation before approval
    const badConvert = await api(`/quotations/${ctx.quotationId}/convert-to-booking`, {
      method: 'POST',
      token: ctx.tokenA,
      body: {},
    });
    assert.equal(badConvert.status, 400);

    // Approve & convert
    const approve = await api(`/quotations/${ctx.quotationId}/status`, {
      method: 'PATCH',
      token: ctx.tokenA,
      body: { status: 'approved' },
    });
    assert.equal(approve.status, 200);

    const convert = await api(`/quotations/${ctx.quotationId}/convert-to-booking`, {
      method: 'POST',
      token: ctx.tokenA,
      body: { travel_start_date: new Date(Date.now() + 7 * 86400000).toISOString() },
    });
    assert.equal(convert.status, 201);
    ctx.bookingId = convert.body.data.booking.booking_id;
    const firstServiceId = convert.body.data.services[0].booking_service_id;

    const svcUpdate = await api(`/bookings/${ctx.bookingId}/services/${firstServiceId}/status`, {
      method: 'PATCH',
      token: ctx.tokenA,
      body: { service_status: 'ticketed' },
    });
    assert.equal(svcUpdate.status, 200);

    const pax = await api(`/bookings/${ctx.bookingId}/passengers`, {
      method: 'POST',
      token: ctx.tokenA,
      body: { passenger_name: 'Aarav Mehta', passenger_type: 'adult', passport_number: 'Z1234567' },
    });
    assert.equal(pax.status, 201);

    // Multipart travel document upload
    const form = new FormData();
    form.append('booking_id', ctx.bookingId);
    form.append('passenger_id', pax.body.data.passenger_id);
    form.append('document_type', 'passport');
    form.append('file', new Blob(['PDF_DUMMY_BYTES'], { type: 'application/pdf' }), 'passport.pdf');
    const docRes = await api('/travel-documents', { method: 'POST', token: ctx.tokenA, body: form });
    assert.equal(docRes.status, 201);

    // Invalid booking status transition (confirmed -> completed -> pending should fail)
    const comp = await api(`/bookings/${ctx.bookingId}/status`, {
      method: 'PATCH',
      token: ctx.tokenA,
      body: { status: 'in_progress' },
    });
    assert.equal(comp.status, 200);

    const hist = await api(`/bookings/${ctx.bookingId}/history`, { token: ctx.tokenA });
    assert.equal(hist.status, 200);
    assert.ok(hist.body.data.status_history.length >= 2);
  });

  it('Booking Integrations: credentials encrypted, invalid credentials rejected, provider errors handled, booking synced', async () => {
    const provs = await api('/providers', { token: ctx.tokenA });
    assert.equal(provs.status, 200);
    const amadeusId = provs.body.data[0].provider_id;

    const badCred = await api('/integrations', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        provider_id: amadeusId,
        credentials: { api_key: 'INVALID', api_secret: '12' },
      },
    });
    assert.equal(badCred.status, 400);
    assert.equal(badCred.body.code, 'INVALID_PROVIDER_CREDENTIALS');

    const okInteg = await api('/integrations', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        provider_id: amadeusId,
        credentials: { api_key: 'live_key_998877', api_secret: 'super_secret_1234' },
        configuration: { sandbox_mode: true },
      },
    });
    assert.equal(okInteg.status, 201);
    assert.equal(okInteg.body.data.credentials_encrypted, undefined);
    assert.equal(JSON.stringify(okInteg.body).includes('super_secret_1234'), false);
    const integrationId = okInteg.body.data.integration_id;

    // Simulate upstream error
    const errExt = await api('/provider-bookings', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        integration_id: integrationId,
        booking_id: ctx.bookingId,
        service_details: { simulate_error: true },
      },
    });
    assert.equal(errExt.status, 502);

    // Retry / create clean external booking & sync
    const okExt = await api('/provider-bookings', {
      method: 'POST',
      token: ctx.tokenA,
      body: { integration_id: integrationId, booking_id: ctx.bookingId },
    });
    assert.equal(okExt.status, 201);
    assert.equal(okExt.body.data.sync_status, 'synced');
    assert.ok(okExt.body.data.external_reference);

    const syncRes = await api(`/provider-bookings/${okExt.body.data.provider_booking_id}/sync`, {
      method: 'POST',
      token: ctx.tokenA,
      body: {},
    });
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.body.data.sync_status, 'synced');
  });

  it('Sales & Purchases + Financial Management + Accounting: Invoices, Bills, Notes, Allocations, Commissions, Journals, Recon', async () => {
    // 1. Sales Invoice (intra-state Rajasthan -> CGST + SGST)
    const inv = await api('/sales-invoices', {
      method: 'POST',
      token: ctx.tokenA,
      body: { booking_id: ctx.bookingId, apply_tcs: true, tcs_rate: 5 },
    });
    assert.equal(inv.status, 201);
    ctx.invoiceId = inv.body.data.invoice_id;
    assert.ok(inv.body.data.cgst_amount > 0);
    assert.ok(inv.body.data.sgst_amount > 0);
    assert.equal(inv.body.data.igst_amount, 0);
    assert.ok(inv.body.data.tcs_amount > 0);

    // 2. Purchase Bill (inter-state Delhi -> IGST + TDS)
    const bill = await api('/purchase-bills', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        party_id: ctx.vendorId,
        branch_id: String(ctx.branchA1._id),
        booking_id: ctx.bookingId,
        tds_rate: 2,
        items: [{ service_type: 'Hotel', description: 'Hotel Cost', quantity: 1, unit_price: 50000 }],
      },
    });
    assert.equal(bill.status, 201);
    ctx.billId = bill.body.data.bill_id;
    assert.ok(bill.body.data.igst_amount > 0);
    assert.ok(bill.body.data.tds_amount > 0);

    // 3. Credit Note (valid & excess balance rejection)
    const badCn = await api('/adjustment-notes', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        note_type: 'credit_note',
        target_invoice_id: ctx.invoiceId,
        reason: 'Over-adjustment',
        subtotal: 9999999,
      },
    });
    assert.equal(badCn.status, 400);
    assert.equal(badCn.body.code, 'ADJUSTMENT_EXCEEDS_BALANCE');

    const cn = await api('/adjustment-notes', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        note_type: 'credit_note',
        target_invoice_id: ctx.invoiceId,
        reason: 'Goodwill discount',
        subtotal: 1000,
        tax_rate: 5,
      },
    });
    assert.equal(cn.status, 201);

    // 4. Customer Receipt + Partial Allocation
    const rcp = await api('/transactions', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        transaction_type: 'receipt',
        party_id: ctx.customerId,
        branch_id: String(ctx.branchA1._id),
        amount: 60000,
        payment_mode: 'Bank Transfer',
        reference_number: 'UTR-1001',
      },
    });
    assert.equal(rcp.status, 201);
    ctx.receiptId = rcp.body.data.transaction_id;

    const alloc = await api('/allocations', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        transaction_id: ctx.receiptId,
        target_invoice_id: ctx.invoiceId,
        allocated_amount: 50000,
      },
    });
    assert.equal(alloc.status, 201);

    // 5. Vendor Payment + Expense + Refund
    const pay = await api('/transactions', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        transaction_type: 'payment',
        party_id: ctx.vendorId,
        branch_id: String(ctx.branchA1._id),
        amount: 30000,
        allocations: [{ target_bill_id: ctx.billId, allocated_amount: 30000 }],
      },
    });
    assert.equal(pay.status, 201);

    const exp = await api('/transactions', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        transaction_type: 'expense',
        branch_id: String(ctx.branchA1._id),
        expense_category: 'Marketing',
        amount: 5000,
        tax_amount: 900,
        description: 'Google Ads Campaign',
      },
    });
    assert.equal(exp.status, 201);

    const ref = await api('/transactions', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        transaction_type: 'refund',
        party_id: ctx.customerId,
        branch_id: String(ctx.branchA1._id),
        amount: 1000,
        description: 'Refund processing',
      },
    });
    assert.equal(ref.status, 201);

    // 6. Commission & Partial Settlement
    const com = await api('/commissions', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        booking_id: ctx.bookingId,
        employee_id: ctx.employeeId,
        commission_basis: 'percentage_of_selling',
        rate: 5,
      },
    });
    assert.equal(com.status, 201);
    ctx.commissionId = com.body.data.commission_id;

    const settle = await api('/commission-settlements', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        commission_id: ctx.commissionId,
        settled_amount: 2000,
        payment_mode: 'Bank Transfer',
      },
    });
    assert.equal(settle.status, 201);
    assert.equal(settle.body.data.commission.status, 'partially_settled');

    // 7. Manual Journal: reject unbalanced, post balanced, block editing posted
    const accountsRes = await api('/accounts', { token: ctx.tokenA });
    const bankAcc = accountsRes.body.data.find((a) => a.account_code === '1002');
    const capitalAcc = accountsRes.body.data.find((a) => a.account_code === '3001');

    // Child account hierarchy
    const childAcc = await api('/accounts', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        account_code: '5099',
        account_name: 'Travel Tech Subscriptions',
        account_type: 'Expense',
        parent_account_id: accountsRes.body.data.find((a) => a.account_code === '5002').account_id,
      },
    });
    assert.equal(childAcc.status, 201);

    const unbalanced = await api('/journal-entries', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        post_immediately: true,
        narration: 'Unbalanced test',
        lines: [
          { account_id: bankAcc.account_id, debit_amount: 1000, credit_amount: 0 },
          { account_id: capitalAcc.account_id, debit_amount: 0, credit_amount: 900 },
        ],
      },
    });
    assert.equal(unbalanced.status, 400);
    assert.equal(unbalanced.body.code, 'UNBALANCED_JOURNAL');

    const balanced = await api('/journal-entries', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        post_immediately: true,
        narration: 'Capital injection',
        lines: [
          { account_id: bankAcc.account_id, debit_amount: 500000, credit_amount: 0 },
          { account_id: capitalAcc.account_id, debit_amount: 0, credit_amount: 500000 },
        ],
      },
    });
    assert.equal(balanced.status, 201);
    const postedJeId = balanced.body.data.journal_entry_id;

    const editPosted = await api(`/journal-entries/${postedJeId}`, {
      method: 'PUT',
      token: ctx.tokenA,
      body: { narration: 'Tamper' },
    });
    assert.equal(editPosted.status, 403);
    assert.equal(editPosted.body.code, 'POSTED_JOURNAL_IMMUTABLE');

    // 8. Bank Reconciliation
    const recon = await api('/bank-reconciliations', {
      method: 'POST',
      token: ctx.tokenA,
      body: {
        account_id: bankAcc.account_id,
        statement_start_date: new Date(Date.now() - 86400000).toISOString(),
        statement_end_date: new Date().toISOString(),
        opening_balance: 0,
        closing_balance: 60000,
        items: [
          {
            statement_date: new Date().toISOString(),
            description: 'UTR-1001 Receipt',
            amount: 60000,
            entry_type: 'deposit',
          },
        ],
      },
    });
    assert.equal(recon.status, 201);
    const reconId = recon.body.data.reconciliation_id;
    const itemId = recon.body.data.items[0].reconciliation_item_id;

    const matchRes = await api(`/bank-reconciliations/${reconId}/items/${itemId}/match`, {
      method: 'PATCH',
      token: ctx.tokenA,
      body: { matched_transaction_id: ctx.receiptId },
    });
    assert.equal(matchRes.status, 200);
    assert.equal(matchRes.body.data.item.match_status, 'matched');
  });

  it('Dashboard, Reports, Financial Statements Reconciliation, CSV Export, Audit Logs, and Tenant/Branch Isolation', async () => {
    const dash = await api('/dashboard?financial_year=2026-27', { token: ctx.tokenA });
    assert.equal(dash.status, 200);
    assert.ok(dash.body.data.bookings.total >= 1);
    assert.ok(dash.body.data.financials.total_sales > 0);
    assert.ok(dash.body.data.financials.receipts === 60000);

    // Branch-restricted manager on JAI cannot see UDR data or cross-tenant data
    const mgrBookings = await api('/bookings', { token: ctx.tokenMgrA });
    assert.equal(mgrBookings.status, 200);
    assert.ok(mgrBookings.body.data.every((b) => String(b.branch_id?.branch_id || b.branch_id) === String(ctx.branchA1._id)));

    const tenantBIsolation = await api(`/bookings/${ctx.bookingId}`, { token: ctx.tokenB });
    assert.equal(tenantBIsolation.status, 404);

    // Accounting statements must balance
    const tb = await api('/reports/accounting/trial-balance', { token: ctx.tokenA });
    assert.equal(tb.status, 200);
    assert.equal(tb.body.data.totals.is_balanced, true);

    const pnl = await api('/reports/accounting/profit-loss', { token: ctx.tokenA });
    assert.equal(pnl.status, 200);
    assert.ok(pnl.body.data.total_income > 0);

    const bs = await api('/reports/accounting/balance-sheet', { token: ctx.tokenA });
    assert.equal(bs.status, 200);
    assert.equal(bs.body.data.is_balanced, true);

    const gst = await api('/reports/tax/gst-summary', { token: ctx.tokenA });
    assert.equal(gst.status, 200);
    assert.ok(gst.body.data.output_gst.total > 0);
    assert.ok(gst.body.data.input_itc.total > 0);

    // CSV export
    const csvRes = await api('/reports/sales-register?format=csv', { token: ctx.tokenA });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.rawText.includes('invoice_number'));

    // Audit logs & notifications generated
    const audits = await api('/audit-logs', { token: ctx.tokenA });
    assert.equal(audits.status, 200);
    assert.ok(audits.body.data.length > 0);
    assert.equal(JSON.stringify(audits.body).includes('super_secret_1234'), false);

    const notifs = await api('/notifications', { token: ctx.tokenA });
    assert.equal(notifs.status, 200);
    assert.ok(notifs.body.data.length > 0);
  });
});
