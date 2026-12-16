import { useEffect, useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import { INDIAN_STATES, formatINR } from '../../utils/formatters.js';

const EMPTY_VENDOR = {
  party_type: 'vendor',
  party_name: '',
  contact_person: '',
  email: '',
  phone: '',
  GSTIN: '',
  PAN: '',
  billing_address: '',
  city: '',
  state: 'Rajasthan',
  state_code: '08',
  status: 'active',
};

export default function Vendors() {
  const { hasPermission, showToast } = useERP();
  const canWrite =
    hasPermission('sales_purchases.create') ||
    hasPermission('travel_operations.create') ||
    hasPermission('administration.manage');

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_VENDOR);

  const loadVendors = async () => {
    setLoading(true);
    setError('');
    try {
      const [pRes, purRes] = await Promise.all([
        api.get('/parties', { limit: 100 }),
        api.get('/reports/vendor-purchases').catch(() => ({ data: { rows: [] } })),
      ]);
      const purMap = new Map(
        (purRes?.data?.rows || []).map((r) => [String(r.party_id || r._id), r])
      );
      const filtered = (pRes?.data || [])
        .filter((p) => ['vendor', 'supplier', 'agent'].includes(p.party_type))
        .map((v) => ({
          ...v,
          total_purchases: purMap.get(String(v.party_id))?.total_purchases || 0,
          outstanding: purMap.get(String(v.party_id))?.outstanding || 0,
        }));
      setRows(filtered);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVendors();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const st = INDIAN_STATES.find((s) => s.code === form.state_code);
      const payload = { ...form, state: st?.name || form.state };
      if (form.party_id) {
        await api.put(`/parties/${form.party_id}`, payload);
        showToast('Supplier / Vendor updated');
      } else {
        await api.post('/parties', payload);
        showToast('Supplier / Vendor created');
      }
      setOpen(false);
      await loadVendors();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      key: 'party_name',
      header: 'Vendor / Supplier / Agent',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.party_name}</div>
          <div className="text-[11px] text-slate-500 capitalize">{r.party_type}</div>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Contact',
      render: (r) => (
        <div className="text-xs">
          <div className="font-mono-num">{r.phone || '-'}</div>
          <div className="text-[11px] text-slate-500">{r.email || ''}</div>
        </div>
      ),
    },
    { key: 'state', header: 'State', render: (r) => r.state || '-' },
    { key: 'GSTIN', header: 'GSTIN', render: (r) => <span className="font-mono-num text-[11px]">{r.GSTIN || '-'}</span> },
    { key: 'total_purchases', header: 'Purchases', align: 'right', render: (r) => formatINR(r.total_purchases) },
    { key: 'outstanding', header: 'Payable', align: 'right', render: (r) => <span className="font-semibold text-amber-700">{formatINR(r.outstanding)}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    ...(canWrite
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <button
                type="button"
                onClick={() => {
                  setForm({ ...EMPTY_VENDOR, ...r });
                  setOpen(true);
                }}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded"
                title="Edit Supplier"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="Vendors, Suppliers & Travel Agents"
        subtitle="Supplier & agent view over backend Party records used by Purchase Bills, Booking Services & Commissions"
        actions={
          canWrite && (
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_VENDOR);
                setOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> Add Supplier
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={loadVendors} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="party_id"
        loading={loading}
        searchPlaceholder="Search vendor name, GSTIN..."
        searchKeys={['party_name', 'phone', 'email', 'GSTIN']}
      />

      <Modal open={open} onClose={() => setOpen(false)} title={form.party_id ? 'Edit Supplier / Agent' : 'Add Supplier / Agent'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Type</label>
              <select value={form.party_type} onChange={(e) => setForm({ ...form, party_type: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="vendor">Vendor</option>
                <option value="supplier">Supplier (Airline / Hotel / DMC)</option>
                <option value="agent">Sub-Agent</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Supplier / Agency Name *</label>
              <input required value={form.party_name} onChange={(e) => setForm({ ...form, party_name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">State</label>
              <select value={form.state_code} onChange={(e) => setForm({ ...form, state_code: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">GSTIN</label>
              <input value={form.GSTIN} onChange={(e) => setForm({ ...form, GSTIN: e.target.value.toUpperCase() })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">{saving ? 'Saving...' : 'Save Supplier'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
