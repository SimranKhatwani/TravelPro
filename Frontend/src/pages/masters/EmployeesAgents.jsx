import { useEffect, useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState } from '../../components/ui/StateBanner.jsx';

const EMPTY_EMP = {
  employee_name: '',
  designation: 'Travel Executive',
  branch_id: '',
  phone: '',
  email: '',
  department: 'Travel Operations',
  employment_status: 'active',
};

export default function EmployeesAgents() {
  const { hasPermission, branches, activeBranchId, scopeQuery, showToast } = useERP();
  const canManage = hasPermission('administration.manage');

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_EMP);

  const defaultBranchId =
    activeBranchId && activeBranchId !== 'ALL' ? activeBranchId : branches[0]?.branch_id || '';

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/employees', scopeQuery({ limit: 100 }));
      setRows(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeBranchId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        branch_id: form.branch_id || defaultBranchId || null,
      };
      if (form.employee_id) {
        await api.put(`/employees/${form.employee_id}`, payload);
        showToast('Employee record updated');
      } else {
        await api.post('/employees', payload);
        showToast('Employee record created');
      }
      setOpen(false);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { key: 'employee_code', header: 'Code', render: (r) => <span className="font-mono-num font-semibold">{r.employee_code || '-'}</span> },
    {
      key: 'employee_name',
      header: 'Employee Name',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.employee_name}</div>
          <div className="text-[11px] text-slate-500">{r.designation} · {r.department || 'Operations'}</div>
        </div>
      ),
    },
    { key: 'branch', header: 'Branch', render: (r) => r.branch_id?.branch_name || '-' },
    { key: 'phone', header: 'Contact', render: (r) => <div className="text-xs font-mono-num">{r.phone || r.email || '-'}</div> },
    { key: 'employment_status', header: 'Status', render: (r) => <StatusLabel status={r.employment_status} /> },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <button
                type="button"
                onClick={() => {
                  setForm({
                    ...EMPTY_EMP,
                    ...r,
                    branch_id: r.branch_id?.branch_id || r.branch_id || '',
                  });
                  setOpen(true);
                }}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded"
                title="Edit Employee"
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
        title="Employees & Travel Consultants"
        subtitle="HR staff directory linked optionally to User logins, Enquiries, Bookings & Commissions"
        actions={
          canManage && (
            <button
              type="button"
              onClick={() => {
                setForm({ ...EMPTY_EMP, branch_id: defaultBranchId });
                setOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> Add Employee
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={loadData} />

      <DataTable
        data={rows}
        columns={columns}
        rowKey="employee_id"
        loading={loading}
        searchPlaceholder="Search employee name, code, designation..."
        searchKeys={['employee_name', 'employee_code', 'designation']}
      />

      <Modal open={open} onClose={() => setOpen(false)} title={form.employee_id ? 'Edit Employee' : 'Add Employee'} size="md">
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Full Name *</label>
              <input required value={form.employee_name} onChange={(e) => setForm({ ...form, employee_name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Designation</label>
              <input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Branch</label>
              <select value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">All Branches / HQ</option>
                {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Status</label>
              <select value={form.employment_status} onChange={(e) => setForm({ ...form, employment_status: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="active">Active</option>
                <option value="on_leave">On Leave</option>
                <option value="resigned">Resigned</option>
                <option value="terminated">Terminated</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">{saving ? 'Saving...' : 'Save Employee'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
