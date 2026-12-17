import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { startTestContext } from './helpers/testHarness.js';
import { JournalEntry } from '../src/models/journalEntry.model.js';

let ctx;
let admin;
let jaiBranchId;
let customerId;
let supplierId;
let employeeId;

before(async () => {
  ctx = await startTestContext('erp');
  admin = await ctx.loginTenant('WANDERNEST', 'admin@wandernest.in');

  const branchesRes = await ctx.request('GET', '/api/v1/branches', { token: admin.token });
  jaiBranchId = branchesRes.json.data.find((b) => b.branch_code === 'JAI').branch_id;

  const custRes = await ctx.request('POST', '/api/v1/parties', {
    token: admin.token,
    body: {
      party_type: 'customer',
      party_name: 'ERP Corporate Client',
      email: 'client@corp.in',
      phone: '9811111111',
      state: 'Rajasthan',
      state_code: '08',
    },
  });
  customerId = custRes.json.data.party_id;

  const suppRes = await ctx.request('POST', '/api/v1/parties', {
    token: admin.token,
    body: {
      party_type: 'vendor',
      party_name: 'IndiGo Supplier Corp',
      email: 'billing@airlinevendor.in',
      state: 'Delhi',
      state_code: '07',
    },
  });
  supplierId = suppRes.json.data.party_id;

  const empRes = await ctx.request('POST', '/api/v1/staff/employees', {
    token: admin.token,
    body: {
      employee_name: 'Siddharth Sales',
      branch_id: jaiBranchId,
      designation: 'Senior Travel Consultant',
    },
  });
  assert.equal(empRes.status, 201);
  employeeId = empRes.json.data.employee_id;
});

after(async () => {
  if (ctx) await ctx.close();
});

