import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { ChevronDown, ChevronRight, Compass, PanelLeftClose, X } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import { NAV_GROUPS } from './navigation.js';

export default function Sidebar({ collapsed, mobileOpen, onCloseMobile, onToggleCollapse }) {
  const { tenant, isPlatformAdmin, hasPermission } = useERP();
  const [openGroups, setOpenGroups] = useState({
    dashboard: true,
    travel_operations: true,
    booking_integrations: true,
    sales_purchases: true,
    financial_management: false,
    accounting_taxation: false,
    reports: false,
    administration: true,
  });

  const toggleGroup = (id) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (isPlatformAdmin) {
        return item.path === '/providers' || item.path === '/admin/subscriptions';
      }
      return hasPermission(item.permission);
    }),
  })).filter((g) => g.items.length > 0);

  const subtitleLabel = isPlatformAdmin
    ? 'Platform Super Admin'
    : tenant?.tenant_name || 'Multi-Tenant Workspace';

  const navContent = (
    <div className="flex flex-col h-full bg-[#0B192C] text-slate-300 select-none">
      {/* Brand header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800/80 shrink-0">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="w-8 h-8 rounded-md bg-teal-600 flex items-center justify-center text-white shrink-0">
            <Compass className="w-4 h-4" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white tracking-tight truncate">
                TravelPro
              </div>
              <div className="text-[11px] text-slate-400 truncate" title={subtitleLabel}>
                {subtitleLabel}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:inline-flex p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <PanelLeftClose className={`w-4 h-4 transition-transform ${collapsed ? 'rotate-180' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-2">
        {visibleGroups.map((group) => {
          const isOpen = collapsed ? true : openGroups[group.id];
          return (
            <div key={group.id} className="space-y-0.5">
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="w-full flex items-center justify-between px-2 py-1.5 text-[11px] font-semibold tracking-wider text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <span>{group.label}</span>
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                  )}
                </button>
              )}

              {isOpen && (
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        end={item.path === '/'}
                        onClick={onCloseMobile}
                        title={collapsed ? item.label : undefined}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                            isActive
                              ? 'bg-teal-600 text-white'
                              : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                          } ${collapsed ? 'justify-center' : ''}`
                        }
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block h-full shrink-0 border-r border-slate-800 transition-all duration-200 no-print ${
          collapsed ? 'w-16' : 'w-64'
        }`}
      >
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex no-print">
          <div className="fixed inset-0 bg-slate-900/60" onClick={onCloseMobile} />
          <aside className="relative w-64 max-w-[85vw] h-full z-10">{navContent}</aside>
        </div>
      )}
    </>
  );
}
