/**
 * @file Quotation service handling travel quote creation (with optional enquiry linkage),
 * cost/margin breakdown computation, draft edits, revisions, lifecycle state transitions,
 * conversion of approved quotations into confirmed bookings, and PDF generation.
 */

import { AppError } from '../utils/AppError.js';
import { buildDateRangeFilter } from '../utils/financialYear.js';
import { isValidObjectId, sameObjectId, toObjectId } from '../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { round2 } from '../utils/numbers.js';
import { generateQuotationPdf } from '../utils/pdfGenerator.js';
import { generateDocumentNumber } from '../utils/sequence.js';
import { calculateDocumentTaxes } from '../utils/taxCalculator.js';
import { validateBranchRef, validatePartyRef } from '../utils/tenantRefs.js';
import { withTransaction } from '../utils/withTransaction.js';
import { recordAuditLog } from './auditLog.service.js';
import { Booking } from '../models/booking.model.js';
import { BookingService } from '../models/bookingService.model.js';
import { Branch } from '../models/branch.model.js';
import { Enquiry } from '../models/enquiry.model.js';
import { EnquiryItem } from '../models/enquiryItem.model.js';
import { createNotification } from './notification.service.js';
import { Party } from '../models/party.model.js';
import { getOrCreateTenantSettings } from './setting.service.js';
import { Tenant } from '../models/tenant.model.js';
import { Quotation } from '../models/quotation.model.js';
import { QuotationItem } from '../models/quotationItem.model.js';

const ALLOWED_QUOTATION_TRANSITIONS = {
  draft: ['sent', 'revised', 'approved', 'rejected'],
  sent: ['revised', 'approved', 'rejected', 'expired'],
  revised: ['sent', 'approved', 'rejected', 'expired'],
  approved: ['converted', 'rejected'],
  rejected: ['revised'],
  expired: ['revised'],
  converted: [],
};

/**
 * Compute a category-grouped cost, tax, revenue share, and estimated margin breakdown for a
 * quotation and its line items. Margin is evaluated on pre-tax net selling value
 * (`taxable_amount - cost_amount`) so collected GST does not inflate agency profit metrics.
 *
 * @param {object} [quotation={}] - Quotation header object.
 * @param {Array<object>} [items=[]] - Quotation line items.
 * @returns {{ categories: object[], totals: object }} Category breakdown and overall margin totals.
 */
export function computeQuotationBreakdown(quotation = {}, items = []) {
  const byCategory = new Map();
  let totalCost = 0;
  let sellingSubtotal = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  let grandTotal = 0;

  for (const item of items) {
    const qty = Number(item.quantity || 1);
    const costUnit = Number(item.cost_price || 0);
    const sellUnit = Number(item.selling_price ?? item.unit_price ?? 0);
    const discount = Number(item.discount || 0);
    const itemCost = round2(qty * costUnit);
    const itemGross = round2(qty * sellUnit);
    const itemTaxable = round2(Math.max(0, itemGross - discount));
    const itemTax = round2(item.tax_amount || 0);
    const itemTotal = round2(item.total_amount ?? itemTaxable + itemTax);

    totalCost = round2(totalCost + itemCost);
    sellingSubtotal = round2(sellingSubtotal + itemGross);
    totalDiscount = round2(totalDiscount + discount);
    totalTax = round2(totalTax + itemTax);
    grandTotal = round2(grandTotal + itemTotal);

    const catKey = String(item.service_type || 'Other');
    const prev = byCategory.get(catKey) || {
      service_type: catKey,
      item_count: 0,
      cost_amount: 0,
      gross_amount: 0,
      discount_amount: 0,
      taxable_amount: 0,
      tax_amount: 0,
      total_amount: 0,
    };
    prev.item_count += 1;
    prev.cost_amount = round2(prev.cost_amount + itemCost);
    prev.gross_amount = round2(prev.gross_amount + itemGross);
    prev.discount_amount = round2(prev.discount_amount + discount);
    prev.taxable_amount = round2(prev.taxable_amount + itemTaxable);
    prev.tax_amount = round2(prev.tax_amount + itemTax);
    prev.total_amount = round2(prev.total_amount + itemTotal);
    byCategory.set(catKey, prev);
  }

  const finalTotal = round2(quotation.total_amount ?? grandTotal);
  const taxableSelling = round2(Math.max(0, sellingSubtotal - totalDiscount));
  const estimatedMargin = round2(taxableSelling - totalCost);
  const marginPercent = taxableSelling > 0 ? round2((estimatedMargin / taxableSelling) * 100) : 0;

  const categories = Array.from(byCategory.values())
    .map((c) => ({
      ...c,
      margin_amount: round2(c.taxable_amount - c.cost_amount),
      share_percent: finalTotal > 0 ? round2((c.total_amount / finalTotal) * 100) : 0,
    }))
    .sort((a, b) => b.total_amount - a.total_amount);

  return {
    categories,
    totals: {
      total_cost_price: totalCost,
      selling_subtotal: sellingSubtotal,
      total_discount: totalDiscount,
      taxable_amount: taxableSelling,
      total_tax: round2(quotation.total_tax ?? totalTax),
      grand_total: finalTotal,
      estimated_margin: estimatedMargin,
      margin_percent: marginPercent,
    },
  };
}

