import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  Users as UsersIcon,
} from 'lucide-react';
import { platformApi } from '../../services/apiClient.js';
import { useSuperAdmin } from '../../context/SuperAdminContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate } from '../../utils/formatters.js';

/**
 * Platform Super Admin (`/sd`) cross-tenant user directory.
 * Provides paginated search, tenant/status filters, summary KPIs,
 * and user account activation/deactivation controls via `platformApi`.
 */
export default function PlatformUsers() {
  const { showToast } = useSuperAdmin();
  const [users, setUsers] = useState([]);
  const [tenants, setTenants] = useState([]);
  // Aggregate user counts and server pagination metadata returned by `/users`
  const [summary, setSummary] = useState({ total: 0, active: 0, inactive: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [tenantFilter, setTenantFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [updatingId, setUpdatingId] = useState('');
  // Password view/reset modal state
  const [passwordTarget, setPasswordTarget] = useState(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [currentPasswordAvailable, setCurrentPasswordAvailable] = useState(true);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [loadingCurrentPassword, setLoadingCurrentPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  // Fetch tenant list for the filter dropdown via `platformApi`
  const loadTenants = async () => {
    try {
      const res = await platformApi.get('/tenants', { limit: 200 });
      setTenants(Array.isArray(res?.data) ? res.data : []);
    } catch {
      // Non-fatal: tenant filter dropdown stays empty if tenants fail
    }
  };

  // Load paginated cross-tenant user records and summary counts via `platformApi`
  const loadUsers = async (targetPage = 1) => {
    setLoading(true);
    setError('');
    try {
      const res = await platformApi.get('/users', {
        page: targetPage,
        limit: 25,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(tenantFilter !== 'ALL' ? { tenant_id: tenantFilter } : {}),
        ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
      });
      setUsers(Array.isArray(res?.data) ? res.data : []);
      if (res?.pagination) setPagination(res.pagination);
      if (res?.summary) setSummary(res.summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTenants();
  }, []);

  useEffect(() => {
    loadUsers(1);
  }, [tenantFilter, statusFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadUsers(1);
  };

  // Open the password modal for a selected user and reset transient reveal/form state
  const openPasswordModal = (user) => {
    setPasswordTarget(user);
    setCurrentPassword('');
    setCurrentPasswordAvailable(true);
    setShowCurrentPassword(false);
    setLoadingCurrentPassword(false);
    setNewPassword('');
    setShowNewPassword(false);
  };

  // Reveal or hide the user's current password via `GET /platform/users/:id/password`
  const handleToggleCurrentPassword = async () => {
    if (!passwordTarget) return;
    if (showCurrentPassword) {
      setShowCurrentPassword(false);
      return;
    }
    if (currentPassword) {
      setShowCurrentPassword(true);
      return;
    }
    setLoadingCurrentPassword(true);
    try {
      const res = await platformApi.get(`/users/${passwordTarget.user_id}/password`);
      const data = res?.data;
      if (data?.available && data?.password) {
        setCurrentPassword(data.password);
        setCurrentPasswordAvailable(true);
        setShowCurrentPassword(true);
      } else {
        setCurrentPassword('');
        setCurrentPasswordAvailable(false);
        setShowCurrentPassword(true);
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingCurrentPassword(false);
    }
  };

  // Save a new password for the selected user via `PATCH /platform/users/:id/password`
  const handleSavePassword = async (e) => {
    e.preventDefault();
    if (!passwordTarget) return;
    if (String(newPassword).length < 6) {
      showToast('Password must be at least 6 characters long', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await platformApi.patch(`/users/${passwordTarget.user_id}/password`, {
        password: newPassword,
      });
      showToast(`Password updated for ${passwordTarget.full_name}`);
      setPasswordTarget(null);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  // Activate or deactivate a tenant user account and sync summary counters locally
  const handleToggleStatus = async (user, nextStatus) => {
    setUpdatingId(user.user_id);
    try {
      const res = await platformApi.patch(`/users/${user.user_id}/status`, { status: nextStatus });
      const updated = res?.data;
      if (updated) {
        setUsers((prev) =>
          prev.map((u) => (u.user_id === user.user_id ? updated : u))
        );
      } else {
        await loadUsers(pagination.page);
      }
      setSummary((prev) => ({
        ...prev,
        active: nextStatus === 'active' ? prev.active + 1 : Math.max(0, prev.active - 1),
        inactive: nextStatus === 'inactive' ? prev.inactive + 1 : Math.max(0, prev.inactive - 1),
      }));
      showToast(
        `${user.full_name} (${user.email}) is now ${nextStatus === 'active' ? 'Active' : 'Inactive'}`
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUpdatingId('');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Platform Users"
        subtitle="Directory of all travel agency user accounts across tenants, associated workspaces, and account activation controls"
        actions={
          <button
            type="button"
            onClick={() => loadUsers(pagination.page)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 shadow-xs cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-slate-500" /> Refresh
          </button>
        }
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 flex items-center justify-between shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div>
            <div className="text-xs font-medium text-slate-500">Total Users</div>
            <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">{summary.total}</div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-600">
            <UsersIcon className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 flex items-center justify-between shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div>
            <div className="text-xs font-medium text-slate-500">Active Users</div>
            <div className="text-2xl font-bold font-mono-num text-emerald-700 mt-1">{summary.active}</div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
            <UserCheck className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 flex items-center justify-between shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div>
            <div className="text-xs font-medium text-slate-500">Inactive Users</div>
            <div className="text-2xl font-bold font-mono-num text-amber-700 mt-1">{summary.inactive}</div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600">
            <UserX className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Filters */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-wrap items-center gap-2 bg-white p-3 border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
      >
        <div className="relative flex-1 min-w-0 w-full sm:min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by user name, email, phone, or tenant..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <select
          value={tenantFilter}
          onChange={(e) => setTenantFilter(e.target.value)}
          className="w-full sm:w-auto px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
        >
          <option value="ALL">All Tenants</option>
          {tenants.map((t) => (
            <option key={t.tenant_id} value={t.tenant_id}>
              {t.tenant_name} ({t.tenant_code})
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full sm:w-auto px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <button
          type="submit"
          className="w-full sm:w-auto px-4 py-2 text-sm font-semibold bg-slate-900 text-white rounded-xl hover:bg-slate-800 cursor-pointer"
        >
          Search
        </button>
      </form>

      <ErrorState message={error} onRetry={() => loadUsers(pagination.page)} />

      {loading ? (
        <LoadingState label="Loading platform users..." />
      ) : (
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-slate-100">
            {users.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-slate-500">
                No matching user accounts found.
              </div>
            ) : (
              users.map((u) => {
                const isBusy = updatingId === u.user_id;
                return (
                  <div key={u.user_id} className="p-4 space-y-2.5 text-[13px]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 break-words">{u.full_name}</div>
                        <div className="text-xs text-slate-600 break-all mt-0.5">{u.email}</div>
                      </div>
                      <div className="shrink-0">
                        <StatusLabel status={u.status} />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 pt-2 border-t border-slate-100 text-xs">
                      <div className="grid grid-cols-[95px_minmax(0,1fr)] gap-2 items-start">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                          Tenant
                        </span>
                        <div className="min-w-0 break-words">
                          {u.tenant_id ? (
                            <Link
                              to={`/sd/tenants/${u.tenant_id.tenant_id || u.tenant_id._id || ''}`}
                              className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                            >
                              <Building2 className="w-3.5 h-3.5 shrink-0" />
                              <span>{u.tenant_id.tenant_name}</span>
                              <span className="font-mono-num text-slate-500">({u.tenant_id.tenant_code})</span>
                            </Link>
                          ) : (
                            '-'
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-[95px_minmax(0,1fr)] gap-2 items-start">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                          Role / Branch
                        </span>
                        <div className="text-slate-700 break-words">
                          <span className="font-medium">{u.role_id?.role_name || '-'}</span>
                          <span className="text-slate-400"> · </span>
                          <span>{u.branch_id ? `${u.branch_id.branch_name} (${u.branch_id.branch_code})` : 'All / Tenant HQ'}</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-[95px_minmax(0,1fr)] gap-2 items-start">
                        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                          Last Login
                        </span>
                        <span className="font-mono-num text-slate-600">
                          {u.last_login ? formatDate(u.last_login) : 'Never'}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono-num text-slate-400">
                        Joined {formatDate(u.createdAt)}
                      </span>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openPasswordModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 text-slate-700 bg-white rounded-lg hover:bg-slate-50 cursor-pointer"
                          title="View or Edit Password"
                        >
                          <KeyRound className="w-3.5 h-3.5" /> Password
                        </button>
                        {u.status === 'active' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleStatus(u, 'inactive')}
                            className="px-3 py-1.5 text-xs font-semibold border border-amber-200 text-amber-800 bg-amber-50 rounded-lg hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                          >
                            {isBusy ? 'Updating...' : 'Deactivate'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleStatus(u, 'active')}
                            className="px-3 py-1.5 text-xs font-semibold border border-emerald-200 text-emerald-800 bg-emerald-50 rounded-lg hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                          >
                            {isBusy ? 'Updating...' : 'Activate'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/90 text-slate-600 uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Associated Tenant</th>
                  <th className="px-4 py-3">Role / Branch</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No matching user accounts found.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isBusy = updatingId === u.user_id;
                    return (
                      <tr key={u.user_id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{u.full_name}</div>
                          {u.phone && (
                            <div className="text-[11px] font-mono-num text-slate-500">{u.phone}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{u.email}</td>
                        <td className="px-4 py-3">
                          {u.tenant_id ? (
                            <Link
                              to={`/sd/tenants/${u.tenant_id.tenant_id || u.tenant_id._id || ''}`}
                              className="inline-flex items-center gap-1.5 text-slate-900 hover:text-teal-700"
                            >
                              <Building2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                              <div>
                                <div className="font-medium leading-tight">{u.tenant_id.tenant_name}</div>
                                <div className="text-[11px] font-mono-num text-slate-500">
                                  {u.tenant_id.tenant_code}
                                </div>
                              </div>
                            </Link>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="inline-flex items-center gap-1 font-medium text-slate-800">
                            <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                            <span>{u.role_id?.role_name || '-'}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {u.branch_id
                              ? `${u.branch_id.branch_name} (${u.branch_id.branch_code})`
                              : 'All / Tenant HQ'}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono-num text-xs text-slate-600">
                          {u.last_login ? formatDate(u.last_login) : 'Never'}
                        </td>
                        <td className="px-4 py-3">
                          <StatusLabel status={u.status} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openPasswordModal(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 text-slate-700 bg-white rounded-lg hover:bg-slate-50 cursor-pointer"
                              title="View or Edit Password"
                            >
                              <KeyRound className="w-3.5 h-3.5" /> Password
                            </button>
                            {u.status === 'active' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleStatus(u, 'inactive')}
                                className="px-3 py-1.5 text-xs font-semibold border border-amber-200 text-amber-800 bg-amber-50 rounded-lg hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                              >
                                {isBusy ? 'Updating...' : 'Deactivate'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleStatus(u, 'active')}
                                className="px-3 py-1.5 text-xs font-semibold border border-emerald-200 text-emerald-800 bg-emerald-50 rounded-lg hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                              >
                                {isBusy ? 'Updating...' : 'Activate'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {pagination.total_pages > 1 && (
            <div className="px-4 py-3 border-t border-slate-200/80 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="tabular-nums">
                Showing {users.length} of {pagination.total} users
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => loadUsers(pagination.page - 1)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                >
                  Previous
                </button>
                <span className="font-medium tabular-nums">
                  Page {pagination.page} of {pagination.total_pages}
                </span>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.total_pages}
                  onClick={() => loadUsers(pagination.page + 1)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* View & Reset User Password Modal */}
      <Modal
        open={Boolean(passwordTarget)}
        onClose={() => setPasswordTarget(null)}
        title={passwordTarget ? `Manage Password — ${passwordTarget.full_name}` : 'Manage Password'}
        size="sm"
      >
        <form onSubmit={handleSavePassword} className="space-y-4">
          {passwordTarget && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-600 space-y-0.5">
              <div className="font-semibold text-slate-800">{passwordTarget.email}</div>
              {passwordTarget.tenant_id?.tenant_name && (
                <div>
                  Tenant: <span className="font-medium text-slate-700">{passwordTarget.tenant_id.tenant_name}</span>
                  {passwordTarget.tenant_id.tenant_code ? ` (${passwordTarget.tenant_id.tenant_code})` : ''}
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Current Password</label>
            <div className="relative">
              <input
                type="text"
                readOnly
                value={
                  loadingCurrentPassword
                    ? 'Loading...'
                    : showCurrentPassword
                      ? currentPasswordAvailable && currentPassword
                        ? currentPassword
                        : 'Not stored (set a new password below)'
                      : '••••••••••••'
                }
                className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-md bg-slate-50 text-slate-800"
              />
              <button
                type="button"
                disabled={loadingCurrentPassword}
                onClick={handleToggleCurrentPassword}
                aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                title={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 disabled:opacity-50 cursor-pointer"
              >
                {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">New Password *</label>
            <div className="relative">
              <input
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={6}
                placeholder="Enter new password (min 6 characters)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-md"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                title={showNewPassword ? 'Hide new password' : 'Show new password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setPasswordTarget(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPassword}
              className="px-4 py-2 text-xs font-semibold bg-teal-600 text-white rounded-md hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
            >
              {savingPassword ? 'Updating...' : 'Save New Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
