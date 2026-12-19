/**
 * @fileoverview Travel Enquiry service managing lead capture, line-item travel
 * requirements, budget normalization (`TOTAL_TRIP` vs. `PER_PERSON`), state-machine
 * status transitions, branch scoping, and safe draft deletion.
 */
import { AppError } from '../utils/AppError.js';
import { buildDateRangeFilter } from '../utils/financialYear.js';
import { sameObjectId, toObjectId } from '../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { generateDocumentNumber } from '../utils/sequence.js';
import {
  validateBranchRef,
  validateEmployeeRef,
  validatePartyRef,
} from '../utils/tenantRefs.js';
import { withTransaction } from '../utils/withTransaction.js';
import { recordAuditLog } from './auditLog.service.js';
import { getOrCreateTenantSettings } from './setting.service.js';
import { Booking } from '../models/booking.model.js';
import { Enquiry } from '../models/enquiry.model.js';
import { EnquiryItem } from '../models/enquiryItem.model.js';
import { Quotation } from '../models/quotation.model.js';
import { QuotationItem } from '../models/quotationItem.model.js';

const ALLOWED_TRANSITIONS = {
  new: ['in_progress', 'quoted', 'lost', 'cancelled'],
  in_progress: ['quoted', 'converted', 'lost', 'cancelled'],
  quoted: ['converted', 'lost', 'cancelled', 'in_progress'],
  converted: [],
  lost: ['in_progress'],
  cancelled: [],
};

const ALLOWED_BUDGET_TYPES = ['TOTAL_TRIP', 'PER_PERSON'];

/**
 * Validates and normalizes `estimatedBudget` and `budgetType` together so a numeric
 * budget is always paired with an explicit `TOTAL_TRIP` or `PER_PERSON` basis.
 *
 * @param {number|string|null|undefined} estimatedBudgetInput - Candidate budget amount.
 * @param {string|null|undefined} budgetTypeInput - Candidate budget basis.
 * @returns {{estimatedBudget: number|null, budgetType: string|null}} Normalized pair.
 */
function normalizeAndValidateBudget(estimatedBudgetInput, budgetTypeInput) {
  const hasBudget =
    estimatedBudgetInput !== undefined &&
    estimatedBudgetInput !== null &&
    String(estimatedBudgetInput).trim() !== '';

  const rawType =
    budgetTypeInput === undefined || budgetTypeInput === null
      ? ''
      : String(budgetTypeInput).trim().toUpperCase();

  if (!hasBudget) {
    if (rawType && !ALLOWED_BUDGET_TYPES.includes(rawType)) {
      throw new AppError('budgetType must be TOTAL_TRIP or PER_PERSON', 400, 'VALIDATION_ERROR');
    }
    return { estimatedBudget: null, budgetType: null };
  }

  const amount = Number(estimatedBudgetInput);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError(
      'Estimated budget must be a valid positive number greater than 0',
      400,
      'VALIDATION_ERROR'
    );
  }

  if (!rawType) {
    throw new AppError(
      'Budget type (TOTAL_TRIP or PER_PERSON) is required when estimated budget is provided',
      400,
      'VALIDATION_ERROR'
    );
  }
  if (!ALLOWED_BUDGET_TYPES.includes(rawType)) {
    throw new AppError('budgetType must be TOTAL_TRIP or PER_PERSON', 400, 'VALIDATION_ERROR');
  }

  return {
    estimatedBudget: Math.round(amount * 100) / 100,
    budgetType: rawType,
  };
}

/**
 * Creates a new travel enquiry and its optional requirement items inside an atomic
 * transaction, validating tenant-scoped party, branch, and employee references.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Enquiry header fields and `items[]`.
 * @returns {Promise<object>} Created Enquiry with nested `items`.
 */
