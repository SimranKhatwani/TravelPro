import { useState } from 'react';
import { RotateCcw, Save, Plus } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';

export default function SettingsPage() {
  const { state, updateSettingsSection, resetDemoData } = useERP();
  const [series, setSeries] = useState(state.numberSeries);
  const [paySettings, setPaySettings] = useState(state.paymentSettings);
  const [branches, setBranches] = useState(state.branches);
  const [newBranch, setNewBranch] = useState({ name: '', city: '', code: '', stateCode: '08' });
  const [resetConfirm, setResetConfirm] = useState(false);

  const handleAddBranch = () => {
    if (!newBranch.name.trim() || !newBranch.code.trim()) return;
    const updated = [...branches, { ...newBranch, id: `BR-${newBranch.code.toUpperCase()}`, active: true }];
    setBranches(updated);
    updateSettingsSection('branches', updated, 'Branches');
    setNewBranch({ name: '', city: '', code: '', stateCode: '08' });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="ERP Settings & Configuration"
        subtitle="Manage branches, document numbering series, payment gateway settings, and demo data reset"
      />

      {/* Branches */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Agency Branches</h2>
        <div className="divide-y divide-slate-100 text-xs">
          {branches.map((b) => (
            <div key={b.id} className="py-2 flex items-center justify-between">
              <div>
                <span className="font-semibold text-slate-900">{b.name}</span>
                <span className="text-slate-500 ml-2 font-mono-num">({b.code}) · {b.city}</span>
              </div>
              <span className="text-emerald-700 font-medium">{b.active ? 'Active' : 'Inactive'}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-xs">
          <input placeholder="Branch Name" value={newBranch.name} onChange={(e) => setNewBranch({ ...newBranch, name: e.target.value })} className="px-3 py-1.5 border border-slate-300 rounded" />
          <input placeholder="City" value={newBranch.city} onChange={(e) => setNewBranch({ ...newBranch, city: e.target.value })} className="px-3 py-1.5 border border-slate-300 rounded" />
          <input placeholder="Code (e.g. BOM)" value={newBranch.code} onChange={(e) => setNewBranch({ ...newBranch, code: e.target.value.toUpperCase() })} className="px-3 py-1.5 border border-slate-300 rounded font-mono-num" />
          <button type="button" onClick={handleAddBranch} className="inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-teal-600 text-white rounded font-medium">
            <Plus className="w-3.5 h-3.5" /> Add Branch
          </button>
        </div>
      </div>

      {/* Number Series */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Document & Invoice Number Series</h2>
          <button
            type="button"
            onClick={() => updateSettingsSection('numberSeries', series, 'Number Series')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-600 text-white rounded-md"
          >
            <Save className="w-3.5 h-3.5" /> Save Series
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {Object.entries(series).map(([k, v]) => (
            <div key={k}>
              <label className="block text-slate-600 mb-1 capitalize">{k.replace(/Prefix/, ' Prefix')}</label>
              <input value={v} onChange={(e) => setSeries({ ...series, [k]: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono-num" />
            </div>
          ))}
        </div>
      </div>

      {/* Payment Settings */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Payment & Collection Settings</h2>
          <button
            type="button"
            onClick={() => updateSettingsSection('paymentSettings', paySettings, 'Payment Settings')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-600 text-white rounded-md"
          >
            <Save className="w-3.5 h-3.5" /> Save Payment Config
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-slate-600 mb-1">Default Receipt Bank</label>
            <select value={paySettings.defaultReceiptAccountId} onChange={(e) => setPaySettings({ ...paySettings, defaultReceiptAccountId: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded">
              {state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Agency UPI ID</label>
            <input value={paySettings.upiId} onChange={(e) => setPaySettings({ ...paySettings, upiId: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono-num" />
          </div>
          <div className="flex items-end pb-1.5">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={paySettings.enablePaymentGateway} onChange={(e) => setPaySettings({ ...paySettings, enablePaymentGateway: e.target.checked })} />
              Enable Payment Gateway Mode
            </label>
          </div>
        </div>
      </div>

      {/* Demo Data Reset */}
      <div className="bg-white border border-red-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-red-800">Reset Demo Data</h2>
          <p className="text-xs text-slate-600 mt-0.5">Clear LocalStorage changes and restore the initial WanderNest Travels FY 2026-27 interconnected dataset.</p>
        </div>
        <button
          type="button"
          onClick={() => setResetConfirm(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-red-600 text-white rounded-md hover:bg-red-700"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset All Demo Data
        </button>
      </div>

      <ConfirmDialog
        open={resetConfirm}
        onClose={() => setResetConfirm(false)}
        onConfirm={resetDemoData}
        title="Reset All Demo Data"
        message="This will erase any new records or edits saved in your browser and restore the default WanderNest Travels dataset. Continue?"
        confirmLabel="Reset Data"
      />
    </div>
  );
}
