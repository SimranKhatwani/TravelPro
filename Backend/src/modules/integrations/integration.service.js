import { AppError } from '../../utils/AppError.js';
import { decryptCredentials, encryptCredentials } from '../../utils/crypto.js';
import { isValidObjectId, toObjectId } from '../../utils/objectId.js';
import { recordAuditLog } from '../auditLogs/auditLog.service.js';
import { BookingProvider } from '../bookingProviders/bookingProvider.model.js';
import { resolveProviderAdapter } from './adapters/providerAdapter.js';
import { CompanyIntegration } from './companyIntegration.model.js';

function maskSecretHint(credentials = {}) {
  const firstVal = Object.values(credentials).find((v) => typeof v === 'string' && v.length > 0);
  if (!firstVal) return '****';
  return `****${firstVal.slice(-4)}`;
}

export async function configureIntegration({ tenantId, actorUserId, payload = {} }) {
  const { provider_id, credentials = {}, configuration = { sandbox_mode: true }, status = 'active' } =
    payload;

  if (!provider_id || !isValidObjectId(provider_id)) {
    throw new AppError('Valid provider_id is required', 400, 'VALIDATION_ERROR');
  }

  const provider = await BookingProvider.findOne({ _id: toObjectId(provider_id), status: 'active' });
  if (!provider) {
    throw new AppError('Active booking provider not found', 404, 'PROVIDER_NOT_FOUND');
  }

  const adapter = resolveProviderAdapter(provider, configuration);
  adapter.verifyCredentials(credentials);

  const encrypted = encryptCredentials(credentials);
  const hint = maskSecretHint(credentials);

  const integration = await CompanyIntegration.findOneAndUpdate(
    { tenant_id: toObjectId(tenantId), provider_id: provider._id },
    {
      $set: {
        credentials_encrypted: encrypted,
        credentials_hint: hint,
        configuration,
        status,
        last_error: '',
      },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    module: 'booking_integrations',
    action: 'configure_integration',
    entityType: 'CompanyIntegration',
    entityId: integration._id,
    summary: `Configured integration for ${provider.provider_name}`,
  });

  const populated = await CompanyIntegration.findOne({ _id: integration._id }).populate('provider_id');
  return populated.toJSON();
}

export async function listIntegrations({ tenantId }) {
  const items = await CompanyIntegration.find({ tenant_id: toObjectId(tenantId) })
    .populate('provider_id')
    .sort({ createdAt: -1 });
  return items.map((i) => i.toJSON());
}

export async function toggleIntegrationStatus({ tenantId, integrationId, actorUserId, status }) {
  if (!['active', 'inactive'].includes(status)) {
    throw new AppError('status must be active or inactive', 400, 'VALIDATION_ERROR');
  }
  const integration = await CompanyIntegration.findOneAndUpdate(
    { _id: toObjectId(integrationId), tenant_id: toObjectId(tenantId) },
    { $set: { status } },
    { returnDocument: 'after' }
  ).populate('provider_id');

  if (!integration) {
    throw new AppError('Integration not found', 404, 'INTEGRATION_NOT_FOUND');
  }

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    module: 'booking_integrations',
    action: 'toggle_integration_status',
    entityType: 'CompanyIntegration',
    entityId: integration._id,
    summary: `Set integration status to ${status}`,
  });

  return integration.toJSON();
}

export async function searchProviderAvailability({ tenantId, integrationId, criteria = {} }) {
  const integration = await CompanyIntegration.findOne({
    _id: toObjectId(integrationId),
    tenant_id: toObjectId(tenantId),
  })
    .select('+credentials_encrypted')
    .populate('provider_id');

  if (!integration) throw new AppError('Integration not found', 404, 'INTEGRATION_NOT_FOUND');
  if (integration.status !== 'active') {
    throw new AppError('Integration is not active', 400, 'INTEGRATION_INACTIVE');
  }

  const credentials = decryptCredentials(integration.credentials_encrypted);
  const adapter = resolveProviderAdapter(integration.provider_id, integration.configuration);

  try {
    const result = await adapter.searchAvailability(criteria, credentials);
    integration.last_sync_at = new Date();
    integration.last_error = '';
    await integration.save();
    return result;
  } catch (err) {
    integration.last_error = err.message;
    await integration.save();
    throw err;
  }
}

export async function testTenantIntegration({ tenantId, integrationId }) {
  const integration = await CompanyIntegration.findOne({
    _id: toObjectId(integrationId),
    tenant_id: toObjectId(tenantId),
  })
    .select('+credentials_encrypted')
    .populate('provider_id');

  if (!integration) throw new AppError('Integration not found', 404, 'INTEGRATION_NOT_FOUND');

  const credentials = decryptCredentials(integration.credentials_encrypted);
  const adapter = resolveProviderAdapter(integration.provider_id, integration.configuration);

  try {
    const result = await adapter.testConnection(credentials);
    integration.last_error = '';
    await integration.save();
    return result;
  } catch (err) {
    integration.last_error = err.message;
    integration.status = 'error';
    await integration.save();
    throw err;
  }
}
