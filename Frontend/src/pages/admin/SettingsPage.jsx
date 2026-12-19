import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import {
  getCurrentFinancialYear,
  getFinancialYearOptions,
  INDIAN_STATES,
  isPastFinancialYear,
} from '../../utils/formatters.js';

/**
 * Tenant Admin portal page for configuring ERP financial year, GST home state,
 * default outbound TCS rate, and document numbering prefixes via tenant-scoped `api`.
 */
export default function SettingsPage() {
  const { availableFinancialYears, hasPermission, refreshBootstrap, showToast } = useERP();
  const canEdit = hasPermission('administration.manage');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const currentFy = getCurrentFinancialYear();
  // Merge tenant-configured financial years with standard selectable FY options
  const fyOptions = Array.from(
    new Set([...(availableFinancialYears || []), ...getFinancialYearOptions(2)])
  ).sort((a, b) => Number(a.split('-')[0]) - Number(b.split('-')[0]));
  const [form, setForm] = useState({
    financial_year: currentFy,
    company_state: 'Rajasthan',
    company_state_code: '08',
    currency: 'INR',
    tcs_default_rate: 5,
    number_prefixes: {
      enquiry: 'ENQ-',
      quotation: 'QTN-',
      booking: 'BKG-',
      invoice: 'INV-',
      bill: 'BILL-',
      receipt: 'RCP-',
      payment: 'PAY-',
      expense: 'EXP-',
      refund: 'REF-',
      journal: 'JV-',
    },
  });

  // Load tenant ERP & tax settings; default past financial years to current FY
  const loadSettings = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/settings');
      if (res?.data) {
        const savedFy = res.data.financial_year;
        setForm({
          financial_year: savedFy && !isPastFinancialYear(savedFy) ? savedFy : currentFy,
          company_state: res.data.company_state || 'Rajasthan',
          company_state_code: res.data.company_state_code || '08',
          currency: res.data.currency || 'INR',
          tcs_default_rate: res.data.tax_rules?.tcs_default_rate ?? 5,
          number_prefixes: {
            ...form.number_prefixes,
            ...(res.data.number_prefixes || {}),
          },
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  // Persist updated tax/numbering settings via tenant `api` and refresh ERP bootstrap state
  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const st = INDIAN_STATES.find((s) => s.code === form.company_state_code);
      await api.put('/settings', {
        financial_year: form.financial_year,
        company_state: st?.name || form.company_state,
        company_state_code: form.company_state_code,
        currency: form.currency,
        number_prefixes: form.number_prefixes,
        tax_rules: { tcs_default_rate: Number(form.tcs_default_rate || 5) },
      });
      await refreshBootstrap();
      showToast('Tenant ERP, tax & numbering settings saved');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="Tenant Settings & Tax Configuration"
        subtitle="Configure financial year, GST place-of-supply home state, TCS defaults, and document numbering prefixes"
      />

      <ErrorState message={error} onRetry={loadSettings} />

      {loading ? (
        <LoadingState label="Loading tenant settings..." />
      ) : (
        <form onSubmit={handleSave} className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-slate-900">Financial Year &amp; GST / TCS Tax Configuration</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Active Financial Year</label>
                <select
                  disabled={!canEdit}
                  value={form.financial_year}
                  onChange={(e) => setForm({ ...form, financial_year: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
                >
                  {fyOptions.map((fy) => (
                    <option key={fy} value={fy}>
                      FY {fy}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Home State (CGST/SGST vs IGST)</label>
                <select
                  disabled={!canEdit}
                  value={form.company_state_code}
                  onChange={(e) => setForm({ ...form, company_state_code: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>{s.code} - {s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Default Outbound TCS Rate %</label>
                <input
                  type="number"
                  step="0.1"
                  disabled={!canEdit}
                  value={form.tcs_default_rate}
                  onChange={(e) => setForm({ ...form, tcs_default_rate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num disabled:bg-slate-50"
                />
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-slate-900">Document Numbering Prefixes</h2>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {Object.entries(form.number_prefixes).map(([key, val]) => (
                <div key={key}>
                  <label className="block text-[11px] text-slate-600 mb-1 capitalize">{key}</label>
                  <input
                    disabled={!canEdit}
                    value={val}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        number_prefixes: { ...form.number_prefixes, [key]: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono-num disabled:bg-slate-50"
                  />
                </div>
              ))}
            </div>
          </div>

          {canEdit && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700 disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