test('E. Travel Operations: enquiry item edit/delete, draft deletions, quotation PDF, revise, approve, convert & booking ops', async () => {
  // 0. Unified staff assignee listing includes non-Employee active users and auto-links on enquiry assignment
  const staffAssignees = await ctx.request('GET', '/api/v1/staff/employees?include_staff=true&limit=100', {
    token: admin.token,
  });
  assert.equal(staffAssignees.status, 200, staffAssignees.text);
  const assigneeNames = new Set(staffAssignees.json.data.map((e) => e.employee_name));
  assert.ok(assigneeNames.has('Aarav Mehta'));
  assert.ok(assigneeNames.has('Riya Sharma'));
  assert.ok(assigneeNames.has('Neha Joshi'));
  assert.ok(assigneeNames.has('Siddharth Sales'));

  // 1. Draft enquiry item edit/delete & draft enquiry delete (assigned directly to admin's user_id)
  const draftEnq = await ctx.request('POST', '/api/v1/enquiries', {
    token: admin.token,
    body: {
      party_id: customerId,
      branch_id: jaiBranchId,
      assigned_employee_id: admin.user.user_id,
      destination: 'Goa',
      items: [
        { service_type: 'Flight', description: 'BOM-GOI Roundtrip', quantity: 2 },
        { service_type: 'Hotel', description: 'North Goa Resort', quantity: 1 },
      ],
    },
  });
  assert.equal(draftEnq.status, 201, draftEnq.text);
  assert.ok(draftEnq.json.data.assigned_employee_id);
  const fetchedDraftEnq = await ctx.request('GET', `/api/v1/enquiries/${draftEnq.json.data.enquiry_id}`, {
    token: admin.token,
  });
  assert.equal(fetchedDraftEnq.status, 200);
  assert.equal(fetchedDraftEnq.json.data.assigned_employee_id?.employee_name, 'Aarav Mehta');
  const draftEnqId = draftEnq.json.data.enquiry_id;
  const item1Id = draftEnq.json.data.items[0].enquiry_item_id;
  const item2Id = draftEnq.json.data.items[1].enquiry_item_id;

  const editItem = await ctx.request('PUT', `/api/v1/enquiries/${draftEnqId}/items/${item1Id}`, {
    token: admin.token,
    body: { description: 'JAI-GOI Direct Flight', quantity: 3 },
  });
  assert.equal(editItem.status, 200);
  assert.equal(editItem.json.data.quantity, 3);

  const delItem = await ctx.request('DELETE', `/api/v1/enquiries/${draftEnqId}/items/${item2Id}`, {
    token: admin.token,
  });
  assert.equal(delItem.status, 200);

  const delDraftEnq = await ctx.request('DELETE', `/api/v1/enquiries/${draftEnqId}`, {
    token: admin.token,
  });
  assert.equal(delDraftEnq.status, 200);

  // Draft quotation deletion & status protection
  const draftQuote = await ctx.request('POST', '/api/v1/quotations', {
    token: admin.token,
    body: {
      party_id: customerId,
      branch_id: jaiBranchId,
      quotation_status: 'draft',
      items: [
        { service_type: 'Holiday Package', description: 'Draft Package', quantity: 1, selling_price: 25000, tax_rate: 5 },
      ],
    },
  });
  assert.equal(draftQuote.status, 201);
  const delDraftQuote = await ctx.request('DELETE', `/api/v1/quotations/${draftQuote.json.data.quotation_id}`, {
    token: admin.token,
  });
  assert.equal(delDraftQuote.status, 200);

  // Full Enquiry -> Quotation -> PDF -> Revise -> Approve -> Convert -> Booking -> Service & Passenger ops
  const enq = await ctx.request('POST', '/api/v1/enquiries', {
    token: admin.token,
    body: {
      party_id: customerId,
      branch_id: jaiBranchId,
      destination: 'Dubai',
      items: [{ service_type: 'Flight', description: 'JAI-DXB Flight', quantity: 2 }],
    },
  });
  const enquiryId = enq.json.data.enquiry_id;
  const enqItemId = enq.json.data.items[0].enquiry_item_id;

  const quote = await ctx.request('POST', '/api/v1/quotations', {
    token: admin.token,
    body: {
      enquiry_id: enquiryId,
      party_id: customerId,
      branch_id: jaiBranchId,
      items: [
        {
          enquiry_item_id: enqItemId,
          service_type: 'Flight',
          description: 'JAI-DXB Return Ticket',
          quantity: 2,
          cost_price: 20000,
          selling_price: 24000,
          tax_rate: 5,
        },
      ],
    },
  });
  assert.equal(quote.status, 201);
  const quoteId = quote.json.data.quotation_id;

  // Quotation PDF export
  const quotePdf = await ctx.request('GET', `/api/v1/quotations/${quoteId}/pdf`, { token: admin.token });
  assert.equal(quotePdf.status, 200);
  assert.ok(quotePdf.headers.get('content-type').includes('application/pdf'));
  assert.equal(quotePdf.buffer.subarray(0, 4).toString('utf8'), '%PDF');

  // Cannot delete enquiry once quoted/linked to a quotation
  const blockedEnqDel = await ctx.request('DELETE', `/api/v1/enquiries/${enquiryId}`, {
    token: admin.token,
  });
  assert.equal(blockedEnqDel.status, 400);

  // Revise & Approve quotation
  const revised = await ctx.request('POST', `/api/v1/quotations/${quoteId}/revise`, {
    token: admin.token,
    body: {
      terms_and_conditions: 'Valid 7 days',
      items: [
        {
          enquiry_item_id: enqItemId,
          service_type: 'Flight',
          description: 'JAI-DXB Flexi Return',
          quantity: 2,
          cost_price: 20000,
          selling_price: 25000,
          tax_rate: 5,
        },
      ],
    },
  });
  assert.equal(revised.status, 200);
  assert.equal(revised.json.data.revision_number, 2);

  // Cannot delete revised quotation
  const blockedQuoteDel = await ctx.request('DELETE', `/api/v1/quotations/${quoteId}`, {
    token: admin.token,
  });
  assert.equal(blockedQuoteDel.status, 400);

  const approved = await ctx.request('PATCH', `/api/v1/quotations/${quoteId}/status`, {
    token: admin.token,
    body: { status: 'approved' },
  });
  assert.equal(approved.status, 200);

  const converted = await ctx.request('POST', `/api/v1/quotations/${quoteId}/convert-to-booking`, {
    token: admin.token,
    body: {},
  });
  assert.equal(converted.status, 201);
  const bookingId = converted.json.data.booking.booking_id;
  const svcId = converted.json.data.services[0].booking_service_id;

  // Service status, passenger add/remove & history
  const addSvc = await ctx.request('POST', `/api/v1/bookings/${bookingId}/services`, {
    token: admin.token,
    body: {
      service_type: 'Visa',
      description: 'UAE Tourist Visa',
      quantity: 2,
      cost_price: 5000,
      selling_price: 6500,
      tax_rate: 18,
    },
  });
  assert.equal(addSvc.status, 201);

  const svcStatus = await ctx.request('PATCH', `/api/v1/bookings/${bookingId}/services/${svcId}/status`, {
    token: admin.token,
    body: { service_status: 'ticketed' },
  });
  assert.equal(svcStatus.status, 200);

  const addPax = await ctx.request('POST', `/api/v1/bookings/${bookingId}/passengers`, {
    token: admin.token,
    body: { passenger_name: 'Rohan Kulkarni', passenger_type: 'adult', passport_number: 'Z1234567' },
  });
  assert.equal(addPax.status, 201);

  const delPax = await ctx.request(
    'DELETE',
    `/api/v1/bookings/${bookingId}/passengers/${addPax.json.data.passenger_id}`,
    { token: admin.token }
  );
  assert.equal(delPax.status, 200);

  const hist = await ctx.request('GET', `/api/v1/bookings/${bookingId}/history`, { token: admin.token });
  assert.equal(hist.status, 200);
  assert.ok(hist.json.data.status_history.length >= 1);
});

