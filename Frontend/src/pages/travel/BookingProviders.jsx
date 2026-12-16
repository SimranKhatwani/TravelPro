import { useEffect, useState } from 'react';
import { Globe, Plus, Pencil, Eye } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';

const EMPTY_PROVIDER = {
  provider_code: '',
  provider_name: '',
  provider_type: 'GDS',
  description: '',
  supported_services: 'Flight, Hotel',
  status: 'active',
};

export default function BookingProviders() {
  const { isPlatformAdmin, showToast } = useERP();
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewProvider, setViewProvider] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_PROVIDER);

  const loadProviders = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/providers', null, { usePlatformToken: isPlatformAdmin });
      setProviders(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProviders();
  }, [isPlatformAdmin]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        supported_services: String(form.supported_services || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      if (form.provider_id) {
        await api.put(`/providers/${form.provider_id}`, payload, { usePlatformToken: true });
        showToast('Global booking provider updated');
      } else {
        await api.post('/providers', payload, { usePlatformToken: true });
        showToast('Global booking provider created');
      }
      setFormOpen(false);
      await loadProviders();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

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
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewProvider(r)}
            className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
            title="View Provider Specifications"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {isPlatformAdmin && (
            <button
              type="button"
              onClick={() => {
                setForm({
                  ...EMPTY_PROVIDER,
                  ...r,
                  supported_services: (r.supported_services || []).join(', '),
                });
                setFormOpen(true);
              }}
              className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
              title="Edit Global Provider"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Booking Providers Catalog"
        subtitle="Global GDS, airline, hotel, and aggregator registry (managed exclusively by Platform Super Admin)"
        actions={
          isPlatformAdmin && (
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_PROVIDER);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> Register Provider
            </button>
          )
        }
      />

      {!isPlatformAdmin && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 text-xs text-slate-600">
          Global Booking Provider catalog is read-only for tenants. Configure your tenant credentials and sandbox/live connections under <strong>Provider Integrations</strong>.
        </div>
      )}

      <ErrorState message={error} onRetry={loadProviders} />

      <DataTable
        data={providers}
        columns={columns}
        rowKey="provider_id"
        loading={loading}
        searchPlaceholder="Search provider code, name, type..."
        searchKeys={['provider_code', 'provider_name', 'provider_type']}
      />

      <Modal
        open={Boolean(viewProvider)}
        onClose={() => setViewProvider(null)}
        title={viewProvider?.provider_name || 'Provider Details'}
        size="md"
      >
        {viewProvider && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded border border-slate-200">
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

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.provider_id ? 'Edit Global Provider' : 'Register Global Booking Provider'}
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Provider Code *</label>
              <input
                required
                readOnly={Boolean(form.provider_id)}
                value={form.provider_code}
                onChange={(e) => setForm({ ...form, provider_code: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num uppercase read-only:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Provider Name *</label>
              <input
                required
                value={form.provider_name}
                onChange={(e) => setForm({ ...form, provider_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Provider Type</label>
              <select
                value={form.provider_type}
                onChange={(e) => setForm({ ...form, provider_type: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                {['GDS', 'Airline', 'Hotel', 'Bus', 'Rail', 'Aggregator', 'Other'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Supported Services (comma-separated)</label>
              <input
                value={form.supported_services}
                onChange={(e) => setForm({ ...form, supported_services: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">
              Save Provider
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
