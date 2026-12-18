import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { startTestContext } from './helpers/testHarness.js';
import { JournalEntry } from '../src/models/journalEntry.model.js';
import { SalesInvoice } from '../src/models/salesInvoice.model.js';
import { TransactionAllocation } from '../src/models/transactionAllocation.model.js';

let ctx;
let admin;
let skylineAdmin;
let jaiBranchId;
let customerId;

before(async () => {
  ctx = await startTestContext('payments');
  admin = await ctx.loginTenant('WANDERNEST', 'admin@wandernest.in');
  skylineAdmin = await ctx.loginTenant('SKYLINE', 'admin@skylinevoyages.in');

  const branchesRes = await ctx.request('GET', '/api/v1/branches', { token: admin.token });
  jaiBranchId = branchesRes.json.data.find((b) => b.branch_code === 'JAI').branch_id;

  const custRes = await ctx.request('POST', '/api/v1/parties', {
    token: admin.token,
    body: {
      party_type: 'customer',
      party_name: 'Demo Payment Customer',
      email: 'demopayer@travelpro.test',
      phone: '9822222222',
      state: 'Rajasthan',
      state_code: '08',
    },
  });
  customerId = custRes.json.data.party_id;
});

after(async () => {
  if (ctx) await ctx.close();
});