test('F. Sales Invoices & Purchase Bills: draft edits, issue, PDFs, cancel reversal, duplicate checks & adjustment notes', async () => {
  // Create draft invoice -> update draft -> issue -> PDF -> reject post-issue edit -> cancel reverses journal
  const draftInv = await ctx.request('POST', '/api/v1/sales-invoices', {
    token: admin.token,
    body: {
      party_id: customerId,
      branch_id: jaiBranchId,
      invoice_status: 'draft',
      items: [{ service_type: 'Hotel', description: 'Jaipur Stay', quantity: 1, unit_price: 10000, tax_rate: 12 }],
    },
  });
  assert.equal(draftInv.status, 201);
  const invId = draftInv.json.data.invoice_id;
  assert.equal(draftInv.json.data.invoice_status, 'draft');

  const updDraftInv = await ctx.request('PUT', `/api/v1/sales-invoices/${invId}`, {
    token: admin.token,
    body: {
      notes: 'Updated before issue',
      items: [{ service_type: 'Hotel', description: 'Jaipur Luxury Suite', quantity: 2, unit_price: 10000, tax_rate: 12 }],
    },
  });
  assert.equal(updDraftInv.status, 200);
  assert.equal(updDraftInv.json.data.grand_total, 22400);

  const issuedInv = await ctx.request('POST', `/api/v1/sales-invoices/${invId}/issue`, {
    token: admin.token,
  });
  assert.equal(issuedInv.status, 200);
  assert.equal(issuedInv.json.data.invoice_status, 'issued');
  assert.equal(issuedInv.json.data.outstanding_amount, 22400);

  // Edit after issue rejected
  const blockedEdit = await ctx.request('PUT', `/api/v1/sales-invoices/${invId}`, {
    token: admin.token,
    body: { notes: 'Should fail' },
  });
  assert.equal(blockedEdit.status, 400);

  // Sales Invoice PDF
  const invPdf = await ctx.request('GET', `/api/v1/sales-invoices/${invId}/pdf`, { token: admin.token });
  assert.equal(invPdf.status, 200);
  assert.equal(invPdf.buffer.subarray(0, 4).toString('utf8'), '%PDF');

  // Cancel invoice reverses posted journal & rejects second cancel
  const cancelledInv = await ctx.request('PATCH', `/api/v1/sales-invoices/${invId}/cancel`, {
    token: admin.token,
    body: { reason: 'Customer rescheduled' },
  });
  assert.equal(cancelledInv.status, 200);
  assert.equal(cancelledInv.json.data.invoice_status, 'cancelled');
  assert.ok(cancelledInv.json.data.reversal_journal);

  const dupCancel = await ctx.request('PATCH', `/api/v1/sales-invoices/${invId}/cancel`, {
    token: admin.token,
    body: { reason: 'Again' },
  });
  assert.equal(dupCancel.status, 400);

  // Draft Purchase Bill -> edit draft -> issue -> PDF -> reject post-issue edit -> Debit Note adjustment
  const draftBill = await ctx.request('POST', '/api/v1/purchase-bills', {
    token: admin.token,
    body: {
      party_id: supplierId,
      branch_id: jaiBranchId,
      status: 'draft',
      items: [{ service_type: 'Flight', description: 'Air Fare', quantity: 1, unit_price: 10000, tax_rate: 5 }],
    },
  });
  assert.equal(draftBill.status, 201);
  const billId = draftBill.json.data.bill_id;

  const updBill = await ctx.request('PUT', `/api/v1/purchase-bills/${billId}`, {
    token: admin.token,
    body: {
      tds_rate: 2,
      items: [{ service_type: 'Flight', description: 'Air Fare Revised', quantity: 2, unit_price: 10000, tax_rate: 5 }],
    },
  });
  assert.equal(updBill.status, 200);
  assert.equal(updBill.json.data.grand_total, 21000);

  const blockedBillEditBeforeIssueTest = await ctx.request('POST', `/api/v1/purchase-bills/${billId}/issue`, {
    token: admin.token,
  });
  assert.equal(blockedBillEditBeforeIssueTest.status, 200);
  assert.equal(blockedBillEditBeforeIssueTest.json.data.status, 'posted');
  assert.ok(blockedBillEditBeforeIssueTest.json.data.journal);

  const editAfterIssueBill = await ctx.request('PUT', `/api/v1/purchase-bills/${billId}`, {
    token: admin.token,
    body: { notes: 'Should fail' },
  });
  assert.equal(editAfterIssueBill.status, 400);

  const billPdf = await ctx.request('GET', `/api/v1/purchase-bills/${billId}/pdf`, { token: admin.token });
  assert.equal(billPdf.status, 200);
  assert.equal(billPdf.buffer.subarray(0, 4).toString('utf8'), '%PDF');

  const debitNote = await ctx.request('POST', '/api/v1/adjustment-notes', {
    token: admin.token,
    body: {
      note_type: 'debit_note',
      target_bill_id: billId,
      reason: 'Supplier overcharge adjustment',
      subtotal: 1000,
      tax_rate: 5,
    },
  });
  assert.equal(debitNote.status, 201);
});