export async function createEnquiry({
  tenantId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  const {
    party_id,
    branch_id = null,
    assigned_employee_id = null,
    items = [],
  } = payload;

  if (!party_id) {
    throw new AppError('party_id is required', 400, 'VALIDATION_ERROR');
  }

  return withTransaction(async (session) => {
    const party = await validatePartyRef(
      tenantId,
      party_id,
      ['customer', 'corporate', 'agent'],
      session
    );
    const branch = await validateBranchRef(tenantId, branch_id, branchScope, session);
    const employee = await validateEmployeeRef(tenantId, assigned_employee_id, session);
    const settings = await getOrCreateTenantSettings(tenantId);
    const { estimatedBudget, budgetType } = normalizeAndValidateBudget(
      payload.estimatedBudget,
      payload.budgetType
    );
    const prefix = settings.number_prefixes?.enquiry || 'ENQ-';
    const enquiryNumber = await generateDocumentNumber(tenantId, 'enquiry', prefix, session);

    const createOpts = session ? { session } : undefined;
    const [enquiry] = await Enquiry.create(
      [
        {
          tenant_id: toObjectId(tenantId),
          branch_id: branch ? branch._id : null,
          enquiry_number: enquiryNumber,
          party_id: party._id,
          assigned_employee_id: employee ? employee._id : null,
          enquiry_date: payload.enquiry_date || new Date(),
          travel_start_date: payload.travel_start_date || null,
          travel_end_date: payload.travel_end_date || null,
          destination: payload.destination || '',
          adult_count: Number(payload.adult_count ?? 1),
          child_count: Number(payload.child_count ?? 0),
          infant_count: Number(payload.infant_count ?? 0),
          estimatedBudget,
          budgetType,
          enquiry_status: 'new',
          notes: payload.notes || '',
          created_by: toObjectId(actorUserId),
        },
      ],
      createOpts
    );

    let createdItems = [];
    if (Array.isArray(items) && items.length > 0) {
      const itemDocs = items.map((item) => ({
        tenant_id: toObjectId(tenantId),
        enquiry_id: enquiry._id,
        service_type: item.service_type || 'Other',
        description: item.description || item.service_type || 'Travel requirement',
        origin: item.origin || '',
        destination: item.destination || payload.destination || '',
        check_in_date: item.check_in_date || null,
        check_out_date: item.check_out_date || null,
        quantity: Number(item.quantity ?? 1),
        preferences: item.preferences || {},
      }));
      createdItems = await EnquiryItem.insertMany(itemDocs, createOpts);
    }

    await recordAuditLog({
      tenantId,
      branchId: branch?._id || null,
      userId: actorUserId,
      module: 'travel_operations',
      action: 'create_enquiry',
      entityType: 'Enquiry',
      entityId: enquiry._id,
      summary: `Created enquiry ${enquiry.enquiry_number}`,
      session,
    });

    return {
      ...enquiry.toJSON(),
      items: createdItems.map((i) => i.toJSON()),
    };
  });
}

/**
 * Lists paginated enquiries for a tenant, honoring `branchScope` and supporting filters
 * for `branch_id`, `enquiry_status`, `party_id`, `budget_type` (including `UNSPECIFIED`),
 * `min_budget`/`max_budget`, and enquiry date range.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {object} [params.queryParams={}] - Pagination and filter parameters.
 * @returns {Promise<{items: Array<object>, pagination: object}>} Paginated Enquiry records.
 */
export async function listEnquiries({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  else if (queryParams.branch_id) filter.branch_id = toObjectId(queryParams.branch_id);

  if (queryParams.enquiry_status) filter.enquiry_status = queryParams.enquiry_status;
  if (queryParams.party_id) filter.party_id = toObjectId(queryParams.party_id);

  if (queryParams.budget_type) {
    const bt = String(queryParams.budget_type).trim().toUpperCase();
    if (bt === 'UNSPECIFIED') {
      filter.estimatedBudget = null;
    } else if (ALLOWED_BUDGET_TYPES.includes(bt)) {
      filter.budgetType = bt;
    }
  }

  const hasMinBudget =
    queryParams.min_budget !== undefined &&
    queryParams.min_budget !== null &&
    String(queryParams.min_budget).trim() !== '';
  const hasMaxBudget =
    queryParams.max_budget !== undefined &&
    queryParams.max_budget !== null &&
    String(queryParams.max_budget).trim() !== '';
  if (hasMinBudget || hasMaxBudget) {
    const range = {};
    if (hasMinBudget && Number.isFinite(Number(queryParams.min_budget))) {
      range.$gte = Number(queryParams.min_budget);
    }
    if (hasMaxBudget && Number.isFinite(Number(queryParams.max_budget))) {
      range.$lte = Number(queryParams.max_budget);
    }
    if (Object.keys(range).length > 0) {
      filter.estimatedBudget = range;
    }
  }

  const dateRange = buildDateRangeFilter(queryParams);
  if (dateRange) filter.enquiry_date = dateRange;

  const { page, limit, skip, sort } = parsePagination(queryParams);
  const [items, total] = await Promise.all([
    Enquiry.find(filter)
      .populate({ path: 'party_id', select: 'party_name party_type phone email' })
      .populate({ path: 'assigned_employee_id', select: 'employee_code employee_name' })
      .populate({ path: 'branch_id', select: 'branch_code branch_name' })
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Enquiry.countDocuments(filter),
  ]);

  return {
    items: items.map((e) => e.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Retrieves an enquiry by ID along with its ordered `EnquiryItem` list, enforcing
 * branch scope for branch-restricted callers.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.enquiryId - Enquiry identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @returns {Promise<object>} Hydrated Enquiry object with `items`.
 */
export async function getEnquiryById({ tenantId, enquiryId, branchScope }) {
  const enquiry = await Enquiry.findOne({
    _id: toObjectId(enquiryId),
    tenant_id: toObjectId(tenantId),
  })
    .populate({ path: 'party_id', select: 'party_name party_type phone email state state_code' })
    .populate({ path: 'assigned_employee_id', select: 'employee_code employee_name' })
    .populate({ path: 'branch_id', select: 'branch_code branch_name' });

  if (!enquiry) {
    throw new AppError('Enquiry not found', 404, 'ENQUIRY_NOT_FOUND');
  }
  if (branchScope && !sameObjectId(enquiry.branch_id?._id || enquiry.branch_id, branchScope)) {
    throw new AppError('Forbidden: enquiry belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const items = await EnquiryItem.find({ enquiry_id: enquiry._id }).sort({ createdAt: 1 });
  return {
    ...enquiry.toJSON(),
    items: items.map((i) => i.toJSON()),
  };
}

/**
 * Appends a travel requirement line item to an existing enquiry after verifying branch access.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.enquiryId - Enquiry identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {object} [params.payload={}] - Enquiry item fields.
 * @returns {Promise<object>} Created EnquiryItem object.
 */
export async function addEnquiryItem({ tenantId, enquiryId, branchScope, payload = {} }) {
  const enquiry = await Enquiry.findOne({
    _id: toObjectId(enquiryId),
    tenant_id: toObjectId(tenantId),
  });
  if (!enquiry) throw new AppError('Enquiry not found', 404, 'ENQUIRY_NOT_FOUND');
  if (branchScope && !sameObjectId(enquiry.branch_id, branchScope)) {
    throw new AppError('Forbidden: enquiry belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const item = await EnquiryItem.create({
    tenant_id: toObjectId(tenantId),
    enquiry_id: enquiry._id,
    service_type: payload.service_type || 'Other',
    description: payload.description || payload.service_type || 'Travel requirement',
    origin: payload.origin || '',
    destination: payload.destination || enquiry.destination || '',
    check_in_date: payload.check_in_date || null,
    check_out_date: payload.check_out_date || null,
    quantity: Number(payload.quantity ?? 1),
    preferences: payload.preferences || {},
  });

  return item.toJSON();
}

/**
 * Updates enquiry metadata, assigned employee, and paired budget/budgetType fields
 * while preserving the existing budget or type when only one property is supplied.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.enquiryId - Enquiry identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Updated enquiry fields.
 * @returns {Promise<object>} Updated Enquiry object.
 */
export async function updateEnquiry({ tenantId, enquiryId, branchScope, actorUserId, payload = {} }) {
  const enquiry = await Enquiry.findOne({
    _id: toObjectId(enquiryId),
    tenant_id: toObjectId(tenantId),
  });
  if (!enquiry) throw new AppError('Enquiry not found', 404, 'ENQUIRY_NOT_FOUND');
  if (branchScope && !sameObjectId(enquiry.branch_id, branchScope)) {
    throw new AppError('Forbidden: enquiry belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  if (payload.assigned_employee_id !== undefined) {
    const emp = await validateEmployeeRef(tenantId, payload.assigned_employee_id);
    enquiry.assigned_employee_id = emp ? emp._id : null;
  }

  const allowed = [
    'travel_start_date',
    'travel_end_date',
    'destination',
    'adult_count',
    'child_count',
    'infant_count',
    'notes',
  ];
  for (const field of allowed) {
    if (payload[field] !== undefined) enquiry[field] = payload[field];
  }

  const hasBudgetProp = Object.prototype.hasOwnProperty.call(payload, 'estimatedBudget');
  const hasTypeProp = Object.prototype.hasOwnProperty.call(payload, 'budgetType');
  if (hasBudgetProp || hasTypeProp) {
    const budgetEmptyInPayload =
      hasBudgetProp &&
      (payload.estimatedBudget === null ||
        payload.estimatedBudget === undefined ||
        String(payload.estimatedBudget).trim() === '');

    const nextBudget = hasBudgetProp ? payload.estimatedBudget : enquiry.estimatedBudget;
    const nextType = budgetEmptyInPayload
      ? hasTypeProp && payload.budgetType
        ? payload.budgetType
        : null
      : hasTypeProp
      ? payload.budgetType
      : enquiry.budgetType;

    const { estimatedBudget, budgetType } = normalizeAndValidateBudget(nextBudget, nextType);
    enquiry.estimatedBudget = estimatedBudget;
    enquiry.budgetType = budgetType;
  }

  await enquiry.save();
  await recordAuditLog({
    tenantId,
    branchId: enquiry.branch_id,
    userId: actorUserId,
    module: 'travel_operations',
    action: 'update_enquiry',
    entityType: 'Enquiry',
    entityId: enquiry._id,
    summary: `Updated enquiry ${enquiry.enquiry_number}`,
  });

  return enquiry.toJSON();
}

/**
 * Transitions an enquiry's status along `ALLOWED_TRANSITIONS` and records an audit log.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.enquiryId - Enquiry identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {string} params.status - Target enquiry status.
 * @returns {Promise<object>} Updated Enquiry object.
 */
export async function updateEnquiryStatus({ tenantId, enquiryId, branchScope, actorUserId, status }) {
  const enquiry = await Enquiry.findOne({
    _id: toObjectId(enquiryId),
    tenant_id: toObjectId(tenantId),
  });
  if (!enquiry) throw new AppError('Enquiry not found', 404, 'ENQUIRY_NOT_FOUND');
  if (branchScope && !sameObjectId(enquiry.branch_id, branchScope)) {
    throw new AppError('Forbidden: enquiry belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }

  const allowedNext = ALLOWED_TRANSITIONS[enquiry.enquiry_status] || [];
  if (!allowedNext.includes(status)) {
    throw new AppError(
      `Invalid enquiry status transition from "${enquiry.enquiry_status}" to "${status}"`,
      400,
      'INVALID_STATUS_TRANSITION'
    );
  }

  enquiry.enquiry_status = status;
  await enquiry.save();

  await recordAuditLog({
    tenantId,
    branchId: enquiry.branch_id,
    userId: actorUserId,
    module: 'travel_operations',
    action: 'update_enquiry_status',
    entityType: 'Enquiry',
    entityId: enquiry._id,
    summary: `Changed enquiry ${enquiry.enquiry_number} status to ${status}`,
  });

  return enquiry.toJSON();
}

/**
 * Updates an individual requirement item on an unlocked (non-converted, non-cancelled)
 * enquiry and records an audit log.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.enquiryId - Enquiry identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.itemId - EnquiryItem identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - Item fields to update.
 * @returns {Promise<object>} Updated EnquiryItem object.
 */
export async function updateEnquiryItem({
  tenantId,
  enquiryId,
  itemId,
  branchScope,
  actorUserId,
  payload = {},
}) {
  const enquiry = await Enquiry.findOne({
    _id: toObjectId(enquiryId),
    tenant_id: toObjectId(tenantId),
  });
  if (!enquiry) throw new AppError('Enquiry not found', 404, 'ENQUIRY_NOT_FOUND');
  if (branchScope && !sameObjectId(enquiry.branch_id, branchScope)) {
    throw new AppError('Forbidden: enquiry belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  if (['converted', 'cancelled'].includes(enquiry.enquiry_status)) {
    throw new AppError(
      `Cannot edit items on an enquiry with status "${enquiry.enquiry_status}"`,
      400,
      'ENQUIRY_LOCKED'
    );
  }

  const item = await EnquiryItem.findOne({
    _id: toObjectId(itemId),
    enquiry_id: enquiry._id,
  });
  if (!item) throw new AppError('Enquiry item not found', 404, 'ENQUIRY_ITEM_NOT_FOUND');

  const allowedFields = [
    'service_type',
    'description',
    'origin',
    'destination',
    'check_in_date',
    'check_out_date',
    'quantity',
    'preferences',
  ];
  for (const field of allowedFields) {
    if (payload[field] !== undefined) {
      item[field] = field === 'quantity' ? Number(payload[field]) : payload[field];
    }
  }
  item.tenant_id = toObjectId(tenantId);
  await item.save();

  await recordAuditLog({
    tenantId,
    branchId: enquiry.branch_id,
    userId: actorUserId,
    module: 'travel_operations',
    action: 'update_enquiry_item',
    entityType: 'EnquiryItem',
    entityId: item._id,
    summary: `Updated item on enquiry ${enquiry.enquiry_number}`,
  });

  return item.toJSON();
}

/**
 * Deletes an item from an unlocked enquiry, rejecting deletion if a `QuotationItem`
 * already references it so downstream quotation lineage remains intact.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.enquiryId - Enquiry identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.itemId - EnquiryItem identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @returns {Promise<{deleted: boolean, enquiry_item_id: object}>} Deletion confirmation.
 */
export async function deleteEnquiryItem({
  tenantId,
  enquiryId,
  itemId,
  branchScope,
  actorUserId,
}) {
  const enquiry = await Enquiry.findOne({
    _id: toObjectId(enquiryId),
    tenant_id: toObjectId(tenantId),
  });
  if (!enquiry) throw new AppError('Enquiry not found', 404, 'ENQUIRY_NOT_FOUND');
  if (branchScope && !sameObjectId(enquiry.branch_id, branchScope)) {
    throw new AppError('Forbidden: enquiry belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
  }
  if (['converted', 'cancelled'].includes(enquiry.enquiry_status)) {
    throw new AppError(
      `Cannot delete items on an enquiry with status "${enquiry.enquiry_status}"`,
      400,
      'ENQUIRY_LOCKED'
    );
  }

  const item = await EnquiryItem.findOne({
    _id: toObjectId(itemId),
    enquiry_id: enquiry._id,
  });
  if (!item) throw new AppError('Enquiry item not found', 404, 'ENQUIRY_ITEM_NOT_FOUND');

  const linkedQuoteItem = await QuotationItem.findOne({ enquiry_item_id: item._id });
  if (linkedQuoteItem) {
    throw new AppError(
      'Cannot delete enquiry item referenced by an existing quotation item',
      409,
      'ENQUIRY_ITEM_IN_USE'
    );
  }

  await EnquiryItem.deleteOne({ _id: item._id });

  await recordAuditLog({
    tenantId,
    branchId: enquiry.branch_id,
    userId: actorUserId,
    module: 'travel_operations',
    action: 'delete_enquiry_item',
    entityType: 'EnquiryItem',
    entityId: item._id,
    summary: `Deleted item from enquiry ${enquiry.enquiry_number}`,
  });

  return { deleted: true, enquiry_item_id: item._id };
}

/**
 * Atomically deletes an open (`new` or `in_progress`) enquiry and all its child items,
 * blocking deletion if any quotation or booking has already been linked to it.
 *
 * @param {object} params
 * @param {string|import('mongoose').Types.ObjectId} params.tenantId - Tenant identifier.
 * @param {string|import('mongoose').Types.ObjectId} params.enquiryId - Enquiry identifier.
 * @param {string|import('mongoose').Types.ObjectId|null} params.branchScope - Optional branch restriction.
 * @param {string|import('mongoose').Types.ObjectId} params.actorUserId - Acting user ID.
 * @returns {Promise<{deleted: boolean, enquiry_id: object}>} Deletion confirmation.
 */
export async function deleteDraftEnquiry({
  tenantId,
  enquiryId,
  branchScope,
  actorUserId,
}) {
  return withTransaction(async (session) => {
    const eq = Enquiry.findOne({ _id: toObjectId(enquiryId), tenant_id: toObjectId(tenantId) });
    if (session) eq.session(session);
    const enquiry = await eq;

    if (!enquiry) throw new AppError('Enquiry not found', 404, 'ENQUIRY_NOT_FOUND');
    if (branchScope && !sameObjectId(enquiry.branch_id, branchScope)) {
      throw new AppError('Forbidden: enquiry belongs to another branch', 403, 'BRANCH_ACCESS_DENIED');
    }
    if (!['new', 'in_progress'].includes(enquiry.enquiry_status)) {
      throw new AppError(
        `Only draft/open enquiries ("new" or "in_progress") can be deleted (current status: "${enquiry.enquiry_status}")`,
        400,
        'ENQUIRY_NOT_DELETABLE'
      );
    }

    const [linkedQuotation, linkedBooking] = await Promise.all([
      (session
        ? Quotation.findOne({ tenant_id: toObjectId(tenantId), enquiry_id: enquiry._id }).session(session)
        : Quotation.findOne({ tenant_id: toObjectId(tenantId), enquiry_id: enquiry._id })),
      (session
        ? Booking.findOne({ tenant_id: toObjectId(tenantId), enquiry_id: enquiry._id }).session(session)
        : Booking.findOne({ tenant_id: toObjectId(tenantId), enquiry_id: enquiry._id })),
    ]);

    if (linkedQuotation || linkedBooking) {
      throw new AppError(
        'Cannot delete enquiry that is already linked to a quotation or booking',
        409,
        'ENQUIRY_HAS_DOWNSTREAM_RECORDS'
      );
    }

    const opts = session ? { session } : undefined;
    await EnquiryItem.deleteMany({ enquiry_id: enquiry._id }, opts);
    await Enquiry.deleteOne({ _id: enquiry._id }, opts);

    await recordAuditLog({
      tenantId,
      branchId: enquiry.branch_id,
      userId: actorUserId,
      module: 'travel_operations',
      action: 'delete_draft_enquiry',
      entityType: 'Enquiry',
      entityId: enquiry._id,
      summary: `Deleted draft enquiry ${enquiry.enquiry_number}`,
      session,
    });

    return { deleted: true, enquiry_id: enquiry._id };
  });
}
