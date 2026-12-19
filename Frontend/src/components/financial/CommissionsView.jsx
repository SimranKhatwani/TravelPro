/**
 * @fileoverview Financial Management view for booking commissions, commission calculation rules,
 * edits, cancellations, and multi-mode payout settlements.
 */
import { useEffect, useMemo, useState } from 'react';
import { Banknote, Building2, CheckCircle2, CreditCard, Landmark, Pencil, Plus, QrCode, Trash2, Wallet, XCircle } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import DataTable from '../ui/DataTable.jsx';
import Modal from '../ui/Modal.jsx';
import ConfirmDialog from '../ui/ConfirmDialog.jsx';
import StatusLabel from '../ui/StatusLabel.jsx';
import { ErrorState } from '../ui/StateBanner.jsx';
import { formatDate, formatINR } from '../../utils/formatters.js';

/**
 * Payout modes supported when settling employee or agent commissions.
 */
const SETTLEMENT_MODES = [
  { value: 'In Salary', label: 'In Salary', hint: 'Payroll / salary adjustment', icon: Wallet },
  { value: 'In Hand', label: 'In Hand', hint: 'Direct cash payout', icon: Banknote },
  { value: 'Bank Transfer', label: 'Bank Transfer', hint: 'NEFT / IMPS / RTGS', icon: Landmark },
  { value: 'UPI', label: 'UPI', hint: 'Instant UPI handle', icon: QrCode },
  { value: 'Cheque', label: 'Cheque', hint: 'Cheque issue', icon: Building2 },
  { value: 'Card', label: 'Card', hint: 'Corporate card payout', icon: CreditCard },
];

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Manages commission ledger, reusable commission rules, editing, and partial/full payout settlements.
 * @returns {JSX.Element}
 */
