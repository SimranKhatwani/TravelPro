import { AppError } from '../../utils/AppError.js';
import { buildDateRangeFilter } from '../../utils/financialYear.js';
import { round2 } from '../../utils/numbers.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { generateSalesInvoicePdf } from '../../utils/pdfGenerator.js';
import { generateDocumentNumber } from '../../utils/sequence.js';
import { calculateDocumentTaxes } from '../../utils/taxCalculator.js';
import { validateBranchRef, validatePartyRef } from '../../utils/tenantRefs.js';
import { withTransaction } from '../../utils/withTransaction.js';
import { recordAuditLog } from '../auditLogs/auditLog.service.js';
import { Booking } from '../bookings/booking.model.js';
import { BookingService } from '../bookings/bookingService.model.js';
import { Branch } from '../branches/branch.model.js';
import { createAndPostSystemJournal } from '../journalEntries/journalEntry.service.js';
import { dispatchChannelNotifications } from '../notifications/notificationDelivery.service.js';
import { Party } from '../parties/party.model.js';
import { getOrCreateTenantSettings } from '../settings/setting.service.js';
import { Tenant } from '../tenants/tenant.model.js';
import { SalesInvoice } from './salesInvoice.model.js';
import { SalesInvoiceItem } from './salesInvoiceItem.model.js';

async function postSalesInvoiceJournal(invoice, items, actorUserId, session) {
  const serviceFeeTotal = round2(
    items
      .filter((i) => /service|fee|visa|markup/i.test(`${i.service_type} ${i.description}`))
      .reduce((s, i) => s + Number(i.taxable_amount || 0), 0)
  );
  const travelSales = round2(
    Math.max(0, Number(invoice.taxable_amount || 0) - serviceFeeTotal + Number(invoice.round_off || 0))
  );

  const lines = [
    {
      account_code: '1101',
      debit_amount: invoice.grand_total,
      credit_amount: 0,
      description: `Receivable for Sales Invoice ${invoice.invoice_number}`,
      party_id: invoice.party_id,
    },
  ];

  if (travelSales > 0) {
    lines.push({
      account_code: '4001',
      debit_amount: 0,
      credit_amount: travelSales,
      description: `Travel revenue - ${invoice.invoice_number}`,
    });
  }
  if (serviceFeeTotal > 0) {
    lines.push({
      account_code: '4002',
      debit_amount: 0,
      credit_amount: serviceFeeTotal,
      description: `Service fee revenue - ${invoice.invoice_number}`,
    });
  }
  if (invoice.total_tax > 0) {
    lines.push({
      account_code: '2002',
      debit_amount: 0,
      credit_amount: invoice.total_tax,
      description: `Output GST - ${invoice.invoice_number}`,
    });
  }
  if (invoice.tcs_amount > 0) {
    lines.push({
      account_code: '2003',
      debit_amount: 0,
      credit_amount: invoice.tcs_amount,
      description: `TCS Payable - ${invoice.invoice_number}`,
    });
  }

  return createAndPostSystemJournal({
    tenantId: invoice.tenant_id,
    branchId: invoice.branch_id,
    entryDate: invoice.invoice_date,
    voucherType: 'Sales',
    narration: `Sales Invoice ${invoice.invoice_number}`,
    sourceType: 'SalesInvoice',
    sourceId: invoice._id,
    actorUserId,
    lines,
    session,
  });
}

