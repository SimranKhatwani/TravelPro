import { useEffect, useState } from 'react';
import { Plus, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { formatINR } from '../../utils/formatters.js';

export default function Commissions() {
  const { hasPermission, activeBranchId, scopeQuery, showToast } = useERP();
  const canCreate = hasPermission('financial_management.create');
  const canApprove = hasPermission('financial_management.approve');

  const [tab, setTab] = useState('commissions'); // 'commissions' | 'rules'
  const [commissions, setCommissions] = useState([]);
  const [rules, setRules] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [comModal, setComModal] = useState(false);
  const [comForm, setComForm] = useState({ booking_id: '', commission_rule_id: '', beneficiaryMode: 'employee', employee_id: '', party_id: '', rate: 5 });

  const [ruleModal, setRuleModal] = useState(false);
  const [ruleForm, setRuleForm] = useState({ rule_name: '', beneficiary_type: 'employee', calculation_basis: 'percentage_of_selling', rate: 5 });

  const [settleTarget, setSettleTarget] = useState(null);
  const [settleAmount, setSettleAmount] = useState(0);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, rRes, bRes, eRes, pRes] = await Promise.all([
        api.get('/commissions', scopeQuery()),
        api.get('/commission-rules').catch(() => ({ data: [] })),
        api.get('/bookings', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/employees', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/parties', { limit: 100 }).catch(() => ({ data: [] })),
      ]);
      setCommissions(Array.isArray(cRes?.data) ? cRes.data : []);
      setRules(Array.isArray(rRes?.data) ? rRes.data : []);
      setBookings(Array.isArray(bRes?.data) ? bRes.data : []);
      setEmployees(Array.isArray(eRes?.data) ? eRes.data : []);
      setAgents((pRes?.data || []).filter((p) => ['agent', 'vendor', 'supplier'].includes(p.party_type)));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeBranchId]);

  const handleCreateCommission = async (e) => {
    e.preventDefault();
    try {
      await api.post('/commissions', {
        booking_id: comForm.booking_id,
        commission_rule_id: comForm.commission_rule_id || null,
        ...(comForm.beneficiaryMode === 'employee'
          ? { employee_id: comForm.employee_id }
          : { party_id: comForm.party_id }),
        ...(comForm.commission_rule_id ? {} : { rate: Number(comForm.rate) }),
      });
      showToast('Commission calculated & posted to Commission Expense / Payable');
      setComModal(false);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSaveRule = async (e) => {
    e.preventDefault();
    try {
      if (ruleForm.commission_rule_id) {
        await api.put(`/commission-rules/${ruleForm.commission_rule_id}`, {
          rule_name: ruleForm.rule_name,
          beneficiary_type: ruleForm.beneficiary_type,
          calculation_basis: ruleForm.calculation_basis,
          rate: Number(ruleForm.rate),
        });
        showToast('Commission rule updated');
      } else {
        await api.post('/commission-rules', {
          rule_name: ruleForm.rule_name,
          beneficiary_type: ruleForm.beneficiary_type,
          calculation_basis: ruleForm.calculation_basis,
          rate: Number(ruleForm.rate),
        });
        showToast('Commission rule created');
      }
      setRuleModal(false);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSettle = async (e) => {
    e.preventDefault();
    if (!settleTarget) return;
    try {
      await api.post('/commission-settlements', {
        commission_id: settleTarget.commission_id,
        amount: Number(settleAmount),
      });
      showToast('Commission settlement posted');
      setSettleTarget(null);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCancelCommission = async (comId) => {
    try {
      await api.patch(`/commissions/${comId}/status`, { status: 'cancelled', reason: 'Cancelled via UI' });
      showToast('Commission cancelled and journal reversed');
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const comCols = [
    { key: 'commission_number', header: 'Commission #', render: (r) => <span className="font-mono-num font-semibold">{r.commission_number}</span> },
    { key: 'booking', header: 'Booking #', render: (r) => <span className="font-mono-num">{r.booking_id?.booking_number || '-'}</span> },
    {
      key: 'beneficiary',
      header: 'Beneficiary',
      render: (r) =>
        r.employee_id?.employee_name || r.party_id?.party_name || '-',
    },
    { key: 'commission_amount', header: 'Commission', align: 'right', render: (r) => formatINR(r.commission_amount) },
    { key: 'pending_amount', header: 'Pending', align: 'right', render: (r) => <span className="font-semibold text-amber-700">{formatINR(r.pending_amount)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          {canApprove && ['approved', 'partially_settled'].includes(r.status) && r.pending_amount > 0 && (
            <button
              type="button"
              onClick={() => {
                setSettleTarget(r);
                setSettleAmount(r.pending_amount);
              }}
              className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded"
              title="Settle Payout"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
            </button>
          )}
          {canApprove && ['pending', 'approved'].includes(r.status) && Number(r.settled_amount || 0) === 0 && (
            <button
              type="button"
              onClick={() => handleCancelCommission(r.commission_id)}
              className="p-1.5 text-red-600 hover:bg-red-50 rounded"
              title="Cancel Commission"
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const ruleCols = [
    { key: 'rule_name', header: 'Rule Name', render: (r) => <span className="font-semibold">{r.rule_name}</span> },
    { key: 'beneficiary_type', header: 'Beneficiary Type', render: (r) => <span className="capitalize">{r.beneficiary_type}</span> },
    { key: 'calculation_basis', header: 'Calculation Basis', render: (r) => String(r.calculation_basis).replace(/_/g, ' ') },
    { key: 'rate', header: 'Rate', align: 'right', render: (r) => <span className="font-mono-num">{r.rate}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    ...(canCreate
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <button
                type="button"
                onClick={() => {
                  setRuleForm(r);
                  setRuleModal(true);
                }}
                className="text-xs text-teal-700 hover:underline"
              >
                Edit
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Commissions & Settlements"
        subtitle="Manage commission rules, calculate booking commissions, settle payouts, and reverse unpaid commissions"
        actions={
          canCreate && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setRuleForm({ rule_name: '', beneficiary_type: 'employee', calculation_basis: 'percentage_of_selling', rate: 5 });
                  setRuleModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-slate-300 bg-white rounded-md hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" /> New Rule
              </button>
              <button
                type="button"
                onClick={() => {
                  setComForm({
                    booking_id: bookings[0]?.booking_id || '',
                    commission_rule_id: rules[0]?.commission_rule_id || '',
                    beneficiaryMode: 'employee',
                    employee_id: employees[0]?.employee_id || '',
                    party_id: agents[0]?.party_id || '',
                    rate: 5,
                  });
                  setComModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
              >
                <Plus className="w-3.5 h-3.5" /> Calculate Commission
              </button>
            </div>
          )
        }
      />

      <div className="flex gap-2 border-b border-slate-200 text-xs font-medium">
        <button type="button" onClick={() => setTab('commissions')} className={`px-3 py-2 border-b-2 ${tab === 'commissions' ? 'border-teal-600 text-teal-700' : 'border-transparent text-slate-500'}`}>
          Commissions ({commissions.length})
        </button>
        <button type="button" onClick={() => setTab('rules')} className={`px-3 py-2 border-b-2 ${tab === 'rules' ? 'border-teal-600 text-teal-700' : 'border-transparent text-slate-500'}`}>
          Commission Rules ({rules.length})
        </button>
      </div>

      <ErrorState message={error} onRetry={loadData} />

      {tab === 'commissions' ? (
        <DataTable data={commissions} columns={comCols} rowKey="commission_id" loading={loading} searchPlaceholder="Search commission #..." searchKeys={['commission_number']} />
      ) : (
        <DataTable data={rules} columns={ruleCols} rowKey="commission_rule_id" loading={loading} searchPlaceholder="Search rule..." searchKeys={['rule_name']} />
      )}

      {/* Create Commission */}
      <Modal open={comModal} onClose={() => setComModal(false)} title="Calculate Booking Commission" size="md">
        <form onSubmit={handleCreateCommission} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Booking *</label>
            <select required value={comForm.booking_id} onChange={(e) => setComForm({ ...comForm, booking_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              <option value="">Select Booking</option>
              {bookings.map((b) => <option key={b.booking_id} value={b.booking_id}>{b.booking_number} · {formatINR(b.total_amount)}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Rule (Optional)</label>
            <select value={comForm.commission_rule_id} onChange={(e) => setComForm({ ...comForm, commission_rule_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              <option value="">Manual Rate</option>
              {rules.map((r) => <option key={r.commission_rule_id} value={r.commission_rule_id}>{r.rule_name} ({r.rate}%)</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Beneficiary Type</label>
              <select value={comForm.beneficiaryMode} onChange={(e) => setComForm({ ...comForm, beneficiaryMode: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="employee">Employee</option>
                <option value="party">Travel Agent / Vendor</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Select Beneficiary *</label>
              {comForm.beneficiaryMode === 'employee' ? (
                <select required value={comForm.employee_id} onChange={(e) => setComForm({ ...comForm, employee_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                  <option value="">Select Employee</option>
                  {employees.map((em) => <option key={em.employee_id} value={em.employee_id}>{em.employee_name}</option>)}
                </select>
              ) : (
                <select required value={comForm.party_id} onChange={(e) => setComForm({ ...comForm, party_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                  <option value="">Select Agent / Vendor</option>
                  {agents.map((ag) => <option key={ag.party_id} value={ag.party_id}>{ag.party_name}</option>)}
                </select>
              )}
            </div>
          </div>
          {!comForm.commission_rule_id && (
            <div>
              <label className="block font-medium text-slate-700 mb-1">Rate (%)</label>
              <input type="number" min={0.1} step="0.1" value={comForm.rate} onChange={(e) => setComForm({ ...comForm, rate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setComModal(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">Calculate &amp; Post</button>
          </div>
        </form>
      </Modal>

      {/* Commission Rule Modal */}
      <Modal open={ruleModal} onClose={() => setRuleModal(false)} title={ruleForm.commission_rule_id ? 'Edit Commission Rule' : 'New Commission Rule'} size="sm">
        <form onSubmit={handleSaveRule} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Rule Name *</label>
            <input required value={ruleForm.rule_name} onChange={(e) => setRuleForm({ ...ruleForm, rule_name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Beneficiary Type</label>
            <select value={ruleForm.beneficiary_type} onChange={(e) => setRuleForm({ ...ruleForm, beneficiary_type: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              <option value="employee">Employee</option>
              <option value="agent">Agent</option>
              <option value="vendor">Vendor</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Calculation Basis</label>
            <select value={ruleForm.calculation_basis} onChange={(e) => setRuleForm({ ...ruleForm, calculation_basis: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              <option value="percentage_of_selling">% of Selling</option>
              <option value="percentage_of_margin">% of Margin</option>
              <option value="flat">Flat Amount</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Rate *</label>
            <input type="number" required min={0} step="0.1" value={ruleForm.rate} onChange={(e) => setRuleForm({ ...ruleForm, rate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRuleModal(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">Save Rule</button>
          </div>
        </form>
      </Modal>

      {/* Settlement Modal */}
      <Modal open={Boolean(settleTarget)} onClose={() => setSettleTarget(null)} title={`Settle Commission ${settleTarget?.commission_number || ''}`} size="sm">
        <form onSubmit={handleSettle} className="space-y-3 text-xs">
          <div>Pending Amount: <strong className="font-mono-num">{formatINR(settleTarget?.pending_amount || 0)}</strong></div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Settlement Payout Amount *</label>
            <input type="number" required min={1} max={settleTarget?.pending_amount || 0} step="0.01" value={settleAmount} onChange={(e) => setSettleAmount(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSettleTarget(null)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">Post Settlement</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