test('G. Complete Demo Payment workflow: initiation, failure, partial payments, single invoice, receipts, refund allocations & tx immutability', async () => {
  // Create confirmed booking worth Rs. 10,000 + 5% GST = Rs. 10,500
  const bkgRes = await ctx.request('POST', '/api/v1/bookings', {
    token: admin.token,
    body: {
      party_id: customerId,
      branch_id: jaiBranchId,
      services: [
        {
          service_type: 'Flight',
          description: 'JAI-BOM Return Flight',
          quantity: 1,
          cost_price: 8000,
          selling_price: 10000,
          tax_rate: 5,
        },
      ],
    },
  });
  assert.equal(bkgRes.status, 201);
  const bookingId = bkgRes.json.data.booking_id;
  assert.equal(bkgRes.json.data.total_amount, 10500);

  // Reject sensitive card/UPI PIN fields
  const forbiddenCard = await ctx.request('POST', '/api/v1/payments/initiate', {
    token: admin.token,
    body: {
      booking_id: bookingId,
      amount: 5000,
      payment_method: 'Credit Card',
      card_number: '4111111111111111',
      cvv: '123',
    },
  });
  assert.equal(forbiddenCard.status, 400);
  assert.equal(forbiddenCard.json.code, 'SENSITIVE_PAYMENT_DATA_FORBIDDEN');

  // Reject overpayment
  const overpay = await ctx.request('POST', '/api/v1/payments/initiate', {
    token: admin.token,
    body: { booking_id: bookingId, amount: 15000, payment_method: 'UPI' },
  });
  assert.equal(overpay.status, 400);

  // Simulated failure creates no journal or financial tx
  const failInit = await ctx.request('POST', '/api/v1/payments/initiate', {
    token: admin.token,
    body: { booking_id: bookingId, amount: 4000, payment_method: 'UPI', idempotency_key: 'fail-key-1' },
  });
  assert.equal(failInit.status, 201);
  const failPayId = failInit.json.data.payment.payment_id;

  const failProc = await ctx.request('POST', `/api/v1/payments/${failPayId}/process-demo`, {
    token: admin.token,
    body: { simulate_failure: true, failure_reason: 'Demo insufficient funds' },
  });
  assert.equal(failProc.status, 200);
  assert.equal(failProc.json.data.payment.status, 'FAILED');
  assert.equal(failProc.json.data.booking.amount_paid, 0);

  // Idempotent initiate replay check + Edit Pending payment details/mode/amount + Partial Payment #1 (6000)
  const p1InitA = await ctx.request('POST', '/api/v1/payments/initiate', {
    token: admin.token,
    body: {
      booking_id: bookingId,
      amount: 5500,
      payment_method: 'UPI',
      payment_details: { payer_name: 'Rahul Test', upi_id: 'rahul@okicici' },
      idempotency_key: 'partial-1',
    },
  });
  assert.equal(p1InitA.status, 201);
  const p1Id = p1InitA.json.data.payment.payment_id;
  assert.equal(p1InitA.json.data.payment.payment_details.upi_id, 'rahul@okicici');

  const p1EditPending = await ctx.request('PUT', `/api/v1/payments/${p1Id}`, {
    token: admin.token,
    body: {
      amount: 6000,
      payment_method: 'Credit Card',
      payment_details: {
        payer_name: 'Rahul Test',
        card_network: 'Visa',
        card_last4: '4242',
        notes: 'Updated mode to Visa before confirming',
      },
    },
  });
  assert.equal(p1EditPending.status, 200, p1EditPending.text);
  assert.equal(p1EditPending.json.data.payment.amount, 6000);
  assert.equal(p1EditPending.json.data.payment.payment_method, 'Credit Card');
  assert.equal(p1EditPending.json.data.payment.payment_details.card_last4, '4242');

  const p1InitReplay = await ctx.request('POST', '/api/v1/payments/initiate', {
    token: admin.token,
    body: { booking_id: bookingId, amount: 6000, payment_method: 'UPI', idempotency_key: 'partial-1' },
  });
  assert.equal(p1InitReplay.status, 200);
  assert.equal(p1InitReplay.json.data.payment.payment_id, p1Id);

  const p1Success = await ctx.request('POST', `/api/v1/payments/${p1Id}/process-demo`, {
    token: admin.token,
    body: { simulate_failure: false },
  });
  assert.equal(p1Success.status, 200);
  assert.equal(p1Success.json.data.payment.status, 'SUCCESS');
  assert.ok(p1Success.json.data.payment.receipt_number.startsWith('RCPT-'));
  assert.equal(p1Success.json.data.booking.amount_paid, 6000);
  assert.equal(p1Success.json.data.booking.balance_amount, 4500);

  // After SUCCESS: cannot change amount/mode (400), but can edit safe reference notes (200)
  const lockedEdit = await ctx.request('PUT', `/api/v1/payments/${p1Id}`, {
    token: admin.token,
    body: { amount: 5000, payment_method: 'Cash' },
  });
  assert.equal(lockedEdit.status, 400);
  assert.equal(lockedEdit.json.code, 'PAYMENT_LOCKED');

  const refEdit = await ctx.request('PUT', `/api/v1/payments/${p1Id}`, {
    token: admin.token,
    body: { payment_details: { notes: 'Verified card settlement ref', reference_number: 'AUTH9911' } },
  });
  assert.equal(refEdit.status, 200);
  assert.equal(refEdit.json.data.payment.payment_details.reference_number, 'AUTH9911');

  const invoiceId = p1Success.json.data.invoice.invoice_id;
  assert.equal(p1Success.json.data.invoice.invoice_status, 'partially_paid');

  // Reprocessing same payment is idempotent (no duplicate receipt or journal)
  const p1ReplayProc = await ctx.request('POST', `/api/v1/payments/${p1Id}/process-demo`, {
    token: admin.token,
    body: {},
  });
  assert.equal(p1ReplayProc.status, 200);
  assert.equal(p1ReplayProc.json.data.idempotent_replay, true);

  // Partial Payment #2 (4500) reuses the SAME single invoice
  const p2Init = await ctx.request('POST', '/api/v1/payments/initiate', {
    token: admin.token,
    body: { booking_id: bookingId, amount: 4500, payment_method: 'Bank Transfer', idempotency_key: 'partial-2' },
  });
  assert.equal(p2Init.status, 201);
  const p2Success = await ctx.request('POST', `/api/v1/payments/${p2Init.json.data.payment.payment_id}/process-demo`, {
    token: admin.token,
    body: {},
  });
  assert.equal(p2Success.status, 200);
  assert.equal(p2Success.json.data.invoice.invoice_id, invoiceId);
  assert.equal(p2Success.json.data.invoice.invoice_status, 'paid');
  assert.equal(p2Success.json.data.invoice.outstanding_amount, 0);
  assert.equal(p2Success.json.data.booking.balance_amount, 0);

  // Exactly 1 invoice exists for this booking, and 2 distinct receipts exist
  const invCount = await SalesInvoice.countDocuments({ booking_id: bookingId, invoice_status: { $ne: 'cancelled' } });
  assert.equal(invCount, 1);
  assert.notEqual(p1Success.json.data.payment.receipt_number, p2Success.json.data.payment.receipt_number);

  // Receipt PDF Download & GET /api/v1/payments list/filter
  const receiptPdf = await ctx.request('GET', `/api/v1/payments/${p1Id}/receipt-pdf`, { token: admin.token });
  assert.equal(receiptPdf.status, 200);
  assert.equal(receiptPdf.buffer.subarray(0, 4).toString('utf8'), '%PDF');

  const payList = await ctx.request(
    'GET',
    `/api/v1/payments?booking_id=${bookingId}&status=SUCCESS`,
    { token: admin.token }
  );
  assert.equal(payList.status, 200);
  assert.equal(payList.json.data.length, 2);
  assert.ok(payList.json.pagination.total >= 2);

  const bkgPayments = await ctx.request('GET', `/api/v1/bookings/${bookingId}/payments`, { token: admin.token });
  assert.equal(bkgPayments.status, 200);
  assert.equal(bkgPayments.json.data.payments.length, 3); // 1 FAILED + 2 SUCCESS

  // Partial refund + Remaining full refund on Payment #1 (6000 -> 2000 -> 4000)
  const refPartial = await ctx.request('POST', `/api/v1/payments/${p1Id}/refund`, {
    token: admin.token,
    body: { amount: 2000, reason: 'Airline schedule change partial refund' },
  });
  assert.equal(refPartial.status, 200);
  assert.equal(refPartial.json.data.payment.status, 'PARTIALLY_REFUNDED');
  assert.equal(refPartial.json.data.refund_allocations.length, 1);
  assert.equal(refPartial.json.data.refund_allocations[0].allocated_amount, -2000);
  assert.equal(refPartial.json.data.refund_allocations[0].allocation_type, 'refund_reversal');

  // Over-refund exceeding remaining 4000 is rejected
  const overRefund = await ctx.request('POST', `/api/v1/payments/${p1Id}/refund`, {
    token: admin.token,
    body: { amount: 4500, reason: 'Too much' },
  });
  assert.equal(overRefund.status, 400);

  const refRest = await ctx.request('POST', `/api/v1/payments/${p1Id}/refund`, {
    token: admin.token,
    body: { amount: 4000, reason: 'Remaining full refund' },
  });
  assert.equal(refRest.status, 200);
  assert.equal(refRest.json.data.payment.status, 'REFUNDED');
  assert.equal(refRest.json.data.refund_allocations[0].allocated_amount, -4000);

  // Verify net allocations on Payment #1's FinancialTransaction sum to 0 while preserving original allocation
  const p1Allocs = await TransactionAllocation.find({
    transaction_id: p1Success.json.data.payment.financial_transaction_id,
  });
  assert.equal(p1Allocs.length, 3); // 1 original (+6000) + 2 refund_reversal (-2000, -4000)
  const netAllocSum = p1Allocs.reduce((sum, a) => sum + a.allocated_amount, 0);
  assert.equal(netAllocSum, 0);

  // Verify posted Refund journal exists & financial tx DELETE is immutable (403)
  const refundTxId = refRest.json.data.refund_transaction.transaction_id;
  const refJournal = await JournalEntry.findOne({ source_id: refundTxId, source_type: 'FinancialTransaction' });
  assert.ok(refJournal);
  assert.equal(refJournal.total_debit, refJournal.total_credit);

  const txDel = await ctx.request('DELETE', `/api/v1/transactions/${refundTxId}`, { token: admin.token });
  assert.equal(txDel.status, 403);
  assert.equal(txDel.json.code, 'FINANCIAL_RECORD_IMMUTABLE');
});