/**
 * Create a new quotation (draft or sent) inside a transaction, optionally linked to an `Enquiry`.
 * Computes GST based on place of supply, validates any referenced `enquiry_item_id` belongs to
 * the linked enquiry, and advances `new`/`in_progress` enquiries to `quoted`.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string|null} params.branchScope - Enforced branch restriction.
 * @param {string} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Quotation header fields and `items`.
 * @returns {Promise<object>} Created quotation JSON with `items` and `breakdown`.
 */
export async function createQuotation({ tenantId, branchScope, actorUserId, payload = {} }) {
  const { enquiry_id = null, party_id, branch_id = null, items = [] } = payload;

  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('Quotation must include at least one item', 400, 'VALIDATION_ERROR');
  }

  return withTransaction(async (session) => {
    let enquiry = null;
    if (enquiry_id) {
      if (!isValidObjectId(enquiry_id)) {
        throw new AppError('Invalid enquiry_id', 400, 'INVALID_OBJECT_ID');
      }
      const eqQuery = Enquiry.findOne({ _id: toObjectId(enquiry_id), tenant_id: toObjectId(tenantId) });
      if (session) eqQuery.session(session);
      enquiry = await eqQuery;
      if (!enquiry) throw new AppError('Enquiry not found in this tenant', 400, 'ENQUIRY_NOT_FOUND');
    }

    const resolvedPartyId = party_id || enquiry?.party_id;
    if (!resolvedPartyId) {
      throw new AppError('party_id or valid enquiry_id is required', 400, 'VALIDATION_ERROR');
    }

    const party = await validatePartyRef(
      tenantId,
      resolvedPartyId,
      ['customer', 'corporate', 'agent'],
      session
    );
    const branch = await validateBranchRef(
      tenantId,
      branch_id || enquiry?.branch_id,
      branchScope,
      session
    );

    const settings = await getOrCreateTenantSettings(tenantId);
    const taxCalc = calculateDocumentTaxes({
      items: items.map((item) => ({
        ...item,
        unit_price: item.selling_price ?? item.unit_price ?? 0,
      })),
      companyState: settings.company_state,
      companyStateCode: settings.company_state_code,
      placeOfSupply: payload.place_of_supply || party.state || settings.company_state,
      placeOfSupplyCode: party.state_code || '',
      customTaxRules: settings.tax_rules || {},
    });

    const prefix = settings.number_prefixes?.quotation || 'QTN-';
    const quotationNumber = await generateDocumentNumber(tenantId, 'quotation', prefix, session);
    const createOpts = session ? { session } : undefined;

    const [quotation] = await Quotation.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          branch_id: branch ? branch._id : null,
          enquiry_id: enquiry ? enquiry._id : null,
          quotation_number: quotationNumber,
          revision_number: 1,
          party_id: party._id,
          quotation_date: payload.quotation_date || new Date(),
          validity_date: payload.validity_date || null,
          place_of_supply: taxCalc.place_of_supply,
          subtotal: taxCalc.subtotal,
          discount: taxCalc.discount_amount,
          cgst_amount: taxCalc.cgst_amount,
          sgst_amount: taxCalc.sgst_amount,
          igst_amount: taxCalc.igst_amount,
          total_tax: taxCalc.total_tax,
          total_amount: taxCalc.grand_total,
          quotation_status: payload.quotation_status === 'sent' ? 'sent' : 'draft',
          terms_and_conditions: payload.terms_and_conditions || '',
          created_by: toObjectId(actorUserId),
        },
      ],
      createOpts
    );

    const quotationItems = [];
    for (let idx = 0; idx < taxCalc.items.length; idx += 1) {
      const calcItem = taxCalc.items[idx];
      const rawItem = items[idx];
      let enquiryItemId = null;
      if (rawItem.enquiry_item_id && enquiry) {
        const eqItemQuery = EnquiryItem.findOne({
          _id: toObjectId(rawItem.enquiry_item_id),
          enquiry_id: enquiry._id,
        });
        if (session) eqItemQuery.session(session);
        const eqItem = await eqItemQuery;
        if (!eqItem) {
          throw new AppError(
            'enquiry_item_id does not belong to the linked enquiry',
            400,
            'INVALID_ENQUIRY_ITEM'
          );
        }
        enquiryItemId = eqItem._id;
      }

      quotationItems.push({
        tenant_id: toObjectId(tenantId),
        quotation_id: quotation._id,
        enquiry_item_id: enquiryItemId,
        service_type: calcItem.service_type,
        description: String(rawItem.description || '').trim(),
        quantity: calcItem.quantity,
        cost_price: Number(rawItem.cost_price ?? 0),
        selling_price: calcItem.unit_price,
        discount: calcItem.discount,
        tax_rate: calcItem.tax_rate,
        cgst_amount: calcItem.cgst_amount,
        sgst_amount: calcItem.sgst_amount,
        igst_amount: calcItem.igst_amount,
        tax_amount: calcItem.tax_amount,
        total_amount: calcItem.line_total,
      });
    }

    const createdItems = await QuotationItem.insertMany(quotationItems, createOpts);

    if (enquiry && ['new', 'in_progress'].includes(enquiry.enquiry_status)) {
      enquiry.enquiry_status = 'quoted';
      await enquiry.save(createOpts);
    }

    await recordAuditLog({
      tenantId,
      branchId: branch?._id || null,
      userId: actorUserId,
      module: 'travel_operations',
      action: 'create_quotation',
      entityType: 'Quotation',
      entityId: quotation._id,
      summary: `Created quotation ${quotation.quotation_number}`,
      session,
    });

    const itemJsonList = createdItems.map((i) => i.toJSON());
    const qJson = quotation.toJSON();
    return {
      ...qJson,
      items: itemJsonList,
      breakdown: computeQuotationBreakdown(qJson, itemJsonList),
    };
  });
}

