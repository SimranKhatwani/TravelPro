/**
 * @fileoverview Central Tenant ERP React context managing authentication, RBAC permissions,
 * branch/financial-year scoping, Socket.IO real-time notifications, and toast alerts.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  api,
  getStoredToken,
  resolveSocketBaseUrl,
  setStoredToken,
  setTenantMutationListener,
  setTenantUnauthorizedHandler,
} from '../services/apiClient.js';
import { generateId, getCurrentFinancialYear, isPastFinancialYear } from '../utils/formatters.js';

const ERPContext = createContext(null);

/**
 * Provides tenant workspace state and actions to all authenticated and public tenant routes.
 * @param {object} props
 * @param {React.ReactNode} props.children
 * @returns {JSX.Element}
 */
export function ERPProvider({ children }) {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [tenant, setTenant] = useState(null);
  const [role, setRole] = useState(null);
  const [userBranch, setUserBranch] = useState(null);
  const [permissions, setPermissions] = useState([]);

  const [branches, setBranches] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [settings, setSettings] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [activeBranchId, setActiveBranchId] = useState('ALL');
  const [activeFinancialYear, setActiveFinancialYear] = useState(() => getCurrentFinancialYear());
  const [availableFinancialYears, setAvailableFinancialYears] = useState(() => [getCurrentFinancialYear()]);
  const [toasts, setToasts] = useState([]);
  const socketRef = useRef(null);

  const showToast = useCallback((message, type = 'success') => {
    const id = generateId('TST');
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Clears tenant session state and disconnects Socket.IO; leaves Platform Super Admin token untouched.
  const clearSessionState = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setStoredToken('', false);
    setUser(null);
    setTenant(null);
    setRole(null);
    setUserBranch(null);
    setPermissions([]);
    setBranches([]);
    setSubscription(null);
    setSettings(null);
    setNotifications([]);
    setActiveBranchId('ALL');
    const curFy = getCurrentFinancialYear();
    setActiveFinancialYear(curFy);
    setAvailableFinancialYears([curFy]);
  }, []);

  // Fetches active financial years from tenant settings and keeps the current FY available.
  const refreshFinancialYears = useCallback(async () => {
    const currentFy = getCurrentFinancialYear();
    try {
      const res = await api.get('/settings/financial-years');
      const rawYears = Array.isArray(res?.data) ? res.data : [];
      const merged = Array.from(new Set([currentFy, ...rawYears])).sort(
        (a, b) => Number(a.split('-')[0]) - Number(b.split('-')[0])
      );
      setAvailableFinancialYears(merged);
      setActiveFinancialYear((prev) => (merged.includes(prev) ? prev : currentFy));
      return merged;
    } catch {
      setAvailableFinancialYears((prev) => (prev.length ? prev : [currentFy]));
      return [currentFy];
    }
  }, []);

  // Register global 401 session-expiry handler and post-mutation FY refresh listener on the API client.
  useEffect(() => {
    setTenantUnauthorizedHandler((msg) => {
      clearSessionState();
      if (msg) showToast(msg, 'error');
    });

    setTenantMutationListener(() => {
      if (getStoredToken(false)) {
        refreshFinancialYears();
      }
    });

    return () => {
      setTenantMutationListener(null);
    };
  }, [clearSessionState, refreshFinancialYears, showToast]);

  const permissionSet = useMemo(() => new Set(permissions || []), [permissions]);

  // Checks whether any granular 3-part submodule permissions (`module.submodule.action`) exist for `mod`.
  const hasSubmoduleConfig = useCallback(
    (mod) => {
      const prefix = `${mod}.`;
      for (const k of permissionSet) {
        if (k.startsWith(prefix) && k.split('.').length === 3) return true;
      }
      return false;
    },
    [permissionSet]
  );

  // Infers the active submodule key from the current URL path/tab to bridge legacy 2-part permission checks.
  const resolveCurrentSubmodule = useCallback((mod) => {
    const path = typeof window !== 'undefined' ? window.location.pathname : '';
    const search = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    if (mod === 'dashboard' && path === '/') return 'executive_dashboard';
    if (mod === 'travel_operations') {
      if (path.startsWith('/enquiries')) return 'enquiries';
      if (path.startsWith('/quotations')) return 'quotations';
      if (path.startsWith('/bookings')) return 'bookings';
      if (path.startsWith('/documents')) return 'travel_documents';
    }
    if (mod === 'sales_purchases') {
      if (path.startsWith('/invoices')) return 'sales_invoices';
      if (path.startsWith('/bills')) return 'purchase_bills';
      if (path.startsWith('/adjustment-notes')) return 'adjustment_notes';
    }
    if (mod === 'financial_management' && path.startsWith('/financial')) {
      const tab = search?.get('tab') || 'receipts';
      const map = {
        receipts: 'customer_receipts',
        payments: 'vendor_payments',
        expenses: 'expenses',
        refunds: 'refunds',
        commissions: 'commissions',
      };
      return map[tab] || 'customer_receipts';
    }
    if (mod === 'accounting_taxation') {
      if (path.startsWith('/accounting/chart-of-accounts')) return 'chart_of_accounts';
      if (path.startsWith('/accounting/journal-entries')) return 'journal_entries';
      if (path.startsWith('/accounting/books')) return 'ledgers_books';
    }
    if (mod === 'booking_integrations') {
      if (path.startsWith('/integrations')) return 'provider_integrations';
      if (path.startsWith('/providers')) return 'booking_providers';
    }
    if (mod === 'administration') {
      if (path.startsWith('/tenant-profile')) return 'tenant_profile';
      if (path.startsWith('/admin/branches')) return 'branches';
      if (path.startsWith('/admin/staff')) return 'staff_directory';
      if (path.startsWith('/admin/contacts')) return 'contacts';
      if (path.startsWith('/admin/subscriptions')) return 'subscriptions';
      if (path.startsWith('/admin/notifications')) return 'notifications';
      if (path.startsWith('/admin/audit-logs')) return 'audit_logs';
      if (path.startsWith('/settings')) return 'settings';
    }
    return null;
  }, []);

  /**
   * Evaluates RBAC permissions supporting both granular 3-part keys (`module.submodule.action`)
   * and legacy 2-part keys (`module.view` / `module.create`).
   */
  const hasPermission = useCallback(
    (perm) => {
      if (!perm || perm === 'authenticated') return Boolean(user);
      const checkOne = (key) => {
        const parts = String(key || '').split('.');
        if (parts.length === 3) {
          const [mod, , act] = parts;
          if (hasSubmoduleConfig(mod)) return permissionSet.has(key);
          return permissionSet.has(`${mod}.${act === 'write' ? 'create' : act}`);
        }
        if (!permissionSet.has(key)) return false;
        if (parts.length === 2) {
          const [mod, act] = parts;
          if (hasSubmoduleConfig(mod)) {
            const curSub = resolveCurrentSubmodule(mod);
            if (curSub) {
              const subAction = act === 'view' ? 'view' : 'write';
              return permissionSet.has(`${mod}.${curSub}.${subAction}`);
            }
          }
        }
        return true;
      };
      if (Array.isArray(perm)) {
        return perm.some(checkOne);
      }
      return checkOne(perm);
    },
    [hasSubmoduleConfig, permissionSet, resolveCurrentSubmodule, user]
  );

  // Loads branches, recent notifications, FY options, and admin subscription/settings upon login or restore.
  const loadWorkspaceBootstrap = useCallback(async (meData) => {
    const perms = new Set(meData?.permissions || []);
    const [brRes, notifRes, fyRes, subRes, setRes] = await Promise.all([
      api.get('/branches').catch(() => ({ data: [] })),
      api.get('/notifications', { limit: 20 }).catch(() => ({ data: [] })),
      api.get('/settings/financial-years').catch(() => ({ data: [getCurrentFinancialYear()] })),
      perms.has('administration.view') || perms.has('administration.manage')
        ? api.get('/subscriptions/current').catch(() => ({ data: null }))
        : Promise.resolve(undefined),
      perms.has('administration.view') || perms.has('administration.manage')
        ? api.get('/settings').catch(() => ({ data: null }))
        : Promise.resolve(undefined),
    ]);
    setBranches(Array.isArray(brRes?.data) ? brRes.data : []);
    setNotifications(Array.isArray(notifRes?.data) ? notifRes.data : []);
    const currentFy = getCurrentFinancialYear();
    const rawYears = Array.isArray(fyRes?.data) ? fyRes.data : [];
    const mergedYears = Array.from(new Set([currentFy, ...rawYears])).sort(
      (a, b) => Number(a.split('-')[0]) - Number(b.split('-')[0])
    );
    setAvailableFinancialYears(mergedYears);
    if (subRes !== undefined) setSubscription(subRes?.data || null);
    if (setRes !== undefined) {
      setSettings(setRes?.data || null);
      if (setRes?.data?.financial_year && !isPastFinancialYear(setRes.data.financial_year)) {
        setActiveFinancialYear(setRes.data.financial_year);
      }
    }

    if (meData?.branch?.branch_id || meData?.user?.branch_id) {
      setActiveBranchId(String(meData.branch?.branch_id || meData.user.branch_id));
    } else {
      setActiveBranchId('ALL');
    }
  }, []);

  const refreshBootstrap = useCallback(async () => {
    if (!getStoredToken(false)) return;
    const meRes = await api.get('/auth/me');
    const me = meRes?.data;
    if (me) {
      setUser(me.user);
      setTenant(me.tenant);
      setRole(me.role);
      setUserBranch(me.branch || null);
      setPermissions(me.permissions || []);
      await loadWorkspaceBootstrap(me);
    }
  }, [loadWorkspaceBootstrap]);

  // Restores an existing tenant session from sessionStorage on initial mount.
  useEffect(() => {
    let mounted = true;
    async function restoreSession() {
      const tenantToken = getStoredToken(false);

      try {
        if (tenantToken) {
          const meRes = await api.get('/auth/me');
          const me = meRes?.data;
          if (mounted && me) {
            setUser(me.user);
            setTenant(me.tenant);
            setRole(me.role);
            setUserBranch(me.branch || null);
            setPermissions(me.permissions || []);
            await loadWorkspaceBootstrap(me);
          }
        }
      } catch {
        if (mounted) clearSessionState();
      } finally {
        if (mounted) setAuthLoading(false);
      }
    }
    restoreSession();
    return () => {
      mounted = false;
    };
  }, [clearSessionState, loadWorkspaceBootstrap]);

  // Maintains a live Socket.IO connection scoped to the tenant user's JWT for real-time notification updates.
  useEffect(() => {
    const token = getStoredToken(false);
    if (!user?.user_id || !token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return undefined;
    }

    const socket = io(resolveSocketBaseUrl(), {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;

    socket.on('notification:new', (notif) => {
      if (!notif?.notification_id) return;
      setNotifications((prev) => {
        if (prev.some((n) => n.notification_id === notif.notification_id)) return prev;
        return [notif, ...prev].slice(0, 50);
      });
    });

    socket.on('notification:read', (payload) => {
      const targetId = payload?.notification_id;
      if (!targetId) return;
      setNotifications((prev) =>
        prev.map((n) =>
          n.notification_id === targetId ? { ...n, is_read: true, read_at: payload.read_at || n.read_at } : n
        )
      );
    });

    socket.on('notification:read_all', (payload) => {
      const allowedMods = Array.isArray(payload?.modules) ? payload.modules : null;
      setNotifications((prev) =>
        prev.map((n) => {
          if (allowedMods && allowedMods.length > 0 && !allowedMods.includes(n.module)) {
            return n;
          }
          return { ...n, is_read: true };
        })
      );
    });

    return () => {
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [user?.user_id, user?.branch_id, role?.role_id, permissions]);

  // Authenticates a tenant user, stores the tenant-scoped token, and hydrates workspace bootstrap data.
  const loginTenant = useCallback(
    async ({ tenant_code, email, password }) => {
      const res = await api.post('/auth/login', { tenant_code, email, password });
      const data = res?.data;
      setStoredToken(data.token, false);
      setUser(data.user);
      setTenant(data.tenant);
      setRole(data.role);
      setUserBranch(data.branch || null);
      setPermissions(data.permissions || []);
      await loadWorkspaceBootstrap(data);
      showToast(`Signed in to ${data.tenant?.tenant_name || tenant_code}`);
      return data;
    },
    [loadWorkspaceBootstrap, showToast]
  );

  const logout = useCallback(async () => {
    try {
      if (getStoredToken(false)) {
        await api.post('/auth/logout', {});
      }
    } catch {
      // Clear local session regardless
    } finally {
      clearSessionState();
      showToast('Signed out cleanly', 'info');
    }
  }, [clearSessionState, showToast]);

  const changePassword = useCallback(
    async ({ current_password, new_password }) => {
      const res = await api.patch('/auth/change-password', { current_password, new_password });
      if (res?.data?.token) {
        setStoredToken(res.data.token, false);
      }
      showToast('Password updated successfully');
      return res;
    },
    [showToast]
  );

  const refreshNotifications = useCallback(async () => {
    if (!getStoredToken(false)) {
      setNotifications([]);
      return;
    }
    try {
      const res = await api.get('/notifications', { limit: 20 });
      setNotifications(Array.isArray(res?.data) ? res.data : []);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  const markNotificationRead = useCallback(async (id) => {
    try {
      await api.patch(`/notifications/${id}/read`, {});
      setNotifications((prev) => prev.map((n) => (n.notification_id === id ? { ...n, is_read: true } : n)));
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [showToast]);

  const markAllNotificationsRead = useCallback(async () => {
    try {
      await api.patch('/notifications/read-all', {});
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [showToast]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  // Indicates whether the user is locked to a single branch by their user profile.
  const isBranchRestricted = Boolean(user?.branch_id);

  // Builds standard query params (`financial_year` and optional `branch_id`) for tenant API requests.
  const scopeQuery = useCallback(
    (extra = {}) => ({
      financial_year: activeFinancialYear,
      ...(activeBranchId && activeBranchId !== 'ALL' ? { branch_id: activeBranchId } : {}),
      ...extra,
    }),
    [activeFinancialYear, activeBranchId]
  );

  const value = {
    authLoading,
    isAuthenticated: Boolean(user),
    user,
    tenant,
    role,
    userBranch,
    permissions,
    hasPermission,
    branches,
    subscription,
    settings,
    notifications,
    unreadCount,
    activeBranchId,
    setActiveBranchId: (val) => {
      if (!isBranchRestricted) setActiveBranchId(val);
    },
    isBranchRestricted,
    activeFinancialYear,
    setActiveFinancialYear,
    availableFinancialYears,
    refreshFinancialYears,
    scopeQuery,
    toasts,
    showToast,
    dismissToast,
    loginTenant,
    logout,
    changePassword,
    refreshBootstrap,
    refreshNotifications,
    markNotificationRead,
    markAllNotificationsRead,
  };

  return <ERPContext.Provider value={value}>{children}</ERPContext.Provider>;
}

/**
 * Hook to consume `ERPContext` within `ERPProvider`.
 * @returns {object} Tenant ERP context value.
 */
export function useERP() {
  const ctx = useContext(ERPContext);
  if (!ctx) throw new Error('useERP must be used within ERPProvider');
  return ctx;
}
