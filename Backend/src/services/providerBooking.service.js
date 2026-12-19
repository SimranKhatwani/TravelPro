/**
 * @file Provider booking service orchestrating external travel supplier bookings (create, sync,
 * list, cancel) via decrypted tenant integration credentials and resolved provider adapters.
 */

import { AppError } from '../utils/AppError.js';
import { decryptCredentials } from '../utils/crypto.js';
import { isValidObjectId, toObjectId } from '../utils/objectId.js';
import { recordAuditLog } from './auditLog.service.js';
import { Booking } from '../models/booking.model.js';
import { resolveProviderAdapter } from './adapters/providerAdapter.js';
import { CompanyIntegration } from '../models/companyIntegration.model.js';
import { ProviderBooking } from '../models/providerBooking.model.js';

/**
 * Push a local booking to an active external supplier integration.
 * Prevents duplicate active (`synced`) bookings for the same booking/provider pair, records a
 * `pending` `ProviderBooking` audit record before calling the adapter, and tracks retry/error
 * metadata on both the provider booking and the integration if the upstream call fails.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.actorUserId - Acting user ID.
 * @param {object} [params.payload={}] - `{ integration_id, booking_id, service_details }`.
 * @returns {Promise<object>} Persisted `ProviderBooking` JSON.
 */
export async function createExternalProviderBooking({ tenantId, actorUserId, payload = {} }) {
  const { integration_id, booking_id, service_details = {} } = payload;
  if (!isValidObjectId(integration_id) || !isValidObjectId(booking_id)) {
    throw new AppError('Valid integration_id and booking_id are required', 400, 'VALIDATION_ERROR');
  }

  const integration = await CompanyIntegration.findOne({
    _id: toObjectId(integration_id),
    tenant_id: toObjectId(tenantId),
  })
    .select('+credentials_encrypted')
    .populate('provider_id');

  if (!integration || integration.status !== 'active') {
    throw new AppError('Active tenant integration not found', 404, 'INTEGRATION_NOT_FOUND');
  }

  const booking = await Booking.findOne({
    _id: toObjectId(booking_id),
    tenant_id: toObjectId(tenantId),
  });
  if (!booking) {
    throw new AppError('Booking not found in this tenant', 404, 'BOOKING_NOT_FOUND');
  }

  const existingSynced = await ProviderBooking.findOne({
    tenant_id: toObjectId(tenantId),
    booking_id: booking._id,
    provider_id: integration.provider_id._id,
    sync_status: 'synced',
  });
  if (existingSynced) {
    throw new AppError(
      `Booking ${booking.booking_number} already has an active external booking (${existingSynced.external_reference}) with ${integration.provider_id.provider_name}`,
      409,
      'DUPLICATE_PROVIDER_BOOKING'
    );
  }

  const credentials = decryptCredentials(integration.credentials_encrypted);
  const adapter = resolveProviderAdapter(integration.provider_id, integration.configuration);

  const record = await ProviderBooking.create({
    tenant_id: toObjectId(tenantId),
    provider_id: integration.provider_id._id,
    integration_id: integration._id,
    booking_id: booking._id,
    request_metadata: {
      booking_number: booking.booking_number,
      destination: booking.destination,
      ...service_details,
      simulate_error: Boolean(service_details.simulate_error),
    },
    sync_status: 'pending',
  });

  try {
    const extResult = await adapter.createExternalBooking({
      booking,
      service: service_details,
      credentials,
    });

    record.external_reference = extResult.external_reference;
    record.response_metadata = extResult;
    record.sync_status = 'synced';
    record.last_sync_at = new Date();
    await record.save();

    integration.last_sync_at = new Date();
    integration.last_error = '';
    await integration.save();

    await recordAuditLog({
      tenantId,
      branchId: booking.branch_id,
      userId: actorUserId,
      module: 'booking_integrations',
      action: 'create_provider_booking',
      entityType: 'ProviderBooking',
      entityId: record._id,
      summary: `Synced booking ${booking.booking_number} to ${integration.provider_id.provider_name} (${record.external_reference})`,
    });

    return record.toJSON();
  } catch (err) {
    record.sync_status = 'failed';
    record.last_error = err.message;
    record.retry_count += 1;
    await record.save();

    integration.last_error = err.message;
    await integration.save();

    throw err;
  }
}

/**
 * Re-synchronize an existing `ProviderBooking` with the upstream provider.
 * Polls remote status when `external_reference` already exists; otherwise retries initial
 * external booking creation (clearing any earlier `simulate_error` flag).
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.providerBookingId - ProviderBooking ID.
 * @param {string} params.actorUserId - Acting user ID.
 * @returns {Promise<object>} Updated `ProviderBooking` JSON.
 */