export default function CommissionsView() {
  const { hasPermission, activeBranchId, scopeQuery, showToast } = useERP();
  const canCreate = hasPermission('financial_management.create');
  const canEdit = hasPermission('financial_management.edit');
  const canApprove = hasPermission('financial_management.approve');

  const [tab, setTab] = useState('commissions');
  const [commissions, setCommissions] = useState([]);
  const [settlements, setSettlements] = useState([]);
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
  const [deleteRuleTarget, setDeleteRuleTarget] = useState(null);

  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    beneficiaryMode: 'employee',
    employee_id: '',
    party_id: '',
    commission_basis: 'percentage_of_selling',
    rate: 0,
    commission_amount: 0,
    notes: '',
  });
  const [editSaving, setEditSaving] = useState(false);

  const [settleTarget, setSettleTarget] = useState(null);
  const [settleForm, setSettleForm] = useState({
    payment_mode: 'In Salary',
    settled_amount: 0,
    settlement_date: todayIso(),
    reference_number: '',
    notes: '',
  });
  const [settleSaving, setSettleSaving] = useState(false);

  // Fetches commissions (scoped to branch/FY), settlement history, rules, bookings, employees, and agent parties.
  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, sRes, rRes, bRes, eRes, pRes] = await Promise.all([
        api.get('/commissions', scopeQuery()),
        api.get('/commissions/settlements').catch(() => ({ data: [] })),
        api.get('/commissions/rules').catch(() => ({ data: [] })),
        api.get('/bookings', { limit: 100 }).catch(() => ({ data: [] })),
        api.get('/staff/employees', { limit: 100, include_staff: 'true' }).catch(() => ({ data: [] })),
        api.get('/parties', { limit: 100 }).catch(() => ({ data: [] })),
      ]);
      setCommissions(Array.isArray(cRes?.data) ? cRes.data : []);
      setSettlements(Array.isArray(sRes?.data) ? sRes.data : []);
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

  // Index settlements by commission ID for fast pending/history lookup in table rows and settlement modal.
  const settlementsByCommission = useMemo(() => {
    const map = {};
    for (const s of settlements) {
      const cid = String(s.commission_id?.commission_id || s.commission_id?._id || s.commission_id || '');
      if (!cid) continue;
      if (!map[cid]) map[cid] = [];
      map[cid].push(s);
    }
    return map;
  }, [settlements]);

  // Reload commission workspace whenever the active branch filter changes.
  useEffect(() => {
    loadData();
  }, [activeBranchId]);

  // Calculates and posts a new commission entry (rule-based or manual rate) with journal posting.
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

  // Creates or updates a reusable commission calculation rule.
  const handleSaveRule = async (e) => {
    e.preventDefault();
    try {
      if (ruleForm.commission_rule_id) {
        await api.put(`/commissions/rules/${ruleForm.commission_rule_id}`, {
          rule_name: ruleForm.rule_name,
          beneficiary_type: ruleForm.beneficiary_type,
          calculation_basis: ruleForm.calculation_basis,
          rate: Number(ruleForm.rate),
        });
        showToast('Commission rule updated');
      } else {
        await api.post('/commissions/rules', {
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

  const openEditModal = (r) => {
    const isEmployee = r.beneficiary_type !== 'party';
    setEditTarget(r);
    setEditForm({
      beneficiaryMode: isEmployee ? 'employee' : 'party',
      employee_id: r.employee_id?.employee_id || r.employee_id?._id || '',
      party_id: r.party_id?.party_id || r.party_id?._id || '',
      commission_basis: r.commission_basis || 'percentage_of_selling',
      rate: Number(r.rate ?? 0),
      commission_amount: Number(r.commission_amount ?? 0),
      notes: r.notes || '',
    });
  };

  // Updates commission terms or restricts edits to notes once partial settlements have been posted.
  const handleEditCommission = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setEditSaving(true);
    try {
      const hasSettled = Number(editTarget.settled_amount || 0) > 0.01;
      const body = hasSettled
        ? { notes: editForm.notes }
        : {
            ...(editForm.beneficiaryMode === 'employee'
              ? { employee_id: editForm.employee_id, party_id: null }
              : { party_id: editForm.party_id, employee_id: null }),
            commission_basis: editForm.commission_basis,
            rate:
              editForm.commission_basis === 'flat'
                ? Number(editForm.commission_amount || editForm.rate)
                : Number(editForm.rate),
            ...(editForm.commission_basis === 'flat'
              ? { commission_amount: Number(editForm.commission_amount || editForm.rate) }
              : {}),
            notes: editForm.notes,
          };

      await api.put(`/commissions/${editTarget.commission_id}`, body);
      showToast('Commission updated');
      setEditTarget(null);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setEditSaving(false);
    }
  };

  const openSettleModal = (r) => {
    setSettleTarget(r);
    setSettleForm({
      payment_mode: r.beneficiary_type === 'party' ? 'Bank Transfer' : 'In Salary',
      settled_amount: Number(r.pending_amount || 0),
      settlement_date: todayIso(),
      reference_number: '',
      notes: '',
    });
  };

  // Records a partial or full commission payout settlement under the selected payment mode.
  const handleSettle = async (e) => {
    e.preventDefault();
    if (!settleTarget) return;
    setSettleSaving(true);
    try {
      await api.post('/commissions/settlements', {
        commission_id: settleTarget.commission_id,
        payment_mode: settleForm.payment_mode,
        settled_amount: Number(settleForm.settled_amount),
        settlement_date: settleForm.settlement_date || todayIso(),
        reference_number: settleForm.reference_number.trim(),
        notes: settleForm.notes.trim(),
      });
      showToast(`Settlement (${settleForm.payment_mode}) posted cleanly`);
      setSettleTarget(null);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSettleSaving(false);
    }
  };

  // Cancels an unsettled commission and reverses its posted accounting journal.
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
    {
      key: 'pending_amount',
      header: 'Pending',
      align: 'right',
      render: (r) => {
        const list = settlementsByCommission[String(r.commission_id)] || [];
        const latest = list[0];
        return (
          <div className="text-right">
            <div className="font-semibold text-amber-700">{formatINR(r.pending_amount)}</div>
            {Number(r.settled_amount || 0) > 0 && (
              <div className="text-[11px] text-slate-500">
                Settled: {formatINR(r.settled_amount)}
                {latest?.payment_mode ? ` · ${latest.payment_mode}` : ''}
              </div>
            )}
          </div>
        );
      },
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          {canEdit && !['cancelled', 'settled'].includes(r.status) && (
            <button
              type="button"
              onClick={() => openEditModal(r)}
              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded"
              title="Edit Commission"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canApprove && ['approved', 'partially_settled'].includes(r.status) && r.pending_amount > 0 && (
            <button
              type="button"
              onClick={() => openSettleModal(r)}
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
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setRuleForm(r);
                    setRuleModal(true);
                  }}
                  className="p-1.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
                  title="Edit Rule"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteRuleTarget(r)}
                  className="p-1.5 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                  title="Delete Rule"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 text-xs font-medium">
          <button type="button" onClick={() => setTab('commissions')} className={`px-3 py-1.5 rounded-md border ${tab === 'commissions' ? 'bg-teal-50 border-teal-200 text-teal-800' : 'bg-white border-slate-200 text-slate-600'}`}>
            Commissions ({commissions.length})
          </button>
          <button type="button" onClick={() => setTab('rules')} className={`px-3 py-1.5 rounded-md border ${tab === 'rules' ? 'bg-teal-50 border-teal-200 text-teal-800' : 'bg-white border-slate-200 text-slate-600'}`}>
            Commission Rules ({rules.length})
          </button>
        </div>

        {canCreate && (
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
        )}
      </div>

      <ErrorState message={error} onRetry={loadData} />

      {tab === 'commissions' ? (
        <DataTable data={commissions} columns={comCols} rowKey="commission_id" loading={loading} searchPlaceholder="Search commission #..." searchKeys={['commission_number']} />
      ) : (
        <DataTable data={rules} columns={ruleCols} rowKey="commission_rule_id" loading={loading} searchPlaceholder="Search rule..." searchKeys={['rule_name']} />
      )}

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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  {employees.map((em) => (
                    <option key={em.employee_id} value={em.employee_id}>
                      {em.employee_name}
                      {em.role_name ? ` (${em.role_name})` : em.designation ? ` (${em.designation})` : ''}
                    </option>
                  ))}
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
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div>
              {ruleForm.commission_rule_id && (
                <button
                  type="button"
                  onClick={() => setDeleteRuleTarget(ruleForm)}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Rule
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setRuleModal(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">Save Rule</button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteRuleTarget)}
        onClose={() => setDeleteRuleTarget(null)}
        title="Delete Commission Rule"
        message={
          deleteRuleTarget
            ? `Permanently delete rule "${deleteRuleTarget.rule_name}"? Rules linked to existing commissions cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Rule"
        onConfirm={async () => {
          try {
            await api.delete(`/commissions/rules/${deleteRuleTarget.commission_rule_id}`);
            showToast(`Rule "${deleteRuleTarget.rule_name}" deleted`);
            setDeleteRuleTarget(null);
            setRuleModal(false);
            await loadData();
          } catch (err) {
            showToast(err.message, 'error');
          }
        }}
      />

      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit Commission ${editTarget?.commission_number || ''}`} size="md">
        {editTarget && (
          <form onSubmit={handleEditCommission} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div>
                <div className="text-[11px] text-slate-500">Booking #</div>
                <div className="font-semibold text-slate-900">{editTarget.booking_id?.booking_number || '-'}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Current Commission</div>
                <div className="font-semibold font-mono-num text-slate-900">{formatINR(editTarget.commission_amount)}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Settled So Far</div>
                <div className="font-semibold font-mono-num text-emerald-700">{formatINR(editTarget.settled_amount || 0)}</div>
              </div>
            </div>

            {Number(editTarget.settled_amount || 0) > 0.01 ? (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2 text-[11px]">
                Partial settlements have already been posted. Beneficiary, calculation basis, and commission amount are locked; only notes can be updated.
              </div>
            ) : (
              <>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditForm((f) => ({ ...f, beneficiaryMode: 'employee', party_id: '' }))}
                    className={`flex-1 py-2 border rounded-md font-medium ${editForm.beneficiaryMode === 'employee' ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-300 text-slate-600'}`}
                  >
                    Employee
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditForm((f) => ({ ...f, beneficiaryMode: 'party', employee_id: '' }))}
                    className={`flex-1 py-2 border rounded-md font-medium ${editForm.beneficiaryMode === 'party' ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-slate-300 text-slate-600'}`}
                  >
                    Agent / Vendor
                  </button>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {editForm.beneficiaryMode === 'employee' ? 'Employee *' : 'Agent / Supplier *'}
                  </label>
                  {editForm.beneficiaryMode === 'employee' ? (
                    <select
                      required
                      value={editForm.employee_id}
                      onChange={(e) => setEditForm((f) => ({ ...f, employee_id: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                    >
                      <option value="">Select Employee</option>
                      {employees.map((em) => (
                        <option key={em.employee_id} value={em.employee_id}>{em.employee_name}</option>
                      ))}
                    </select>
                  ) : (
                    <select
                      required
                      value={editForm.party_id}
                      onChange={(e) => setEditForm((f) => ({ ...f, party_id: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                    >
                      <option value="">Select Agent</option>
                      {agents.map((ag) => (
                        <option key={ag.party_id} value={ag.party_id}>{ag.party_name}</option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Calculation Basis *</label>
                    <select
                      value={editForm.commission_basis}
                      onChange={(e) => setEditForm((f) => ({ ...f, commission_basis: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                    >
                      <option value="percentage_of_selling">% of Selling Price</option>
                      <option value="percentage_of_margin">% of Margin</option>
                      <option value="flat">Fixed Amount (INR)</option>
                    </select>
                  </div>
                  {editForm.commission_basis === 'flat' ? (
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Fixed Commission Amount (INR) *</label>
                      <input
                        type="number"
                        required
                        min={1}
                        step="0.01"
                        value={editForm.commission_amount}
                        onChange={(e) => setEditForm((f) => ({ ...f, commission_amount: e.target.value, rate: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Rate (%) *
                      </label>
                      <input
                        type="number"
                        required
                        min={0.01}
                        step="0.01"
                        value={editForm.rate}
                        onChange={(e) => setEditForm((f) => ({ ...f, rate: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
                      />
                    </div>
                  )}
                </div>

                {editForm.commission_basis !== 'flat' && Number(editTarget.base_amount || 0) > 0 && (
                  <div className="text-[11px] text-slate-500">
                    Estimated Amount on {editForm.commission_basis === 'percentage_of_margin' ? 'Margin' : 'Base'}{' '}
                    ({formatINR(editTarget.base_amount)}):{' '}
                    <strong className="font-mono-num text-slate-800">
                      {formatINR((Number(editTarget.base_amount || 0) * Number(editForm.rate || 0)) / 100)}
                    </strong>
                    <span className="ml-1">(re-posts balanced Commission journal automatically)</span>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block font-medium text-slate-700 mb-1">Notes / Remarks</label>
              <textarea
                rows={2}
                value={editForm.notes}
                onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Optional commission remarks..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditTarget(null)} className="px-3.5 py-2 border border-slate-300 rounded-md">
                Cancel
              </button>
              <button type="submit" disabled={editSaving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md disabled:opacity-60">
                {editSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(settleTarget)} onClose={() => setSettleTarget(null)} title={`Settle Commission ${settleTarget?.commission_number || ''}`} size="lg">
        {settleTarget && (
          <form onSubmit={handleSettle} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div>
                <div className="text-[11px] text-slate-500">Booking #</div>
                <div className="font-semibold text-slate-900">{settleTarget.booking_id?.booking_number || '-'}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Beneficiary</div>
                <div className="font-semibold text-slate-900">
                  {settleTarget.employee_id?.employee_name || settleTarget.party_id?.party_name || '-'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Total / Settled</div>
                <div className="font-mono-num font-semibold text-slate-900">
                  {formatINR(settleTarget.commission_amount)} /{' '}
                  <span className="text-emerald-700">{formatINR(settleTarget.settled_amount || 0)}</span>
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Pending Balance</div>
                <div className="font-mono-num font-bold text-amber-700">{formatINR(settleTarget.pending_amount || 0)}</div>
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1.5">Settlement Way / Payout Mode *</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {SETTLEMENT_MODES.map((m) => {
                  const Icon = m.icon;
                  const active = settleForm.payment_mode === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setSettleForm((f) => ({ ...f, payment_mode: m.value }))}
                      className={`flex items-start gap-2 p-2.5 rounded-lg border text-left transition ${
                        active
                          ? 'border-teal-600 bg-teal-50/70 text-teal-900 ring-1 ring-teal-500'
                          : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`} />
                      <div className="min-w-0">
                        <div className="font-semibold text-xs leading-tight">{m.label}</div>
                        <div className="text-[10px] text-slate-500 truncate mt-0.5">{m.hint}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700">Amount to Settle Now (INR) *</label>
                  <div className="flex items-center gap-1">
                    {[
                      { label: 'Full', ratio: 1 },
                      { label: '50%', ratio: 0.5 },
                      { label: '25%', ratio: 0.25 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setSettleForm((f) => ({
                            ...f,
                            settled_amount: Number(((Number(settleTarget.pending_amount || 0)) * preset.ratio).toFixed(2)),
                          }))
                        }
                        className="px-2 py-0.5 text-[11px] font-medium border border-slate-300 rounded hover:bg-slate-100 text-slate-700"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  required
                  min={0.01}
                  max={settleTarget.pending_amount || 0}
                  step="0.01"
                  value={settleForm.settled_amount}
                  onChange={(e) => setSettleForm((f) => ({ ...f, settled_amount: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num"
                />
                <div className="text-[11px] text-slate-500 mt-1">
                  Remaining pending after this payout:{' '}
                  <strong className="font-mono-num text-slate-800">
                    {formatINR(Math.max(0, Number(settleTarget.pending_amount || 0) - Number(settleForm.settled_amount || 0)))}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Settlement Date *</label>
                <input
                  type="date"
                  required
                  value={settleForm.settlement_date}
                  onChange={(e) => setSettleForm((f) => ({ ...f, settlement_date: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {settleForm.payment_mode === 'In Salary'
                    ? 'Payroll Month / Slip Ref'
                    : settleForm.payment_mode === 'In Hand'
                      ? 'Cash Voucher / Receipt Ref'
                      : 'Transaction / UTR / Cheque Ref'}
                </label>
                <input
                  type="text"
                  value={settleForm.reference_number}
                  onChange={(e) => setSettleForm((f) => ({ ...f, reference_number: e.target.value }))}
                  placeholder={
                    settleForm.payment_mode === 'In Salary'
                      ? 'e.g. Dec 2026 Payroll'
                      : settleForm.payment_mode === 'In Hand'
                        ? 'e.g. CASH-VCH-01'
                        : 'e.g. UTR98200123'
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Settlement Notes</label>
                <input
                  type="text"
                  value={settleForm.notes}
                  onChange={(e) => setSettleForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Optional instalment / payout note"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>

            {(settlementsByCommission[String(settleTarget.commission_id)] || []).length > 0 && (
              <div className="border-t border-slate-200 pt-3">
                <div className="font-semibold text-slate-700 mb-2">Previous Payout History</div>
                <div className="space-y-1.5 max-h-32 overflow-y-auto">
                  {(settlementsByCommission[String(settleTarget.commission_id)] || []).map((s) => (
                    <div key={s.commission_settlement_id || s._id} className="flex items-center justify-between px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-[11px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-slate-800">{s.settlement_number}</span>
                        <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 font-medium">{s.payment_mode}</span>
                        <span className="text-slate-500">{formatDate(s.settlement_date)}</span>
                        {s.reference_number && <span className="text-slate-500 truncate">Ref: {s.reference_number}</span>}
                      </div>
                      <span className="font-mono-num font-semibold text-emerald-700 shrink-0">{formatINR(s.settled_amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSettleTarget(null)} className="px-3.5 py-2 border border-slate-300 rounded-md">
                Cancel
              </button>
              <button type="submit" disabled={settleSaving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md disabled:opacity-60">
                {settleSaving ? 'Posting...' : 'Post Settlement'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