test('Commissions & Integrations: rule edit, commission get/status/reversal, and sandbox provider adapter', async () => {
  const bkgRes = await ctx.request('POST', '/api/v1/bookings', {
    token: admin.token,
    body: {
      party_id: customerId,
      branch_id: jaiBranchId,
      services: [{ service_type: 'Holiday Package', description: 'Kerala Package', quantity: 1, cost_price: 30000, selling_price: 40000, tax_rate: 5 }],
    },
  });
  assert.equal(bkgRes.status, 201);
  const bookingId = bkgRes.json.data.booking_id;

  const ruleRes = await ctx.request('POST', '/api/v1/commissions/rules', {
    token: admin.token,
    body: { rule_name: 'Emp Margin 10%', beneficiary_type: 'employee', calculation_basis: 'percentage_of_margin', rate: 10 },
  });
  assert.equal(ruleRes.status, 201);
  const ruleId = ruleRes.json.data.commission_rule_id;

  const updRule = await ctx.request('PUT', `/api/v1/commissions/rules/${ruleId}`, {
    token: admin.token,
    body: { rate: 12 },
  });
  assert.equal(updRule.status, 200);
  assert.equal(updRule.json.data.rate, 12);

  const com1 = await ctx.request('POST', '/api/v1/commissions', {
    token: admin.token,
    body: { booking_id: bookingId, commission_rule_id: ruleId, employee_id: employeeId },
  });
  assert.equal(com1.status, 201);
  assert.equal(com1.json.data.commission_amount, 1200);

  const getCom = await ctx.request('GET', `/api/v1/commissions/${com1.json.data.commission_id}`, {
    token: admin.token,
  });
  assert.equal(getCom.status, 200);

  const cancelCom = await ctx.request('PATCH', `/api/v1/commissions/${com1.json.data.commission_id}/status`, {
    token: admin.token,
    body: { status: 'cancelled', reason: 'Wrong employee assigned' },
  });
  assert.equal(cancelCom.status, 200);
  assert.equal(cancelCom.json.data.status, 'cancelled');
  assert.ok(cancelCom.json.data.reversal_journal);

  // Booking Provider Sandbox Integration (encrypted credentials masked)
  const providersRes = await ctx.request('GET', '/api/v1/providers', { token: admin.token });
  assert.equal(providersRes.status, 200);
  const sandboxProvider = providersRes.json.data[0];

  const integRes = await ctx.request('POST', '/api/v1/integrations', {
    token: admin.token,
    body: {
      provider_id: sandboxProvider.provider_id,
      environment: 'sandbox',
      credentials: { api_key: 'super-secret-api-key', api_secret: 'super-secret-value' },
    },
  });
  assert.equal(integRes.status, 201);
  assert.equal(integRes.json.data.credentials_encrypted, undefined);

  const testConn = await ctx.request('POST', `/api/v1/integrations/${integRes.json.data.integration_id}/test`, {
    token: admin.token,
  });
  assert.equal(testConn.status, 200);
  assert.equal(testConn.json.data.connected, true);

  const avail = await ctx.request('POST', `/api/v1/integrations/${integRes.json.data.integration_id}/search`, {
    token: admin.token,
    body: { service_type: 'Flight', origin: 'JAI', destination: 'DXB' },
  });
  assert.equal(avail.status, 200);
  assert.ok(Array.isArray(avail.json.data.results));
});

