/**
 * @fileoverview Tenant Provider Integrations page in the Booking Integrations module.
 * Manages AES-256-GCM encrypted provider configurations (sandbox/live), connection tests,
 * live/sandbox inventory availability search, and external provider booking sync/cancellation.
 */
import { useEffect, useState } from 'react';
import { Plus, PlugZap, RefreshCw, Search, Power, XCircle, ShieldAlert } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { TRAVEL_SERVICE_TYPES, formatDate } from '../../utils/formatters.js';

/**
 * Provider Integrations console for attaching global providers, testing adapters,
 * searching external travel inventory, and syncing external bookings.
 */
export default function Integrations() {
  const { hasPermission, showToast } = useERP();
  const canCreate = hasPermission('booking_integrations.create');
  const canManage = hasPermission('booking_integrations.manage');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [providers, setProviders] = useState([]);
  const [integrations, setIntegrations] = useState([]);
  const [providerBookings, setProviderBookings] = useState([]);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    provider_id: '',
    environment: 'sandbox',
    api_key: '',
    api_secret: '',
    endpoint_url: '',
  });

  const [searchInteg, setSearchInteg] = useState(null);
  const [searchForm, setSearchForm] = useState({
    service_type: 'Flight',
    origin: 'JAI',
    destination: 'DXB',
  });
  const [searchResults, setSearchResults] = useState(null);

  /** Loads global provider catalog, configured tenant integrations, and synced external bookings. */
  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [provRes, intRes, pbRes] = await Promise.all([
        api.get('/providers').catch(() => ({ data: [] })),
        api.get('/integrations'),
        api.get('/provider-bookings').catch(() => ({ data: [] })),
      ]);
      const provList = Array.isArray(provRes?.data) ? provRes.data : [];
      setProviders(provList);
      setIntegrations(Array.isArray(intRes?.data) ? intRes.data : []);
      setProviderBookings(Array.isArray(pbRes?.data) ? pbRes.data : []);
      if (provList[0] && !form.provider_id) {
        setForm((p) => ({ ...p, provider_id: provList[0].provider_id }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  /** Saves a new provider integration; API key/secret are encrypted server-side at rest. */
  const handleSaveIntegration = async (e) => {
    e.preventDefault();
    try {
      await api.post('/integrations', {
        provider_id: form.provider_id,
        environment: form.environment,
        configuration: form.endpoint_url ? { base_url: form.endpoint_url } : {},
        credentials: {
          api_key: form.api_key || 'sandbox-dev-key',
          api_secret: form.api_secret || 'sandbox-dev-secret',
        },
      });
      showToast('Tenant integration saved (credentials encrypted at rest)');
      setAddOpen(false);
      setForm({ ...form, api_key: '', api_secret: '', endpoint_url: '' });
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Toggles an integration between `active` and `inactive` status. */
  const handleToggleStatus = async (integ) => {
    const nextStatus = integ.status === 'active' ? 'inactive' : 'active';
    try {
      await api.patch(`/integrations/${integ.integration_id}/status`, { status: nextStatus });
      showToast(`Integration ${nextStatus === 'active' ? 'enabled' : 'disabled'}`);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Executes a connectivity check against the configured sandbox or live adapter. */
  const handleTestConnection = async (integId) => {
    try {
      const res = await api.post(`/integrations/${integId}/test`, {});
      const data = res.data;
      showToast(
        `${data.message || 'Connection checked'} (${data.adapter || data.environment})`
      );
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Queries the selected integration adapter for service availability (e.g., JAI -> DXB). */
  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchInteg) return;
    try {
      const res = await api.post(`/integrations/${searchInteg.integration_id}/search`, searchForm);
      setSearchResults(res.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Synchronizes status/PNR state from the external provider booking record. */
  const handleSyncBooking = async (id) => {
    try {
      await api.post(`/provider-bookings/${id}/sync`, {});
      showToast('External provider booking synchronized');
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Cancels an external provider booking via the provider adapter. */
  const handleCancelBooking = async (id) => {
    try {
      await api.post(`/provider-bookings/${id}/cancel`, {});
      showToast('External provider booking cancelled');
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tenant Provider Integrations"
        subtitle="Configure encrypted provider adapters, run connection tests, and synchronize external bookings"
        actions={
          canCreate && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> Configure Integration
            </button>
          )
        }
      />

      <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
        <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
        <span>
          Secrets are encrypted via AES-256-GCM in MongoDB and never returned to the browser. Integrations configured in{' '}
          <strong>sandbox</strong> mode use the development sandbox adapter rather than live airline/GDS ticketing.
        </span>
      </div>

      <ErrorState message={error} onRetry={loadData} />

      {loading ? (
        <LoadingState label="Loading tenant integrations..." />
      ) : (
        <>
          {/* Configured Integrations */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {integrations.length === 0 ? (
              <div className="md:col-span-2 bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
                No provider integrations configured for this tenant yet. Click &quot;Configure Integration&quot; to attach a global provider.
              </div>
            ) : (
              integrations.map((integ) => (
                <div key={integ.integration_id} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                        <PlugZap className="w-4 h-4 text-teal-600" />
                        {integ.provider_id?.provider_name || 'Booking Provider'}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {integ.provider_id?.provider_code} · Environment:{' '}
                        <span className="uppercase font-semibold">{integ.environment}</span>
                        {integ.has_credentials ? ' · Credentials Encrypted' : ''}
                      </div>
                    </div>
                    <StatusLabel status={integ.status} />
                  </div>

                  {integ.last_error && (
                    <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
                      Last Error: {integ.last_error}
                    </div>
                  )}

                  <div className="text-[11px] text-slate-500">
                    Last Sync: <span className="font-mono-num">{integ.last_sync_at ? formatDate(integ.last_sync_at) : 'Never'}</span>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleTestConnection(integ.integration_id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-slate-900 text-white rounded hover:bg-slate-800"
                        >
                          <RefreshCw className="w-3 h-3" /> Test Connection
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(integ)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded hover:bg-slate-50"
                        >
                          <Power className="w-3 h-3" /> {integ.status === 'active' ? 'Disable' : 'Enable'}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInteg(integ);
                        setSearchResults(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-teal-200 text-teal-700 rounded hover:bg-teal-50"
                    >
                      <Search className="w-3 h-3" /> Availability Search
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* External Provider Bookings */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">
              Synchronized External Provider Bookings
            </div>
            <div className="md:hidden divide-y divide-slate-100 text-xs">
              {providerBookings.length === 0 ? (
                <div className="px-4 py-8 text-center text-slate-500">
                  No external provider bookings recorded yet.
                </div>
              ) : (
                providerBookings.map((pb) => (
                  <div key={pb.provider_booking_id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono-num font-semibold text-slate-900">{pb.external_reference || '-'}</div>
                        <div className="font-mono-num text-slate-500">{pb.booking_id?.booking_number || pb.booking_id}</div>
                      </div>
                      <StatusLabel status={pb.sync_status} />
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                      <span className="font-mono-num text-slate-500">
                        {pb.last_sync_at ? formatDate(pb.last_sync_at) : '-'}
                      </span>
                      {canManage && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleSyncBooking(pb.provider_booking_id)}
                            className="p-1.5 text-teal-700 hover:bg-teal-50 rounded"
                            title="Sync Status"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancelBooking(pb.provider_booking_id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                            title="Cancel External Booking"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-2.5">External Ref</th>
                    <th className="px-4 py-2.5">Internal Booking</th>
                    <th className="px-4 py-2.5">Sync Status</th>
                    <th className="px-4 py-2.5">Last Sync</th>
                    <th className="px-4 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {providerBookings.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No external provider bookings recorded yet.
                      </td>
                    </tr>
                  ) : (
                    providerBookings.map((pb) => (
                      <tr key={pb.provider_booking_id}>
                        <td className="px-4 py-2.5 font-mono-num font-semibold">{pb.external_reference || '-'}</td>
                        <td className="px-4 py-2.5 font-mono-num">{pb.booking_id?.booking_number || pb.booking_id}</td>
                        <td className="px-4 py-2.5"><StatusLabel status={pb.sync_status} /></td>
                        <td className="px-4 py-2.5 font-mono-num">{pb.last_sync_at ? formatDate(pb.last_sync_at) : '-'}</td>
                        <td className="px-4 py-2.5">
                          {canManage && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleSyncBooking(pb.provider_booking_id)}
                                className="p-1.5 text-teal-700 hover:bg-teal-50 rounded"
                                title="Sync Status"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCancelBooking(pb.provider_booking_id)}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                                title="Cancel External Booking"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Configure Integration Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Configure Provider Integration"
        size="md"
      >
        <form onSubmit={handleSaveIntegration} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Provider *</label>
            <select
              required
              value={form.provider_id}
              onChange={(e) => setForm({ ...form, provider_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              <option value="">Select Provider</option>
              {providers.map((p) => (
                <option key={p.provider_id} value={p.provider_id}>
                  {p.provider_name} ({p.provider_code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Environment *</label>
            <select
              value={form.environment}
              onChange={(e) => setForm({ ...form, environment: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              <option value="sandbox">Sandbox (Development Adapter)</option>
              <option value="live">Live (Requires Provider Endpoint & Credentials)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">API Key</label>
            <input
              value={form.api_key}
              onChange={(e) => setForm({ ...form, api_key: e.target.value })}
              placeholder="Will be encrypted at rest"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">API Secret</label>
            <input
              type="password"
              value={form.api_secret}
              onChange={(e) => setForm({ ...form, api_secret: e.target.value })}
              placeholder="Will be encrypted at rest"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          {form.environment === 'live' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Provider Base URL</label>
              <input
                type="url"
                value={form.endpoint_url}
                onChange={(e) => setForm({ ...form, endpoint_url: e.target.value })}
                placeholder="https://api.provider.example.com"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setAddOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">
              Save Encrypted Config
            </button>
          </div>
        </form>
      </Modal>

      {/* Availability Search Modal */}
      <Modal
        open={Boolean(searchInteg)}
        onClose={() => setSearchInteg(null)}
        title={`Availability Search (${searchInteg?.provider_id?.provider_name || ''})`}
        size="lg"
      >
        <form onSubmit={handleSearch} className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-4 text-xs">
          <select
            value={searchForm.service_type}
            onChange={(e) => setSearchForm({ ...searchForm, service_type: e.target.value })}
            className="px-2.5 py-2 border border-slate-300 rounded"
          >
            {TRAVEL_SERVICE_TYPES.slice(0, 4).map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <input
            value={searchForm.origin}
            onChange={(e) => setSearchForm({ ...searchForm, origin: e.target.value.toUpperCase() })}
            placeholder="Origin (e.g. JAI)"
            className="px-2.5 py-2 border border-slate-300 rounded"
          />
          <input
            value={searchForm.destination}
            onChange={(e) => setSearchForm({ ...searchForm, destination: e.target.value.toUpperCase() })}
            placeholder="Destination (e.g. DXB)"
            className="px-2.5 py-2 border border-slate-300 rounded"
          />
          <button type="submit" className="px-3 py-2 bg-teal-600 text-white rounded font-medium">
            Search Inventory
          </button>
        </form>

        {searchResults && (
          <div className="space-y-2 text-xs">
            <div className="text-[11px] text-slate-500">
              Adapter Mode: <strong>{searchResults.adapter || searchInteg?.environment}</strong>
            </div>
            {(searchResults.results || []).map((item, idx) => (
              <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900">{item.title || item.code || item.service_type}</div>
                  <div className="text-[11px] text-slate-500">{item.origin} → {item.destination} · {item.provider_ref || ''}</div>
                </div>
                <div className="font-mono-num font-semibold text-teal-700">
                  {item.currency || 'INR'} {item.fare ?? item.price ?? '-'}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
