import { AppError } from '../utils/AppError.js';
import { buildDateRangeFilter } from '../utils/financialYear.js';
import { round2 } from '../utils/numbers.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { generatePurchaseBillPdf } from '../utils/pdfGenerator.js';
import { generateDocumentNumber } from '../utils/sequence.js';
import { calculateDocumentTaxes } from '../utils/taxCalculator.js';
import { validateBranchRef, validatePartyRef } from '../utils/tenantRefs.js';
import { withTransaction } from '../utils/withTransaction.js';
import { recordAuditLog } from './auditLog.service.js';
import { Booking } from '../models/booking.model.js';
import { Branch } from '../models/branch.model.js';
import { createAndPostSystemJournal } from './journalEntry.service.js';
import { Party } from '../models/party.model.js';
import { getOrCreateTenantSettings } from './setting.service.js';
import { Tenant } from '../models/tenant.model.js';
import { PurchaseBill } from '../models/purchaseBill.model.js';
import { PurchaseBillItem } from '../models/purchaseBillItem.model.js';

async function postPurchaseBillJournal(bill, actorUserId, session) {
  const taxable = round2(Number(bill.taxable_amount || 0) + Number(bill.round_off || 0));
  const gst = round2(bill.total_tax || 0);
  const tds = round2(bill.tds_amount || 0);
  const netPayable = round2(bill.net_payable_amount);

  const lines = [
    {
      account_code: '5001',
      debit_amount: taxable,
      credit_amount: 0,
      description: `Travel service cost - ${bill.bill_number}`,
    },
  ];
  if (gst > 0) {
    lines.push({
      account_code: '1103',
      debit_amount: gst,
      credit_amount: 0,
      description: `Input GST (ITC) - ${bill.bill_number}`,
    });
  }
  lines.push({
    account_code: '2001',
    debit_amount: 0,
    credit_amount: netPayable,
    description: `Payable for Purchase Bill ${bill.bill_number}`,
    party_id: bill.party_id,
  });
  if (tds > 0) {
    lines.push({
      account_code: '2005',
      debit_amount: 0,
      credit_amount: tds,
      description: `TDS Payable - ${bill.bill_number}`,
    });
  }

  return createAndPostSystemJournal({
    tenantId: bill.tenant_id,
    branchId: bill.branch_id,
    entryDate: bill.bill_date,
    voucherType: 'Purchase',
    narration: `Purchase Bill ${bill.bill_number}`,
    sourceType: 'PurchaseBill',
    sourceId: bill._id,
    actorUserId,
    lines,
    session,
  });
}

