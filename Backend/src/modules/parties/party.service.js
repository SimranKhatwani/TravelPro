import { AppError } from '../../utils/AppError.js';
import { toObjectId } from '../../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { recordAuditLog } from '../auditLogs/auditLog.service.js';
import { Party } from './party.model.js';

export async function createParty({ tenantId, actorUserId, payload }) {
  const { party_type, party_name } = payload || {};
  if (!party_type || !party_name) {
    throw new AppError('party_type and party_name are required', 400, 'VALIDATION_ERROR');
  }

  const party = await Party.create({
    ...payload,
    tenant_id: toObjectId(tenantId),
    party_type: String(party_type).trim().toLowerCase(),
    party_name: String(party_name).trim(),
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    module: 'sales_purchases',
    action: 'create_party',
    entityType: 'Party',
    entityId: party._id,
    summary: `Created ${party.party_type} party "${party.party_name}"`,
  });

  return party.toJSON();
}

export async function listParties({ tenantId, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (queryParams.party_type) {
    filter.party_type = String(queryParams.party_type).trim().toLowerCase();
  }
  if (queryParams.status && ['active', 'inactive'].includes(queryParams.status)) {
    filter.status = queryParams.status;
  }
  if (queryParams.search) {
    const regex = new RegExp(String(queryParams.search).trim(), 'i');
    filter.$or = [{ party_name: regex }, { email: regex }, { phone: regex }, { GSTIN: regex }];
  }

  const { page, limit, skip, sort } = parsePagination(queryParams, { party_name: 1 });
  const [items, total] = await Promise.all([
    Party.find(filter).sort(sort).skip(skip).limit(limit),
    Party.countDocuments(filter),
  ]);

  return {
    items: items.map((p) => p.toJSON()),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

export async function getPartyById({ tenantId, partyId }) {
  const party = await Party.findOne({ _id: toObjectId(partyId), tenant_id: toObjectId(tenantId) });
  if (!party) {
    throw new AppError('Party not found', 404, 'PARTY_NOT_FOUND');
  }
  return party.toJSON();
}

export async function updateParty({ tenantId, partyId, actorUserId, payload = {} }) {
  const party = await Party.findOne({ _id: toObjectId(partyId), tenant_id: toObjectId(tenantId) });
  if (!party) {
    throw new AppError('Party not found', 404, 'PARTY_NOT_FOUND');
  }

  const allowed = [
    'party_type',
    'party_name',
    'contact_person',
    'email',
    'phone',
    'GSTIN',
    'PAN',
    'billing_address',
    'city',
    'state',
    'state_code',
    'opening_balance',
    'credit_limit',
    'status',
  ];

  for (const field of allowed) {
    if (payload[field] !== undefined) {
      party[field] = payload[field];
    }
  }

  await party.save();

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    module: 'sales_purchases',
    action: 'update_party',
    entityType: 'Party',
    entityId: party._id,
    summary: `Updated party "${party.party_name}"`,
  });

  return party.toJSON();
}
