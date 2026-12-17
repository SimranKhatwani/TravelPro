import { AppError } from '../utils/AppError.js';
import { toObjectId } from '../utils/objectId.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { validateAndNormalizeTaxIds } from '../utils/taxId.js';
import { recordAuditLog } from './auditLog.service.js';
import { Party } from '../models/party.model.js';
import { Enquiry } from '../models/enquiry.model.js';
import { Quotation } from '../models/quotation.model.js';
import { Booking } from '../models/booking.model.js';
import { BookingService } from '../models/bookingService.model.js';
import { SalesInvoice } from '../models/salesInvoice.model.js';
import { PurchaseBill } from '../models/purchaseBill.model.js';
import { AdjustmentNote } from '../models/adjustmentNote.model.js';
import { FinancialTransaction } from '../models/financialTransaction.model.js';
import { Commission } from '../models/commission.model.js';

export async function createParty({ tenantId, actorUserId, payload }) {
  const { party_type, party_name } = payload || {};
  if (!party_type || !party_name) {
    throw new AppError('party_type and party_name are required', 400, 'VALIDATION_ERROR');
  }

  const normalizedTax = validateAndNormalizeTaxIds({
    PAN: payload?.PAN,
    GSTIN: payload?.GSTIN,
    state: payload?.state,
    state_code: payload?.state_code,
  });

  const party = await Party.create({
    ...payload,
    PAN: normalizedTax.PAN,
    GSTIN: normalizedTax.GSTIN,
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

  const normalizedTax = validateAndNormalizeTaxIds({
    PAN: party.PAN,
    GSTIN: party.GSTIN,
    state: party.state,
    state_code: party.state_code,
  });
  party.PAN = normalizedTax.PAN;
  party.GSTIN = normalizedTax.GSTIN;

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

export async function deleteParty({ tenantId, partyId, actorUserId }) {
  const tid = toObjectId(tenantId);
  const pid = toObjectId(partyId);
  const party = await Party.findOne({ _id: pid, tenant_id: tid });
  if (!party) {
    throw new AppError('Party not found', 404, 'PARTY_NOT_FOUND');
  }

  const [enqRef, quoteRef, bkgRef, svcRef, invRef, billRef, noteRef, txRef, comRef] =
    await Promise.all([
      Enquiry.exists({ tenant_id: tid, party_id: pid }),
      Quotation.exists({ tenant_id: tid, party_id: pid }),
      Booking.exists({ tenant_id: tid, party_id: pid }),
      BookingService.exists({ tenant_id: tid, supplier_party_id: pid }),
      SalesInvoice.exists({ tenant_id: tid, party_id: pid }),
      PurchaseBill.exists({ tenant_id: tid, party_id: pid }),
      AdjustmentNote.exists({ tenant_id: tid, party_id: pid }),
      FinancialTransaction.exists({ tenant_id: tid, party_id: pid }),
      Commission.exists({ tenant_id: tid, party_id: pid }),
    ]);

  if (enqRef || quoteRef || bkgRef || svcRef || invRef || billRef || noteRef || txRef || comRef) {
    throw new AppError(
      'Cannot delete contact because it is linked to enquiries, bookings, invoices, bills, or financial records. Mark it inactive instead.',
      409,
      'PARTY_IN_USE'
    );
  }

  await Party.deleteOne({ _id: pid, tenant_id: tid });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    module: 'sales_purchases',
    action: 'delete_party',
    entityType: 'Party',
    entityId: pid,
    summary: `Deleted ${party.party_type} party "${party.party_name}"`,
  });

  return { deleted: true, party_id: String(pid) };
}
