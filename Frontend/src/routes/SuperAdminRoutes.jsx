/**
 * @fileoverview Platform Super Admin (`/sd/*`) route tree and authentication shell.
 */
import { Navigate, Route, Routes } from 'react-router-dom';
import { SuperAdminProvider, useSuperAdmin } from '../context/SuperAdminContext.jsx';
import SuperAdminLayout from '../layouts/SuperAdminLayout.jsx';
import SuperAdminLogin from '../pages/superadmin/SuperAdminLogin.jsx';
import SuperAdminDashboard from '../pages/superadmin/SuperAdminDashboard.jsx';
import Tenants from '../pages/superadmin/Tenants.jsx';
import TenantDetails from '../pages/superadmin/TenantDetails.jsx';
import PlatformUsers from '../pages/superadmin/Users.jsx';
import Plans from '../pages/superadmin/Plans.jsx';
import Subscriptions from '../pages/superadmin/Subscriptions.jsx';
import Providers from '../pages/superadmin/Providers.jsx';
import AuditLogs from '../pages/superadmin/AuditLogs.jsx';

/**
 * Guards `/sd/*` routes behind the isolated `SuperAdminContext` session.
 * @returns {JSX.Element}
 */
function SuperAdminShell() {
  const { authLoading, isAuthenticated } = useSuperAdmin();

  if (authLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#090F1E] text-xs text-slate-300">
        <div className="text-center space-y-2">
          <div className="inline-block w-6 h-6 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
          <div>Verifying Platform Super Admin session...</div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Routes>
        <Route index element={<SuperAdminLogin />} />
        <Route path="*" element={<Navigate to="/sd" replace />} />
      </Routes>
    );
  }

  return (
    <SuperAdminLayout>
      <Routes>
        <Route index element={<Navigate to="/sd/dashboard" replace />} />
        <Route path="dashboard" element={<SuperAdminDashboard />} />
        <Route path="tenants" element={<Tenants />} />
        <Route path="tenants/:id" element={<TenantDetails />} />
        <Route path="users" element={<PlatformUsers />} />
        <Route path="plans" element={<Plans />} />
        <Route path="subscriptions" element={<Subscriptions />} />
        <Route path="providers" element={<Providers />} />
        <Route path="audit-logs" element={<AuditLogs />} />
        <Route path="*" element={<Navigate to="/sd/dashboard" replace />} />
      </Routes>
    </SuperAdminLayout>
  );
}

/**
 * Platform Super Admin routes wrapped in `SuperAdminProvider` for separate session & token storage.
 * @returns {JSX.Element}
 */
export default function SuperAdminRoutes() {
  return (
    <SuperAdminProvider>
      <SuperAdminShell />
    </SuperAdminProvider>
  );
}