export async function createSalesInvoiceInSession({
  tenantId,
  branchScope = null,
  actorUserId,
  payload = {},
  session = null,
}) {
  let booking = null;
  if (payload.booking_id) {
    if (!isValidObjectId(payload.booking_id)) {
      throw new AppError('Invalid booking_id format', 400, 'INVALID_OBJECT_ID');
    }
    const bq = Booking.findOne({ _id: toObjectId(payload.booking_id), tenant_id: toObjectId(tenantId) });
    if (session) bq.session(session);
    booking = await bq;
    if (!booking) throw new AppError('Booking not found in this tenant', 404, 'BOOKING_NOT_FOUND');

    const dupQuery = SalesInvoice.findOne({
      tenant_id: toObjectId(tenantId),
      booking_id: booking._id,
      invoice_status: { $ne: 'cancelled' },
    });
    if (session) dupQuery.session(session);
    const existingForBooking = await dupQuery;
    if (existingForBooking) {
      throw new AppError(
        `An active invoice (${existingForBooking.invoice_number}) already exists for booking ${booking.booking_number}`,
        409,
        'DUPLICATE_BOOKING_INVOICE'
      );
    }
  }

  const resolvedPartyId = payload.party_id || booking?.party_id;
  if (!resolvedPartyId) {
    throw new AppError('party_id or booking_id is required', 400, 'VALIDATION_ERROR');
  }

  const party = await validatePartyRef(
    tenantId,
    resolvedPartyId,
    ['customer', 'corporate', 'agent'],
    session
  );
  const branch = await validateBranchRef(
    tenantId,
    payload.branch_id || booking?.branch_id,
    branchScope,
    session
  );

  let sourceItems = payload.items;
  if ((!Array.isArray(sourceItems) || sourceItems.length === 0) && booking) {
    const bsq = BookingService.find({ booking_id: booking._id });
    if (session) bsq.session(session);
    const services = await bsq;
    sourceItems = services.map((s) => ({
      service_type: s.service_type,
      description: s.description,
      quantity: s.quantity,
      unit_price: s.selling_price,
      discount: s.discount,
      tax_rate: s.tax_rate,
    }));
  }

  if (!Array.isArray(sourceItems) || sourceItems.length === 0) {
    throw new AppError('Sales invoice must include at least one line item', 400, 'VALIDATION_ERROR');
  }

  const settings = await getOrCreateTenantSettings(tenantId);
  const taxCalc = calculateDocumentTaxes({
    items: sourceItems,
    companyState: settings.company_state,
    companyStateCode: settings.company_state_code,
    placeOfSupply: payload.place_of_supply || party.state || settings.company_state,
    placeOfSupplyCode: payload.place_of_supply_code || party.state_code || '',
    applyTcs: Boolean(payload.apply_tcs),
    tcsRate: payload.tcs_rate || 0,
    customTaxRules: settings.tax_rules || {},
  });

  const prefix = settings.number_prefixes?.invoice || 'INV-';
  const invoiceNumber = await generateDocumentNumber(tenantId, 'invoice', prefix, session);
  const isDraft = payload.invoice_status === 'draft';
  const createOpts = session ? { session } : undefined;

  const [invoice] = await SalesInvoice.create(
    [
      {
        tenant_id: toObjectId(tenantId),
        branch_id: branch ? branch._id : null,
        invoice_number: invoiceNumber,
        party_id: party._id,
        booking_id: booking ? booking._id : null,
        invoice_date: payload.invoice_date || new Date(),
        due_date: payload.due_date || null,
        place_of_supply: taxCalc.place_of_supply,
        is_intra_state: taxCalc.is_intra_state,
        subtotal: taxCalc.subtotal,
        discount_amount: taxCalc.discount_amount,
        taxable_amount: taxCalc.taxable_amount,
        cgst_amount: taxCalc.cgst_amount,
        sgst_amount: taxCalc.sgst_amount,
        igst_amount: taxCalc.igst_amount,
        total_tax: taxCalc.total_tax,
        tcs_rate: taxCalc.tcs_rate,
        tcs_amount: taxCalc.tcs_amount,
        round_off: taxCalc.round_off,
        grand_total: taxCalc.grand_total,
        amount_paid: 0,
        credited_amount: 0,
        outstanding_amount: isDraft ? 0 : taxCalc.grand_total,
        invoice_status: isDraft ? 'draft' : 'issued',
        notes: payload.notes || '',
        created_by: toObjectId(actorUserId),
      },
    ],
    createOpts
  );

  const createdItems = await SalesInvoiceItem.insertMany(
    taxCalc.items.map((item) => ({
      invoice_id: invoice._id,
      service_type: item.service_type,
      sac_code: item.sac_code,
      description: item.description || item.service_type,
      quantity: item.quantity,
      unit_price: item.unit_price,
      discount: item.discount,
      taxable_amount: item.taxable_amount,
      tax_rate: item.tax_rate,
      cgst_amount: item.cgst_amount,
      sgst_amount: item.sgst_amount,
      igst_amount: item.igst_amount,
      tax_amount: item.tax_amount,
      line_total: item.line_total,
    })),
    createOpts
  );

  let journal = null;
  if (!isDraft) {
    journal = await postSalesInvoiceJournal(invoice, createdItems, actorUserId, session);
  }

  await recordAuditLog({
    tenantId,
    branchId: branch?._id || null,
    userId: actorUserId,
    module: 'sales_purchases',
    action: 'create_sales_invoice',
    entityType: 'SalesInvoice',
    entityId: invoice._id,
    summary: `Created sales invoice ${invoice.invoice_number} for ${taxCalc.grand_total}`,
    session,
  });

  return {
    invoiceDoc: invoice,
    itemsDocs: createdItems,
    party,
    booking,
    journalEntry: journal ? journal.entry : null,
  };
}

/**
 * Ensure a single active SalesInvoice exists for a booking inside an active transaction.
 * Reuses an existing invoice if already generated (prevents duplicate invoices on partial payments).
 */
export async function ensureBookingSalesInvoiceInSession({
  tenantId,
  booking,
  actorUserId,
  session = null,
}) {
  const existingQuery = SalesInvoice.findOne({
    tenant_id: toObjectId(tenantId),
    booking_id: booking._id,
    invoice_status: { $ne: 'cancelled' },
  });
  if (session) existingQuery.session(session);
  const existing = await existingQuery;

  if (existing) {
    if (existing.invoice_status === 'draft') {
      const iq = SalesInvoiceItem.find({ invoice_id: existing._id });
      if (session) iq.session(session);
      const items = await iq;
      existing.invoice_status = 'issued';
      existing.outstanding_amount = existing.grand_total;
      await existing.save(session ? { session } : undefined);
      await postSalesInvoiceJournal(existing, items, actorUserId, session);
    }
    return { invoiceDoc: existing, created: false };
  }

  const created = await createSalesInvoiceInSession({
    tenantId,
    actorUserId,
    payload: { booking_id: booking._id, invoice_status: 'issued' },
    session,
  });

  return { invoiceDoc: created.invoiceDoc, created: true };
}

