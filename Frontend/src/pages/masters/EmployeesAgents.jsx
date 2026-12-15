import { useState } from 'react';
import { Plus, Pencil, Power } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { formatINR } from '../../utils/formatters.js';

const EMPTY_STAFF = {
  name: '',
  role: 'Sales Executive',
  type: 'Employee',
  branchId: 'BR-JAI',
  mobile: '',
  email: '',
  commissionType: 'Percentage',
  commissionValue: 2,
  salary: 35000,
  status: 'Active',
};

export default function EmployeesAgents() {
  const { state, saveEmployeeAgent, toggleEmployeeAgentStatus } = useERP();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_STAFF);

  const handleSubmit = (e) => {
    e.preventDefault();
    saveEmployeeAgent({
      ...form,
      commissionValue: Number(form.commissionValue || 0),
      salary: Number(form.salary || 0),
    });
    setOpen(false);
  };

  const columns = [
    {
      key: 'name',
      header: 'Name',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.name}</div>
          <div className="text-[11px] text-slate-500">{r.role} · {r.type}</div>
        </div>
      ),
    },
    {
      key: 'branchId',
      header: 'Branch',
      render: (r) => state.branches.find((b) => b.id === r.branchId)?.name || r.branchId,
    },
    {
      key: 'mobile',
      header: 'Contact',
      render: (r) => (
        <div>
          <div className="font-mono-num">{r.mobile}</div>
          <div className="text-[11px] text-slate-500">{r.email}</div>
        </div>
      ),
    },
    {
      key: 'commissionValue',
      header: 'Commission Rule',
      render: (r) =>
        r.commissionValue > 0
          ? r.commissionType === 'Percentage'
            ? `${r.commissionValue}% of booking`
            : `${formatINR(r.commissionValue)} fixed`
          : 'None',
    },
    {
      key: 'salary',
      header: 'Monthly Salary',
      align: 'right',
      render: (r) => (r.salary > 0 ? formatINR(r.salary) : '-'),
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setForm(r);
              setOpen(true);
            }}
            className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            title="Edit"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => toggleEmployeeAgentStatus(r.id)}
            className="p-1.5 rounded text-slate-500 hover:text-amber-700 hover:bg-slate-100"
            title="Activate / Deactivate"
          >
            <Power className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Employees & Travel Agents"
        subtitle="Manage internal travel consultants, accountants, and B2B sub-agents with commission rules"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_STAFF);
              setOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
          >
            <Plus className="w-3.5 h-3.5" /> Add Staff / Agent
          </button>
        }
      />

      <DataTable
        data={state.employeesAgents}
        columns={columns}
        searchPlaceholder="Search employees or agents..."
        searchKeys={['name', 'role', 'email', 'mobile']}
        filters={[
          { key: 'type', label: 'Types', options: ['Employee', 'Agent'] },
          { key: 'status', label: 'Statuses', options: ['Active', 'Inactive'] },
        ]}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit Staff / Agent' : 'Add Staff / Travel Agent'}
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-md">
              Cancel
            </button>
            <button type="submit" form="emp-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">
              Save
            </button>
          </>
        }
      >
        <form id="emp-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              <option value="Employee">Employee</option>
              <option value="Agent">Travel Agent</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              {['Business Owner', 'Accountant', 'Booking Manager', 'Sales Executive', 'Employee', 'Travel Agent'].map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Branch</label>
            <select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              {state.branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mobile</label>
            <input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Commission Basis</label>
            <select value={form.commissionType} onChange={(e) => setForm({ ...form, commissionType: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              <option value="Percentage">Percentage (%)</option>
              <option value="Fixed">Fixed (INR)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Commission Value</label>
            <input type="number" min="0" step="0.5" value={form.commissionValue} onChange={(e) => setForm({ ...form, commissionValue: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Salary (INR)</label>
            <input type="number" min="0" value={form.salary} onChange={(e) => setForm({ ...form, salary: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
}
