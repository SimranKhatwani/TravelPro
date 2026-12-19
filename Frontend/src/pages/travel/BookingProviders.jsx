/**
 * @fileoverview Booking Providers Catalog page in the Booking Integrations module.
 * Displays platform-certified GDS, airline, hotel, and aggregator providers curated
 * by Platform Administration for tenant integration setup.
 */
import { useEffect, useState } from 'react';
import { Globe, Eye, RefreshCw } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';

/**
 * Read-only Booking Providers directory with capability and required-credential inspection modal.
 */
export default function BookingProviders() {
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewProvider, setViewProvider] = useState(null);

  /** Fetches the global booking provider registry from `/providers`. */
  const loadProviders = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/providers');
      setProviders(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProviders();
  }, []);

  const columns = [
    {
      key: 'provider_code',
      header: 'Code',
      sortable: true,
      render: (r) => <span className="font-mono-num font-semibold text-slate-900">{r.provider_code}</span>,
    },
    {
      key: 'provider_name',
      header: 'Provider Name',
      sortable: true,
      render: (r) => (
        <div className="flex items-center gap-2">
          <Globe className="w-3.5 h-3.5 text-teal-600 shrink-0" />
          <span className="font-medium text-slate-900">{r.provider_name}</span>
        </div>
      ),
    },
    { key: 'provider_type', header: 'Type', sortable: true },
    {
      key: 'supported_services',
      header: 'Supported Services',
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {(r.supported_services || []).map((svc) => (
            <span key={svc} className="px-1.5 py-0.5 text-[10px] bg-slate-100 text-slate-700 rounded">
              {svc}
            </span>
          ))}
        </div>
      ),
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Details',
      render: (r) => (
        <button
          type="button"
          onClick={() => setViewProvider(r)}
          className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
          title="View Provider Specifications"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Booking Providers Catalog"
        subtitle="Platform-certified GDS, airline, hotel, and aggregator registry available for tenant integration"
        actions={
          <button
            type="button"
            onClick={loadProviders}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold text-slate-700 bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 shadow-xs transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-slate-500" /> Refresh
          </button>
        }
      />

      <div className="bg-white border border-slate-200/80 rounded-2xl px-5 py-3.5 text-sm text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        The global Booking Provider catalog is curated by Platform Administration. Configure your agency&apos;s credentials and sandbox connections under <strong>Provider Integrations</strong>.
      </div>

      <ErrorState message={error} onRetry={loadProviders} />

      <DataTable
        data={providers}
        columns={columns}
        rowKey="provider_id"
        loading={loading}
        searchPlaceholder="Search provider code, name, type..."
        searchKeys={['provider_code', 'provider_name', 'provider_type']}
        emptyTitle="No booking providers configured yet"
        emptyDescription="Global booking providers added by Platform Super Admin will appear here automatically."
      />

      <Modal
        open={Boolean(viewProvider)}
        onClose={() => setViewProvider(null)}
        title={viewProvider?.provider_name || 'Provider Details'}
        size="md"
      >
        {viewProvider && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded border border-slate-200">
              <div><span className="text-slate-500">Code:</span> <strong className="font-mono-num">{viewProvider.provider_code}</strong></div>
              <div><span className="text-slate-500">Type:</span> <strong>{viewProvider.provider_type}</strong></div>
            </div>
            <p className="text-slate-700">{viewProvider.description || 'No description provided.'}</p>
            <div>
              <div className="font-semibold text-slate-800 mb-1">Capabilities</div>
              <div className="flex flex-wrap gap-1">
                {(viewProvider.capabilities || []).map((c) => (
                  <span key={c} className="px-2 py-0.5 bg-teal-50 text-teal-800 border border-teal-200 rounded font-mono-num">{c}</span>
                ))}
              </div>
            </div>
            <div>
              <div className="font-semibold text-slate-800 mb-1">Required Credential Fields</div>
              <div className="flex flex-wrap gap-1">
                {(viewProvider.required_credential_fields || []).map((f) => (
                  <span key={f} className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-mono-num">{f}</span>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
