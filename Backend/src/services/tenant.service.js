/**
 * Tenant Profile service.
 * Reads and updates the authenticated tenant's organization metadata while
 * allow-listing editable fields and enforcing centralized Indian PAN/GSTIN
 * normalization and state-code consistency checks.
 */
import { AppError } from '../utils/AppError.js';
import { toObjectId } from '../utils/objectId.js';
import { validateAndNormalizeTaxIds } from '../utils/taxId.js';
import { Tenant } from '../models/tenant.model.js';

export async function getTenantProfile(tenantId) {
  const tenant = await Tenant.findOne({ _id: toObjectId(tenantId) });
  if (!tenant) {
    throw new AppError('Tenant not found', 404, 'TENANT_NOT_FOUND');
  }
  return tenant.toJSON();
}

export async function updateTenantProfile(tenantId, payload = {}) {
  const tenant = await Tenant.findOne({ _id: toObjectId(tenantId) });
  if (!tenant) {
    throw new AppError('Tenant not found', 404, 'TENANT_NOT_FOUND');
  }

  const allowedFields = [
    'tenant_name',
    'owner_name',
    'email',
    'phone',
    'business_type',
    'GSTIN',
    'PAN',
    'address',
    'city',
    'state',
    'country',
  ];

  for (const field of allowedFields) {
    if (payload[field] !== undefined) {
      tenant[field] = typeof payload[field] === 'string' ? payload[field].trim() : payload[field];
    }
  }

  const normalizedTax = validateAndNormalizeTaxIds({
    PAN: tenant.PAN,
    GSTIN: tenant.GSTIN,
    state: tenant.state,
  });
  tenant.PAN = normalizedTax.PAN;
  tenant.GSTIN = normalizedTax.GSTIN;

  await tenant.save();
  return tenant.toJSON();
}
