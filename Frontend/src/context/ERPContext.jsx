import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  api,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from '../services/apiClient.js';
import { generateId } from '../utils/formatters.js';

const ERPContext = createContext(null);

const LEGACY_LOCALSTORAGE_KEYS = ['travelpro_erp_state_v1'];

export function ERPProvider({ children }) {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [tenant, setTenant] = useState(null);
  const [role, setRole] = useState(null);
  const [userBranch, setUserBranch] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);

  const [branches, setBranches] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [settings, setSettings] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [activeBranchId, setActiveBranchId] = useState('ALL');
  const [activeFinancialYear, setActiveFinancialYear] = useState('2026-27');
  const [toasts, setToasts] = useState([]);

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

  const clearSessionState = useCallback(() => {
    setStoredToken('', false);
    setStoredToken('', true);
    setUser(null);
    setTenant(null);
    setRole(null);
    setUserBranch(null);
    setPermissions([]);
    setIsPlatformAdmin(false);
    setBranches([]);
    setSubscription(null);
    setSettings(null);
    setNotifications([]);
    setActiveBranchId('ALL');
  }, []);

  useEffect(() => {
    // Purge legacy prototype localStorage business state if present
    LEGACY_LOCALSTORAGE_KEYS.forEach((k) => {
      try {
        window.localStorage.removeItem(k);
      } catch {
        // Ignore
      }
    });

    setUnauthorizedHandler((msg) => {
      clearSessionState();
      if (msg) showToast(msg, 'error');
    });
  }, [clearSessionState, showToast]);

  const permissionSet = useMemo(() => new Set(permissions || []), [permissions]);

  const hasPermission = useCallback(
    (perm) => {
      if (!perm || perm === 'authenticated') return Boolean(user || isPlatformAdmin);
      if (isPlatformAdmin) return perm.startsWith('platform:') || perm === 'administration.manage';
      if (Array.isArray(perm)) {
        return perm.some((p) => permissionSet.has(p));
      }
      return permissionSet.has(perm);
    },
    [permissionSet, user, isPlatformAdmin]
  );

  const loadWorkspaceBootstrap = useCallback(async (meData) => {
    const perms = new Set(meData?.permissions || []);
    const calls = [
      api.get('/branches').catch(() => ({ data: [] })),
      api.get('/notifications', { limit: 20 }).catch(() => ({ data: [] })),
    ];

    if (perms.has('administration.view') || perms.has('administration.manage')) {
      calls.push(api.get('/subscriptions/current').catch(() => ({ data: null })));
      calls.push(api.get('/settings').catch(() => ({ data: null })));
    }

    const [brRes, notifRes, subRes, setRes] = await Promise.all(calls);
    setBranches(Array.isArray(brRes?.data) ? brRes.data : []);
    setNotifications(Array.isArray(notifRes?.data) ? notifRes.data : []);
    if (subRes !== undefined) setSubscription(subRes?.data || null);
    if (setRes !== undefined) {
      setSettings(setRes?.data || null);
      if (setRes?.data?.financial_year) {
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
    if (isPlatformAdmin) return;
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
  }, [isPlatformAdmin, loadWorkspaceBootstrap]);

  useEffect(() => {
    let mounted = true;
    async function restoreSession() {
      const tenantToken = getStoredToken(false);
      const platformToken = getStoredToken(true);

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
            setIsPlatformAdmin(false);
            await loadWorkspaceBootstrap(me);
          }
        } else if (platformToken) {
          if (mounted) {
            setIsPlatformAdmin(true);
            setUser({ full_name: 'Platform Super Admin', email: 'superadmin@travelpro.platform' });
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

  const loginTenant = useCallback(
    async ({ tenant_code, email, password }) => {
      const res = await api.post('/auth/login', { tenant_code, email, password });
      const data = res?.data;
      setStoredToken('', true);
      setStoredToken(data.token, false);
      setIsPlatformAdmin(false);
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

  const loginPlatformAdmin = useCallback(
    async ({ email, password }) => {
      const res = await api.post('/platform/auth/login', { email, password });
      const data = res?.data;
      setStoredToken('', false);
      setStoredToken(data.token, true);
      setIsPlatformAdmin(true);
      setUser({
        full_name: 'Platform Super Admin',
        email: data.platform_admin?.email || email,
      });
      setRole({ role_name: 'PLATFORM_SUPER_ADMIN' });
      setTenant(null);
      setPermissions(['platform:manage']);
      showToast('Signed in as Platform Super Admin');
      return data;
    },
    [showToast]
  );

  const logout = useCallback(async () => {
    try {
      if (!isPlatformAdmin && getStoredToken(false)) {
        await api.post('/auth/logout', {});
      }
    } catch {
      // Clear local session regardless
    } finally {
      clearSessionState();
      showToast('Signed out cleanly', 'info');
    }
  }, [isPlatformAdmin, clearSessionState, showToast]);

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
    if (isPlatformAdmin || !getStoredToken(false)) return;
    try {
      const res = await api.get('/notifications', { limit: 20 });
      setNotifications(Array.isArray(res?.data) ? res.data : []);
    } catch {
      // Ignore transient poll errors
    }
  }, [isPlatformAdmin]);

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

  const isBranchRestricted = Boolean(user?.branch_id);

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
    isAuthenticated: Boolean(user || isPlatformAdmin),
    isPlatformAdmin,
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
    scopeQuery,
    toasts,
    showToast,
    dismissToast,
    loginTenant,
    loginPlatformAdmin,
    logout,
    changePassword,
    refreshBootstrap,
    refreshNotifications,
    markNotificationRead,
    markAllNotificationsRead,
  };

  return <ERPContext.Provider value={value}>{children}</ERPContext.Provider>;
}

export function useERP() {
  const ctx = useContext(ERPContext);
  if (!ctx) throw new Error('useERP must be used within ERPProvider');
  return ctx;
}
