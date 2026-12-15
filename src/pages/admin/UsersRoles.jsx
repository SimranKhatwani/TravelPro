import { useState } from 'react';
import { Plus, Pencil, Power } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';

export function UserManagement() {
  const { state, saveUser, toggleUserStatus } = useERP();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    role: 'Sales Executive',
    branchAccess: ['BR-JAI'],
    status: 'Active',
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    saveUser(form);
    setOpen(false);
  };

  const columns = [
    { key: 'name', header: 'User Name', sortable: true, render: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
    { key: 'email', header: 'Email' },
    { key: 'role', header: 'Role', sortable: true },
    {
      key: 'branchAccess',
      header: 'Branch Access',
      render: (r) =>
        (r.branchAccess || [])
          .map((bid) => state.branches.find((b) => b.id === bid)?.code || bid)
          .join(', '),
    },
    { key: 'lastLogin', header: 'Last Login', render: (r) => <span className="font-mono-num text-[11px]">{r.lastLogin}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => { setForm(r); setOpen(true); }} className="p-1.5 rounded text-slate-500 hover:bg-slate-100" title="Edit User">
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => toggleUserStatus(r.id)} className="p-1.5 rounded text-slate-500 hover:text-amber-700 hover:bg-slate-100" title="Activate/Deactivate">
            <Power className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="User Management"
        subtitle="Create ERP users, assign roles, and restrict branch-wise access"
        actions={
          <button
            type="button"
            onClick={() => {
              setForm({ name: '', email: '', role: 'Sales Executive', branchAccess: ['BR-JAI'], status: 'Active' });
              setOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
          >
            <Plus className="w-3.5 h-3.5" /> Add User
          </button>
        }
      />

      <DataTable data={state.users} columns={columns} searchPlaceholder="Search users..." searchKeys={['name', 'email', 'role']} />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.id ? 'Edit User' : 'Create User'}
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 text-xs border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" form="usr-form" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md">Save User</button>
          </>
        }
      >
        <form id="usr-form" onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div><label className="block font-medium mb-1">Full Name *</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" /></div>
          <div><label className="block font-medium mb-1">Email *</label><input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md" /></div>
          <div>
            <label className="block font-medium mb-1">Role</label>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-md">
              {state.roleDefinitions.map((r) => <option key={r.role} value={r.role}>{r.role}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Branch Access</label>
            <div className="flex flex-wrap gap-3">
              {state.branches.map((b) => (
                <label key={b.id} className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={(form.branchAccess || []).includes(b.id)}
                    onChange={(e) => {
                      const curr = form.branchAccess || [];
                      setForm({
                        ...form,
                        branchAccess: e.target.checked ? [...curr, b.id] : curr.filter((x) => x !== b.id),
                      });
                    }}
                  />
                  {b.name}
                </label>
              ))}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function RolesPermissions() {
  const { state, updateRolePermissions } = useERP();
  const permKeys = ['read', 'create', 'edit', 'delete', 'accounting', 'tax', 'admin'];

  return (
    <div>
      <PageHeader
        title="Roles & Permissions"
        subtitle="Configure module access control across Business Owner, Accountant, Booking Manager, Sales, and Agents"
      />

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Role</th>
                {permKeys.map((k) => (
                  <th key={k} className="px-3 py-3 text-center capitalize">{k}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.roleDefinitions.map((r) => (
                <tr key={r.role}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{r.role}</td>
                  {permKeys.map((k) => (
                    <td key={k} className="px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={Boolean(r.permissions[k])}
                        onChange={(e) =>
                          updateRolePermissions(r.role, { ...r.permissions, [k]: e.target.checked })
                        }
                        className="w-4 h-4 accent-teal-600 cursor-pointer"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
