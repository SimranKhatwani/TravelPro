import { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, CreditCard, RefreshCw } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate, formatINR } from '../../utils/formatters.js';

/**
 * Tenant Admin portal page for viewing the agency's active SaaS subscription,
 * enabled module entitlements, and billing history, and for cancelling active plans.
 */
export default function Subscriptions() {
  const { hasPermission, refreshBootstrap, showToast } = useERP();
  const canManageTenant = hasPermission('administration.manage');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [currentSub, setCurrentSub] = useState(null);
  const [history, setHistory] = useState([]);

  // Fetch current active subscription and historical records via tenant-scoped `api`
  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [curRes, histRes] = await Promise.all([
        api.get('/subscriptions/current').catch(() => ({ data: null })),
        api.get('/subscriptions').catch(() => ({ data: [] })),
      ]);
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

  // Cancel active subscription via tenant `api` and refresh bootstrap entitlements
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

  const activePlan = currentSub?.plan_id;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Current Subscription Details"
        subtitle="Active agency plan details, billing validity, payment status, and enabled modules"
        actions={
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold text-slate-700 bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 shadow-xs transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-slate-500" /> Refresh
          </button>
        }
      />

      <ErrorState message={error} onRetry={loadData} />

      {loading ? (
        <LoadingState label="Loading active subscription details..." />
      ) : (
        <>
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Active Subscription Plan
                </div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 flex flex-wrap items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-600 shrink-0">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <span>{activePlan?.plan_name || 'No Active Subscription'}</span>
                  {currentSub?.subscription_status && (
                    <StatusLabel status={currentSub.subscription_status} />
                  )}
                </div>
                {activePlan?.description && (
                  <p className="text-sm text-slate-500">{activePlan.description}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {activePlan && (
                  <div className="text-left sm:text-right px-4 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="text-xs text-slate-500">Plan Tariff</div>
                    <div className="text-lg font-bold font-mono-num text-slate-900">
                      {formatINR(currentSub?.amount ?? activePlan.price ?? 0)}{' '}
                      <span className="text-xs font-medium text-slate-500 capitalize">
                        / {activePlan.billing_cycle || 'monthly'}
                      </span>
                    </div>
                  </div>
                )}

                {currentSub && canManageTenant && currentSub.subscription_status === 'active' && (
                  <button
                    type="button"
                    onClick={() => handleCancelSub(currentSub.subscription_id)}
                    className="px-3.5 py-2 text-[13px] font-semibold border border-red-200 text-red-700 rounded-xl hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    Cancel Subscription
                  </button>
                )}
              </div>
            </div>

            {currentSub && activePlan ? (
              <div className="space-y-5 pt-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200/80">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                      <span>Validity Period</span>
                      <Calendar className="w-4 h-4 text-slate-500" />
                    </div>
                    <div className="text-sm font-semibold font-mono-num text-slate-900 mt-1.5">
                      {formatDate(currentSub.start_date)} – {formatDate(currentSub.end_date)}
                    </div>
                  </div>

                  <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200/80">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                      <span>Payment Status</span>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div className="mt-1.5">
                      <StatusLabel status={currentSub.payment_status || 'paid'} />
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200/80">
                  <div className="text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2.5">
                    Enabled Modules &amp; Features
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(activePlan.features || []).length === 0 ? (
                      <span className="text-sm text-slate-500">No module restrictions specified.</span>
                    ) : (
                      (activePlan.features || []).map((f) => (
                        <span
                          key={f}
                          className="px-3 py-1 text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200 rounded-full"
                        >
                          {f}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-sm text-slate-500">
                No active subscription plan is currently assigned to your agency. Contact Platform Administration to activate a subscription.
              </div>
            )}
          </div>

          {history.length > 0 && (
            <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
              <div className="px-4 sm:px-5 py-4 border-b border-slate-200/80 text-base font-bold text-slate-900">
                Tenant Subscription History
              </div>
              <div className="md:hidden divide-y divide-slate-100 text-xs">
                {history.map((s) => (
                  <div key={s.subscription_id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-sm text-slate-900">{s.plan_id?.plan_name || '-'}</div>
                      <StatusLabel status={s.subscription_status} />
                    </div>
                    <div className="font-mono-num text-slate-600">
                      {formatDate(s.start_date)} → {formatDate(s.end_date)}
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="capitalize text-slate-500">Payment: {s.payment_status}</span>
                      <strong className="font-mono-num text-sm text-slate-900">{formatINR(s.amount)}</strong>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50/90 text-slate-500 uppercase text-xs font-semibold">
                    <tr>
                      <th className="px-5 py-3.5">Plan</th>
                      <th className="px-5 py-3.5">Start Date</th>
                      <th className="px-5 py-3.5">End Date</th>
                      <th className="px-5 py-3.5 text-right">Amount</th>
                      <th className="px-5 py-3.5">Payment</th>
                      <th className="px-5 py-3.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.map((s) => (
                      <tr key={s.subscription_id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 font-semibold text-slate-900">
                          {s.plan_id?.plan_name || '-'}
                        </td>
                        <td className="px-5 py-3.5 font-mono-num">{formatDate(s.start_date)}</td>
                        <td className="px-5 py-3.5 font-mono-num">{formatDate(s.end_date)}</td>
                        <td className="px-5 py-3.5 text-right font-mono-num font-semibold">
                          {formatINR(s.amount)}
                        </td>
                        <td className="px-5 py-3.5 capitalize">{s.payment_status}</td>
                        <td className="px-5 py-3.5">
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
