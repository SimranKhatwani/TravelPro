import { useEffect, useState } from 'react';
import { Globe, Pencil, Plus, Trash2 } from 'lucide-react';
import { platformApi } from '../../services/apiClient.js';
import { useSuperAdmin } from '../../context/SuperAdminContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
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

/**
 * Platform Super Admin (`/sd`) page for managing the global booking provider catalog.
 * Registers GDS networks, travel suppliers, and sandbox adapters via `platformApi`.
 */
export default function Providers() {
  const { showToast } = useSuperAdmin();
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_PROVIDER);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Fetch global provider catalog via `platformApi`
  const loadProviders = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await platformApi.get('/providers');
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

  // Parse comma-separated `supported_services` and create/update provider via `platformApi`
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
        await platformApi.put(`/providers/${form.provider_id}`, payload);
        showToast('Global booking provider updated');
      } else {
        await platformApi.post('/providers', payload);
        showToast('Global booking provider registered');
      }
      setFormOpen(false);
      await loadProviders();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Enable or disable a global booking provider across the platform
  const handleToggleStatus = async (provider) => {
    const next = provider.status === 'active' ? 'inactive' : 'active';
    try {
      await platformApi.patch(`/providers/${provider.provider_id}/status`, { status: next });
      showToast(`Provider ${provider.provider_code} set to ${next}`);
      await loadProviders();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Delete an unlinked global provider via `platformApi`
  const handleDeleteProvider = async () => {
    if (!deleteTarget?.provider_id) return;
    try {
      await platformApi.delete(`/providers/${deleteTarget.provider_id}`);
      showToast(`Provider ${deleteTarget.provider_code} deleted`);
      setDeleteTarget(null);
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
          <Globe className="w-4 h-4 text-teal-600 shrink-0" />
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
        <div className="flex items-center gap-1.5">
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
            className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
            title="Edit Provider"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleToggleStatus(r)}
            className="px-2 py-1 text-[11px] font-medium border border-slate-300 rounded hover:bg-slate-50"
          >
            {r.status === 'active' ? 'Disable' : 'Enable'}
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(r)}
            className="p-1.5 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
            title="Delete Provider"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Global Booking Providers"
        subtitle="Manage the platform-wide catalog of travel suppliers, GDS networks, and sandbox adapters"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_PROVIDER);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Register Global Provider
          </button>
        }
      />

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

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <div>
              {form.provider_id && (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(form)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Provider
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setFormOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-sm font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 cursor-pointer">
                Save Provider
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteProvider}
        title="Delete Global Booking Provider"
        message={
          deleteTarget
            ? `Permanently delete provider "${deleteTarget.provider_code} - ${deleteTarget.provider_name}"? Providers linked to tenant integrations cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Provider"
      />
    </div>
  );
}
