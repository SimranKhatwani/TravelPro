/**
 * @fileoverview Platform-level catalog service for external Booking Providers
 * (GDS, B2B aggregators, and bus/ticketing partners). Manages provider definitions,
 * default seeding, and safe deletion checks against tenant `CompanyIntegration` references.
 */
import { AppError } from '../utils/AppError.js';
import { toObjectId } from '../utils/objectId.js';
import { BookingProvider } from '../models/bookingProvider.model.js';
import { CompanyIntegration } from '../models/companyIntegration.model.js';

/**
 * Built-in catalog of supported external travel booking providers seeded on startup.
 * @type {ReadonlyArray<object>}
 */
export const DEFAULT_PROVIDERS = Object.freeze([
  {
    provider_code: 'AMADEUS',
    provider_name: 'Amadeus GDS',
    provider_type: 'GDS',
    description: 'Global Distribution System for flights, hotels, and car rentals',
    supported_services: ['Flight', 'Hotel', 'Transfer'],
    capabilities: ['availability_search', 'external_booking', 'sync_status'],
    required_credential_fields: ['api_key', 'api_secret'],
  },
  {
    provider_code: 'TBO_HOLIDAYS',
    provider_name: 'TBO Travel API',
    provider_type: 'Aggregator',
    description: 'Flight, hotel, and holiday package B2B aggregator',
    supported_services: ['Flight', 'Hotel', 'Holiday Package'],
    capabilities: ['availability_search', 'external_booking', 'sync_status'],
    required_credential_fields: ['api_key', 'api_secret'],
  },
  {
    provider_code: 'REDBUS_PARTNER',
    provider_name: 'RedBus Partner API',
    provider_type: 'Bus',
    description: 'Intercity bus inventory and ticketing API',
    supported_services: ['Bus'],
    capabilities: ['availability_search', 'external_booking', 'sync_status'],
    required_credential_fields: ['api_key', 'api_secret'],
  },
]);

/**
 * Idempotently seeds `DEFAULT_PROVIDERS` into the catalog using `$setOnInsert`
 * so existing provider customizations (base URLs, active status) are preserved.
 *
 * @returns {Promise<void>}
 */
export async function seedDefaultProviders() {
  for (const def of DEFAULT_PROVIDERS) {
    await BookingProvider.findOneAndUpdate(
      { provider_code: def.provider_code },
      { $setOnInsert: { ...def, status: 'active' } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
  }
}

/**
 * Lists booking providers sorted alphabetically by `provider_name`, optionally filtered by status.
 *
 * @param {object} [params={}]
 * @param {string} [params.status] - Optional provider status filter (e.g., 'active', 'inactive').
 * @returns {Promise<Array<object>>} Serialized BookingProvider records.
 */
export async function listProviders({ status } = {}) {
  const filter = {};
  if (status) filter.status = status;
  const providers = await BookingProvider.find(filter).sort({ provider_name: 1 });
  return providers.map((p) => p.toJSON());
}

/**
 * Registers a new booking provider in the platform catalog, normalizing `provider_code`
 * to uppercase.
 *
 * @param {object} [payload={}] - Provider definition (`provider_code`, `provider_name`, `provider_type` required).
 * @returns {Promise<object>} Created BookingProvider object.
 */
export async function createProvider(payload = {}) {
  const { provider_code, provider_name, provider_type } = payload;
  if (!provider_code || !provider_name || !provider_type) {
    throw new AppError(
      'provider_code, provider_name, and provider_type are required',
      400,
      'VALIDATION_ERROR'
    );
  }
  const provider = await BookingProvider.create({
    ...payload,
    provider_code: String(provider_code).trim().toUpperCase(),
    provider_name: String(provider_name).trim(),
  });
  return provider.toJSON();
}

/**
 * Updates mutable configuration fields on an existing booking provider.
 * `provider_code` remains immutable because tenant integrations and adapter resolution
 * depend on it.
 *
 * @param {string|import('mongoose').Types.ObjectId} providerId - Provider identifier.
 * @param {object} [payload={}] - Updatable provider fields.
 * @returns {Promise<object>} Updated BookingProvider object.
 */
export async function updateProvider(providerId, payload = {}) {
  const provider = await BookingProvider.findOne({ _id: toObjectId(providerId) });
  if (!provider) {
    throw new AppError('Booking provider not found', 404, 'PROVIDER_NOT_FOUND');
  }

  const allowed = [
    'provider_name',
    'provider_type',
    'description',
    'supported_services',
    'capabilities',
    'required_credential_fields',
    'base_url',
    'status',
  ];
  for (const field of allowed) {
    if (payload[field] !== undefined) {
      provider[field] = payload[field];
    }
  }

  await provider.save();
  return provider.toJSON();
}

/**
 * Deletes a booking provider from the catalog only when no tenant `CompanyIntegration`
 * references it; active in-use providers must be disabled instead.
 *
 * @param {string|import('mongoose').Types.ObjectId} providerId - Provider identifier.
 * @returns {Promise<{deleted: boolean, provider_id: string}>} Deletion confirmation.
 */
export async function deleteProvider(providerId) {
  const pid = toObjectId(providerId);
  const provider = await BookingProvider.findOne({ _id: pid });
  if (!provider) {
    throw new AppError('Booking provider not found', 404, 'PROVIDER_NOT_FOUND');
  }
  const integRef = await CompanyIntegration.exists({ provider_id: pid });
  if (integRef) {
    throw new AppError(
      'Cannot delete provider because tenants have configured integrations for it. Disable it instead.',
      409,
      'PROVIDER_IN_USE'
    );
  }
  await BookingProvider.deleteOne({ _id: pid });
  return { deleted: true, provider_id: String(pid) };
}
