import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpCircle, Building2, CreditCard, GitBranch, Users } from 'lucide-react';
import { platformApi } from '../../services/apiClient.js';
import { useSuperAdmin } from '../../context/SuperAdminContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate, formatINR } from '../../utils/formatters.js';

/**
 * Platform Super Admin (`/sd`) tenant inspection page.
 * Displays an individual tenant's business profile, resource footprint, branches,
 * and subscription history, with controls to activate, suspend, or deactivate via `platformApi`.
 */
export default function TenantDetails() {
  const { id } = useParams();
  const { showToast } = useSuperAdmin();
  const [data, setData] = useState(null);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradePlanId, setUpgradePlanId] = useState('');
  const [upgradePaymentStatus, setUpgradePaymentStatus] = useState('paid');
  const [upgrading, setUpgrading] = useState(false);

  // Fetch tenant profile, branches, subscriptions, user count, and active SaaS plans via `platformApi`
  const loadDetails = async () => {
    setLoading(true);
    setError('');
    try {
      const [res, planRes] = await Promise.all([
        platformApi.get(`/tenants/${id}`),
        platformApi.get('/plans').catch(() => ({ data: [] })),
      ]);
      setData(res?.data || null);
      setPlans(Array.isArray(planRes?.data) ? planRes.data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetails();
  }, [id]);

  // Transition tenant account status (`active` | `suspended` | `inactive`) via `platformApi`
  const handleStatusChange = async (status) => {
    try {
      await platformApi.patch(`/tenants/${id}/status`, { status });
      showToast(`Tenant status updated to ${status}`);
      await loadDetails();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  if (loading) return <LoadingState label="Loading tenant details..." />;
  if (error) return <ErrorState message={error} onRetry={loadDetails} />;
  if (!data?.tenant) return null;

  const { tenant, branches = [], subscriptions = [], user_count = 0 } = data;
  const activeSub = subscriptions.find((s) => s.subscription_status === 'active') || null;
  const currentPlanId = activeSub?.plan_id?.plan_id || activeSub?.plan_id?._id || activeSub?.plan_id || '';
  const activePlans = plans.filter((p) => p.status !== 'inactive');

  const openUpgradeModal = () => {
    const nextPlan = activePlans.find((p) => p.plan_id !== currentPlanId) || activePlans[0] || null;
    setUpgradePlanId(nextPlan?.plan_id || '');
    setUpgradePaymentStatus('paid');
    setUpgradeOpen(true);
  };

  const handleUpgradePlan = async (e) => {
    e.preventDefault();
    if (!upgradePlanId) return;
    setUpgrading(true);
    try {
      await platformApi.post('/subscriptions', {
        tenant_id: tenant.tenant_id,
        plan_id: upgradePlanId,
        payment_status: upgradePaymentStatus,
        subscription_status: 'active',
        replace_active: true,
      });
      const chosen = plans.find((p) => p.plan_id === upgradePlanId);
      showToast(`Tenant plan upgraded to ${chosen?.plan_name || 'new plan'}`);
      setUpgradeOpen(false);
      await loadDetails();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUpgrading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-xs">
        <Link to="/sd/tenants" className="inline-flex items-center gap-1 text-teal-700 hover:underline font-medium">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Tenants
        </Link>
      </div>

      <PageHeader
        title={`${tenant.tenant_name} (${tenant.tenant_code})`}
        subtitle={`Owner: ${tenant.owner_name} · ${tenant.email}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusLabel status={tenant.status} />
            {tenant.status !== 'active' && (
              <button
                type="button"
                onClick={() => handleStatusChange('active')}
                className="px-3 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded-md hover:bg-emerald-700"
              >
                Activate
              </button>
            )}
            {tenant.status === 'active' && (
              <button
                type="button"
                onClick={() => handleStatusChange('suspended')}
                className="px-3 py-1.5 text-xs font-medium bg-amber-600 text-white rounded-md hover:bg-amber-700"
              >
                Suspend
              </button>
            )}
            {tenant.status !== 'inactive' && (
              <button
                type="button"
                onClick={() => handleStatusChange('inactive')}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50"
              >
                Deactivate
              </button>
            )}
          </div>
        }
      />

      {/* Profile Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 md:col-span-2 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 pb-2 border-b border-slate-100">
            <Building2 className="w-4 h-4 text-teal-600" /> Business Profile
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div><span className="text-slate-500 block">Business Type</span><strong className="break-words">{tenant.business_type || 'Travel Agency'}</strong></div>
            <div><span className="text-slate-500 block">GSTIN</span><strong className="font-mono-num break-all">{tenant.GSTIN || '-'}</strong></div>
            <div><span className="text-slate-500 block">PAN</span><strong className="font-mono-num break-all">{tenant.PAN || '-'}</strong></div>
            <div><span className="text-slate-500 block">Phone</span><strong className="break-all">{tenant.phone || '-'}</strong></div>
            <div><span className="text-slate-500 block">Location</span><strong className="break-words">{[tenant.city, tenant.state, tenant.country].filter(Boolean).join(', ') || '-'}</strong></div>
            <div><span className="text-slate-500 block">Onboarded</span><strong className="font-mono-num">{formatDate(tenant.createdAt)}</strong></div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="font-semibold text-sm text-slate-900 pb-2 border-b border-slate-100">Resource Footprint</div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-slate-600"><GitBranch className="w-3.5 h-3.5" /> Branches</span>
            <strong className="font-mono-num text-base">{branches.length}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-slate-600"><Users className="w-3.5 h-3.5" /> Users</span>
            <strong className="font-mono-num text-base">{user_count}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-slate-600"><CreditCard className="w-3.5 h-3.5" /> Subscriptions</span>
            <strong className="font-mono-num text-base">{subscriptions.length}</strong>
          </div>
        </div>
      </div>

      {/* Branches Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">
          Direct Tenant Branches ({branches.length})
        </div>
        <div className="md:hidden divide-y divide-slate-100 text-xs">
          {branches.length === 0 ? (
            <div className="px-4 py-5 text-center text-slate-500">No branches configured.</div>
          ) : (
            branches.map((b) => (
              <div key={b.branch_id} className="p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{b.branch_name}</div>
                    <div className="font-mono-num text-[11px] text-slate-500">{b.branch_code}</div>
                  </div>
                  <StatusLabel status={b.status} />
                </div>
                <div className="text-slate-600">{[b.city, b.state].filter(Boolean).join(', ') || '-'}</div>
                <div className="text-slate-500 break-all">{b.email || b.phone || '-'}</div>
              </div>
            ))
          )}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-2.5">Code</th>
                <th className="px-4 py-2.5">Branch Name</th>
                <th className="px-4 py-2.5">City / State</th>
                <th className="px-4 py-2.5">Contact</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {branches.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-5 text-center text-slate-500">No branches configured.</td></tr>
              ) : (
                branches.map((b) => (
                  <tr key={b.branch_id}>
                    <td className="px-4 py-2.5 font-mono-num font-semibold">{b.branch_code}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{b.branch_name}</td>
                    <td className="px-4 py-2.5">{[b.city, b.state].filter(Boolean).join(', ') || '-'}</td>
                    <td className="px-4 py-2.5">{b.email || b.phone || '-'}</td>
                    <td className="px-4 py-2.5"><StatusLabel status={b.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Subscription History Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-slate-900">Subscription History</span>
          {tenant.status === 'active' && activePlans.length > 0 && (
            <button
              type="button"
              onClick={openUpgradeModal}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-teal-600 text-white rounded-lg hover:bg-teal-700 cursor-pointer"
            >
              <ArrowUpCircle className="w-3.5 h-3.5" /> {activeSub ? 'Upgrade Ongoing Plan' : 'Assign Plan'}
            </button>
          )}
        </div>
        <div className="md:hidden divide-y divide-slate-100 text-xs">
          {subscriptions.length === 0 ? (
            <div className="px-4 py-5 text-center text-slate-500">No subscriptions found.</div>
          ) : (
            subscriptions.map((s) => (
              <div key={s.subscription_id} className="p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-slate-900">{s.plan_id?.plan_name || '-'}</div>
                  <StatusLabel status={s.subscription_status} />
                </div>
                <div className="font-mono-num text-slate-600">{formatDate(s.start_date)} → {formatDate(s.end_date)}</div>
                <div className="flex items-center justify-between text-slate-600 pt-1">
                  <span className="capitalize">Payment: {s.payment_status}</span>
                  <strong className="font-mono-num text-slate-900">{formatINR(s.amount)}</strong>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-2.5">Plan</th>
                <th className="px-4 py-2.5">Start</th>
                <th className="px-4 py-2.5">End</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5">Payment</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {subscriptions.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-5 text-center text-slate-500">No subscriptions found.</td></tr>
              ) : (
                subscriptions.map((s) => (
                  <tr key={s.subscription_id}>
                    <td className="px-4 py-2.5 font-medium">{s.plan_id?.plan_name || '-'}</td>
                    <td className="px-4 py-2.5 font-mono-num">{formatDate(s.start_date)}</td>
                    <td className="px-4 py-2.5 font-mono-num">{formatDate(s.end_date)}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(s.amount)}</td>
                    <td className="px-4 py-2.5 capitalize">{s.payment_status}</td>
                    <td className="px-4 py-2.5"><StatusLabel status={s.subscription_status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        title={activeSub ? 'Upgrade Ongoing Plan' : 'Assign Plan'}
        size="sm"
      >
        <form onSubmit={handleUpgradePlan} className="space-y-3">
          {activeSub && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600">
              Current Plan: <strong className="text-slate-900">{activeSub.plan_id?.plan_name || '-'}</strong>
              {' · '}{formatINR(activeSub.amount)}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Select Plan *</label>
            <select
              required
              value={upgradePlanId}
              onChange={(e) => setUpgradePlanId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              {activePlans.map((p) => (
                <option key={p.plan_id} value={p.plan_id} disabled={p.plan_id === currentPlanId}>
                  {p.plan_name} ({formatINR(p.price)} / {p.billing_cycle})
                  {p.plan_id === currentPlanId ? ' — Current' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Payment Status</label>
            <select
              value={upgradePaymentStatus}
              onChange={(e) => setUpgradePaymentStatus(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              <option value="paid">Paid</option>
              <option value="trial">Trial</option>
              <option value="pending">Pending</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setUpgradeOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={upgrading || !upgradePlanId || upgradePlanId === currentPlanId}
              className="px-4 py-2 text-sm font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
            >
              {upgrading ? 'Updating...' : activeSub ? 'Upgrade Plan' : 'Assign Plan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