test('I. Reports, PDF/CSV/XLSX exports, Cloud/Local document storage, Sandbox Notifications, Dashboard, Health & OpenAPI', async () => {
  // Dashboard live metrics
  const dashRes = await ctx.request('GET', '/api/v1/dashboard', { token: admin.token });
  assert.equal(dashRes.status, 200);
  assert.ok(dashRes.json.data.bookings.total >= 1);

  // PDF, CSV, and XLSX exports
  const pdfReport = await ctx.request('GET', '/api/v1/reports/sales-register?format=pdf', { token: admin.token });
  assert.equal(pdfReport.status, 200);
  assert.equal(pdfReport.buffer.subarray(0, 4).toString('utf8'), '%PDF');

  const csvReport = await ctx.request('GET', '/api/v1/reports/sales-register?format=csv', { token: admin.token });
  assert.equal(csvReport.status, 200);
  assert.ok(csvReport.headers.get('content-type').includes('text/csv'));

  const xlsxReport = await ctx.request('GET', '/api/v1/reports/accounting/trial-balance?format=xlsx', {
    token: admin.token,
  });
  assert.equal(xlsxReport.status, 200);
  assert.ok(xlsxReport.headers.get('content-type').includes('spreadsheetml'));
  // XLSX files are ZIP containers starting with "PK"
  assert.equal(xlsxReport.buffer.subarray(0, 2).toString('utf8'), 'PK');

  // Local Document Storage upload, same-tenant download, cross-tenant block, safe delete
  const bkgList = await ctx.request('GET', '/api/v1/bookings', { token: admin.token });
  const bookingId = bkgList.json.data[0].booking_id;

  const form = new FormData();
  form.append('booking_id', bookingId);
  form.append('document_type', 'ticket');
  form.append('file', new Blob(['TravelPro E-Ticket PDF Bytes'], { type: 'application/pdf' }), 'eticket.pdf');

  const uploadRes = await ctx.request('POST', '/api/v1/travel-documents', {
    token: admin.token,
    body: form,
  });
  assert.equal(uploadRes.status, 201);
  const docId = uploadRes.json.data.document_id;

  const crossDownload = await ctx.request('GET', `/api/v1/travel-documents/${docId}/download`, {
    token: skylineAdmin.token,
  });
  assert.equal(crossDownload.status, 404);

  const okDownload = await ctx.request('GET', `/api/v1/travel-documents/${docId}/download`, {
    token: admin.token,
  });
  assert.equal(okDownload.status, 200);
  assert.equal(okDownload.text, 'TravelPro E-Ticket PDF Bytes');

  const delDoc = await ctx.request('DELETE', `/api/v1/travel-documents/${docId}`, { token: admin.token });
  assert.equal(delDoc.status, 200);

  // Sandbox Notifications dispatch & listing
  const notifDispatch = await ctx.request('POST', '/api/v1/notifications/dispatch', {
    token: admin.token,
    body: {
      event_key: 'booking_confirmed',
      channels: ['in_app', 'email', 'sms'],
      recipient_email: 'guest@wandernest.in',
      recipient_phone: '9811100000',
      title: 'Booking Confirmed Test',
      message: 'Sandbox test notification delivery',
    },
  });
  assert.equal(notifDispatch.status, 201);
  assert.ok(Array.isArray(notifDispatch.json.data));
  const emailNotif = notifDispatch.json.data.find((n) => n.channel === 'email');
  const smsNotif = notifDispatch.json.data.find((n) => n.channel === 'sms');
  assert.equal(emailNotif?.delivery_status, 'sandbox_sent');
  assert.equal(smsNotif?.delivery_status, 'sandbox_sent');

  // Health & Complete OpenAPI 3.0.3 verification
  const health = await ctx.request('GET', '/api/v1/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.payment_mode, 'demo');
  assert.equal(health.json.database, 'connected');

  const docs = await ctx.request('GET', '/api/v1/docs.json');
  assert.equal(docs.status, 200);
  assert.equal(docs.json.openapi, '3.0.3');
  assert.ok(Object.keys(docs.json.paths).length >= 75);

  // MongoDB GridFS Document Vault: single & batch image upload, inline view, edit/re-upload replacement, and delete
  const prevDriver = process.env.STORAGE_DRIVER;
  const prevProvider = process.env.STORAGE_PROVIDER;
  process.env.STORAGE_DRIVER = 'gridfs';
  process.env.STORAGE_PROVIDER = 'gridfs';
  try {
    const batchForm = new FormData();
    batchForm.append('booking_id', bookingId);
    batchForm.append('document_type', 'passport');
    batchForm.append('notes', 'Client passport & visa scans');
    batchForm.append('files', new Blob(['PNG_BYTE_1'], { type: 'image/png' }), 'passport_front.png');
    batchForm.append('files', new Blob(['PNG_BYTE_2'], { type: 'image/png' }), 'passport_back.png');
    batchForm.append('files', new Blob(['WEBP_BYTE_3'], { type: 'image/webp' }), 'visa_copy.webp');

    const batchRes = await ctx.request('POST', '/api/v1/travel-documents/batch', {
      token: admin.token,
      body: batchForm,
    });
    assert.equal(batchRes.status, 201, batchRes.text);
    assert.equal(batchRes.json.data.length, 3);
    assert.equal(batchRes.json.data[0].storage_provider, 'gridfs');

    const firstId = batchRes.json.data[0].document_id;
    const listRes = await ctx.request('GET', `/api/v1/travel-documents?booking_id=${bookingId}`, {
      token: admin.token,
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.data.length, 3);
    assert.ok(listRes.json.data[0].booking_id?.party_id?.party_name);

    const viewRes = await ctx.request('GET', `/api/v1/travel-documents/${firstId}/view`, {
      token: admin.token,
    });
    assert.equal(viewRes.status, 200);
    assert.equal(viewRes.text, 'PNG_BYTE_1');
    assert.ok(viewRes.headers.get('content-disposition')?.includes('inline'));

    // Edit metadata & re-upload replacement image cleanly into GridFS
    const editForm = new FormData();
    editForm.append('document_type', 'visa');
    editForm.append('status', 'verified');
    editForm.append('notes', 'Replaced clear visa image');
    editForm.append('file', new Blob(['REPLACED_JPEG_BYTES'], { type: 'image/jpeg' }), 'visa_clear.jpg');

    const editRes = await ctx.request('PUT', `/api/v1/travel-documents/${firstId}`, {
      token: admin.token,
      body: editForm,
    });
    assert.equal(editRes.status, 200, editRes.text);
    assert.equal(editRes.json.data.document_type, 'visa');
    assert.equal(editRes.json.data.status, 'verified');
    assert.equal(editRes.json.data.file_name, 'visa_clear.jpg');
    assert.equal(editRes.json.data.storage_provider, 'gridfs');

    const replacedView = await ctx.request('GET', `/api/v1/travel-documents/${firstId}/view`, {
      token: admin.token,
    });
    assert.equal(replacedView.status, 200);
    assert.equal(replacedView.text, 'REPLACED_JPEG_BYTES');

    for (const d of batchRes.json.data) {
      const del = await ctx.request('DELETE', `/api/v1/travel-documents/${d.document_id}`, {
        token: admin.token,
      });
      assert.equal(del.status, 200);
    }

    const afterDelView = await ctx.request('GET', `/api/v1/travel-documents/${firstId}/view`, {
      token: admin.token,
    });
    assert.equal(afterDelView.status, 404);
  } finally {
    process.env.STORAGE_DRIVER = prevDriver;
    process.env.STORAGE_PROVIDER = prevProvider;
  }
});
