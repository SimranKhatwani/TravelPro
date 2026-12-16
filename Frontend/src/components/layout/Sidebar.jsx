import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight, Compass, PanelLeftClose, X } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import { NAV_GROUPS } from './navigation.js';

export default function Sidebar({ collapsed, mobileOpen, onCloseMobile, onToggleCollapse }) {
  const { pathname } = useLocation();
  const { tenant, hasPermission } = useERP();

  const findActiveGroupId = () => {
    const match = NAV_GROUPS.find(
      (g) => !g.direct && g.items.some((item) => pathname === item.path || pathname.startsWith(`${item.path}/`))
    );
    return match ? match.id : 'travel_operations';
  };

  const [openGroupId, setOpenGroupId] = useState(findActiveGroupId);

  useEffect(() => {
    const match = NAV_GROUPS.find(
      (g) => !g.direct && g.items.some((item) => pathname === item.path || pathname.startsWith(`${item.path}/`))
    );
    if (match) {
      setOpenGroupId(match.id);
    }
  }, [pathname]);

  const toggleGroup = (id) => {
    setOpenGroupId((prev) => (prev === id ? null : id));
  };

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => hasPermission(item.permission)),
  })).filter((g) => g.items.length > 0);

  const subtitleLabel = tenant?.tenant_name || 'Multi-Tenant Workspace';

  const navContent = (
    <div className="flex flex-col h-full bg-gradient-to-b from-[#081322] via-[#0B192C] to-[#0D2137] text-slate-300 select-none">
      {/* Brand header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/80 shrink-0">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="w-9 h-9 rounded-lg bg-teal-600/90 border border-teal-400/30 flex items-center justify-center text-white shrink-0 shadow-sm">
            <Compass className="w-5 h-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-base font-bold text-white tracking-tight truncate leading-tight">
                TravelPro
              </div>
              <div className="text-xs text-slate-400 truncate mt-0.5" title={subtitleLabel}>
                {subtitleLabel}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:inline-flex p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <PanelLeftClose className={`w-4 h-4 transition-transform ${collapsed ? 'rotate-180' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Modules (Ordered 1-8, Hidden Scrollbar) */}
      <nav className="flex-1 overflow-y-auto no-scrollbar px-3 py-4 space-y-1.5">
        {visibleGroups.map((group) => {
          // Single-entry modules (Dashboard, Financial Management, Reports): direct link, no sub-column
          if (group.direct && group.items[0]) {
            const item = group.items[0];
            const Icon = item.icon;
            return (
              <NavLink
                key={group.id}
                to={item.path}
                end={item.path === '/'}
                onClick={onCloseMobile}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-teal-600 text-white shadow-sm shadow-teal-950/50'
                      : 'text-slate-200 hover:bg-slate-800/70 hover:text-white'
                  } ${collapsed ? 'justify-center px-2' : ''}`
                }
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          }

          // Multi-page expandable modules
          const GroupIcon = group.icon;
          const isOpen = collapsed ? false : openGroupId === group.id;
          const hasActiveChild = group.items.some(
            (i) => pathname === i.path || pathname.startsWith(`${i.path}/`)
          );

          return (
            <div key={group.id} className="space-y-1">
              {collapsed ? (
                // When collapsed, show quick icon linking to module's primary route
                <NavLink
                  to={group.items[0].path}
                  onClick={onCloseMobile}
                  title={group.label}
                  className={`flex items-center justify-center p-2.5 rounded-lg transition-colors ${
                    hasActiveChild
                      ? 'bg-teal-600/20 text-teal-300 border border-teal-500/30'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <GroupIcon className="w-[18px] h-[18px] shrink-0" />
                </NavLink>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      hasActiveChild
                        ? 'bg-slate-800/90 text-white'
                        : 'text-slate-200 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <GroupIcon
                        className={`w-[18px] h-[18px] shrink-0 ${
                          hasActiveChild ? 'text-teal-400' : 'text-slate-400'
                        }`}
                      />
                      <span className="truncate">{group.label}</span>
                    </span>
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="ml-5 pl-3 border-l border-slate-700/70 space-y-1 py-0.5">
                      {group.items.map((item) => {
                        const ItemIcon = item.icon;
                        return (
                          <NavLink
                            key={item.path}
                            to={item.path}
                            onClick={onCloseMobile}
                            className={({ isActive }) =>
                              `flex items-center gap-2.5 px-3 py-2 rounded-md text-[13.5px] font-medium transition-colors ${
                                isActive
                                  ? 'bg-teal-600 text-white shadow-sm'
                                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                              }`
                            }
                          >
                            <ItemIcon className="w-4 h-4 shrink-0 opacity-85" />
                            <span className="truncate">{item.label}</span>
                          </NavLink>
                        );
                      })}
                    </div>
                  )}
                </>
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
          collapsed ? 'w-[72px]' : 'w-72'
        }`}
      >
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex no-print">
          <div className="fixed inset-0 bg-slate-900/60" onClick={onCloseMobile} />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{navContent}</aside>
        </div>
      )}
    </>
  );
}