/**
 * List quotations for a tenant with optional branch, status, enquiry, and date-range filters.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string|null} params.branchScope - Enforced branch restriction.
 * @param {object} [params.queryParams={}] - Pagination and filter parameters.
 * @returns {Promise<{ items: object[], pagination: object }>} Paginated quotations.
 */
export async function listQuotations({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  if (queryParams.quotation_status) filter.quotation_status = queryParams.quotation_status;
  if (queryParams.enquiry_id) filter.enquiry_id = toObjectId(queryParams.enquiry_id);

  const dateRange = buildDateRangeFilter(queryParams);
  if (dateRange) filter.quotation_date = dateRange;

  const { page, limit, skip, sort } = parsePagination(queryParams);
  const [items, total] = await Promise.all([
    Quotation.find(filter)
      .populate({ path: 'party_id', select: 'party_name party_type GSTIN PAN email phone' })
      .populate({ path: 'enquiry_id', select: 'enquiry_number destination' })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Quotation.countDocuments(filter),
  ]);

  return {
    items: items.map((q) => q.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Retrieve a single quotation with its line items and computed cost/margin breakdown.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.quotationId - Quotation ID.
 * @param {string|null} params.branchScope - Enforced branch restriction.
 * @returns {Promise<object>} Quotation JSON with `items` and `breakdown`.
 */
export async function getQuotationById({ tenantId, quotationId, branchScope }) {
  const quotation = await Quotation.findOne({
    _id: toObjectId(quotationId),
    tenant_id: toObjectId(tenantId),
  })
    .populate({ path: 'party_id', select: 'party_name party_type GSTIN PAN email phone state state_code' })
    .populate({ path: 'enquiry_id', select: 'enquiry_number destination travel_start_date travel_end_date' });

  if (!quotation) throw new AppError('Quotation not found', 404, 'QUOTATION_NOT_FOUND');
  if (branchScope && !sameObjectId(quotation.branch_id, branchScope)) {
    throw new AppError('Forbidden: quotation belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const items = await QuotationItem.find({ quotation_id: quotation._id }).sort({ createdAt: 1 });
  const itemJsonList = items.map((i) => i.toJSON());
  const qJson = quotation.toJSON();
  return {
    ...qJson,
    items: itemJsonList,
    breakdown: computeQuotationBreakdown(qJson, itemJsonList),
  };
}

/**
 * Update a `draft` quotation in-place inside a transaction.
 * Non-draft quotations cannot be edited directly and must go through `reviseQuotation` so
 * revision history is incremented.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.quotationId - Quotation ID.
 * @param {string|null} params.branchScope - Enforced branch restriction.
 * @param {string} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Updated fields and/or replacement `items`.
 * @returns {Promise<object>} Updated quotation JSON with `items` and `breakdown`.
 */
export async function updateDraftQuotation({
  tenantId,
  quotationId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  return withTransaction(async (session) => {
    const qQuery = Quotation.findOne({ _id: toObjectId(quotationId), tenant_id: toObjectId(tenantId) });
    if (session) qQuery.session(session);
    const quotation = await qQuery;

    if (!quotation) throw new AppError('Quotation not found', 404, 'QUOTATION_NOT_FOUND');
    if (branchScope && !sameObjectId(quotation.branch_id, branchScope)) {
      throw new AppError('Forbidden: quotation belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (quotation.quotation_status !== 'draft') {
      throw new AppError(
        `Only draft quotations can be edited directly; use /revise for ${quotation.quotation_status} quotations`,
        400,
        'QUOTATION_NOT_EDITABLE'
      );
    }

    if (payload.party_id !== undefined) {
      const party = await validatePartyRef(
        tenantId,
        payload.party_id,
        ['customer', 'corporate', 'agent'],
        session
      );
      quotation.party_id = party._id;
    }

    if (payload.branch_id !== undefined) {
      const branch = await validateBranchRef(tenantId, payload.branch_id, branchScope, session);
      quotation.branch_id = branch ? branch._id : null;
    }

    if (payload.validity_date !== undefined) {
      quotation.validity_date = payload.validity_date || null;
    }
    if (payload.terms_and_conditions !== undefined) {
      quotation.terms_and_conditions = payload.terms_and_conditions;
    }
    if (payload.quotation_status === 'sent' || payload.quotation_status === 'draft') {
      quotation.quotation_status = payload.quotation_status;
    }

    const party = await validatePartyRef(tenantId, quotation.party_id, null, session);
    const settings = await getOrCreateTenantSettings(tenantId);

    if (Array.isArray(payload.items)) {
      if (payload.items.length === 0) {
        throw new AppError('Quotation must include at least one item', 400, 'VALIDATION_ERROR');
      }
      const taxCalc = calculateDocumentTaxes({
        items: payload.items.map((i) => ({ ...i, unit_price: i.selling_price ?? i.unit_price ?? 0 })),
        companyState: settings.company_state,
        companyStateCode: settings.company_state_code,
        placeOfSupply: payload.place_of_supply || quotation.place_of_supply || party.state,
        placeOfSupplyCode: party.state_code || '',
        customTaxRules: settings.tax_rules || {},
      });

      quotation.place_of_supply = taxCalc.place_of_supply;
      quotation.subtotal = taxCalc.subtotal;
      quotation.discount = taxCalc.discount_amount;
      quotation.cgst_amount = taxCalc.cgst_amount;
      quotation.sgst_amount = taxCalc.sgst_amount;
      quotation.igst_amount = taxCalc.igst_amount;
      quotation.total_tax = taxCalc.total_tax;
      quotation.total_amount = taxCalc.grand_total;

      const opts = session ? { session } : undefined;
      await QuotationItem.deleteMany({ quotation_id: quotation._id }, opts);
      await QuotationItem.insertMany(
        taxCalc.items.map((c, idx) => ({
          tenant_id: toObjectId(tenantId),
          quotation_id: quotation._id,
          enquiry_item_id: payload.items[idx].enquiry_item_id || null,
          service_type: c.service_type,
          description: String(payload.items[idx].description || '').trim(),
          quantity: c.quantity,
          cost_price: Number(payload.items[idx].cost_price ?? 0),
          selling_price: c.unit_price,
          discount: c.discount,
          tax_rate: c.tax_rate,
          cgst_amount: c.cgst_amount,
          sgst_amount: c.sgst_amount,
          igst_amount: c.igst_amount,
          tax_amount: c.tax_amount,
          total_amount: c.line_total,
        })),
        opts
      );
    }

    await quotation.save(session ? { session } : undefined);

    await recordAuditLog({
      tenantId,
      branchId: quotation.branch_id,
      userId: actorUserId,
      module: 'travel_operations',
      action: 'update_quotation',
      entityType: 'Quotation',
      entityId: quotation._id,
      summary: `Updated draft quotation ${quotation.quotation_number}`,
      session,
    });

    const latestItems = await QuotationItem.find({ quotation_id: quotation._id }).sort({ createdAt: 1 });
    const itemJsonList = latestItems.map((i) => i.toJSON());
    const qJson = quotation.toJSON();
    return {
      ...qJson,
      items: itemJsonList,
      breakdown: computeQuotationBreakdown(qJson, itemJsonList),
    };
  });
}

/**
 * Revise any non-converted quotation inside a transaction, recalculating taxes if items are
 * provided, incrementing `revision_number`, and setting `quotation_status` to `revised`.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.quotationId - Quotation ID.
 * @param {string|null} params.branchScope - Enforced branch restriction.
 * @param {string} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Revised items, validity date, and/or terms.
 * @returns {Promise<object>} Revised quotation JSON with `items` and `breakdown`.
 */
export async function reviseQuotation({ tenantId, quotationId, branchScope, actorUserId, payload = {} }) {
  return withTransaction(async (session) => {
    const qQuery = Quotation.findOne({ _id: toObjectId(quotationId), tenant_id: toObjectId(tenantId) });
    if (session) qQuery.session(session);
    const quotation = await qQuery;

    if (!quotation) throw new AppError('Quotation not found', 404, 'QUOTATION_NOT_FOUND');
    if (branchScope && !sameObjectId(quotation.branch_id, branchScope)) {
      throw new AppError('Forbidden: quotation belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (quotation.quotation_status === 'converted') {
      throw new AppError('Converted quotation cannot be revised', 400, 'QUOTATION_LOCKED');
    }

    const party = await validatePartyRef(tenantId, quotation.party_id, null, session);
    const settings = await getOrCreateTenantSettings(tenantId);
    const items = payload.items;

    if (Array.isArray(items) && items.length > 0) {
      const taxCalc = calculateDocumentTaxes({
        items: items.map((i) => ({ ...i, unit_price: i.selling_price ?? i.unit_price ?? 0 })),
        companyState: settings.company_state,
        companyStateCode: settings.company_state_code,
        placeOfSupply: payload.place_of_supply || quotation.place_of_supply || party.state,
        placeOfSupplyCode: party.state_code || '',
        customTaxRules: settings.tax_rules || {},
      });

      quotation.subtotal = taxCalc.subtotal;
      quotation.discount = taxCalc.discount_amount;
      quotation.cgst_amount = taxCalc.cgst_amount;
      quotation.sgst_amount = taxCalc.sgst_amount;
      quotation.igst_amount = taxCalc.igst_amount;
      quotation.total_tax = taxCalc.total_tax;
      quotation.total_amount = taxCalc.grand_total;

      const opts = session ? { session } : undefined;
      await QuotationItem.deleteMany({ quotation_id: quotation._id }, opts);
      await QuotationItem.insertMany(
        taxCalc.items.map((c, idx) => ({
          tenant_id: toObjectId(tenantId),
          quotation_id: quotation._id,
          enquiry_item_id: items[idx].enquiry_item_id || null,
          service_type: c.service_type,
          description: String(items[idx].description || '').trim(),
          quantity: c.quantity,
          cost_price: Number(items[idx].cost_price ?? 0),
          selling_price: c.unit_price,
          discount: c.discount,
          tax_rate: c.tax_rate,
          cgst_amount: c.cgst_amount,
          sgst_amount: c.sgst_amount,
          igst_amount: c.igst_amount,
          tax_amount: c.tax_amount,
          total_amount: c.line_total,
        })),
        opts
      );
    }

    if (payload.terms_and_conditions !== undefined) {
      quotation.terms_and_conditions = payload.terms_and_conditions;
    }
    if (payload.validity_date !== undefined) {
      quotation.validity_date = payload.validity_date;
    }

    quotation.revision_number += 1;
    quotation.quotation_status = 'revised';
    await quotation.save(session ? { session } : undefined);

    await recordAuditLog({
      tenantId,
      branchId: quotation.branch_id,
      userId: actorUserId,
      module: 'travel_operations',
      action: 'revise_quotation',
      entityType: 'Quotation',
      entityId: quotation._id,
      summary: `Revised quotation ${quotation.quotation_number} (Rev ${quotation.revision_number})`,
      session,
    });

    const latestItems = await QuotationItem.find({ quotation_id: quotation._id }).sort({ createdAt: 1 });
    const itemJsonList = latestItems.map((i) => i.toJSON());
    const qJson = quotation.toJSON();
    return {
      ...qJson,
      items: itemJsonList,
      breakdown: computeQuotationBreakdown(qJson, itemJsonList),
    };
  });
}

/**
 * Transition a quotation's status according to `ALLOWED_QUOTATION_TRANSITIONS`, recording
 * `approved_by` and `approved_at` when marked `approved`.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.quotationId - Quotation ID.
 * @param {string|null} params.branchScope - Enforced branch restriction.
 * @param {string} params.actorUserId - Acting user ID.
 * @param {string} params.status - Target quotation status.
 * @returns {Promise<object>} Updated quotation JSON.
 */
export async function updateQuotationStatus({
  tenantId,
  quotationId,
  branchScope,
  actorUserId,
  status,
}) {
  const quotation = await Quotation.findOne({
    _id: toObjectId(quotationId),
    tenant_id: toObjectId(tenantId),
  });
  if (!quotation) throw new AppError('Quotation not found', 404, 'QUOTATION_NOT_FOUND');
  if (branchScope && !sameObjectId(quotation.branch_id, branchScope)) {
    throw new AppError('Forbidden: quotation belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const allowed = ALLOWED_QUOTATION_TRANSITIONS[quotation.quotation_status] || [];
  if (!allowed.includes(status)) {
    throw new AppError(
      `Invalid quotation status transition from "${quotation.quotation_status}" to "${status}"`,
      400,
      'INVALID_STATUS_TRANSITION'
    );
  }

  quotation.quotation_status = status;
  if (status === 'approved') {
    quotation.approved_by = toObjectId(actorUserId);
    quotation.approved_at = new Date();
  }
  await quotation.save();

  await recordAuditLog({
    tenantId,
    branchId: quotation.branch_id,
    userId: actorUserId,
    module: 'travel_operations',
    action: `quotation_${status}`,
    entityType: 'Quotation',
    entityId: quotation._id,
    summary: `Quotation ${quotation.quotation_number} marked as ${status}`,
  });

  return quotation.toJSON();
}

/**
 * Convert an `approved` quotation into a confirmed `Booking` and `BookingService` line items
 * inside a single database transaction.
 * Locks the quotation as `converted`, marks any linked enquiry as `converted`, copies travel
 * dates/destination/assigned staff from the enquiry if omitted, and emits a notification.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.quotationId - Approved Quotation ID.
 * @param {string|null} params.branchScope - Enforced branch restriction.
 * @param {string} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Optional overrides (`booking_date`, travel dates, `destination`, `notes`).
 * @returns {Promise<{ booking: object, services: object[] }>} Created booking and services.
 */
export async function convertQuotationToBooking({
  tenantId,
  quotationId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  return withTransaction(async (session) => {
    const qQuery = Quotation.findOne({ _id: toObjectId(quotationId), tenant_id: toObjectId(tenantId) });
    if (session) qQuery.session(session);
    const quotation = await qQuery;

    if (!quotation) throw new AppError('Quotation not found', 404, 'QUOTATION_NOT_FOUND');
    if (branchScope && !sameObjectId(quotation.branch_id, branchScope)) {
      throw new AppError('Forbidden: quotation belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (quotation.quotation_status !== 'approved') {
      throw new AppError(
        'Only an approved quotation can be converted to a booking',
        400,
        'QUOTATION_NOT_APPROVED'
      );
    }

    const qItemsQuery = QuotationItem.find({ quotation_id: quotation._id });
    if (session) qItemsQuery.session(session);
    const quotationItems = await qItemsQuery;

    const settings = await getOrCreateTenantSettings(tenantId);
    const bookingPrefix = settings.number_prefixes?.booking || 'BKG-';
    const bookingNumber = await generateDocumentNumber(tenantId, 'booking', bookingPrefix, session);

    let enquiry = null;
    if (quotation.enquiry_id) {
      const eqQuery = Enquiry.findOne({ _id: quotation.enquiry_id, tenant_id: toObjectId(tenantId) });
      if (session) eqQuery.session(session);
      enquiry = await eqQuery;
    }

    const createOpts = session ? { session } : undefined;
    const [booking] = await Booking.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          branch_id: quotation.branch_id,
          booking_number: bookingNumber,
          party_id: quotation.party_id,
          enquiry_id: quotation.enquiry_id,
          quotation_id: quotation._id,
          assigned_employee_id: enquiry?.assigned_employee_id || null,
          booking_date: payload.booking_date || new Date(),
          travel_start_date: payload.travel_start_date || enquiry?.travel_start_date || null,
          travel_end_date: payload.travel_end_date || enquiry?.travel_end_date || null,
          destination: payload.destination || enquiry?.destination || '',
          booking_status: 'confirmed',
          subtotal: quotation.subtotal,
          discount: quotation.discount,
          taxes: quotation.total_tax,
          total_amount: quotation.total_amount,
          amount_paid: 0,
          balance_amount: quotation.total_amount,
          notes: payload.notes || '',
          status_history: [
            {
              status: 'confirmed',
              changed_at: new Date(),
              changed_by: toObjectId(actorUserId),
              remark: `Converted from Quotation ${quotation.quotation_number}`,
            },
          ],
          created_by: toObjectId(actorUserId),
        },
      ],
      createOpts
    );

    const services = await BookingService.insertMany(
      quotationItems.map((qi) => ({
        tenant_id: toObjectId(tenantId),
        booking_id: booking._id,
        quotation_item_id: qi._id,
        service_type: qi.service_type,
        description: qi.description,
        quantity: qi.quantity,
        cost_price: qi.cost_price,
        selling_price: qi.selling_price,
        discount: qi.discount,
        tax_rate: qi.tax_rate,
        tax_amount: qi.tax_amount,
        total_amount: qi.total_amount,
        service_status: 'confirmed',
      })),
      createOpts
    );

    quotation.quotation_status = 'converted';
    await quotation.save(createOpts);

    if (enquiry && enquiry.enquiry_status !== 'converted') {
      enquiry.enquiry_status = 'converted';
      await enquiry.save(createOpts);
    }

    await recordAuditLog({
      tenantId,
      branchId: booking.branch_id,
      userId: actorUserId,
      module: 'travel_operations',
      action: 'convert_quotation_to_booking',
      entityType: 'Booking',
      entityId: booking._id,
      summary: `Converted quotation ${quotation.quotation_number} to booking ${booking.booking_number}`,
      session,
    });

    await createNotification({
      tenantId,
      branchId: booking.branch_id,
      module: 'travel_operations',
      type: 'success',
      title: 'Quotation Converted to Booking',
      message: `Booking ${booking.booking_number} created from ${quotation.quotation_number}`,
      entityType: 'Booking',
      entityId: booking._id,
      session,
    });

    return {
      booking: booking.toJSON(),
      services: services.map((s) => s.toJSON()),
    };
  });
}

/**
 * Render a downloadable PDF quotation document for a tenant-scoped quotation.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.quotationId - Quotation ID.
 * @param {string|null} params.branchScope - Enforced branch restriction.
 * @returns {Promise<{ buffer: Buffer, filename: string }>} PDF buffer and filename.
 */
export async function buildQuotationPdf({ tenantId, quotationId, branchScope }) {
  const quotation = await getQuotationById({ tenantId, quotationId, branchScope });
  const [tenant, branch, party] = await Promise.all([
    Tenant.findOne({ _id: toObjectId(tenantId) }),
    quotation.branch_id
      ? Branch.findOne({ _id: quotation.branch_id, tenant_id: toObjectId(tenantId) })
      : null,
    Party.findOne({
      _id: quotation.party_id?.party_id || quotation.party_id,
      tenant_id: toObjectId(tenantId),
    }),
  ]);

  const buffer = await generateQuotationPdf({
    tenant: tenant?.toJSON(),
    branch: branch?.toJSON() || null,
    quotation,
    items: quotation.items || [],
    party: party?.toJSON() || quotation.party_id,
  });

  return {
    buffer,
    filename: `${quotation.quotation_number}.pdf`,
  };
}

/**
 * Delete a `draft` quotation and its line items inside a transaction, ensuring it is not
 * linked to any existing booking.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.quotationId - Draft Quotation ID.
 * @param {string|null} params.branchScope - Enforced branch restriction.
 * @param {string} params.actorUserId - Acting user ID.
 * @returns {Promise<{ deleted: boolean, quotation_id: string }>} Deletion confirmation.
 */
export async function deleteDraftQuotation({
  tenantId,
  quotationId,
  branchScope,
  actorUserId,
}) {
  return withTransaction(async (session) => {
    const q = Quotation.findOne({ _id: toObjectId(quotationId), tenant_id: toObjectId(tenantId) });
    if (session) q.session(session);
    const quotation = await q;

    if (!quotation) throw new AppError('Quotation not found', 404, 'QUOTATION_NOT_FOUND');
    if (branchScope && !sameObjectId(quotation.branch_id, branchScope)) {
      throw new AppError('Forbidden: quotation belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (quotation.quotation_status !== 'draft') {
      throw new AppError(
        `Only draft quotations can be deleted (current status: "${quotation.quotation_status}")`,
        400,
        'QUOTATION_NOT_DELETABLE'
      );
    }

    const bq = Booking.findOne({ tenant_id: toObjectId(tenantId), quotation_id: quotation._id });
    if (session) bq.session(session);
    const linkedBooking = await bq;
    if (linkedBooking) {
      throw new AppError('Cannot delete quotation linked to a booking', 409, 'QUOTATION_HAS_BOOKING');
    }

    const opts = session ? { session } : undefined;
    await QuotationItem.deleteMany({ quotation_id: quotation._id }, opts);
    await Quotation.deleteOne({ _id: quotation._id }, opts);

    await recordAuditLog({
      tenantId,
      branchId: quotation.branch_id,
      userId: actorUserId,
      module: 'travel_operations',
      action: 'delete_draft_quotation',
      entityType: 'Quotation',
      entityId: quotation._id,
      summary: `Deleted draft quotation ${quotation.quotation_number}`,
      session,
    });

    return { deleted: true, quotation_id: quotation._id };
  });
}