export async function createPurchaseBill({
  tenantId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  const { party_id, items = [], booking_id = null } = payload;
  if (!party_id) throw new AppError('party_id (vendor) is required', 400, 'VALIDATION_ERROR');
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('Purchase bill must include at least one item', 400, 'VALIDATION_ERROR');
  }

  return withTransaction(async (session) => {
    const party = await validatePartyRef(
      tenantId,
      party_id,
      ['vendor', 'supplier', 'agent'],
      session
    );
    const branch = await validateBranchRef(tenantId, payload.branch_id, branchScope, session);

    let booking = null;
    if (booking_id) {
      const bq = Booking.findOne({ _id: toObjectId(booking_id), tenant_id: toObjectId(tenantId) });
      if (session) bq.session(session);
      booking = await bq;
      if (!booking) throw new AppError('Booking not found in this tenant', 404, 'BOOKING_NOT_FOUND');
    }

    const settings = await getOrCreateTenantSettings(tenantId);
    const taxCalc = calculateDocumentTaxes({
      items,
      companyState: settings.company_state,
      companyStateCode: settings.company_state_code,
      placeOfSupply: payload.place_of_supply || party.state || settings.company_state,
      placeOfSupplyCode: payload.place_of_supply_code || party.state_code || '',
      tdsRate: payload.tds_rate || 0,
      customTaxRules: settings.tax_rules || {},
    });

    const prefix = settings.number_prefixes?.bill || 'BILL-';
    const billNumber = await generateDocumentNumber(tenantId, 'bill', prefix, session);
    const isDraft = payload.status === 'draft';
    const createOpts = session ? { session } : undefined;

    const [bill] = await PurchaseBill.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          branch_id: branch ? branch._id : null,
          bill_number: billNumber,
          vendor_bill_reference: payload.vendor_bill_reference || '',
          party_id: party._id,
          booking_id: booking ? booking._id : null,
          bill_date: payload.bill_date || new Date(),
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
          tds_rate: taxCalc.tds_rate,
          tds_amount: taxCalc.tds_amount,
          round_off: taxCalc.round_off,
          grand_total: taxCalc.grand_total,
          net_payable_amount: taxCalc.net_payable_after_tds,
          paid_amount: 0,
          debited_amount: 0,
          outstanding_amount: isDraft ? 0 : taxCalc.net_payable_after_tds,
          status: isDraft ? 'draft' : 'posted',
          notes: payload.notes || '',
          created_by: toObjectId(actorUserId),
        },
      ],
      createOpts
    );

    const createdItems = await PurchaseBillItem.insertMany(
      taxCalc.items.map((item) => ({
        tenant_id: toObjectId(tenantId),
        bill_id: bill._id,
        service_type: item.service_type,
        sac_code: item.sac_code,
        itc_eligible: item.itc_eligible,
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
      journal = await postPurchaseBillJournal(bill, actorUserId, session);
    }

    await recordAuditLog({
      tenantId,
      branchId: branch?._id || null,
      userId: actorUserId,
      module: 'sales_purchases',
      action: 'create_purchase_bill',
      entityType: 'PurchaseBill',
      entityId: bill._id,
      summary: `Created purchase bill ${bill.bill_number} for ${taxCalc.grand_total}`,
      session,
    });

    return {
      ...bill.toJSON(),
      items: createdItems.map((i) => i.toJSON()),
      journal: journal ? journal.entry : null,
    };
  });
}