export async function createSalesInvoice({ tenantId, branchScope, actorUserId, payload = {} }) {
  const result = await withTransaction(async (session) =>
    createSalesInvoiceInSession({ tenantId, branchScope, actorUserId, payload, session })
  );

  if (result.invoiceDoc.invoice_status !== 'draft') {
    await dispatchChannelNotifications({
      tenantId,
      branchId: result.invoiceDoc.branch_id,
      module: 'sales_purchases',
      templateKey: 'invoice_generated',
      eventKey: `invoice:${result.invoiceDoc._id}`,
      recipientEmail: result.party?.email || '',
      recipientPhone: result.party?.phone || '',
      entityType: 'SalesInvoice',
      entityId: result.invoiceDoc._id,
      data: {
        invoice_number: result.invoiceDoc.invoice_number,
        grand_total: result.invoiceDoc.grand_total,
        booking_number: result.booking?.booking_number || '-',
      },
    }).catch(() => null);
  }

  return {
    ...result.invoiceDoc.toJSON(),
    items: result.itemsDocs.map((i) => i.toJSON()),
    journal: result.journalEntry,
  };
}

export async function issueDraftSalesInvoice({ tenantId, invoiceId, branchScope, actorUserId }) {
  return withTransaction(async (session) => {
    const q = SalesInvoice.findOne({ _id: toObjectId(invoiceId), tenant_id: toObjectId(tenantId) });
    if (session) q.session(session);
    const invoice = await q;

    if (!invoice) throw new AppError('Sales invoice not found', 404, 'INVOICE_NOT_FOUND');
    if (branchScope && !sameObjectId(invoice.branch_id, branchScope)) {
      throw new AppError('Forbidden: invoice belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (invoice.invoice_status !== 'draft') {
      throw new AppError('Only draft invoices can be issued', 400, 'INVALID_STATUS');
    }

    const iq = SalesInvoiceItem.find({ invoice_id: invoice._id });
    if (session) iq.session(session);
    const items = await iq;

    invoice.invoice_status = 'issued';
    invoice.outstanding_amount = invoice.grand_total;
    await invoice.save(session ? { session } : undefined);

    const journal = await postSalesInvoiceJournal(invoice, items, actorUserId, session);
    return { ...invoice.toJSON(), journal: journal.entry };
  });
}

export async function listSalesInvoices({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  if (queryParams.invoice_status) filter.invoice_status = queryParams.invoice_status;
  if (queryParams.party_id && isValidObjectId(queryParams.party_id)) {
    filter.party_id = toObjectId(queryParams.party_id);
  }

  const dateRange = buildDateRangeFilter(queryParams);
  if (dateRange) filter.invoice_date = dateRange;

  const { page, limit, skip, sort } = parsePagination(queryParams, { invoice_date: -1, createdAt: -1 });
  const [items, total] = await Promise.all([
    SalesInvoice.find(filter)
      .populate({ path: 'party_id', select: 'party_name party_type GSTIN state' })
      .populate({ path: 'booking_id', select: 'booking_number' })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    SalesInvoice.countDocuments(filter),
  ]);

  return {
    items: items.map((i) => i.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

export async function getSalesInvoiceById({ tenantId, invoiceId, branchScope }) {
  const invoice = await SalesInvoice.findOne({
    _id: toObjectId(invoiceId),
    tenant_id: toObjectId(tenantId),
  })
    .populate({ path: 'party_id', select: 'party_name party_type GSTIN state billing_address email phone' })
    .populate({ path: 'booking_id', select: 'booking_number' });

  if (!invoice) throw new AppError('Sales invoice not found', 404, 'INVOICE_NOT_FOUND');
  if (branchScope && !sameObjectId(invoice.branch_id, branchScope)) {
    throw new AppError('Forbidden: invoice belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const items = await SalesInvoiceItem.find({ invoice_id: invoice._id });
  return { ...invoice.toJSON(), items: items.map((i) => i.toJSON()) };
}

export async function buildSalesInvoicePdf({ tenantId, invoiceId, branchScope }) {
  const invoice = await getSalesInvoiceById({ tenantId, invoiceId, branchScope });
  const [tenant, branch, party] = await Promise.all([
    Tenant.findOne({ _id: toObjectId(tenantId) }),
    invoice.branch_id ? Branch.findOne({ _id: invoice.branch_id, tenant_id: toObjectId(tenantId) }) : null,
    Party.findOne({ _id: invoice.party_id?.party_id || invoice.party_id, tenant_id: toObjectId(tenantId) }),
  ]);

  const buffer = await generateSalesInvoicePdf({
    tenant: tenant?.toJSON(),
    branch: branch?.toJSON() || null,
    invoice,
    items: invoice.items || [],
    party: party?.toJSON() || invoice.party_id,
  });

  return {
    buffer,
    filename: `${invoice.invoice_number}.pdf`,
  };
}
