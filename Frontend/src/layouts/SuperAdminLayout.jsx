/**
 * @fileoverview Shell layout for the Platform Super Admin (`/sd/*`) control plane.
 */
import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Globe,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  ShieldCheck,
  Users,
  X,
  AlertCircle,
  Info,
} from 'lucide-react';
import { useSuperAdmin } from '../context/SuperAdminContext.jsx';

/**
 * Navigation items for the Platform Super Admin sidebar.
 */
const SUPERADMIN_NAV = [
  { label: 'Platform Overview', path: '/sd/dashboard', icon: LayoutDashboard },
  { label: 'Tenants', path: '/sd/tenants', icon: Building2 },
  { label: 'Users', path: '/sd/users', icon: Users },
  { label: 'SaaS Plans', path: '/sd/plans', icon: Layers },
  { label: 'Subscriptions', path: '/sd/subscriptions', icon: CreditCard },
  { label: 'Booking Providers', path: '/sd/providers', icon: Globe },
  { label: 'Platform Audit Logs', path: '/sd/audit-logs', icon: History },
];

/**
 * Provides responsive collapsible sidebar, header bar, and Super Admin toast stack.
 * @param {object} props
 * @param {React.ReactNode} props.children - Active Super Admin page content.
 * @returns {JSX.Element}
 */
export default function SuperAdminLayout({ children }) {
  const navigate = useNavigate();
  const { superAdmin, logout, toasts, dismissToast } = useSuperAdmin();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/sd', { replace: true });
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-gradient-to-b from-[#081322] via-[#0B192C] to-[#0D2137] text-slate-300 select-none border-r border-slate-800/80">
      <div
        className={`h-16 flex items-center border-b border-slate-800/80 shrink-0 ${
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <div
          onClick={collapsed ? () => setCollapsed(false) : undefined}
          title={collapsed ? 'Expand sidebar' : undefined}
          className={`flex items-center gap-3 ${collapsed ? 'cursor-pointer' : 'min-w-0'}`}
        >
          <div className="w-9 h-9 rounded-lg bg-teal-600/90 border border-teal-400/30 flex items-center justify-center text-white shrink-0 shadow-sm">
            <ShieldCheck className="w-5 h-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-base font-bold text-white tracking-tight truncate leading-tight">
                TravelPro SD
              </div>
              <div className="text-xs font-medium text-teal-300/90 truncate mt-0.5">
                Platform Console
              </div>
            </div>
          )}
        </div>

        {!collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="hidden lg:inline-flex p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {collapsed && (
        <div className="hidden lg:flex justify-center py-2 border-b border-slate-800/60 shrink-0">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <PanelLeftClose className="w-4 h-4 rotate-180" />
          </button>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto no-scrollbar px-3 py-4 space-y-1">
        {!collapsed && (
          <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            SaaS Control Plane
          </div>
        )}
        {SUPERADMIN_NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[14.5px] font-medium transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-teal-600 to-teal-500 text-white shadow-sm shadow-teal-950/50'
                    : 'text-slate-200 hover:text-white hover:bg-slate-800/75'
                }`
              }
              title={collapsed ? item.label : undefined}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      <div className="shrink-0 p-3 border-t border-slate-800/80 bg-[#07111E]/85">
        {!collapsed ? (
          <div className="space-y-2.5">
            <div className="px-1">
              <div className="text-sm font-semibold text-white truncate">
                {superAdmin?.email || 'superadmin@travelpro.platform'}
              </div>
              <div className="text-xs text-teal-300 truncate mt-0.5">
                {superAdmin?.role || 'PLATFORM_SUPER_ADMIN'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-300 hover:text-red-200 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              aria-label="Sign Out"
              className="w-9 h-9 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-300 flex items-center justify-center transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex bg-[#F3F5F8] text-slate-900">
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-14 sm:h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200/80 px-3 sm:px-5 lg:px-7 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="px-2.5 py-1 text-[11px] sm:text-xs font-semibold uppercase tracking-wider bg-teal-50 text-teal-800 border border-teal-200 rounded-full truncate">
                Platform Super Admin
              </span>
              <span className="hidden sm:inline text-[13px] text-slate-500 font-medium truncate">
                Multi-Tenant SaaS Governance (`/sd`)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden sm:block text-right">
              <div className="text-[13px] font-semibold text-slate-900 leading-tight">
                {superAdmin?.email || 'superadmin@travelpro.platform'}
              </div>
              <div className="text-[11px] text-slate-500 leading-tight mt-0.5">
                {superAdmin?.role || 'PLATFORM_SUPER_ADMIN'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-[13px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition-colors cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 sm:p-5 lg:p-7">
          <div className="max-w-[1440px] mx-auto">{children}</div>
        </main>
      </div>

      {/* Super Admin Toast Notifications */}
      <div className="fixed bottom-3 left-3 right-3 sm:left-auto sm:bottom-4 sm:right-4 z-50 flex flex-col gap-2 sm:max-w-sm sm:w-full pointer-events-none">
        {toasts.map((t) => {
          const isErr = t.type === 'error';
          const isInfo = t.type === 'info';
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start gap-2.5 p-3 rounded-lg shadow-lg border text-xs bg-white ${
                isErr
                  ? 'border-red-200 text-red-900'
                  : isInfo
                  ? 'border-slate-200 text-slate-800'
                  : 'border-emerald-200 text-emerald-900'
              }`}
            >
              {isErr ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              ) : isInfo ? (
                <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <span className="flex-1">{t.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