export async function listPurchaseBills({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  if (queryParams.status) filter.status = queryParams.status;
  if (queryParams.party_id && isValidObjectId(queryParams.party_id)) {
    filter.party_id = toObjectId(queryParams.party_id);
  }

  const dateRange = buildDateRangeFilter(queryParams);
  if (dateRange) filter.bill_date = dateRange;

  const { page, limit, skip, sort } = parsePagination(queryParams, { bill_date: -1, createdAt: -1 });
  const [items, total] = await Promise.all([
    PurchaseBill.find(filter)
      .populate({ path: 'party_id', select: 'party_name party_type GSTIN PAN state' })
      .populate({ path: 'booking_id', select: 'booking_number' })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    PurchaseBill.countDocuments(filter),
  ]);

  return {
    items: items.map((b) => b.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

export async function getPurchaseBillById({ tenantId, billId, branchScope }) {
  const bill = await PurchaseBill.findOne({
    _id: toObjectId(billId),
    tenant_id: toObjectId(tenantId),
  })
    .populate({ path: 'party_id', select: 'party_name party_type GSTIN PAN state billing_address' })
    .populate({ path: 'booking_id', select: 'booking_number' });

  if (!bill) throw new AppError('Purchase bill not found', 404, 'BILL_NOT_FOUND');
  if (branchScope && !sameObjectId(bill.branch_id, branchScope)) {
    throw new AppError('Forbidden: bill belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const items = await PurchaseBillItem.find({ bill_id: bill._id });
  return { ...bill.toJSON(), items: items.map((i) => i.toJSON()) };
}

export async function updateDraftPurchaseBill({
  tenantId,
  billId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  return withTransaction(async (session) => {
    const q = PurchaseBill.findOne({ _id: toObjectId(billId), tenant_id: toObjectId(tenantId) });
    if (session) q.session(session);
    const bill = await q;

    if (!bill) throw new AppError('Purchase bill not found', 404, 'BILL_NOT_FOUND');
    if (branchScope && !sameObjectId(bill.branch_id, branchScope)) {
      throw new AppError('Forbidden: bill belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (bill.status !== 'draft') {
      throw new AppError('Only draft purchase bills can be edited', 400, 'BILL_NOT_EDITABLE');
    }

    const party = await validatePartyRef(
      tenantId,
      payload.party_id || bill.party_id,
      ['vendor', 'supplier', 'agent'],
      session
    );

    let branchId = bill.branch_id;
    if (payload.branch_id !== undefined) {
      const branch = await validateBranchRef(tenantId, payload.branch_id, branchScope, session);
      branchId = branch ? branch._id : null;
    }

    if (payload.booking_id !== undefined) {
      if (payload.booking_id === null) {
        bill.booking_id = null;
      } else {
        const bq = Booking.findOne({ _id: toObjectId(payload.booking_id), tenant_id: toObjectId(tenantId) });
        if (session) bq.session(session);
        const booking = await bq;
        if (!booking) throw new AppError('Booking not found in this tenant', 404, 'BOOKING_NOT_FOUND');
        bill.booking_id = booking._id;
      }
    }

    let itemsInput = payload.items;
    if (itemsInput !== undefined && (!Array.isArray(itemsInput) || itemsInput.length === 0)) {
      throw new AppError('Purchase bill must include at least one item', 400, 'VALIDATION_ERROR');
    }
    if (!itemsInput) {
      const iq = PurchaseBillItem.find({ bill_id: bill._id });
      if (session) iq.session(session);
      const existingItems = await iq;
      itemsInput = existingItems.map((i) => ({
        service_type: i.service_type,
        description: i.description,
        quantity: i.quantity,
        unit_price: i.unit_price,
        discount: i.discount,
        tax_rate: i.tax_rate,
        itc_eligible: i.itc_eligible,
      }));
    }

    const settings = await getOrCreateTenantSettings(tenantId);
    const taxCalc = calculateDocumentTaxes({
      items: itemsInput,
      companyState: settings.company_state,
      companyStateCode: settings.company_state_code,
      placeOfSupply: payload.place_of_supply || bill.place_of_supply || party.state || settings.company_state,
      placeOfSupplyCode: payload.place_of_supply_code || party.state_code || '',
      tdsRate: payload.tds_rate !== undefined ? Number(payload.tds_rate) : bill.tds_rate,
      customTaxRules: settings.tax_rules || {},
    });

    bill.party_id = party._id;
    bill.branch_id = branchId;
    if (payload.vendor_bill_reference !== undefined) bill.vendor_bill_reference = payload.vendor_bill_reference;
    if (payload.bill_date !== undefined) bill.bill_date = payload.bill_date;
    if (payload.due_date !== undefined) bill.due_date = payload.due_date;
    if (payload.notes !== undefined) bill.notes = payload.notes;
    bill.place_of_supply = taxCalc.place_of_supply;
    bill.is_intra_state = taxCalc.is_intra_state;
    bill.subtotal = taxCalc.subtotal;
    bill.discount_amount = taxCalc.discount_amount;
    bill.taxable_amount = taxCalc.taxable_amount;
    bill.cgst_amount = taxCalc.cgst_amount;
    bill.sgst_amount = taxCalc.sgst_amount;
    bill.igst_amount = taxCalc.igst_amount;
    bill.total_tax = taxCalc.total_tax;
    bill.tds_rate = taxCalc.tds_rate;
    bill.tds_amount = taxCalc.tds_amount;
    bill.round_off = taxCalc.round_off;
    bill.grand_total = taxCalc.grand_total;
    bill.net_payable_amount = taxCalc.net_payable_after_tds;
    bill.outstanding_amount = 0;

    const opts = session ? { session } : undefined;
    await bill.save(opts);

    await PurchaseBillItem.deleteMany({ bill_id: bill._id }, opts);
    const updatedItems = await PurchaseBillItem.insertMany(
      taxCalc.items.map((item) => ({
        tenant_id: toObjectId(tenantId),
        bill_id: bill._id,
        service_type: item.service_type,
        sac_code: item.sac_code,
        itc_eligible: item.itc_eligible,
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
      opts
    );

    await recordAuditLog({
      tenantId,
      branchId: bill.branch_id,
      userId: actorUserId,
      module: 'sales_purchases',
      action: 'update_draft_purchase_bill',
      entityType: 'PurchaseBill',
      entityId: bill._id,
      summary: `Updated draft purchase bill ${bill.bill_number} (net payable ${bill.net_payable_amount})`,
      session,
    });

    return {
      ...bill.toJSON(),
      items: updatedItems.map((i) => i.toJSON()),
    };
  });
}

export async function issueDraftPurchaseBill({
  tenantId,
  billId,
  branchScope,
  actorUserId,
}) {
  return withTransaction(async (session) => {
    const q = PurchaseBill.findOne({ _id: toObjectId(billId), tenant_id: toObjectId(tenantId) });
    if (session) q.session(session);
    const bill = await q;

    if (!bill) throw new AppError('Purchase bill not found', 404, 'BILL_NOT_FOUND');
    if (branchScope && !sameObjectId(bill.branch_id, branchScope)) {
      throw new AppError('Forbidden: bill belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (bill.status !== 'draft') {
      throw new AppError('Only draft purchase bills can be issued/posted', 400, 'INVALID_STATUS');
    }

    const iq = PurchaseBillItem.find({ bill_id: bill._id });
    if (session) iq.session(session);
    const items = await iq;
    if (items.length === 0) {
      throw new AppError('Purchase bill must have at least one item before issuing', 400, 'VALIDATION_ERROR');
    }

    bill.status = 'posted';
    bill.outstanding_amount = round2(bill.net_payable_amount);
    await bill.save(session ? { session } : undefined);

    const journal = await postPurchaseBillJournal(bill, actorUserId, session);

    await recordAuditLog({
      tenantId,
      branchId: bill.branch_id,
      userId: actorUserId,
      module: 'sales_purchases',
      action: 'issue_purchase_bill',
      entityType: 'PurchaseBill',
      entityId: bill._id,
      summary: `Issued and posted purchase bill ${bill.bill_number} (${bill.net_payable_amount})`,
      session,
    });

    return {
      ...bill.toJSON(),
      items: items.map((i) => i.toJSON()),
      journal: journal.entry,
    };
  });
}

export async function buildPurchaseBillPdf({ tenantId, billId, branchScope }) {
  const bill = await getPurchaseBillById({ tenantId, billId, branchScope });
  const [tenant, branch, party] = await Promise.all([
    Tenant.findOne({ _id: toObjectId(tenantId) }),
    bill.branch_id ? Branch.findOne({ _id: bill.branch_id, tenant_id: toObjectId(tenantId) }) : null,
    Party.findOne({ _id: bill.party_id?.party_id || bill.party_id, tenant_id: toObjectId(tenantId) }),
  ]);

  const buffer = await generatePurchaseBillPdf({
    tenant: tenant?.toJSON(),
    branch: branch?.toJSON() || null,
    bill,
    items: bill.items || [],
    party: party?.toJSON() || bill.party_id,
  });

  return {
    buffer,
    filename: `${bill.bill_number}.pdf`,
  };
}

export async function deleteDraftPurchaseBill({ tenantId, billId, branchScope, actorUserId }) {
  const tid = toObjectId(tenantId);
  const bid = toObjectId(billId);
  const bill = await PurchaseBill.findOne({ _id: bid, tenant_id: tid });
  if (!bill) throw new AppError('Purchase bill not found', 404, 'BILL_NOT_FOUND');
  if (branchScope && !sameObjectId(bill.branch_id, branchScope)) {
    throw new AppError('Forbidden: bill belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  if (bill.status !== 'draft' || Number(bill.amount_paid || 0) > 0 || bill.journal_entry_id) {
    throw new AppError(
      'Only unposted draft purchase bills can be deleted.',
      403,
      'DRAFT_ONLY'
    );
  }

  return withTransaction(async (session) => {
    const opts = session ? { session } : undefined;
    await PurchaseBillItem.deleteMany({ bill_id: bid }, opts);
    await PurchaseBill.deleteOne({ _id: bid, tenant_id: tid }, opts);
    await recordAuditLog({
      tenantId,
      branchId: bill.branch_id,
      userId: actorUserId,
      module: 'sales_purchases',
      action: 'delete_draft_purchase_bill',
      entityType: 'PurchaseBill',
      entityId: bid,
      summary: `Deleted draft purchase bill ${bill.bill_number}`,
      session,
    });
    return { deleted: true, bill_id: String(bid) };
  });
}
