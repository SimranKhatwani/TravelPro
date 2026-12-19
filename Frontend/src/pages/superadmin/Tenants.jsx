import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Eye, EyeOff, Plus, Search } from 'lucide-react';
import { platformApi } from '../../services/apiClient.js';
import { useSuperAdmin } from '../../context/SuperAdminContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import {
  formatDate,
  getSampleGstinForState,
  INDIAN_STATES,
  isValidPhone,
  normalizeTaxId,
  SAMPLE_TAX_IDS,
  sanitizePhoneInput,
  validateGstinInput,
  validatePanInput,
} from '../../utils/formatters.js';

const EMPTY_ONBOARD = {
  tenant_code: '',
  tenant_name: '',
  owner_name: '',
  email: '',
  phone: '',
  city: '',
  state: 'Rajasthan',
  GSTIN: '',
  PAN: '',
  branch_code: 'HQ',
  branch_name: 'Head Office',
  admin_password: 'Password@123',
  plan_id: '',
};

/**
 * Platform Super Admin (`/sd`) tenant directory and onboarding console.
 * Lists travel agency tenants, supports search/status filtering, toggles tenant
 * status (`active`/`suspended`), and validates 10-digit phone, PAN, and GSTIN on onboarding via `platformApi`.
 */
export default function Tenants() {
  const { showToast } = useSuperAdmin();
  const [tenants, setTenants] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_ONBOARD);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  // Load filtered tenants and available SaaS plans via `platformApi`
  const loadTenants = async () => {
    setLoading(true);
    setError('');
    try {
      const [tenRes, planRes] = await Promise.all([
        platformApi.get('/tenants', {
          search: search.trim() || undefined,
          status: statusFilter !== 'ALL' ? statusFilter : undefined,
          limit: 100,
        }),
        platformApi.get('/plans').catch(() => ({ data: [] })),
      ]);
      setTenants(Array.isArray(tenRes?.data) ? tenRes.data : []);
      setPlans(Array.isArray(planRes?.data) ? planRes.data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTenants();
  }, [statusFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadTenants();
  };

  // Activate or suspend a tenant organization via `platformApi`
  const handleToggleStatus = async (tenant, nextStatus) => {
    try {
      await platformApi.patch(`/tenants/${tenant.tenant_id}/status`, { status: nextStatus });
      showToast(`Tenant ${tenant.tenant_code} marked ${nextStatus}`);
      await loadTenants();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Live PAN and state-matched GSTIN validation feedback for onboarding modal
  const panError = form.PAN ? validatePanInput(form.PAN) : '';
  const gstinError = form.GSTIN ? validateGstinInput(form.GSTIN, { pan: form.PAN, state: form.state }) : '';

  // Validate 10-digit phone, PAN, and GSTIN, then provision tenant, HQ branch, admin user, and optional plan
  const handleOnboard = async (e) => {
    e.preventDefault();
    if (!isValidPhone(form.phone)) {
      showToast('Phone number must be a valid 10-digit number (digits only, no leading 0)', 'error');
      return;
    }
    const cleanPan = normalizeTaxId(form.PAN);
    const cleanGstin = normalizeTaxId(form.GSTIN);
    const panErr = validatePanInput(cleanPan);
    if (panErr) {
      showToast(panErr, 'error');
      return;
    }
    const gstinErr = validateGstinInput(cleanGstin, { pan: cleanPan, state: form.state });
    if (gstinErr) {
      showToast(gstinErr, 'error');
      return;
    }
    setSaving(true);
    try {
      await platformApi.post('/tenants', {
        ...form,
        GSTIN: cleanGstin,
        PAN: cleanPan,
        plan_id: form.plan_id || null,
      });
      showToast(`Tenant ${form.tenant_code.toUpperCase()} onboarded successfully`);
      setOnboardOpen(false);
      setForm(EMPTY_ONBOARD);
      await loadTenants();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tenant Organizations"
        subtitle="Manage multi-tenant travel agencies, account status, branch counts, and active subscriptions"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_ONBOARD);
              setOnboardOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Onboard Tenant
          </button>
        }
      />

      <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2 bg-white p-3 border border-slate-200 rounded-lg">
        <div className="relative flex-1 min-w-0 w-full sm:min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by tenant code, name, owner, or email..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full sm:w-auto px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="suspended">Suspended</option>
        </select>
        <button
          type="submit"
          className="w-full sm:w-auto px-4 py-2 text-sm font-semibold bg-slate-900 text-white rounded-xl hover:bg-slate-800 cursor-pointer"
        >
          Search
        </button>
      </form>

      <ErrorState message={error} onRetry={loadTenants} />

      {loading ? (
        <LoadingState label="Loading platform tenants..." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100">
            {tenants.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-slate-500">
                No matching tenants found.
              </div>
            ) : (
              tenants.map((t) => (
                <div key={t.tenant_id} className="p-4 space-y-2.5 text-[13px]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5 break-words">
                        <Building2 className="w-4 h-4 text-teal-600 shrink-0" />
                        <span>{t.tenant_name}</span>
                      </div>
                      <div className="text-xs font-mono-num text-slate-500 mt-0.5">{t.tenant_code}</div>
                    </div>
                    <div className="shrink-0">
                      <StatusLabel status={t.status} />
                    </div>
                  </div>
                  <div className="text-xs text-slate-600 break-words">
                    {t.owner_name} · {t.email}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <span className="text-slate-400 block">Branches / Users</span>
                      <strong className="font-mono-num text-slate-800">{t.branch_count ?? 0} / {t.user_count ?? 0}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Plan</span>
                      <strong className="text-slate-800">{t.current_subscription?.plan_id?.plan_name || 'None'}</strong>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-mono-num text-slate-400">{formatDate(t.createdAt)}</span>
                    <div className="inline-flex items-center gap-1.5">
                      <Link
                        to={`/sd/tenants/${t.tenant_id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-300 rounded hover:bg-slate-100 text-slate-700"
                      >
                        <Eye className="w-3 h-3" /> Inspect
                      </Link>
                      {t.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(t, 'suspended')}
                          className="px-2.5 py-1 text-xs font-medium border border-amber-200 text-amber-800 bg-amber-50 rounded hover:bg-amber-100"
                        >
                          Suspend
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(t, 'active')}
                          className="px-2.5 py-1 text-xs font-medium border border-emerald-200 text-emerald-800 bg-emerald-50 rounded hover:bg-emerald-100"
                        >
                          Activate
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Agency / Owner</th>
                  <th className="px-4 py-3">Branches</th>
                  <th className="px-4 py-3">Users</th>
                  <th className="px-4 py-3">Subscription Plan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tenants.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      No matching tenants found.
                    </td>
                  </tr>
                ) : (
                  tenants.map((t) => (
                    <tr key={t.tenant_id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono-num font-semibold text-slate-900">{t.tenant_code}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-teal-600 shrink-0" />
                          <div>
                            <div className="font-medium text-slate-900">{t.tenant_name}</div>
                            <div className="text-[11px] text-slate-500">
                              {t.owner_name} · {t.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono-num">{t.branch_count ?? 0}</td>
                      <td className="px-4 py-3 font-mono-num">{t.user_count ?? 0}</td>
                      <td className="px-4 py-3">
                        {t.current_subscription ? (
                          <div>
                            <div className="font-medium text-slate-800">
                              {t.current_subscription.plan_id?.plan_name || 'Plan'}
                            </div>
                            <StatusLabel status={t.current_subscription.subscription_status} />
                          </div>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusLabel status={t.status} />
                      </td>
                      <td className="px-4 py-3 font-mono-num">{formatDate(t.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={`/sd/tenants/${t.tenant_id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-300 rounded hover:bg-slate-100 text-slate-700"
                          >
                            <Eye className="w-3 h-3" /> Inspect
                          </Link>
                          {t.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(t, 'suspended')}
                              className="px-2.5 py-1 text-[11px] font-medium border border-amber-200 text-amber-800 bg-amber-50 rounded hover:bg-amber-100"
                            >
                              Suspend
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(t, 'active')}
                              className="px-2.5 py-1 text-[11px] font-medium border border-emerald-200 text-emerald-800 bg-emerald-50 rounded hover:bg-emerald-100"
                            >
                              Activate
                            </button>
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

      <Modal open={onboardOpen} onClose={() => setOnboardOpen(false)} title="Onboard New Tenant Organization" size="md">
        <form onSubmit={handleOnboard} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tenant Code *</label>
              <input
                required
                value={form.tenant_code}
                onChange={(e) => setForm({ ...form, tenant_code: e.target.value.toUpperCase() })}
                placeholder="e.g. HORIZON"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Agency / Business Name *</label>
              <input
                required
                value={form.tenant_name}
                onChange={(e) => setForm({ ...form, tenant_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Owner / Admin Name *</label>
              <input
                required
                value={form.owner_name}
                onChange={(e) => setForm({ ...form, owner_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admin Email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Admin Password *</label>
              <div className="relative">
                <input
                  type={showAdminPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={form.admin_password}
                  onChange={(e) => setForm({ ...form, admin_password: e.target.value })}
                  className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => setShowAdminPassword((prev) => !prev)}
                  aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                  title={showAdminPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Branch Code *</label>
              <input
                required
                value={form.branch_code}
                onChange={(e) => setForm({ ...form, branch_code: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Branch Name *</label>
              <input
                required
                value={form.branch_name}
                onChange={(e) => setForm({ ...form, branch_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">GSTIN (Optional, 15 chars)</label>
              <input
                maxLength={15}
                placeholder={`e.g. ${getSampleGstinForState(form.state)}`}
                value={form.GSTIN}
                onChange={(e) => setForm({ ...form, GSTIN: normalizeTaxId(e.target.value) })}
                className={`w-full px-3 py-2 text-sm border rounded-md font-mono-num uppercase ${gstinError ? 'border-rose-400' : 'border-slate-300'}`}
              />
              {gstinError && <p className="mt-1 text-xs text-rose-600">{gstinError}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">PAN (Optional, 10 chars)</label>
              <input
                maxLength={10}
                placeholder={`e.g. ${SAMPLE_TAX_IDS.PAN}`}
                value={form.PAN}
                onChange={(e) => setForm({ ...form, PAN: normalizeTaxId(e.target.value) })}
                className={`w-full px-3 py-2 text-sm border rounded-md font-mono-num uppercase ${panError ? 'border-rose-400' : 'border-slate-300'}`}
              />
              {panError && <p className="mt-1 text-xs text-rose-600">{panError}</p>}
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Assign Initial SaaS Plan (Optional)</label>
              <select
                value={form.plan_id}
                onChange={(e) => setForm({ ...form, plan_id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                <option value="">No plan initially</option>
                {plans.map((p) => (
                  <option key={p.plan_id} value={p.plan_id}>
                    {p.plan_name} ({p.branch_limit} branches / {p.user_limit} users)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOnboardOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 disabled:opacity-60 cursor-pointer">
              {saving ? 'Onboarding...' : 'Create Tenant Workspace'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
