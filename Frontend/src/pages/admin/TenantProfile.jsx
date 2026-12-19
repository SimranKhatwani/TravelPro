import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import {
  getSampleGstinForState,
  INDIAN_STATES,
  isValidPhone,
  normalizeLoadedPhone,
  normalizeTaxId,
  SAMPLE_TAX_IDS,
  sanitizePhoneInput,
  validateGstinInput,
  validatePanInput,
} from '../../utils/formatters.js';

/**
 * Tenant Admin portal page for managing the agency's legal registration profile,
 * GSTIN, PAN, contact details, and headquarters address via tenant-scoped `api`.
 */
export default function TenantProfile() {
  const { hasPermission, refreshBootstrap, showToast } = useERP();
  const canEdit = hasPermission('administration.manage');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    tenant_code: '',
    tenant_name: '',
    owner_name: '',
    email: '',
    phone: '',
    business_type: 'Travel Agency',
    GSTIN: '',
    PAN: '',
    address: '',
    city: '',
    state: 'Rajasthan',
    country: 'India',
    status: 'active',
  });

  // Load tenant registration details and normalize phone/tax identifiers for editing
  const loadProfile = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/tenants/profile');
      if (res?.data) {
        setForm({
          tenant_code: res.data.tenant_code || '',
          tenant_name: res.data.tenant_name || '',
          owner_name: res.data.owner_name || '',
          email: res.data.email || '',
          phone: normalizeLoadedPhone(res.data.phone),
          business_type: res.data.business_type || 'Travel Agency',
          GSTIN: normalizeTaxId(res.data.GSTIN),
          PAN: normalizeTaxId(res.data.PAN),
          address: res.data.address || '',
          city: res.data.city || '',
          state: res.data.state || '',
          country: res.data.country || 'India',
          status: res.data.status || 'active',
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  // Inline validation messages for PAN and state-matched GSTIN
  const panError = form.PAN ? validatePanInput(form.PAN) : '';
  const gstinError = form.GSTIN ? validateGstinInput(form.GSTIN, { pan: form.PAN, state: form.state }) : '';

  // Validate 10-digit phone, PAN, and GSTIN before updating `/tenants/profile`
  const handleSubmit = async (e) => {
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
      await api.put('/tenants/profile', {
        tenant_name: form.tenant_name,
        owner_name: form.owner_name,
        email: form.email,
        phone: form.phone,
        business_type: form.business_type,
        GSTIN: cleanGstin,
        PAN: cleanPan,
        address: form.address,
        city: form.city,
        state: form.state,
        country: form.country,
      });
      await refreshBootstrap();
      showToast('Tenant business profile updated');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Tenant Business Profile"
        subtitle="Manage legal registration, owner details, GSTIN, PAN, and headquarters address (Tenant directly owns Branches)"
        actions={<StatusLabel status={form.status} />}
      />

      <ErrorState message={error} onRetry={loadProfile} />

      {loading ? (
        <LoadingState label="Loading tenant profile..." />
      ) : (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-6 max-w-4xl"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tenant Code (Immutable)</label>
              <input
                readOnly
                value={form.tenant_code}
                className="w-full px-3 py-2 text-sm bg-slate-100 border border-slate-200 rounded-md font-mono-num text-slate-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Business Type</label>
              <input
                disabled={!canEdit}
                value={form.business_type}
                onChange={(e) => setForm({ ...form, business_type: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tenant / Business Name *</label>
              <input
                required
                disabled={!canEdit}
                value={form.tenant_name}
                onChange={(e) => setForm({ ...form, tenant_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Owner / Authorized Representative</label>
              <input
                disabled={!canEdit}
                value={form.owner_name}
                onChange={(e) => setForm({ ...form, owner_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">GSTIN (15 characters)</label>
              <input
                disabled={!canEdit}
                maxLength={15}
                placeholder={`e.g. ${getSampleGstinForState(form.state)}`}
                value={form.GSTIN}
                onChange={(e) => setForm({ ...form, GSTIN: normalizeTaxId(e.target.value) })}
                className={`w-full px-3 py-2 text-sm border rounded-md font-mono-num uppercase disabled:bg-slate-50 ${gstinError ? 'border-rose-400 focus:ring-rose-500' : 'border-slate-300'}`}
              />
              {gstinError && <p className="mt-1 text-xs text-rose-600">{gstinError}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">PAN (10 characters)</label>
              <input
                disabled={!canEdit}
                maxLength={10}
                placeholder={`e.g. ${SAMPLE_TAX_IDS.PAN}`}
                value={form.PAN}
                onChange={(e) => setForm({ ...form, PAN: normalizeTaxId(e.target.value) })}
                className={`w-full px-3 py-2 text-sm border rounded-md font-mono-num uppercase disabled:bg-slate-50 ${panError ? 'border-rose-400 focus:ring-rose-500' : 'border-slate-300'}`}
              />
              {panError && <p className="mt-1 text-xs text-rose-600">{panError}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Official Email</label>
              <input
                type="email"
                disabled={!canEdit}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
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
                disabled={!canEdit}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: sanitizePhoneInput(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num disabled:bg-slate-50"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Registered Address</label>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                disabled={!canEdit}
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
              <select
                disabled={!canEdit}
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.name}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {canEdit && (
            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700 disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Tenant Profile'}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