export async function syncProviderBooking({ tenantId, providerBookingId, actorUserId }) {
  const record = await ProviderBooking.findOne({
    _id: toObjectId(providerBookingId),
    tenant_id: toObjectId(tenantId),
  });
  if (!record) {
    throw new AppError('Provider booking not found', 404, 'PROVIDER_BOOKING_NOT_FOUND');
  }

  const integration = await CompanyIntegration.findOne({
    _id: record.integration_id,
    tenant_id: toObjectId(tenantId),
  })
    .select('+credentials_encrypted')
    .populate('provider_id');

  if (!integration || integration.status !== 'active') {
    throw new AppError('Active integration not found for sync', 404, 'INTEGRATION_NOT_FOUND');
  }

  const credentials = decryptCredentials(integration.credentials_encrypted);
  const adapter = resolveProviderAdapter(integration.provider_id, integration.configuration);

  try {
    let result;
    if (record.external_reference) {
      result = await adapter.syncExternalBooking({ providerBooking: record, credentials });
    } else {
      const booking = await Booking.findOne({
        _id: record.booking_id,
        tenant_id: toObjectId(tenantId),
      });
      result = await adapter.createExternalBooking({
        booking,
        service: { ...record.request_metadata, simulate_error: false },
        credentials,
      });
      record.external_reference = result.external_reference;
    }

    record.response_metadata = result;
    record.sync_status = 'synced';
    record.last_error = '';
    record.last_sync_at = new Date();
    await record.save();

    await recordAuditLog({
      tenantId,
      userId: actorUserId,
      module: 'booking_integrations',
      action: 'sync_provider_booking',
      entityType: 'ProviderBooking',
      entityId: record._id,
      summary: `Synchronized provider booking ${record.external_reference}`,
    });

    return record.toJSON();
  } catch (err) {
    record.sync_status = 'failed';
    record.retry_count += 1;
    record.last_error = err.message;
    await record.save();
    throw err;
  }
}

/**
 * List external provider booking records for a tenant, optionally filtered by `booking_id`
 * or `sync_status`.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {object} [params.queryParams={}] - Optional `booking_id` and `sync_status` filters.
 * @returns {Promise<object[]>} Sorted list of `ProviderBooking` records.
 */
export async function listProviderBookings({ tenantId, queryParams = {} }) {
  const filter = { tenant_id: toObjectId(tenantId) };
  if (queryParams.booking_id && isValidObjectId(queryParams.booking_id)) {
    filter.booking_id = toObjectId(queryParams.booking_id);
  }
  if (queryParams.sync_status) filter.sync_status = queryParams.sync_status;

  const items = await ProviderBooking.find(filter)
    .populate('provider_id', 'provider_code provider_name')
    .populate('booking_id', 'booking_number booking_status')
    .sort({ createdAt: -1 });
  return items.map((i) => i.toJSON());
}

/**
 * Cancel an external provider booking through its configured adapter and mark `sync_status`
 * as `cancelled`. Rejects bookings that are already cancelled or lack an active integration.
 *
 * @param {object} params
 * @param {string} params.tenantId - Tenant identifier.
 * @param {string} params.providerBookingId - ProviderBooking ID.
 * @param {string} params.actorUserId - Acting user ID.
 * @param {string} [params.reason=''] - Optional cancellation reason passed upstream.
 * @returns {Promise<object>} Updated `ProviderBooking` JSON.
 */
export async function cancelExternalProviderBooking({
  tenantId,
  providerBookingId,
  actorUserId,
  reason = '',
}) {
  const record = await ProviderBooking.findOne({
    _id: toObjectId(providerBookingId),
    tenant_id: toObjectId(tenantId),
  });
  if (!record) {
    throw new AppError('Provider booking not found', 404, 'PROVIDER_BOOKING_NOT_FOUND');
  }
  if (record.sync_status === 'cancelled') {
    throw new AppError('Provider booking is already cancelled', 400, 'ALREADY_CANCELLED');
  }

  const integration = await CompanyIntegration.findOne({
    _id: record.integration_id,
    tenant_id: toObjectId(tenantId),
  })
    .select('+credentials_encrypted')
    .populate('provider_id');

  if (!integration || integration.status !== 'active') {
    throw new AppError('Active integration not found for cancellation', 404, 'INTEGRATION_NOT_FOUND');
  }

  const credentials = decryptCredentials(integration.credentials_encrypted);
  const adapter = resolveProviderAdapter(integration.provider_id, integration.configuration);
  const cancelRes = await adapter.cancelExternalBooking({
    providerBooking: record,
    credentials,
    reason,
  });

  record.sync_status = 'cancelled';
  record.response_metadata = cancelRes;
  record.last_sync_at = new Date();
  await record.save();

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    module: 'booking_integrations',
    action: 'cancel_provider_booking',
    entityType: 'ProviderBooking',
    entityId: record._id,
    summary: `Cancelled external booking ${record.external_reference}`,
  });

  return record.toJSON();
}
