import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  Power,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate, isValidPhone, normalizeLoadedPhone, sanitizePhoneInput } from '../../utils/formatters.js';

// Fallback sub-module definitions used when backend permission catalog omits granular sub-modules
const MODULE_SUBMODULES = {
  dashboard: [
    { key: 'executive_dashboard', label: 'Executive Dashboard & KPIs' },
  ],
  travel_operations: [
    { key: 'enquiries', label: 'Enquiries' },
    { key: 'quotations', label: 'Quotations' },
    { key: 'bookings', label: 'Bookings' },
    { key: 'travel_documents', label: 'Travel Documents' },
  ],
  sales_purchases: [
    { key: 'sales_invoices', label: 'Sales Invoices' },
    { key: 'purchase_bills', label: 'Purchase Bills' },
    { key: 'adjustment_notes', label: 'Adjustment Notes' },
  ],
  financial_management: [
    { key: 'customer_receipts', label: 'Customer Receipts' },
    { key: 'vendor_payments', label: 'Vendor Payments' },
    { key: 'expenses', label: 'Expenses' },
    { key: 'refunds', label: 'Refunds' },
    { key: 'commissions', label: 'Commissions' },
  ],
  accounting_taxation: [
    { key: 'chart_of_accounts', label: 'Chart of Accounts' },
    { key: 'journal_entries', label: 'Journal Entries' },
    { key: 'ledgers_books', label: 'Ledgers & Books (Cash, Bank, Day Book)' },
  ],
  reports: [
    { key: 'financial_statements', label: 'Financial Statements (P&L, Balance Sheet, Trial Balance)' },
    { key: 'tax_operational_exports', label: 'Operational & Tax Reports (GST / TCS)' },
  ],
  booking_integrations: [
    { key: 'provider_integrations', label: 'Provider Integrations' },
    { key: 'booking_providers', label: 'Booking Providers Catalog' },
  ],
  administration: [
    { key: 'tenant_profile', label: 'Tenant Profile' },
    { key: 'branches', label: 'Branches' },
    { key: 'staff_directory', label: 'Staff Directory (Users, Roles & Employees)' },
    { key: 'contacts', label: 'Customers & Suppliers' },
    { key: 'subscriptions', label: 'Subscriptions' },
    { key: 'notifications', label: 'Notifications' },
    { key: 'audit_logs', label: 'Audit Logs' },
    { key: 'settings', label: 'Settings' },
  ],
};

