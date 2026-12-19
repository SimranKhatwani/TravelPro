import { useEffect, useState } from 'react';
import { CheckCircle2, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { platformApi } from '../../services/apiClient.js';
import { useSuperAdmin } from '../../context/SuperAdminContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatINR } from '../../utils/formatters.js';

const EMPTY_PLAN = {
  plan_name: '',
  description: '',
  price: 4999,
  billing_cycle: 'monthly',
  branch_limit: 5,
  user_limit: 25,
  features: 'travel_operations,booking_integrations,sales_purchases,financial_management,accounting_taxation,reports',
  status: 'active',
};

/**
 * Platform Super Admin (`/sd`) page for configuring global SaaS subscription plans.
 * Manages pricing, billing cycles, branch/user quotas, and module entitlements via `platformApi`.
 */
export default function Plans() {
  const { showToast } = useSuperAdmin();
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_PLAN);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Load global SaaS plan catalog via `platformApi`
  const loadPlans = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await platformApi.get('/plans');
      setPlans(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlans();
  }, []);

  // Normalize numeric quotas and comma-separated module features, then create/update plan
  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        plan_name: form.plan_name.trim(),
        description: form.description,
        price: Number(form.price || 0),
        billing_cycle: form.billing_cycle,
        branch_limit: Number(form.branch_limit || 1),
        user_limit: Number(form.user_limit || 1),
        status: form.status,
        features: String(form.features || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      if (form.plan_id) {
        await platformApi.put(`/plans/${form.plan_id}`, payload);
        showToast('SaaS plan updated');
      } else {
        await platformApi.post('/plans', payload);
        showToast('SaaS plan created');
      }
      setModalOpen(false);
      await loadPlans();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Toggle plan availability (`active` <-> `inactive`) via `platformApi`
  const handleToggleStatus = async (plan) => {
    const next = plan.status === 'active' ? 'inactive' : 'active';
    try {
      await platformApi.patch(`/plans/${plan.plan_id}/status`, { status: next });
      showToast(`Plan ${plan.plan_name} set to ${next}`);
      await loadPlans();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Delete an unassigned SaaS plan via `platformApi`
  const handleDeletePlan = async () => {
    if (!deleteTarget?.plan_id) return;
    try {
      await platformApi.delete(`/plans/${deleteTarget.plan_id}`);
      showToast(`Plan "${deleteTarget.plan_name}" deleted`);
      setDeleteTarget(null);
      setModalOpen(false);
      await loadPlans();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="SaaS Plans & Quotas"
        subtitle="Configure subscription tiers, branch & user limits, billing cycles, and module entitlements"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_PLAN);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Create SaaS Plan
          </button>
        }
      />

      <ErrorState message={error} onRetry={loadPlans} />

      {loading ? (
        <LoadingState label="Loading SaaS plan catalog..." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((plan) => (
            <div
              key={plan.plan_id}
              className="bg-white rounded-lg border border-slate-200 p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-teal-600" />
                    <h3 className="text-base font-semibold text-slate-900">{plan.plan_name}</h3>
                  </div>
                  <StatusLabel status={plan.status} />
                </div>
                <p className="text-xs text-slate-500 mt-1">{plan.description || 'Multi-tenant TravelPro plan'}</p>
                <div className="mt-3 text-xl font-bold font-mono-num text-slate-900">
                  {formatINR(plan.price)}{' '}
                  <span className="text-xs font-normal text-slate-500">/ {plan.billing_cycle}</span>
                </div>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-700">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                    Branch Quota: <strong className="font-mono-num">{plan.branch_limit}</strong>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                    User Quota: <strong className="font-mono-num">{plan.user_limit}</strong>
                  </li>
                </ul>
                <div className="mt-3 flex flex-wrap gap-1">
                  {(plan.features || []).map((f) => (
                    <span key={f} className="px-1.5 py-0.5 text-[10px] bg-slate-100 text-slate-700 rounded">
                      {f}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setForm({
                      ...plan,
                      features: (plan.features || []).join(', '),
                    });
                    setModalOpen(true);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  <Pencil className="w-3 h-3" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleStatus(plan)}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  {plan.status === 'active' ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(plan)}
                  className="p-1.5 text-rose-600 border border-rose-200 bg-rose-50 rounded-md hover:bg-rose-100 cursor-pointer"
                  title="Delete Plan"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.plan_id ? `Edit SaaS Plan: ${form.plan_name}` : 'Create Global SaaS Plan'}
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Plan Name *</label>
              <input
                required
                value={form.plan_name}
                onChange={(e) => setForm({ ...form, plan_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Price (INR) *</label>
              <input
                type="number"
                required
                min={0}
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Billing Cycle</label>
              <select
                value={form.billing_cycle}
                onChange={(e) => setForm({ ...form, billing_cycle: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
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
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Branch Limit *</label>
              <input
                type="number"
                required
                min={1}
                value={form.branch_limit}
                onChange={(e) => setForm({ ...form, branch_limit: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">User Limit *</label>
              <input
                type="number"
                required
                min={1}
                value={form.user_limit}
                onChange={(e) => setForm({ ...form, user_limit: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Enabled Features (comma-separated)</label>
              <input
                value={form.features}
                onChange={(e) => setForm({ ...form, features: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <div>
              {form.plan_id && (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(form)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Plan
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 cursor-pointer">
                {saving ? 'Saving...' : 'Save Plan'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeletePlan}
        title="Delete SaaS Plan"
        message={
          deleteTarget
            ? `Permanently delete plan "${deleteTarget.plan_name}"? Plans assigned to existing tenant subscriptions cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Plan"
      />
    </div>
  );
}