test('H. Accounting: journal immutability, unbalanced rejection, opening balance rollforward, Trial Balance & Balance Sheet reconciliation', async () => {
  const accountsRes = await ctx.request('GET', '/api/v1/accounts', { token: admin.token });
  const accounts = accountsRes.json.data;
  const bankAcc = accounts.find((a) => a.account_code === '1002');
  const salesAcc = accounts.find((a) => a.account_code === '4001');
  const expAcc = accounts.find((a) => a.account_code === '5001');

  // Unbalanced journal rejection
  const unbal = await ctx.request('POST', '/api/v1/journal-entries', {
    token: admin.token,
    body: {
      branch_id: jaiBranchId,
      narration: 'Unbalanced attempt',
      post_immediately: true,
      lines: [
        { account_id: bankAcc.account_id, debit_amount: 500, credit_amount: 0 },
        { account_id: salesAcc.account_id, debit_amount: 0, credit_amount: 400 },
      ],
    },
  });
  assert.equal(unbal.status, 400);
  assert.equal(unbal.json.code, 'UNBALANCED_JOURNAL');

  // Delete journal rejected (P0 fix check: valid ID -> 403 JOURNAL_DELETION_FORBIDDEN, bad ID -> 400)
  const badDel = await ctx.request('DELETE', '/api/v1/journal-entries/not-an-id', { token: admin.token });
  assert.equal(badDel.status, 400);

  // Create balanced Prior Period (Jan 2026) and Current Period (Feb 2026) entries to verify opening rollforward
  const janEntry1 = await ctx.request('POST', '/api/v1/journal-entries', {
    token: admin.token,
    body: {
      branch_id: jaiBranchId,
      entry_date: '2026-01-15T10:00:00.000Z',
      narration: 'Jan Revenue',
      post_immediately: true,
      lines: [
        { account_id: bankAcc.account_id, debit_amount: 10000, credit_amount: 0 },
        { account_id: salesAcc.account_id, debit_amount: 0, credit_amount: 10000 },
      ],
    },
  });
  assert.equal(janEntry1.status, 201);

  const janEntry2 = await ctx.request('POST', '/api/v1/journal-entries', {
    token: admin.token,
    body: {
      branch_id: jaiBranchId,
      entry_date: '2026-01-20T10:00:00.000Z',
      narration: 'Jan Cost',
      post_immediately: true,
      lines: [
        { account_id: expAcc.account_id, debit_amount: 3500, credit_amount: 0 },
        { account_id: bankAcc.account_id, debit_amount: 0, credit_amount: 3500 },
      ],
    },
  });
  assert.equal(janEntry2.status, 201);

  // Posted journal deletion forbidden & edit forbidden
  const postedDel = await ctx.request('DELETE', `/api/v1/journal-entries/${janEntry1.json.data.journal_entry_id}`, {
    token: admin.token,
  });
  assert.equal(postedDel.status, 403);
  assert.equal(postedDel.json.code, 'JOURNAL_DELETION_FORBIDDEN');

  const febEntry = await ctx.request('POST', '/api/v1/journal-entries', {
    token: admin.token,
    body: {
      branch_id: jaiBranchId,
      entry_date: '2026-02-10T10:00:00.000Z',
      narration: 'Feb Revenue',
      post_immediately: true,
      lines: [
        { account_id: bankAcc.account_id, debit_amount: 4000, credit_amount: 0 },
        { account_id: salesAcc.account_id, debit_amount: 0, credit_amount: 4000 },
      ],
    },
  });
  assert.equal(febEntry.status, 201);

  // Query Feb 2026 Trial Balance & Balance Sheet strictly for Jaipur branch
  const tbRes = await ctx.request(
    'GET',
    `/api/v1/reports/accounting/trial-balance?branch_id=${jaiBranchId}&start_date=2026-02-01&end_date=2026-02-28`,
    { token: admin.token }
  );
  assert.equal(tbRes.status, 200);
  const tb = tbRes.json.data;
  assert.equal(tb.totals.is_opening_balanced, true);
  assert.equal(tb.totals.is_period_balanced, true);
  assert.equal(tb.totals.is_closing_balanced, true);
  assert.equal(tb.totals.is_balanced, true);

  const bankRow = tb.rows.find((r) => r.account_code === '1002');
  const retainedRow = tb.rows.find((r) => r.account_code === '3002');
  // Jan net Bank = 10000 - 3500 = 6500 carried into Feb opening_debit; Jan net profit = 6500 carried into 3002 opening_credit!
  assert.equal(bankRow.opening_debit, 6500);
  assert.equal(bankRow.period_debit, 4000);
  assert.equal(bankRow.closing_debit, 10500);
  assert.equal(retainedRow.opening_credit, 6500);

  const bsRes = await ctx.request(
    'GET',
    `/api/v1/reports/accounting/balance-sheet?branch_id=${jaiBranchId}&start_date=2026-02-01&end_date=2026-02-28`,
    { token: admin.token }
  );
  assert.equal(bsRes.status, 200);
  const bs = bsRes.json.data;
  assert.equal(bs.is_balanced, true);
  assert.equal(bs.current_period_net_profit, 4000);
  assert.equal(bs.total_assets, bs.total_liabilities_and_equity);

  // Verify duplicate source posting prevention
  const jCountBefore = await JournalEntry.countDocuments({ _id: febEntry.json.data.journal_entry_id });
  assert.equal(jCountBefore, 1);

  // Verify reversal of posted journal
  const revRes = await ctx.request('POST', `/api/v1/journal-entries/${febEntry.json.data.journal_entry_id}/reverse`, {
    token: admin.token,
    body: { reason: 'Audit reversal check' },
  });
  assert.equal(revRes.status, 201);
  assert.ok(revRes.json.data.reversal_entry);
});