/** Accessible switch control for module and sub-module Read/Write RBAC toggles. */
function ToggleSwitch({ checked, disabled, onChange, label, activeColor = 'bg-teal-600' }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`inline-flex items-center gap-2 select-none ${
        disabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          checked ? activeColor : 'bg-slate-200'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </span>
      <span
        className={`text-xs font-semibold w-7 text-left ${
          checked ? 'text-slate-900' : 'text-slate-400'
        }`}
      >
        {checked ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

const EMPTY_STAFF_FORM = {
  user_id: '',
  employee_id: '',
  full_name: '',
  email: '',
  phone: '',
  password: '',
  role_id: '',
  originalRoleId: '',
  branch_id: '',
  designation: 'Travel Executive',
  department: 'Travel Operations',
  employment_status: 'active',
  enable_login: true,
  enable_employee: true,
};

/**
 * Tenant Admin portal page for unified Staff management and module-level RBAC.
 * Manages user login accounts, HR employee profiles, password reveal/reset,
 * status toggles, and the Read Only / Write permission matrix via tenant `api`.
 */
export default function StaffDirectory() {
  const [searchParams, setSearchParams] = useSearchParams();
  // Sync active category tab (`staff` | `permissions`) with URL query parameter
  const initialTab = searchParams.get('tab') === 'permissions' ? 'permissions' : 'staff';
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'permissions' || t === 'staff') setActiveTab(t);
  }, [searchParams]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  const { user, hasPermission, branches, activeBranchId, scopeQuery, showToast, refreshBootstrap } = useERP();
  const canManageUsers = hasPermission('administration.manage_users');
  const canManageRoles = hasPermission('administration.manage_roles');
  const canManageStaff = canManageUsers || hasPermission('administration.manage');
  const canViewPermissions =
    hasPermission('administration.view') || hasPermission('administration.manage_roles');

  const [staffList, setStaffList] = useState([]);
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [modulesCatalog, setModulesCatalog] = useState([]);
  const [deleteStaffTarget, setDeleteStaffTarget] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Staff modal state
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [loadingCurrentPassword, setLoadingCurrentPassword] = useState(false);
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF_FORM);

  // Permission panel state
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [rolePerms, setRolePerms] = useState([]);
  const [savingPerms, setSavingPerms] = useState(false);
  const [expandedModules, setExpandedModules] = useState({});

  // Fetch permission keys assigned to the selected user's role via tenant `api`
  const loadPermissionsForStaff = async (userId) => {
    if (!userId) {
      setRolePerms([]);
      return;
    }
    try {
      const pRes = await api.get(`/staff/${userId}/permissions`);
      setRolePerms(Array.isArray(pRes?.data?.permissions) ? pRes.data.permissions : []);
      if (pRes?.data?.role?.role_id) {
        setSelectedRoleId(pRes.data.role.role_id);
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Load unified staff, user accounts, roles, and RBAC module catalog scoped to active branch
  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/staff', scopeQuery());
      const payload = res?.data || {};
      const sList = Array.isArray(payload.staff) ? payload.staff : [];
      const uList = Array.isArray(payload.users) ? payload.users : [];
      const rList = Array.isArray(payload.roles) ? payload.roles : [];
      const mList = Array.isArray(payload.modules) ? payload.modules : [];

      setStaffList(sList);
      setUsers(uList);
      setRoles(rList);
      setModulesCatalog(mList);

      const nextUserId =
        selectedUserId && uList.some((u) => u.user_id === selectedUserId)
          ? selectedUserId
          : uList[0]?.user_id || '';
      setSelectedUserId(nextUserId);

      const matchedUser = uList.find((u) => u.user_id === nextUserId);
      const userRoleId = matchedUser?.role_id?.role_id || matchedUser?.role_id || '';
      setSelectedRoleId(userRoleId || rList[0]?.role_id || '');

      if (nextUserId && canViewPermissions) {
        await loadPermissionsForStaff(nextUserId);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [activeBranchId]);

  const unifiedStaff = staffList;

  const handleOpenAddStaff = () => {
    setShowPassword(false);
    setShowCurrentPassword(false);
    setCurrentPassword('');
    setStaffForm({
      ...EMPTY_STAFF_FORM,
      role_id: roles[0]?.role_id || '',
      branch_id: '',
      enable_login: true,
      enable_employee: true,
    });
    setStaffModalOpen(true);
  };

  const handleOpenEditStaff = (row) => {
    setShowPassword(false);
    setShowCurrentPassword(false);
    setCurrentPassword('');
    setStaffForm({
      user_id: row.user_id || '',
      employee_id: row.employee_id || '',
      full_name: row.full_name || '',
      email: row.email === '-' ? '' : row.email || '',
      phone: normalizeLoadedPhone(row.phone),
      password: '',
      role_id: row.role_id || roles[0]?.role_id || '',
      originalRoleId: row.role_id || '',
      branch_id: row.branch_id || '',
      designation: row.designation || 'Travel Executive',
      department: row.department || 'Travel Operations',
      employment_status: row.employment_status || 'active',
      enable_login: row.has_login,
      enable_employee: row.has_employee,
    });
    setStaffModalOpen(true);
  };

  // Validate 10-digit phone and 6+ char password rules, then create/update user or employee record
  const handleSaveStaff = async (e) => {
    e.preventDefault();
    if (!isValidPhone(staffForm.phone)) {
      showToast('Phone number must be a valid 10-digit number (digits only, no leading 0)', 'error');
      return;
    }
    if (staffForm.enable_login) {
      const hasPasswordInput = String(staffForm.password || '').length > 0;
      if (!staffForm.user_id && String(staffForm.password || '').length < 6) {
        showToast('Password must be at least 6 characters long', 'error');
        return;
      }
      if (staffForm.user_id && hasPasswordInput && String(staffForm.password).length < 6) {
        showToast('New password must be at least 6 characters long', 'error');
        return;
      }
    }
    setSavingStaff(true);
    try {
      const payload = {
        full_name: staffForm.full_name,
        email: staffForm.email,
        phone: staffForm.phone,
        ...(staffForm.password ? { password: staffForm.password } : {}),
        role_id: staffForm.role_id,
        branch_id: staffForm.branch_id ? staffForm.branch_id : null,
        designation: staffForm.designation || 'Travel Executive',
        department: staffForm.department || 'Travel Operations',
        employment_status: staffForm.employment_status || 'active',
        employee_id: staffForm.employee_id || undefined,
        enable_login: staffForm.enable_login,
        enable_employee: staffForm.enable_employee,
      };

      if (staffForm.enable_login) {
        if (staffForm.user_id) {
          await api.put(`/staff/${staffForm.user_id}`, payload);
        } else {
          await api.post('/staff', payload);
        }
      } else if (staffForm.employee_id) {
        await api.put(`/staff/employees/${staffForm.employee_id}`, {
          employee_name: staffForm.full_name,
          designation: staffForm.designation || 'Travel Executive',
          department: staffForm.department || 'Travel Operations',
          branch_id: staffForm.branch_id ? staffForm.branch_id : null,
          phone: staffForm.phone,
          email: staffForm.email,
          employment_status: staffForm.employment_status || 'active',
        });
      } else {
        await api.post('/staff', payload);
      }

      showToast(staffForm.user_id || staffForm.employee_id ? 'Staff record updated' : 'Staff member added');
      setStaffModalOpen(false);
      await loadAll();
      await refreshBootstrap();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingStaff(false);
    }
  };

  // Reveal or hide existing user password on demand via `/staff/:id/password`
  const handleToggleCurrentPassword = async () => {
    if (showCurrentPassword) {
      setShowCurrentPassword(false);
      return;
    }
    if (currentPassword) {
      setShowCurrentPassword(true);
      return;
    }
    if (!staffForm.user_id) return;
    setLoadingCurrentPassword(true);
    try {
      const res = await api.get(`/staff/${staffForm.user_id}/password`);
      if (res?.data?.available && res?.data?.password) {
        setCurrentPassword(res.data.password);
        setShowCurrentPassword(true);
      } else {
        showToast('Current password cannot be retrieved for this legacy account. Set a new password below.', 'error');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingCurrentPassword(false);
    }
  };

  // Toggle login status (`active`/`inactive`) or employee-only status (`active`/`resigned`)
  const handleToggleStaffStatus = async (row) => {
    try {
      if (row.has_login && row.user_id) {
        const nextStatus = row.status === 'active' ? 'inactive' : 'active';
        await api.patch(`/staff/${row.user_id}/status`, { status: nextStatus });
        showToast(`${row.full_name} marked ${nextStatus}`);
      } else if (row.employee_id) {
        const nextStatus = row.employment_status === 'active' ? 'resigned' : 'active';
        await api.put(`/staff/employees/${row.employee_id}`, { employment_status: nextStatus });
        showToast(`${row.full_name} marked ${nextStatus}`);
      }
      await loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteStaff = async () => {
    if (!deleteStaffTarget) return;
    try {
      if (deleteStaffTarget.has_login && deleteStaffTarget.user_id) {
        await api.delete(`/staff/${deleteStaffTarget.user_id}`);
      } else if (deleteStaffTarget.employee_id) {
        await api.delete(`/staff/employees/${deleteStaffTarget.employee_id}`);
      }
      showToast(`Removed ${deleteStaffTarget.full_name}`);
      setDeleteStaffTarget(null);
      setStaffModalOpen(false);
      await loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSelectStaffForPermissions = async (userObj) => {
    setSelectedUserId(userObj.user_id);
    const rId = userObj.role_id?.role_id || userObj.role_id || '';
    setSelectedRoleId(rId);
    await loadPermissionsForStaff(userObj.user_id);
  };

  // Module & Sub-Module independent Read-Only / Write permission helpers
  const getModuleKeys = (mod) => {
    const perms = Array.isArray(mod?.permissions) ? mod.permissions : [];
    const readKeys = perms.filter((p) => p.action === 'view').map((p) => p.permission_key);
    const writeKeys = perms.filter((p) => p.action !== 'view').map((p) => p.permission_key);
    const rawSubs =
      Array.isArray(mod?.submodules) && mod.submodules.length > 0
        ? mod.submodules
        : (MODULE_SUBMODULES[mod.module] || []).map((s) => ({
            submodule: s.key,
            label: s.label,
            view_key: `${mod.module}.${s.key}.view`,
            write_key: `${mod.module}.${s.key}.write`,
          }));
    return { perms, readKeys, writeKeys, submodules: rawSubs };
  };

  const getSubmoduleState = (mod, sub, currentPerms) => {
    const { readKeys, writeKeys, submodules } = getModuleKeys(mod);
    const hasExplicitSub = submodules.some(
      (s) => currentPerms.includes(s.view_key) || currentPerms.includes(s.write_key)
    );
    if (hasExplicitSub) {
      const subWrite = currentPerms.includes(sub.write_key);
      const subRead = subWrite || currentPerms.includes(sub.view_key);
      return { subRead, subWrite };
    }
    const modWrite = writeKeys.some((k) => currentPerms.includes(k));
    const modRead = modWrite || readKeys.some((k) => currentPerms.includes(k));
    return { subRead: modRead, subWrite: modWrite };
  };

  // Ensure sub-module keys are explicitly populated before toggling individual sub-modules
  const materializeModuleSubmodules = (mod, currentPerms) => {
    const { submodules } = getModuleKeys(mod);
    const hasExplicitSub = submodules.some(
      (s) => currentPerms.includes(s.view_key) || currentPerms.includes(s.write_key)
    );
    if (hasExplicitSub) return [...currentPerms];

    const next = new Set(currentPerms);
    for (const s of submodules) {
      const { subRead, subWrite } = getSubmoduleState(mod, s, currentPerms);
      if (subRead) next.add(s.view_key);
      if (subWrite) {
        next.add(s.view_key);
        next.add(s.write_key);
      }
    }
    return Array.from(next);
  };

  // Roll up sub-module Read/Write states to keep parent module-level keys synchronized
  const syncModuleKeysFromSubmodules = (mod, permsList) => {
    const { readKeys, writeKeys, submodules } = getModuleKeys(mod);
    const anyRead = submodules.some(
      (s) => permsList.includes(s.view_key) || permsList.includes(s.write_key)
    );
    const anyWrite = submodules.some((s) => permsList.includes(s.write_key));

    const next = new Set(permsList);
    if (anyRead || anyWrite) {
      readKeys.forEach((k) => next.add(k));
    } else {
      readKeys.forEach((k) => next.delete(k));
    }
    if (anyWrite) {
      writeKeys.forEach((k) => next.add(k));
    } else {
      writeKeys.forEach((k) => next.delete(k));
    }
    return Array.from(next);
  };

  const toggleSubmoduleReadOnly = (mod, sub) => {
    setRolePerms((prev) => {
      const materialized = materializeModuleSubmodules(mod, prev);
      const { subRead } = getSubmoduleState(mod, sub, materialized);
      const next = new Set(materialized);
      if (subRead) {
        next.delete(sub.view_key);
        next.delete(sub.write_key);
      } else {
        next.add(sub.view_key);
      }
      return syncModuleKeysFromSubmodules(mod, Array.from(next));
    });
  };

  const toggleSubmoduleWrite = (mod, sub) => {
    setRolePerms((prev) => {
      const materialized = materializeModuleSubmodules(mod, prev);
      const { subWrite } = getSubmoduleState(mod, sub, materialized);
      const next = new Set(materialized);
      if (subWrite) {
        next.delete(sub.write_key);
        next.add(sub.view_key);
      } else {
        next.add(sub.view_key);
        next.add(sub.write_key);
      }
      return syncModuleKeysFromSubmodules(mod, Array.from(next));
    });
  };

  const toggleReadOnly = (mod) => {
    setRolePerms((prev) => {
      const { readKeys, writeKeys, submodules } = getModuleKeys(mod);
      const anyRead = submodules.some((s) => getSubmoduleState(mod, s, prev).subRead);
      const next = new Set(prev);
      if (anyRead) {
        readKeys.forEach((k) => next.delete(k));
        writeKeys.forEach((k) => next.delete(k));
        submodules.forEach((s) => {
          next.delete(s.view_key);
          next.delete(s.write_key);
        });
      } else {
        readKeys.forEach((k) => next.add(k));
        submodules.forEach((s) => next.add(s.view_key));
      }
      return Array.from(next);
    });
  };

  const toggleWrite = (mod) => {
    setRolePerms((prev) => {
      const { readKeys, writeKeys, submodules } = getModuleKeys(mod);
      const allWrite =
        submodules.length > 0
          ? submodules.every((s) => getSubmoduleState(mod, s, prev).subWrite)
          : writeKeys.some((k) => prev.includes(k));
      const next = new Set(prev);
      if (allWrite) {
        writeKeys.forEach((k) => next.delete(k));
        readKeys.forEach((k) => next.add(k));
        submodules.forEach((s) => {
          next.delete(s.write_key);
          next.add(s.view_key);
        });
      } else {
        readKeys.forEach((k) => next.add(k));
        writeKeys.forEach((k) => next.add(k));
        submodules.forEach((s) => {
          next.add(s.view_key);
          next.add(s.write_key);
        });
      }
      return Array.from(next);
    });
  };

  const toggleSinglePerm = (key, mod) => {
    const { readKeys } = getModuleKeys(mod);
    setRolePerms((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key);
      }
      return Array.from(new Set([...prev, ...readKeys, key]));
    });
  };

  // Persist updated RBAC permission keys for the selected user/role via tenant `api`
  const handleSavePermissions = async () => {
    if (!selectedUserId) return;
    setSavingPerms(true);
    try {
      const res = await api.put(`/staff/${selectedUserId}/permissions`, { permissions: rolePerms });
      if (res?.data?.permissions) {
        setRolePerms(res.data.permissions);
      }
      showToast('Permissions saved to database');
      await loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingPerms(false);
    }
  };

  const selectedUser = users.find((u) => u.user_id === selectedUserId) || null;
  const selectedRole = roles.find((r) => r.role_id === selectedRoleId) || null;
  // Lock RBAC edits for the built-in Tenant Admin role or users lacking role-management rights
  const isSystemTenantAdmin = selectedRole?.role_name === 'Tenant Admin';
  const permEditDisabled = !canManageRoles || isSystemTenantAdmin;

  const staffSharingSelectedRole = useMemo(
    () =>
      users.filter(
        (u) => String(u.role_id?.role_id || u.role_id || '') === String(selectedRoleId || '')
      ),
    [users, selectedRoleId]
  );

  const staffColumns = [
    {
      key: 'full_name',
      header: 'Staff Member',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-semibold text-slate-900">{r.full_name}</div>
          <div className="text-xs text-slate-500 mt-0.5">
            {r.designation}
            {r.employee_code ? ` · ${r.employee_code}` : ''}
            {r.email && r.email !== '-' ? ` · ${r.email}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'role_name',
      header: 'Role / Access',
      sortable: true,
      render: (r) => (
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full border whitespace-nowrap ${
            r.has_login
              ? 'bg-teal-50 text-teal-800 border-teal-200'
              : 'bg-slate-100 text-slate-600 border-slate-200'
          }`}
        >
          <KeyRound className="w-3 h-3" />
          {r.role_name}
        </span>
      ),
    },
    { key: 'branch_label', header: 'Branch Scope', sortable: true },
    {
      key: 'last_login',
      header: 'Last Login',
      render: (r) => (
        <span className="font-mono-num text-xs text-slate-600">
          {r.last_login ? formatDate(r.last_login) : r.has_login ? 'Never' : '—'}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (r) => <StatusLabel status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          {r.has_login && canViewPermissions && (
            <button
              type="button"
              onClick={async () => {
                await handleSelectStaffForPermissions(
                  users.find((u) => u.user_id === r.user_id) || r
                );
                switchTab('permissions');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
              title="Manage Permissions"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Permissions
            </button>
          )}
          {canManageStaff && (
            <>
              <button
                type="button"
                onClick={() => handleOpenEditStaff(r)}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                title="Edit Staff Member"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleToggleStaffStatus(r)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"
                title="Activate / Deactivate"
              >
                <Power className="w-4 h-4" />
              </button>
              {r.user_id !== user?.user_id && (
                <button
                  type="button"
                  onClick={() => setDeleteStaffTarget(r)}
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                  title="Delete Staff Member"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Staff Directory"
        subtitle="Unified directory for staff profiles, login accounts, roles, and module-level Read Only / Write access"
        actions={
          activeTab === 'staff' &&
          canManageStaff && (
            <button
              type="button"
              onClick={handleOpenAddStaff}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Staff Member
            </button>
          )
        }
      />

      {/* Two Category Switcher: Staff | Permission */}
      <div className="inline-flex p-1 bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <button
          type="button"
          onClick={() => switchTab('staff')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
            activeTab === 'staff'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Staff</span>
          <span
            className={`px-2 py-0.5 text-xs rounded-full tabular-nums ${
              activeTab === 'staff' ? 'bg-teal-500/40 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {unifiedStaff.length}
          </span>
        </button>

        {canViewPermissions && (
          <button
            type="button"
            onClick={() => switchTab('permissions')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
              activeTab === 'permissions'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Permission</span>
          </button>
        )}
      </div>

      <ErrorState message={error} onRetry={loadAll} />

      {loading ? (
        <LoadingState label="Loading staff directory and permissions..." />
      ) : activeTab === 'staff' ? (
        <DataTable
          data={unifiedStaff}
          columns={staffColumns}
          rowKey="row_id"
          loading={loading}
          searchPlaceholder="Search staff name, email, role, designation..."
          searchKeys={['full_name', 'email', 'role_name', 'designation', 'employee_code']}
        />
      ) : (
        /* CATEGORY 2: PERMISSION */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Panel: Clean Staff List -> Name (Role) */}
          <div className="lg:col-span-3 bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200/80 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Staff Access List ({users.length})
            </div>

            <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {users.length === 0 ? (
                <div className="p-5 text-center text-sm text-slate-500">
                  No staff login accounts yet. Add one under Staff.
                </div>
              ) : (
                users.map((u) => {
                  const isSelected = u.user_id === selectedUserId;
                  const uRoleName = u.role_id?.role_name || '-';
                  return (
                    <button
                      key={u.user_id}
                      type="button"
                      onClick={() => handleSelectStaffForPermissions(u)}
                      className={`w-full px-3.5 py-3 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-teal-50/80 border-l-4 border-l-teal-600'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-[13.5px] font-semibold text-slate-900 leading-snug">
                        {u.full_name}{' '}
                        <span className="font-medium text-teal-700">({uRoleName})</span>
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">{u.email}</div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Panel: Compact Module & Sub-Module Read Only / Write Matrix */}
          <div className="lg:col-span-9 bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {selectedUser
                    ? `${selectedUser.full_name} (${selectedRole?.role_name || '-'})`
                    : 'Select a staff member'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  <span className="tabular-nums">{rolePerms.length} permissions enabled</span>
                  {staffSharingSelectedRole.length > 1 && (
                    <span className="ml-1.5 text-amber-700 font-medium">
                      · Shared role ({staffSharingSelectedRole.length} staff)
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canManageRoles && selectedRole && !isSystemTenantAdmin && (
                  <button
                    type="button"
                    disabled={savingPerms}
                    onClick={handleSavePermissions}
                    className="px-4 py-1.5 text-[13px] font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 disabled:opacity-60 shadow-xs cursor-pointer"
                  >
                    {savingPerms ? 'Saving...' : 'Save Permissions'}
                  </button>
                )}
              </div>
            </div>

            {isSystemTenantAdmin && (
              <div className="px-5 py-2 bg-teal-50/70 border-b border-teal-100 text-xs font-medium text-teal-800">
                Tenant Admin retains full Read &amp; Write access across all modules.
              </div>
            )}

            {/* Properly Aligned Single-Line Column Headers (Desktop) */}
            <div className="hidden md:grid px-5 py-2.5 bg-slate-50/95 border-b border-slate-200/80 grid-cols-[minmax(0,1fr)_96px_104px_112px] items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <div>Module &amp; Sub-Module</div>
              <div className="text-center">Read Only</div>
              <div className="text-center">Write / Edit</div>
              <div className="text-right">Access</div>
            </div>

            <div className="divide-y divide-slate-200/80">
              {modulesCatalog.map((mod) => {
                const modKey = mod.module;
                const { perms, writeKeys, submodules } = getModuleKeys(mod);
                const subStates = submodules.map((s) => getSubmoduleState(mod, s, rolePerms));
                const anyRead = subStates.some((st) => st.subRead);
                const anyWrite = subStates.some((st) => st.subWrite);
                const allRead = subStates.length > 0 && subStates.every((st) => st.subRead);
                const allWrite = subStates.length > 0 && subStates.every((st) => st.subWrite);
                const isExpanded = Boolean(expandedModules[modKey]);

                const accessBadge = allWrite
                  ? { label: 'All Read & Write', cls: 'bg-teal-50 text-teal-800 border-teal-200' }
                  : anyWrite
                  ? { label: 'Custom / Write', cls: 'bg-teal-50 text-teal-800 border-teal-200' }
                  : allRead
                  ? { label: 'All Read Only', cls: 'bg-sky-50 text-sky-800 border-sky-200' }
                  : anyRead
                  ? { label: 'Partial Read', cls: 'bg-sky-50 text-sky-800 border-sky-200' }
                  : { label: 'Off', cls: 'bg-slate-100 text-slate-500 border-slate-200' };

                return (
                  <div key={modKey} className="bg-white">
                    {/* Compact Parent Module Row (Responsive Mobile Stack -> Desktop Grid) */}
                    <div className="px-4 sm:px-5 py-3 md:py-2.5 flex flex-col gap-2.5 md:grid md:grid-cols-[minmax(0,1fr)_96px_104px_112px] md:items-center md:gap-2 bg-slate-50/50">
                      <div className="min-w-0 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="text-[13.5px] font-bold text-slate-900 truncate">
                            {mod.label || modKey}
                          </span>
                          {perms.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedModules((p) => ({ ...p, [modKey]: !p[modKey] }))
                              }
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded cursor-pointer shrink-0"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                              Actions
                            </button>
                          )}
                        </div>
                        <span
                          className={`md:hidden px-2 py-0.5 text-[10.5px] font-semibold rounded-full border whitespace-nowrap ${accessBadge.cls}`}
                        >
                          {accessBadge.label}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-4 md:contents">
                        <div className="flex items-center gap-2 md:justify-center">
                          <span className="md:hidden text-[11px] font-medium text-slate-500">Read:</span>
                          <ToggleSwitch
                            checked={anyRead}
                            disabled={permEditDisabled}
                            onChange={() => toggleReadOnly(mod)}
                            label={`${mod.label} Read Only All`}
                            activeColor="bg-sky-600"
                          />
                        </div>

                        <div className="flex items-center gap-2 md:justify-center">
                          <span className="md:hidden text-[11px] font-medium text-slate-500">Write:</span>
                          <ToggleSwitch
                            checked={allWrite}
                            disabled={permEditDisabled || writeKeys.length === 0}
                            onChange={() => toggleWrite(mod)}
                            label={`${mod.label} Write All`}
                            activeColor="bg-teal-600"
                          />
                        </div>

                        <div className="hidden md:flex justify-end">
                          <span
                            className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border whitespace-nowrap ${accessBadge.cls}`}
                          >
                            {accessBadge.label}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Independent Sub-Module Rows */}
                    {submodules.length > 0 && (
                      <div className="divide-y divide-slate-100 border-t border-slate-100">
                        {submodules.map((sub, idx) => {
                          const { subRead, subWrite } = subStates[idx];
                          const subBadge = subWrite
                            ? { label: 'Read & Write', cls: 'bg-teal-50 text-teal-800 border-teal-200' }
                            : subRead
                            ? { label: 'Read Only', cls: 'bg-sky-50 text-sky-800 border-sky-200' }
                            : { label: 'Off', cls: 'bg-slate-100 text-slate-400 border-slate-200' };

                          return (
                            <div
                              key={sub.submodule}
                              className="px-4 sm:px-5 py-2 md:py-1.5 pl-6 sm:pl-8 flex flex-col gap-2 md:grid md:grid-cols-[minmax(0,1fr)_96px_104px_112px] md:items-center md:gap-2 hover:bg-slate-50/70 transition-colors"
                            >
                              <div className="flex items-center justify-between gap-2 min-w-0">
                                <div className="text-[13px] text-slate-700 flex items-center gap-2 min-w-0">
                                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                                  <span className="truncate">{sub.label}</span>
                                </div>
                                <span
                                  className={`md:hidden px-2 py-0.5 text-[10px] font-semibold rounded-full border whitespace-nowrap ${subBadge.cls}`}
                                >
                                  {subBadge.label}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-4 pl-3.5 md:pl-0 md:contents">
                                <div className="flex items-center gap-2 md:justify-center">
                                  <span className="md:hidden text-[11px] font-medium text-slate-500">Read:</span>
                                  <ToggleSwitch
                                    checked={subRead}
                                    disabled={permEditDisabled}
                                    onChange={() => toggleSubmoduleReadOnly(mod, sub)}
                                    label={`${sub.label} Read Only`}
                                    activeColor="bg-sky-600"
                                  />
                                </div>

                                <div className="flex items-center gap-2 md:justify-center">
                                  <span className="md:hidden text-[11px] font-medium text-slate-500">Write:</span>
                                  <ToggleSwitch
                                    checked={subWrite}
                                    disabled={permEditDisabled || writeKeys.length === 0}
                                    onChange={() => toggleSubmoduleWrite(mod, sub)}
                                    label={`${sub.label} Write`}
                                    activeColor="bg-teal-600"
                                  />
                                </div>

                                <div className="hidden md:flex justify-end">
                                  <span
                                    className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-full border whitespace-nowrap ${subBadge.cls}`}
                                  >
                                    {subBadge.label}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Optional Granular Action Pills */}
                    {isExpanded && perms.length > 0 && (
                      <div className="px-5 py-2.5 pl-8 bg-slate-50/70 border-t border-slate-100 flex flex-wrap gap-1.5">
                        {perms.map((act) => {
                          const checked = rolePerms.includes(act.permission_key);
                          return (
                            <button
                              key={act.permission_key}
                              type="button"
                              disabled={permEditDisabled}
                              onClick={() => toggleSinglePerm(act.permission_key, mod)}
                              title={act.description}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-medium rounded-full border transition-colors ${
                                checked
                                  ? 'bg-teal-50 border-teal-300 text-teal-800'
                                  : 'bg-white border-slate-200 text-slate-500'
                              } ${permEditDisabled ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer hover:border-teal-400'}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  checked ? 'bg-teal-600' : 'bg-slate-300'
                                }`}
                              />
                              <span className="capitalize">{String(act.action).replace(/_/g, ' ')}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Staff Member Modal */}
      <Modal
        open={staffModalOpen}
        onClose={() => {
          setShowPassword(false);
          setShowCurrentPassword(false);
          setCurrentPassword('');
          setStaffModalOpen(false);
        }}
        title={staffForm.user_id || staffForm.employee_id ? 'Edit Staff Member' : 'Add Staff Member'}
        size="md"
      >
        <form onSubmit={handleSaveStaff} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
              <input
                required
                value={staffForm.full_name}
                onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email {staffForm.enable_login ? '*' : ''}
              </label>
              <input
                type="email"
                required={staffForm.enable_login}
                value={staffForm.email}
                onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone (10 digits)</label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="[1-9][0-9]{9}"
                placeholder="10-digit phone number"
                title="Enter a valid 10-digit phone number (no leading 0)"
                value={staffForm.phone}
                onChange={(e) => setStaffForm({ ...staffForm, phone: sanitizePhoneInput(e.target.value) })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Branch Assignment</label>
              <select
                value={staffForm.branch_id}
                onChange={(e) => setStaffForm({ ...staffForm, branch_id: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
              >
                <option value="">All Branches (Unrestricted)</option>
                {branches.map((b) => (
                  <option key={b.branch_id} value={b.branch_id}>
                    {b.branch_name} ({b.branch_code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                disabled={Boolean(staffForm.user_id)}
                checked={staffForm.enable_login}
                onChange={(e) => setStaffForm({ ...staffForm, enable_login: e.target.checked })}
              />
              Workspace Login Account &amp; Role
            </label>

            {staffForm.enable_login && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Role *</label>
                  <select
                    required
                    value={staffForm.role_id}
                    onChange={(e) => setStaffForm({ ...staffForm, role_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl"
                  >
                    {roles.map((r) => (
                      <option key={r.role_id} value={r.role_id}>
                        {r.role_name}
                      </option>
                    ))}
                  </select>
                </div>
                {staffForm.user_id && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Current Password
                    </label>
                    <div className="relative">
                      <input
                        type={showCurrentPassword ? 'text' : 'password'}
                        readOnly
                        value={showCurrentPassword ? currentPassword : '••••••••••'}
                        className="w-full px-3 py-2 pr-10 text-sm bg-slate-100 border border-slate-200 rounded-xl text-slate-700 font-mono-num"
                      />
                      <button
                        type="button"
                        disabled={loadingCurrentPassword}
                        onClick={handleToggleCurrentPassword}
                        aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                        title={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                        className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800 cursor-pointer disabled:opacity-50"
                      >
                        {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}
                <div className={staffForm.user_id ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {staffForm.user_id ? 'New Password (Optional)' : 'Initial Password *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required={!staffForm.user_id}
                      minLength={6}
                      autoComplete="new-password"
                      placeholder={
                        staffForm.user_id ? 'Leave blank to keep current password' : 'Minimum 6 characters'
                      }
                      value={staffForm.password}
                      onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                      className="w-full px-3 py-2 pr-10 text-sm bg-white border border-slate-300 rounded-xl"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                disabled={Boolean(staffForm.employee_id)}
                checked={staffForm.enable_employee}
                onChange={(e) => setStaffForm({ ...staffForm, enable_employee: e.target.checked })}
              />
              Travel Consultant / HR Employee Profile
            </label>

            {staffForm.enable_employee && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Designation</label>
                  <input
                    value={staffForm.designation}
                    onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <input
                    value={staffForm.department}
                    onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={staffForm.employment_status}
                    onChange={(e) =>
                      setStaffForm({ ...staffForm, employment_status: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl"
                  >
                    <option value="active">Active</option>
                    <option value="on_leave">On Leave</option>
                    <option value="resigned">Resigned</option>
                    <option value="terminated">Terminated</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
            <div>
              {(staffForm.user_id || staffForm.employee_id) && staffForm.user_id !== user?.user_id && (
                <button
                  type="button"
                  onClick={() =>
                    setDeleteStaffTarget({
                      user_id: staffForm.user_id,
                      employee_id: staffForm.employee_id,
                      full_name: staffForm.full_name,
                      has_login: Boolean(staffForm.user_id),
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" /> Delete Staff
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStaffModalOpen(false)}
                className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingStaff || (!staffForm.enable_login && !staffForm.enable_employee)}
                className="px-4 py-2 text-sm font-semibold bg-teal-600 text-white rounded-xl hover:bg-teal-700 disabled:opacity-60 cursor-pointer"
              >
                {savingStaff ? 'Saving...' : 'Save Staff Member'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteStaffTarget)}
        onClose={() => setDeleteStaffTarget(null)}
        onConfirm={handleDeleteStaff}
        title="Delete Staff Member"
        message={
          deleteStaffTarget
            ? `Permanently delete "${deleteStaffTarget.full_name}"? Staff linked to existing bookings, enquiries, or commissions cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Staff"
      />
    </div>
  );
}
