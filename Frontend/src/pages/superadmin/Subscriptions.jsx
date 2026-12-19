import { useEffect, useState } from 'react';
import { ArrowUpCircle, ShieldCheck } from 'lucide-react';
import { platformApi } from '../../services/apiClient.js';
import { useSuperAdmin } from '../../context/SuperAdminContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate, formatINR } from '../../utils/formatters.js';

/**
 * Platform Super Admin (`/sd`) page for managing tenant subscriptions.
 * Reviews subscription history, approves pending upgrade requests, cancels plans,
 * and provisions active subscriptions for tenants via `platformApi`.
 */
export default function Subscriptions() {
  const { showToast } = useSuperAdmin();
  const [subscriptions, setSubscriptions] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({
    tenant_id: '',
    plan_id: '',
    payment_status: 'paid',
    replace_active: true,
  });
  const [upgradeTarget, setUpgradeTarget] = useState(null);
  const [upgradeForm, setUpgradeForm] = useState({
    plan_id: '',
    payment_status: 'paid',
  });
  const [upgrading, setUpgrading] = useState(false);

  // Load status-filtered subscriptions along with tenant and plan lookup lists via `platformApi`
  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [subRes, tenRes, planRes] = await Promise.all([
        platformApi.get('/subscriptions', {
          subscription_status: statusFilter !== 'ALL' ? statusFilter : undefined,
          limit: 100,
        }),
        platformApi.get('/tenants', { limit: 200 }).catch(() => ({ data: [] })),
        platformApi.get('/plans').catch(() => ({ data: [] })),
      ]);
      setSubscriptions(Array.isArray(subRes?.data) ? subRes.data : []);
      setTenants(Array.isArray(tenRes?.data) ? tenRes.data : []);
      setPlans(Array.isArray(planRes?.data) ? planRes.data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter]);

  // Provision a new active subscription for the selected tenant and plan via `platformApi`
  const handleAssign = async (e) => {
    e.preventDefault();
    try {
      await platformApi.post('/subscriptions', {
        ...assignForm,
        subscription_status: 'active',
      });
      showToast('Active subscription provisioned for tenant');
      setAssignOpen(false);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Open the upgrade modal preselected with the first active plan different from the current plan
  const openUpgradeModal = (sub) => {
    const currentPlanId = sub.plan_id?.plan_id || sub.plan_id?._id || sub.plan_id || '';
    const activePlans = plans.filter((p) => p.status !== 'inactive');
    const nextPlan = activePlans.find((p) => p.plan_id !== currentPlanId) || activePlans[0] || null;
    setUpgradeTarget(sub);
    setUpgradeForm({
      plan_id: nextPlan?.plan_id || '',
      payment_status: 'paid',
    });
  };

  // Replace an ongoing active subscription with a newly selected plan atomically via `replace_active: true`
  const handleUpgrade = async (e) => {
    e.preventDefault();
    if (!upgradeTarget || !upgradeForm.plan_id) return;
    const tenantId = upgradeTarget.tenant_id?.tenant_id || upgradeTarget.tenant_id?._id || upgradeTarget.tenant_id;
    setUpgrading(true);
    try {
      await platformApi.post('/subscriptions', {
        tenant_id: tenantId,
        plan_id: upgradeForm.plan_id,
        payment_status: upgradeForm.payment_status,
        subscription_status: 'active',
        replace_active: true,
      });
      const chosenPlan = plans.find((p) => p.plan_id === upgradeForm.plan_id);
      showToast(`Plan upgraded to ${chosenPlan?.plan_name || 'new plan'} successfully`);
      setUpgradeTarget(null);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUpgrading(false);
    }
  };

  // Approve pending subscription requests via `/activate` or update lifecycle status via `/status`
  const handleUpdateStatus = async (sub, status) => {
    try {
      if (status === 'active' && sub.subscription_status === 'pending') {
        await platformApi.patch(`/subscriptions/${sub.subscription_id}/activate`, {
          payment_status: 'paid',
          replace_active: true,
        });
      } else {
        await platformApi.patch(`/subscriptions/${sub.subscription_id}/status`, { status });
      }
      showToast(`Subscription updated to ${status}`);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Platform Subscriptions"
        subtitle="Review tenant subscription history, approve pending requests, and assign plans"
        actions={
          <button
            type="button"
            onClick={() => {
              setAssignForm({
                tenant_id: tenants[0]?.tenant_id || '',
                plan_id: plans[0]?.plan_id || '',
                payment_status: 'paid',
                replace_active: true,
              });
              setAssignOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 shadow-xs cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Assign Plan to Tenant
          </button>
        }
      />

      <div className="flex items-center gap-2">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full sm:w-auto px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl"
        >
          <option value="ALL">All Statuses</option>
          <option value="active">Active</option>
          <option value="pending">Pending Requests</option>
          <option value="expired">Expired</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <ErrorState message={error} onRetry={loadData} />

      {loading ? (
        <LoadingState label="Loading tenant subscriptions..." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100">
            {subscriptions.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-slate-500">
                No subscription records found.
              </div>
            ) : (
              subscriptions.map((s) => (
                <div key={s.subscription_id} className="p-4 space-y-2.5 text-[13px]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 break-words">
                        {s.tenant_id?.tenant_name || s.tenant_id || '-'}
                      </div>
                      <div className="text-xs font-mono-num text-slate-500">
                        {s.tenant_id?.tenant_code || ''}
                      </div>
                    </div>
                    <StatusLabel status={s.subscription_status} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <span className="text-slate-400 block">Plan &amp; Quotas</span>
                      <strong className="text-slate-800">{s.plan_id?.plan_name || '-'}</strong>
                      <div className="text-[11px] text-slate-500">{s.plan_id?.branch_limit ?? '-'} br · {s.plan_id?.user_limit ?? '-'} usr</div>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Amount</span>
                      <strong className="font-mono-num text-slate-900">{formatINR(s.amount)}</strong>
                      <div className="text-[11px] text-slate-500 capitalize">{s.payment_status}</div>
                    </div>
                  </div>
                  <div className="text-xs font-mono-num text-slate-600">
                    Period: {formatDate(s.start_date)} → {formatDate(s.end_date)}
                  </div>
                  {(s.subscription_status === 'pending' || s.subscription_status === 'active') && (
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap justify-end gap-2">
                      {s.subscription_status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(s, 'active')}
                          className="px-3 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700"
                        >
                          Approve &amp; Activate
                        </button>
                      )}
                      {s.subscription_status === 'active' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openUpgradeModal(s)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-teal-600 text-white rounded hover:bg-teal-700 cursor-pointer"
                          >
                            <ArrowUpCircle className="w-3.5 h-3.5" /> Upgrade Plan
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(s, 'cancelled')}
                            className="px-3 py-1.5 text-xs font-medium border border-red-200 text-red-700 rounded hover:bg-red-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Tenant</th>
                  <th className="px-4 py-3">Plan &amp; Quotas</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subscriptions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No subscription records found.
                    </td>
                  </tr>
                ) : (
                  subscriptions.map((s) => (
                    <tr key={s.subscription_id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {s.tenant_id?.tenant_name || s.tenant_id || '-'}
                        </div>
                        <div className="text-[11px] font-mono-num text-slate-500">
                          {s.tenant_id?.tenant_code || ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{s.plan_id?.plan_name || '-'}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.plan_id?.branch_limit ?? '-'} branches · {s.plan_id?.user_limit ?? '-'} users
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono-num">
                        {formatDate(s.start_date)} → {formatDate(s.end_date)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold">{formatINR(s.amount)}</td>
                      <td className="px-4 py-3 capitalize">{s.payment_status}</td>
                      <td className="px-4 py-3">
                        <StatusLabel status={s.subscription_status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {s.subscription_status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(s, 'active')}
                              className="px-2.5 py-1 text-[11px] font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700"
                            >
                              Approve &amp; Activate
                            </button>
                          )}
                          {s.subscription_status === 'active' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openUpgradeModal(s)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-teal-600 text-white rounded hover:bg-teal-700 cursor-pointer"
                              >
                                <ArrowUpCircle className="w-3.5 h-3.5" /> Upgrade
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateStatus(s, 'cancelled')}
                                className="px-2.5 py-1 text-[11px] font-medium border border-red-200 text-red-700 rounded hover:bg-red-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Assign Active Subscription to Tenant" size="sm">
        <form onSubmit={handleAssign} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tenant *</label>
            <select
              required
              value={assignForm.tenant_id}
              onChange={(e) => setAssignForm({ ...assignForm, tenant_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              {tenants.map((t) => (
                <option key={t.tenant_id} value={t.tenant_id}>
                  {t.tenant_name} ({t.tenant_code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">SaaS Plan *</label>
            <select
              required
              value={assignForm.plan_id}
              onChange={(e) => setAssignForm({ ...assignForm, plan_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              {plans.map((p) => (
                <option key={p.plan_id} value={p.plan_id}>
                  {p.plan_name} ({formatINR(p.price)} / {p.billing_cycle})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setAssignOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 cursor-pointer">
              Activate Subscription
            </button>
          </div>
        </form>
      </Modal>

      {/* Upgrade Ongoing Plan Modal */}
      <Modal
        open={Boolean(upgradeTarget)}
        onClose={() => setUpgradeTarget(null)}
        title="Upgrade Ongoing Subscription Plan"
        size="sm"
      >
        {upgradeTarget && (() => {
          const currentPlanId = upgradeTarget.plan_id?.plan_id || upgradeTarget.plan_id?._id || upgradeTarget.plan_id || '';
          const selectedPlan = plans.find((p) => p.plan_id === upgradeForm.plan_id);
          return (
            <form onSubmit={handleUpgrade} className="space-y-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                <div className="font-semibold text-slate-900">
                  {upgradeTarget.tenant_id?.tenant_name || '-'}
                  {upgradeTarget.tenant_id?.tenant_code ? ` (${upgradeTarget.tenant_id.tenant_code})` : ''}
                </div>
                <div className="text-slate-600">
                  Current Plan: <strong className="text-slate-800">{upgradeTarget.plan_id?.plan_name || '-'}</strong>
                  {' · '}{formatINR(upgradeTarget.amount)}
                  {' · '}{upgradeTarget.plan_id?.branch_limit ?? '-'} br / {upgradeTarget.plan_id?.user_limit ?? 'Unlimited'} usr
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">New Plan *</label>
                <select
                  required
                  value={upgradeForm.plan_id}
                  onChange={(e) => setUpgradeForm({ ...upgradeForm, plan_id: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  {plans
                    .filter((p) => p.status !== 'inactive')
                    .map((p) => (
                      <option
                        key={p.plan_id}
                        value={p.plan_id}
                        disabled={p.plan_id === currentPlanId}
                      >
                        {p.plan_name} ({formatINR(p.price)} / {p.billing_cycle})
                        {p.plan_id === currentPlanId ? ' — Current' : ''}
                      </option>
                    ))}
                </select>
              </div>

              {selectedPlan && (
                <div className="bg-teal-50/70 border border-teal-200 rounded-lg p-3 text-xs text-teal-900 space-y-0.5">
                  <div className="font-semibold">{selectedPlan.plan_name} Quotas</div>
                  <div>
                    {selectedPlan.branch_limit} branches · {selectedPlan.user_limit ?? 'Unlimited'} users · {formatINR(selectedPlan.price)} / {selectedPlan.billing_cycle}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Status</label>
                <select
                  value={upgradeForm.payment_status}
                  onChange={(e) => setUpgradeForm({ ...upgradeForm, payment_status: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  <option value="paid">Paid</option>
                  <option value="trial">Trial</option>
                  <option value="pending">Pending</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setUpgradeTarget(null)}
                  className="px-3.5 py-2 text-xs border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={upgrading || !upgradeForm.plan_id || upgradeForm.plan_id === currentPlanId}
                  className="px-4 py-2 text-sm font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
                >
                  {upgrading ? 'Upgrading...' : 'Upgrade Plan'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>
    </div>
  );
}
