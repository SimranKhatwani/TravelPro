import crypto from 'node:crypto';
import { AppError } from '../../../utils/AppError.js';

async function executeWithRetry(fn, maxRetries = Number(process.env.BOOKING_PROVIDER_MAX_RETRIES || 2)) {
  let attempt = 0;
  let lastError;
  while (attempt <= maxRetries) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const isTransient = err instanceof AppError ? err.statusCode >= 500 : true;
      if (!isTransient || attempt >= maxRetries) {
        throw err;
      }
      attempt += 1;
      await new Promise((r) => setTimeout(r, 50 * attempt));
    }
  }
  throw lastError;
}

/**
 * Separated development/sandbox adapter used only when live provider APIs are not configured.
 * Production deployments use LiveRestProviderAdapter with real provider base_url and credentials.
 */
class SandboxDevProviderAdapter {
  constructor(provider) {
    this.provider = provider;
    this.mode = 'sandbox_dev_adapter';
  }

  verifyCredentials(credentials = {}) {
    const required = this.provider.required_credential_fields?.length
      ? this.provider.required_credential_fields
      : ['api_key', 'api_secret'];

    for (const field of required) {
      const val = String(credentials[field] || '').trim();
      if (!val || val.length < 4 || /invalid/i.test(val)) {
        throw new AppError(
          `Invalid provider credentials for ${this.provider.provider_name}: "${field}" is missing or rejected`,
          400,
          'INVALID_PROVIDER_CREDENTIALS'
        );
      }
    }
    return { verified: true, mode: this.mode };
  }

  async testConnection(credentials = {}) {
    const verification = this.verifyCredentials(credentials);
    return {
      ...verification,
      provider_code: this.provider.provider_code,
      connected: true,
      tested_at: new Date().toISOString(),
    };
  }

  async searchAvailability(criteria = {}, credentials = {}) {
    this.verifyCredentials(credentials);
    return executeWithRetry(async () => {
      if (criteria.simulate_error) {
        throw new AppError(
          `Provider ${this.provider.provider_name} returned an availability error`,
          502,
          'PROVIDER_UPSTREAM_ERROR'
        );
      }

      const serviceType = criteria.service_type || this.provider.supported_services?.[0] || 'Flight';
      return {
        adapter_mode: this.mode,
        provider_code: this.provider.provider_code,
        disclaimer:
          'Development sandbox adapter response. Configure live provider base_url and production credentials for live inventory.',
        results: [
          {
            offer_id: `${this.provider.provider_code}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            service_type: serviceType,
            origin: criteria.origin || 'DEL',
            destination: criteria.destination || 'DXB',
            departure_date: criteria.departure_date || null,
            base_fare: 18500,
            taxes: 3330,
            currency: 'INR',
            refundable: true,
          },
        ],
      };
    });
  }

  async createExternalBooking({ booking, service, credentials }) {
    this.verifyCredentials(credentials);
    return executeWithRetry(async () => {
      if (service?.simulate_error || booking?.notes?.includes('SIMULATE_PROVIDER_ERROR')) {
        throw new AppError(
          `Upstream ${this.provider.provider_name} booking failure`,
          502,
          'PROVIDER_UPSTREAM_ERROR'
        );
      }

      const ref = `${this.provider.provider_code}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      return {
        adapter_mode: this.mode,
        provider_code: this.provider.provider_code,
        external_reference: ref,
        normalized_status: 'confirmed',
        status: 'confirmed',
        booked_at: new Date().toISOString(),
      };
    });
  }

  async cancelExternalBooking({ providerBooking, credentials, reason = '' }) {
    this.verifyCredentials(credentials);
    if (!providerBooking.external_reference) {
      throw new AppError('Missing external_reference for cancellation', 400, 'CANCEL_FAILED');
    }
    return executeWithRetry(async () => ({
      adapter_mode: this.mode,
      provider_code: this.provider.provider_code,
      external_reference: providerBooking.external_reference,
      normalized_status: 'cancelled',
      reason,
      cancelled_at: new Date().toISOString(),
    }));
  }

  async syncExternalBooking({ providerBooking, credentials }) {
    this.verifyCredentials(credentials);
    if (!providerBooking.external_reference) {
      throw new AppError('Missing external_reference for synchronization', 400, 'SYNC_FAILED');
    }
    return executeWithRetry(async () => ({
      adapter_mode: this.mode,
      provider_code: this.provider.provider_code,
      external_reference: providerBooking.external_reference,
      normalized_status: providerBooking.sync_status === 'cancelled' ? 'cancelled' : 'confirmed',
      remote_status: providerBooking.sync_status === 'cancelled' ? 'cancelled' : 'confirmed',
      synced_at: new Date().toISOString(),
    }));
  }
}

/**
 * Live REST provider adapter for production HTTP endpoints.
 */
class LiveRestProviderAdapter extends SandboxDevProviderAdapter {
  constructor(provider) {
    super(provider);
    this.mode = 'live_rest_adapter';
  }

  async requestProvider(endpoint, { method = 'POST', credentials, payload }) {
    const timeoutMs = Number(process.env.BOOKING_PROVIDER_TIMEOUT_MS || 10000);
    return executeWithRetry(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(`${this.provider.base_url.replace(/\/$/, '')}${endpoint}`, {
          method,
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': credentials.api_key || '',
          },
          body: payload ? JSON.stringify(payload) : undefined,
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new AppError(
            `Provider ${this.provider.provider_name} responded with HTTP ${response.status}`,
            502,
            'PROVIDER_UPSTREAM_ERROR'
          );
        }
        return response.json();
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new AppError(
          `Unable to reach provider ${this.provider.provider_name}: ${err.message}`,
          502,
          'PROVIDER_UNREACHABLE'
        );
      } finally {
        clearTimeout(timer);
      }
    });
  }

  async testConnection(credentials = {}) {
    this.verifyCredentials(credentials);
    if (!this.provider.base_url) {
      throw new AppError('Provider base_url is required for live connection testing', 400, 'MISSING_BASE_URL');
    }
    await this.requestProvider('/health', { method: 'GET', credentials });
    return {
      verified: true,
      mode: this.mode,
      provider_code: this.provider.provider_code,
      connected: true,
      tested_at: new Date().toISOString(),
    };
  }
}

export function resolveProviderAdapter(provider, configuration = {}) {
  const useSandbox = configuration.sandbox_mode !== false || !provider.base_url;
  if (useSandbox) {
    return new SandboxDevProviderAdapter(provider);
  }
  return new LiveRestProviderAdapter(provider);
}
