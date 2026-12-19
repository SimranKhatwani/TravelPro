/**
 * @fileoverview Isolated React context for Platform Super Admin (`/sd`) authentication and notifications.
 * Uses separate platform token storage (`travelpro_platform_token`) so tenant and platform sessions never collide.
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getStoredToken,
  platformApi,
  setPlatformUnauthorizedHandler,
  setStoredToken,
} from '../services/apiClient.js';
import { generateId } from '../utils/formatters.js';

const SuperAdminContext = createContext(null);

/**
 * Provides Platform Super Admin authentication state, toast helpers, and login/logout actions.
 * @param {object} props
 * @param {React.ReactNode} props.children
 * @returns {JSX.Element}
 */
export function SuperAdminProvider({ children }) {
  const [authLoading, setAuthLoading] = useState(true);
  const [superAdmin, setSuperAdmin] = useState(null);
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((message, type = 'success') => {
    const id = generateId('SDTST');
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Clears only the platform token (`platform = true`) without affecting any open tenant session.
  const clearSessionState = useCallback(() => {
    setStoredToken('', true);
    setSuperAdmin(null);
  }, []);

  // Registers global 401 handler for `platformApi` calls.
  useEffect(() => {
    setPlatformUnauthorizedHandler((msg) => {
      clearSessionState();
      if (msg) showToast(msg, 'error');
    });
  }, [clearSessionState, showToast]);

  // Restores and verifies `PLATFORM_SUPER_ADMIN` role from sessionStorage on mount.
  useEffect(() => {
    let mounted = true;
    async function restorePlatformSession() {
      const token = getStoredToken(true);
      try {
        if (token) {
          const res = await platformApi.get('/auth/me');
          if (mounted && res?.data?.role === 'PLATFORM_SUPER_ADMIN') {
            setSuperAdmin(res.data);
          } else if (mounted) {
            clearSessionState();
          }
        }
      } catch {
        if (mounted) clearSessionState();
      } finally {
        if (mounted) setAuthLoading(false);
      }
    }
    restorePlatformSession();
    return () => {
      mounted = false;
    };
  }, [clearSessionState]);

  const login = useCallback(
    async ({ email, password }) => {
      const res = await platformApi.post('/auth/login', { email, password });
      const data = res?.data;
      if (!data?.token || data?.role !== 'PLATFORM_SUPER_ADMIN') {
        throw new Error('Unauthorized: Platform Super Admin credentials required.');
      }
      setStoredToken(data.token, true);
      const profile = {
        email: data.email || email,
        role: data.role,
        scope: 'platform_super_admin',
      };
      setSuperAdmin(profile);
      showToast('Signed in to Platform Super Admin Console');
      return profile;
    },
    [showToast]
  );

  const logout = useCallback(async () => {
    try {
      if (getStoredToken(true)) {
        await platformApi.post('/auth/logout', {});
      }
    } catch {
      // Clear local session cleanly even if backend token already expired
    } finally {
      clearSessionState();
      showToast('Signed out of Platform Console', 'info');
    }
  }, [clearSessionState, showToast]);

  return (
    <SuperAdminContext.Provider
      value={{
        authLoading,
        isAuthenticated: Boolean(superAdmin),
        superAdmin,
        toasts,
        showToast,
        dismissToast,
        login,
        logout,
      }}
    >
      {children}
    </SuperAdminContext.Provider>
  );
}

/**
 * Hook to consume `SuperAdminContext` within `SuperAdminProvider`.
 * @returns {object} Platform Super Admin context value.
 */
export function useSuperAdmin() {
  const ctx = useContext(SuperAdminContext);
  if (!ctx) throw new Error('useSuperAdmin must be used within SuperAdminProvider');
  return ctx;
}
