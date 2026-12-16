import { AppError } from '../../utils/AppError.js';
import { buildDateRangeFilter } from '../../utils/financialYear.js';
import { sameObjectId, toObjectId } from '../../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { generateDocumentNumber } from '../../utils/sequence.js';
import {
  validateBranchRef,
  validateEmployeeRef,
  validatePartyRef,
} from '../../utils/tenantRefs.js';
import { withTransaction } from '../../utils/withTransaction.js';
import { recordAuditLog } from '../auditLogs/auditLog.service.js';
import { getOrCreateTenantSettings } from '../settings/setting.service.js';
import { Enquiry } from './enquiry.model.js';
import { EnquiryItem } from './enquiryItem.model.js';

const ALLOWED_TRANSITIONS = {
  new: ['in_progress', 'quoted', 'lost', 'cancelled'],
  in_progress: ['quoted', 'converted', 'lost', 'cancelled'],
  quoted: ['converted', 'lost', 'cancelled', 'in_progress'],
  converted: [],
  lost: ['in_progress'],
  cancelled: [],
};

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

export async function listEnquiries({ tenantId, branchScope, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (branchScope) filter.branch_id = toObjectId(branchScope);
  else if (queryParams.branch_id) filter.branch_id = toObjectId(queryParams.branch_id);

  if (queryParams.enquiry_status) filter.enquiry_status = queryParams.enquiry_status;
  if (queryParams.party_id) filter.party_id = toObjectId(queryParams.party_id);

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
