import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';
import {
  formatINR,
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

const EMPTY_CONTACT = (defaultType = 'customer') => ({
  party_type: defaultType,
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
  opening_balance: 0,
  status: 'active',
});

/**
 * Tenant Admin portal page for managing Customers/Corporates and Vendors/Suppliers/Agents.
 * Joins party records from tenant-scoped `api` with sales/purchase summary reports
 * and enforces 10-digit phone, PAN, and state-matched GSTIN validations.
 */
export default function ContactsDirectory() {
  const { hasPermission, showToast } = useERP();
  const canWrite =
    hasPermission('sales_purchases.create') ||
    hasPermission('travel_operations.create') ||
    hasPermission('administration.manage');

  // Active directory tab determines party type filter and financial report endpoint
  const [tab, setTab] = useState('customers'); // 'customers' | 'vendors'
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_CONTACT('customer'));
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Fetch parties and merge total billed/purchase volume and outstanding balances via tenant `api`
  const loadContacts = async (activeTab = tab) => {
    setLoading(true);
    setError('');
    try {
      const isCust = activeTab === 'customers';
      const [pRes, repRes] = await Promise.all([
        api.get('/parties', { limit: 150 }),
        api.get(isCust ? '/reports/customer-sales' : '/reports/vendor-purchases').catch(() => ({ data: { rows: [] } })),
      ]);
      const repMap = new Map((repRes?.data?.rows || []).map((r) => [String(r.party_id || r._id), r]));
      const allowedTypes = isCust ? ['customer', 'corporate'] : ['vendor', 'supplier', 'agent'];

      const filtered = (pRes?.data || [])
        .filter((p) => allowedTypes.includes(p.party_type))
        .map((item) => {
          const stat = repMap.get(String(item.party_id));
          return {
            ...item,
            volume_total: isCust ? stat?.total_sales || 0 : stat?.total_purchases || 0,
            outstanding: stat?.outstanding || 0,
          };
        });
      setRows(filtered);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContacts(tab);
  }, [tab]);

  // Live PAN and GSTIN format/state-code validation feedback
  const panError = form.PAN ? validatePanInput(form.PAN) : '';
  const gstinError = form.GSTIN
    ? validateGstinInput(form.GSTIN, { pan: form.PAN, stateCode: form.state_code, state: form.state })
    : '';

  // Validate 10-digit phone, PAN, and GSTIN before creating or updating a party via tenant `api`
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
    const gstinErr = validateGstinInput(cleanGstin, {
      pan: cleanPan,
      stateCode: form.state_code,
      state: form.state,
    });
    if (gstinErr) {
      showToast(gstinErr, 'error');
      return;
    }
    setSaving(true);
    try {
      const st = INDIAN_STATES.find((s) => s.code === form.state_code);
      const payload = {
        ...form,
        GSTIN: cleanGstin,
        PAN: cleanPan,
        state: st?.name || form.state,
        opening_balance: Number(form.opening_balance || 0),
      };
      if (form.party_id) {
        await api.put(`/parties/${form.party_id}`, payload);
        showToast('Contact updated');
      } else {
        await api.post('/parties', payload);
        showToast(tab === 'customers' ? 'Customer created' : 'Vendor / Supplier created');
      }
      setOpen(false);
      await loadContacts(tab);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Permanently remove unlinked contact record via tenant `api`
  const handleDeleteContact = async () => {
    if (!deleteTarget?.party_id) return;
    try {
      await api.delete(`/parties/${deleteTarget.party_id}`);
      showToast(`Contact "${deleteTarget.party_name}" deleted`);
      setDeleteTarget(null);
      setOpen(false);
      await loadContacts(tab);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const isCustomers = tab === 'customers';

  const columns = [
    {
      key: 'party_name',
      header: isCustomers ? 'Customer / Corporate' : 'Vendor / Supplier / Agent',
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
    {
      key: 'GSTIN',
      header: 'GSTIN / PAN',
      render: (r) => (
        <div className="font-mono-num text-[11px]">
          <div>{r.GSTIN || '-'}</div>
          {r.PAN && <div className="text-[10px] text-slate-500">PAN: {r.PAN}</div>}
        </div>
      ),
    },
    {
      key: 'volume_total',
      header: isCustomers ? 'Total Billed' : 'Purchases',
      align: 'right',
      render: (r) => formatINR(r.volume_total),
    },
    {
      key: 'outstanding',
      header: isCustomers ? 'Receivable' : 'Payable',
      align: 'right',
      render: (r) => <span className="font-semibold text-amber-700">{formatINR(r.outstanding)}</span>,
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    ...(canWrite
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setForm({
                      ...EMPTY_CONTACT(r.party_type),
                      ...r,
                      GSTIN: normalizeTaxId(r.GSTIN),
                      PAN: normalizeTaxId(r.PAN),
                      phone: normalizeLoadedPhone(r.phone),
                    });
                    setOpen(true);
                  }}
                  className="p-1.5 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                  title="Edit Contact"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(r)}
                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                  title="Delete Contact"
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
      <PageHeader
        title="Customers & Suppliers Directory"
        subtitle="Manage travel agency customers, corporate accounts, airlines/hotels, and partner agents"
        actions={
          canWrite && (
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_CONTACT(isCustomers ? 'customer' : 'vendor'));
                setOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> {isCustomers ? 'Add Customer' : 'Add Supplier'}
            </button>
          )
        }
      />

      <div className="flex gap-2 border-b border-slate-200 text-xs font-medium">
        <button
          type="button"
          onClick={() => setTab('customers')}
          className={`px-3 py-2 border-b-2 transition-colors ${
            isCustomers ? 'border-teal-600 text-teal-700' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Customers &amp; Corporates
        </button>
        <button
          type="button"
          onClick={() => setTab('vendors')}
          className={`px-3 py-2 border-b-2 transition-colors ${
            !isCustomers ? 'border-teal-600 text-teal-700' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Vendors, Suppliers &amp; Agents
        </button>
      </div>

      <ErrorState message={error} onRetry={() => loadContacts(tab)} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="party_id"
        loading={loading}
        searchPlaceholder="Search name, phone, email, GSTIN..."
        searchKeys={['party_name', 'phone', 'email', 'GSTIN']}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.party_id ? 'Edit Contact' : isCustomers ? 'Add Customer' : 'Add Vendor / Supplier'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Type *</label>
              <select
                value={form.party_type}
                onChange={(e) => setForm({ ...form, party_type: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                {isCustomers ? (
                  <>
                    <option value="customer">Individual Customer</option>
                    <option value="corporate">Corporate Client</option>
                  </>
                ) : (
                  <>
                    <option value="vendor">Vendor</option>
                    <option value="supplier">Travel Supplier</option>
                    <option value="agent">Partner Agent</option>
                  </>
                )}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Name *</label>
              <input
                required
                value={form.party_name}
                onChange={(e) => setForm({ ...form, party_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone (10 digits)</label>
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
              <label className="block font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">State (GST Place of Supply)</label>
              <select
                value={form.state_code}
                onChange={(e) => setForm({ ...form, state_code: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">GSTIN (15 characters)</label>
              <input
                maxLength={15}
                placeholder={`e.g. ${getSampleGstinForState(form.state_code || form.state)}`}
                value={form.GSTIN}
                onChange={(e) => setForm({ ...form, GSTIN: normalizeTaxId(e.target.value) })}
                className={`w-full px-3 py-2 text-sm border rounded-md font-mono-num uppercase ${gstinError ? 'border-rose-400' : 'border-slate-300'}`}
              />
              {gstinError && <p className="mt-1 text-xs text-rose-600">{gstinError}</p>}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">PAN (10 characters)</label>
              <input
                maxLength={10}
                placeholder={`e.g. ${SAMPLE_TAX_IDS.PAN}`}
                value={form.PAN}
                onChange={(e) => setForm({ ...form, PAN: normalizeTaxId(e.target.value) })}
                className={`w-full px-3 py-2 text-sm border rounded-md font-mono-num uppercase ${panError ? 'border-rose-400' : 'border-slate-300'}`}
              />
              {panError && <p className="mt-1 text-xs text-rose-600">{panError}</p>}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Billing Address</label>
              <input
                value={form.billing_address}
                onChange={(e) => setForm({ ...form, billing_address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <div>
              {form.party_id && (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(form)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Contact
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700">
                {saving ? 'Saving...' : 'Save Contact'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteContact}
        title="Delete Contact"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.party_name}"? Contacts linked to enquiries, bookings, invoices, or bills cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Contact"
      />
    </div>
  );
}
