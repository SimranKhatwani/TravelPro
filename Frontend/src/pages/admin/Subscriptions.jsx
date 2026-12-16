import { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Send } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate, formatINR } from '../../utils/formatters.js';

export default function Subscriptions() {
  const { hasPermission, refreshBootstrap, showToast } = useERP();
  const canManageTenant = hasPermission('administration.manage');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [plans, setPlans] = useState([]);
  const [currentSub, setCurrentSub] = useState(null);
  const [history, setHistory] = useState([]);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [plansRes, curRes, histRes] = await Promise.all([
        api.get('/plans'),
        api.get('/subscriptions/current').catch(() => ({ data: null })),
        api.get('/subscriptions').catch(() => ({ data: [] })),
      ]);
      setPlans(Array.isArray(plansRes?.data) ? plansRes.data : []);
      setCurrentSub(curRes?.data || null);
      setHistory(Array.isArray(histRes?.data) ? histRes.data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRequestUpgrade = async (planId) => {
    try {
      await api.post('/subscriptions/request', { plan_id: planId });
      showToast('Subscription upgrade request submitted (Pending Platform Admin activation)');
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCancelSub = async (subId) => {
    try {
      await api.patch(`/subscriptions/${subId}/cancel`, {});
      showToast('Subscription cancelled');
      await loadData();
      await refreshBootstrap();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const usage = currentSub?.usage;
  const activePlan = currentSub?.plan_id;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscriptions & Plan Quotas"
        subtitle="View active plan limits, feature entitlements, and request upgrades (activated by Platform Super Admin)"
      />

      <ErrorState message={error} onRetry={loadData} />

      {loading ? (
        <LoadingState label="Loading subscription & plans..." />
      ) : (
        <>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="text-xs text-slate-500">Current Subscription</div>
                <div className="text-lg font-semibold text-slate-900 flex items-center gap-2 mt-0.5">
                  <CreditCard className="w-4 h-4 text-teal-600" />
                  {activePlan?.plan_name || 'No Active Subscription'}
                  {currentSub?.subscription_status && (
                    <StatusLabel status={currentSub.subscription_status} />
                  )}
                </div>
                {currentSub && (
                  <div className="text-xs text-slate-500 mt-1">
                    Billing: <span className="capitalize">{activePlan?.billing_cycle}</span> · Start:{' '}
                    <span className="font-mono-num">{formatDate(currentSub.start_date)}</span> · Expiry:{' '}
                    <span className="font-mono-num">{formatDate(currentSub.end_date)}</span>
                  </div>
                )}
              </div>
              {currentSub && canManageTenant && currentSub.subscription_status === 'active' && (
                <button
                  type="button"
                  onClick={() => handleCancelSub(currentSub.subscription_id)}
                  className="px-3 py-1.5 text-xs border border-red-200 text-red-700 rounded-md hover:bg-red-50"
                >
                  Cancel Subscription
                </button>
              )}
            </div>

            {activePlan && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 text-xs">
                <div className="p-3 bg-slate-50 rounded-md border border-slate-200/70">
                  <div className="text-slate-500">Branch Quota Usage</div>
                  <div className="text-base font-semibold font-mono-num text-slate-900 mt-1">
                    {usage?.branches_used ?? 0} / {activePlan.branch_limit}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded-md border border-slate-200/70">
                  <div className="text-slate-500">User Quota Usage</div>
                  <div className="text-base font-semibold font-mono-num text-slate-900 mt-1">
                    {usage?.users_used ?? 0} / {activePlan.user_limit}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded-md border border-slate-200/70">
                  <div className="text-slate-500">Enabled Modules / Features</div>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {(activePlan.features || []).map((f) => (
                      <span
                        key={f}
                        className="px-2 py-0.5 text-[10px] font-medium bg-teal-50 text-teal-800 border border-teal-200 rounded"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Available SaaS Plans</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans.map((plan) => {
                const isCurrent = activePlan?.plan_id === plan.plan_id;
                return (
                  <div
                    key={plan.plan_id}
                    className={`bg-white rounded-lg border p-5 flex flex-col justify-between ${
                      isCurrent ? 'border-teal-600 ring-1 ring-teal-600' : 'border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-semibold text-slate-900">{plan.plan_name}</h3>
                        <StatusLabel status={plan.status} />
                      </div>
                      <p className="text-xs text-slate-500 mt-1">{plan.description || 'Multi-tenant ERP plan'}</p>
                      <div className="mt-3 text-xl font-bold font-mono-num text-slate-900">
                        {formatINR(plan.price)}{' '}
                        <span className="text-xs font-normal text-slate-500">/ {plan.billing_cycle}</span>
                      </div>
                      <ul className="mt-4 space-y-1.5 text-xs text-slate-700">
                        <li className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                          Up to <strong className="font-mono-num">{plan.branch_limit}</strong> Branches
                        </li>
                        <li className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                          Up to <strong className="font-mono-num">{plan.user_limit}</strong> Users
                        </li>
                      </ul>
                      <div className="mt-3 flex flex-wrap gap-1">
                        {(plan.features || []).map((f) => (
                          <span
                            key={f}
                            className="px-1.5 py-0.5 text-[10px] bg-slate-100 text-slate-700 rounded"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 pt-3 border-t border-slate-100">
                      {isCurrent ? (
                        <div className="text-center text-xs font-semibold text-teal-700 py-1.5">
                          Active Plan
                        </div>
                      ) : canManageTenant ? (
                        <button
                          type="button"
                          onClick={() => handleRequestUpgrade(plan.plan_id)}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
                        >
                          <Send className="w-3.5 h-3.5" /> Request Plan Change
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {history.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">
                Tenant Subscription History
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-4 py-2.5">Plan</th>
                      <th className="px-4 py-2.5">Start Date</th>
                      <th className="px-4 py-2.5">End Date</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5">Payment</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.map((s) => (
                      <tr key={s.subscription_id}>
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          {s.plan_id?.plan_name || '-'}
                        </td>
                        <td className="px-4 py-2.5 font-mono-num">{formatDate(s.start_date)}</td>
                        <td className="px-4 py-2.5 font-mono-num">{formatDate(s.end_date)}</td>
                        <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(s.amount)}</td>
                        <td className="px-4 py-2.5 capitalize">{s.payment_status}</td>
                        <td className="px-4 py-2.5">
                          <StatusLabel status={s.subscription_status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
