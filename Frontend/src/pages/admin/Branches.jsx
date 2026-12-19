import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, AlertTriangle } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { INDIAN_STATES, isValidPhone, normalizeLoadedPhone, sanitizePhoneInput } from '../../utils/formatters.js';

const EMPTY_BRANCH = {
  branch_code: '',
  branch_name: '',
  contact_person: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  state: 'Rajasthan',
  status: 'active',
};

/**
 * Tenant Admin portal page for managing organization branches.
 * Loads branch records and active subscription data via tenant-scoped `api`,
 * enforces subscription branch quotas, and validates 10-digit phone numbers.
 */
export default function Branches() {
  const { hasPermission, refreshBootstrap, showToast, subscription } = useERP();
  // Gate create/edit/delete controls behind branch administration RBAC permission
  const canManage = hasPermission('administration.manage_branches');

  const [branches, setBranches] = useState([]);
  const [subInfo, setSubInfo] = useState(subscription || null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_BRANCH);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Fetch branch list alongside current subscription to evaluate branch quota usage
  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [brRes, curSubRes] = await Promise.all([
        api.get('/branches'),
        api.get('/subscriptions/current').catch(() => ({ data: null })),
      ]);
      setBranches(Array.isArray(brRes?.data) ? brRes.data : []);
      if (curSubRes?.data) setSubInfo(curSubRes.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Enforce SaaS plan quota against currently active branches
  const branchLimit = subInfo?.plan_id?.branch_limit ?? subInfo?.usage?.branches_limit ?? null;
  const activeCount = branches.filter((b) => b.status === 'active').length;
  const quotaExceeded = branchLimit !== null && activeCount >= branchLimit;

  // Validate 10-digit phone format and persist branch changes via tenant `api`
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isValidPhone(form.phone)) {
      showToast('Phone number must be a valid 10-digit number (digits only, no leading 0)', 'error');
      return;
    }
    setSaving(true);
    try {
      if (form.branch_id) {
        await api.put(`/branches/${form.branch_id}`, {
          branch_name: form.branch_name,
          contact_person: form.contact_person,
          phone: form.phone,
          email: form.email,
          address: form.address,
          city: form.city,
          state: form.state,
          status: form.status,
        });
        showToast('Branch updated');
      } else {
        await api.post('/branches', form);
        showToast('Branch created');
      }
      setOpen(false);
      await loadData();
      await refreshBootstrap();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Delete branch via tenant `api` and sync global ERP bootstrap state
  const handleDeleteBranch = async () => {
    if (!deleteTarget?.branch_id) return;
    try {
      await api.delete(`/branches/${deleteTarget.branch_id}`);
      showToast(`Branch ${deleteTarget.branch_code} deleted`);
      setDeleteTarget(null);
      setOpen(false);
      await loadData();
      await refreshBootstrap();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const columns = [
    {
      key: 'branch_code',
      header: 'Code',
      sortable: true,
      render: (r) => <span className="font-mono-num font-semibold text-slate-900">{r.branch_code}</span>,
    },
    {
      key: 'branch_name',
      header: 'Branch Name',
      sortable: true,
      render: (r) => <span className="font-medium text-slate-900">{r.branch_name}</span>,
    },
    {
      key: 'city',
      header: 'Location',
      render: (r) => [r.city, r.state].filter(Boolean).join(', ') || '-',
    },
    {
      key: 'contact_person',
      header: 'Contact Details',
      render: (r) => (
        <div className="text-xs">
          <div>{r.contact_person || '-'}</div>
          <div className="text-[11px] text-slate-500">{[r.phone, r.email].filter(Boolean).join(' · ')}</div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusLabel status={r.status} />,
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setForm({ ...EMPTY_BRANCH, ...r, phone: normalizeLoadedPhone(r.phone) });
                    setOpen(true);
                  }}
                  className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                  title="Edit Branch"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(r)}
                  className="p-1.5 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                  title="Delete Branch"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Branch Management"
        subtitle="Branches belong directly to your Tenant and enforce plan branch quotas"
        actions={
          canManage && (
            <button
              type="button"
              disabled={quotaExceeded}
              onClick={() => {
                setForm(EMPTY_BRANCH);
                setOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed"
              title={quotaExceeded ? 'Subscription branch quota reached' : 'Create new branch'}
            >
              <Plus className="w-3.5 h-3.5" /> Add Branch
            </button>
          )
        }
      />

      {branchLimit !== null && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
            quotaExceeded
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-white border-slate-200 text-slate-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {quotaExceeded && <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />}
            <span>
              Plan: <strong>{subInfo?.plan_id?.plan_name || 'Active Subscription'}</strong> · Branch Usage:{' '}
              <strong className="font-mono-num">
                {activeCount} / {branchLimit}
              </strong>{' '}
              active branches
            </span>
          </div>
          {quotaExceeded && (
            <span className="font-medium text-amber-800">
              Branch quota limit reached. Request a plan upgrade under Subscriptions to add more branches.
            </span>
          )}
        </div>
      )}

      <ErrorState message={error} onRetry={loadData} />

      <DataTable
        data={branches}
        columns={columns}
        rowKey="branch_id"
        loading={loading}
        searchPlaceholder="Search branch code, name, city..."
        searchKeys={['branch_code', 'branch_name', 'city', 'state', 'contact_person']}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.branch_id ? `Edit Branch: ${form.branch_code}` : 'Create New Branch'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Branch Code *</label>
              <input
                required
                readOnly={Boolean(form.branch_id)}
                value={form.branch_code}
                onChange={(e) => setForm({ ...form, branch_code: e.target.value.toUpperCase() })}
                placeholder="DEL01"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num uppercase read-only:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Branch Name *</label>
              <input
                required
                value={form.branch_name}
                onChange={(e) => setForm({ ...form, branch_name: e.target.value })}
                placeholder="Delhi Connaught Place"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Person</label>
              <input
                value={form.contact_person}
                onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone (10 digits)</label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="[1-9][0-9]{9}"
                placeholder="10-digit phone number"
                title="Enter a valid 10-digit phone number (no leading 0)"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: sanitizePhoneInput(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
              <select
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.name}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            {form.branch_id && (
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
            )}
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
              <input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <div>
              {form.branch_id && (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(form)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Branch
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3.5 py-2 text-xs border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : form.branch_id ? 'Update Branch' : 'Create Branch'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteBranch}
        title="Delete Branch"
        message={
          deleteTarget
            ? `Permanently delete branch "${deleteTarget.branch_code} - ${deleteTarget.branch_name}"? Branches linked to users, bookings, or accounting records cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Branch"
      />
    </div>
  );
}
