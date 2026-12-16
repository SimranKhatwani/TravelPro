import { useEffect, useState } from 'react';
import { Plus, Pencil, Power, KeyRound, Trash2 } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate } from '../../utils/formatters.js';

export function UserManagement() {
  const { hasPermission, branches, showToast } = useERP();
  const canManage = hasPermission('administration.manage_users');

  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    role_id: '',
    branch_id: '',
  });

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [uRes, rRes] = await Promise.all([api.get('/users'), api.get('/roles')]);
      setUsers(Array.isArray(uRes?.data) ? uRes.data : []);
      const roleList = Array.isArray(rRes?.data) ? rRes.data : [];
      setRoles(roleList);
      if (roleList[0] && !form.role_id) {
        setForm((p) => ({ ...p, role_id: roleList[0].role_id }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (form.user_id) {
        await api.put(`/users/${form.user_id}`, {
          full_name: form.full_name,
          email: form.email,
          phone: form.phone,
          branch_id: form.branch_id || null,
        });
        if (form.role_id && form.role_id !== form.originalRoleId) {
          await api.patch(`/users/${form.user_id}/role`, { role_id: form.role_id });
        }
        showToast('User updated');
      } else {
        await api.post('/users', {
          full_name: form.full_name,
          email: form.email,
          phone: form.phone,
          password: form.password,
          role_id: form.role_id,
          branch_id: form.branch_id || null,
        });
        showToast('User created within tenant');
      }
      setOpen(false);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (u) => {
    const nextStatus = u.status === 'active' ? 'inactive' : 'active';
    try {
      await api.patch(`/users/${u.user_id}/status`, { status: nextStatus });
      showToast(`User marked as ${nextStatus}`);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const columns = [
    { key: 'full_name', header: 'Full Name', sortable: true, render: (r) => <span className="font-medium text-slate-900">{r.full_name}</span> },
    { key: 'email', header: 'Email' },
    { key: 'role', header: 'Assigned Role', render: (r) => r.role_id?.role_name || '-' },
    { key: 'branch', header: 'Branch Scope', render: (r) => (r.branch_id ? `${r.branch_id.branch_name} (${r.branch_id.branch_code})` : 'All Branches') },
    { key: 'last_login', header: 'Last Login', render: (r) => <span className="font-mono-num text-[11px]">{r.last_login ? formatDate(r.last_login) : 'Never'}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const currentRoleId = r.role_id?.role_id || r.role_id || '';
                    setForm({
                      user_id: r.user_id,
                      full_name: r.full_name,
                      email: r.email,
                      phone: r.phone || '',
                      password: '',
                      role_id: currentRoleId,
                      originalRoleId: currentRoleId,
                      branch_id: r.branch_id?.branch_id || r.branch_id || '',
                    });
                    setOpen(true);
                  }}
                  className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
                  title="Edit User & Role"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleStatus(r)}
                  className="p-1.5 rounded text-slate-500 hover:text-amber-700 hover:bg-slate-100"
                  title="Activate / Deactivate"
                >
                  <Power className="w-3.5 h-3.5" />
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="User Management"
        subtitle="Manage tenant users (each user holds one Role and optional Branch restriction; enforces subscription user quota)"
        actions={
          canManage && (
            <button
              type="button"
              onClick={() => {
                setForm({
                  full_name: '',
                  email: '',
                  phone: '',
                  password: '',
                  role_id: roles[0]?.role_id || '',
                  branch_id: '',
                });
                setOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> Add User
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={loadData} />

      <DataTable
        data={users}
        columns={columns}
        rowKey="user_id"
        loading={loading}
        searchPlaceholder="Search user name, email..."
        searchKeys={['full_name', 'email']}
      />

      <Modal open={open} onClose={() => setOpen(false)} title={form.user_id ? 'Edit User' : 'Create Tenant User'} size="md">
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Full Name *</label>
              <input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Email *</label>
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            {!form.user_id && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Initial Password *</label>
                <input type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
            )}
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Role (One Role Per User) *</label>
              <select required value={form.role_id} onChange={(e) => setForm({ ...form, role_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                {roles.map((r) => <option key={r.role_id} value={r.role_id}>{r.role_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Branch Restriction</label>
              <select value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md">
                <option value="">Unrestricted (All Tenant Branches)</option>
                {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.branch_name} ({b.branch_code})</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">{saving ? 'Saving...' : 'Save User'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function RolesPermissions() {
  const { hasPermission, showToast } = useERP();
  const canManage = hasPermission('administration.manage_roles');

  const [roles, setRoles] = useState([]);
  const [modulesCatalog, setModulesCatalog] = useState([]);
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [rolePerms, setRolePerms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [newRoleOpen, setNewRoleOpen] = useState(false);
  const [newRoleForm, setNewRoleForm] = useState({ role_name: '', description: '' });

  const loadRolesAndModules = async () => {
    setLoading(true);
    setError('');
    try {
      const [rRes, mRes] = await Promise.all([
        api.get('/roles'),
        api.get('/roles/permissions/modules'),
      ]);
      const rList = Array.isArray(rRes?.data) ? rRes.data : [];
      setRoles(rList);
      setModulesCatalog(Array.isArray(mRes?.data) ? mRes.data : Object.values(mRes?.data || {}));
      const initialId = selectedRoleId || rList[0]?.role_id || '';
      setSelectedRoleId(initialId);
      if (initialId) {
        const pRes = await api.get(`/roles/${initialId}/permissions`);
        setRolePerms((pRes?.data || []).map((p) => p.permission_key));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRolesAndModules();
  }, []);

  const selectRole = async (roleId) => {
    setSelectedRoleId(roleId);
    try {
      const pRes = await api.get(`/roles/${roleId}/permissions`);
      setRolePerms((pRes?.data || []).map((p) => p.permission_key));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const togglePerm = (key) => {
    setRolePerms((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleSavePermissions = async () => {
    if (!selectedRoleId) return;
    setSaving(true);
    try {
      await api.put(`/roles/${selectedRoleId}/permissions`, { permissions: rolePerms });
      showToast('Role Permission collection records updated');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustomRole = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/roles', {
        role_name: newRoleForm.role_name,
        description: newRoleForm.description,
        permissions: ['dashboard.view'],
      });
      showToast('Custom role created');
      setNewRoleOpen(false);
      setNewRoleForm({ role_name: '', description: '' });
      await loadRolesAndModules();
      if (res?.data?.role?.role_id) selectRole(res.data.role.role_id);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteRole = async (roleObj) => {
    try {
      await api.delete(`/roles/${roleObj.role_id}`);
      showToast('Custom role deleted');
      setSelectedRoleId('');
      await loadRolesAndModules();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const selectedRole = roles.find((r) => r.role_id === selectedRoleId);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Roles & Permissions Matrix"
        subtitle="Manage tenant Roles and separate Permission collection records across TravelPro's 8 modules"
        actions={
          canManage && (
            <button
              type="button"
              onClick={() => setNewRoleOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> Create Custom Role
            </button>
          )
        }
      />

      <ErrorState message={error} onRetry={loadRolesAndModules} />

      {loading ? (
        <LoadingState label="Loading RBAC roles & permission matrix..." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          {/* Role List */}
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 h-fit">
            {roles.map((r) => (
              <div
                key={r.role_id}
                className={`p-3 flex items-center justify-between gap-2 cursor-pointer ${
                  r.role_id === selectedRoleId ? 'bg-teal-50/60 border-l-2 border-l-teal-600' : 'hover:bg-slate-50'
                }`}
                onClick={() => selectRole(r.role_id)}
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <KeyRound className="w-3 h-3 text-teal-600" />
                    {r.role_name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {r.is_system_role ? 'System Role' : 'Custom Role'} · <StatusLabel status={r.status} />
                  </div>
                </div>
                {canManage && !r.is_system_role && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteRole(r);
                    }}
                    className="p-1 text-red-600 hover:bg-red-50 rounded"
                    title="Delete unused custom role"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Permissions Matrix */}
          <div className="lg:col-span-3 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-slate-900">
                  Permissions for {selectedRole?.role_name || '-'}
                </span>
                <span className="ml-2 text-slate-500">({rolePerms.length} assigned)</span>
              </div>
              {canManage && selectedRole && selectedRole.role_name !== 'Tenant Admin' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSavePermissions}
                  className="px-3.5 py-1.5 bg-teal-600 text-white font-medium rounded-md hover:bg-teal-700 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Permissions'}
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {modulesCatalog.map((mod) => {
                const modKey = mod.module;
                const actionsList = Array.isArray(mod.actions)
                  ? mod.actions
                  : Object.entries(mod.actions || {}).map(([action, desc]) => ({
                      action,
                      permission_key: `${modKey}.${action}`,
                      description: desc,
                    }));
                return (
                  <div key={modKey} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-[200px]">
                      <div className="font-semibold text-slate-900">{mod.label || modKey}</div>
                      <div className="text-[11px] text-slate-500">{mod.description}</div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {actionsList.map((act) => {
                        const permKey = act.permission_key || `${modKey}.${act.action}`;
                        const checked = rolePerms.includes(permKey);
                        const disabled = !canManage || selectedRole?.role_name === 'Tenant Admin';
                        return (
                          <label
                            key={permKey}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 border rounded cursor-pointer ${
                              checked
                                ? 'bg-teal-50 border-teal-300 text-teal-800'
                                : 'bg-white border-slate-200 text-slate-600'
                            } ${disabled ? 'opacity-70 cursor-not-allowed' : ''}`}
                            title={act.description}
                          >
                            <input
                              type="checkbox"
                              disabled={disabled}
                              checked={checked}
                              onChange={() => togglePerm(permKey)}
                            />
                            <span className="capitalize">{String(act.action).replace(/_/g, ' ')}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <Modal open={newRoleOpen} onClose={() => setNewRoleOpen(false)} title="Create Custom Role" size="sm">
        <form onSubmit={handleCreateCustomRole} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Role Name *</label>
            <input required value={newRoleForm.role_name} onChange={(e) => setNewRoleForm({ ...newRoleForm, role_name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Description</label>
            <input value={newRoleForm.description} onChange={(e) => setNewRoleForm({ ...newRoleForm, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewRoleOpen(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">Create Role</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
