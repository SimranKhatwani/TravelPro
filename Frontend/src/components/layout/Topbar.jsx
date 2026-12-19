/**
 * @fileoverview Tenant ERP top navigation bar with module search, Financial Year & Branch scope selectors,
 * RBAC-filtered Quick Create menu, real-time notifications popover, and profile/password actions.
 */
import { useMemo, useRef, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Plus,
  Bell,
  ChevronDown,
  Building2,
  Calendar,
  UserCircle2,
  Check,
  LogOut,
  KeyRound,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import { getCurrentFinancialYear } from '../../utils/formatters.js';
import { ALL_NAV_ITEMS } from './navigation.js';
import Modal from '../ui/Modal.jsx';

const QUICK_CREATE_LINKS = [
  { label: 'New Travel Enquiry', path: '/enquiries?new=1', permission: 'travel_operations.create' },
  { label: 'New Quotation', path: '/quotations?new=1', permission: 'travel_operations.create' },
  { label: 'New Travel Booking', path: '/bookings?new=1', permission: 'travel_operations.create' },
  { label: 'New Sales Invoice', path: '/invoices?new=1', permission: 'sales_purchases.create' },
  { label: 'New Purchase Bill', path: '/bills?new=1', permission: 'sales_purchases.create' },
  { label: 'Record Receipt / Payment', path: '/financial?tab=receipts&new=1', permission: 'financial_management.create' },
  { label: 'Record Expense', path: '/financial?tab=expenses&new=1', permission: 'financial_management.create' },
  { label: 'Post Journal Entry', path: '/accounting/journal-entries?new=1', permission: 'accounting_taxation.create' },
];

/**
 * Top bar component rendering global workspace controls and user session actions.
 * @param {object} props
 * @param {Function} props.onOpenMobile - Callback to open the mobile sidebar drawer.
 * @returns {JSX.Element}
 */
export default function Topbar({ onOpenMobile }) {
  const navigate = useNavigate();
  const {
    user,
    tenant,
    role,
    hasPermission,
    branches,
    notifications,
    unreadCount,
    activeBranchId,
    setActiveBranchId,
    isBranchRestricted,
    activeFinancialYear,
    setActiveFinancialYear,
    availableFinancialYears,
    markNotificationRead,
    markAllNotificationsRead,
    logout,
    changePassword,
  } = useERP();

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [pwdForm, setPwdForm] = useState({ current_password: '', new_password: '' });
  const [pwdSaving, setPwdSaving] = useState(false);
  const containerRef = useRef(null);

  // Close open search, quick-create, notification, or profile popovers when clicking outside.
  useEffect(() => {
    const onDocClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setSearchFocused(false);
        setQuickOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const fyOptions = useMemo(() => {
    const currentFy = getCurrentFinancialYear();
    const list = Array.isArray(availableFinancialYears) && availableFinancialYears.length
      ? availableFinancialYears
      : [currentFy];
    return Array.from(new Set(list)).sort((a, b) => Number(a.split('-')[0]) - Number(b.split('-')[0]));
  }, [availableFinancialYears]);

  const visibleQuickLinks = useMemo(
    () => QUICK_CREATE_LINKS.filter((l) => hasPermission(l.permission)),
    [hasPermission]
  );

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return ALL_NAV_ITEMS.filter(
      (i) => hasPermission(i.permission) && (i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q))
    )
      .slice(0, 8)
      .map((i) => ({ type: 'Module', title: i.label, sub: i.group, path: i.path }));
  }, [query, hasPermission]);

  // Submits the authenticated user's password update request and closes the modal on success.
  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwdSaving(true);
    try {
      await changePassword(pwdForm);
      setPwdForm({ current_password: '', new_password: '' });
      setPwdModalOpen(false);
    } finally {
      setPwdSaving(false);
    }
  };

  return (
    <>
      <header
        ref={containerRef}
        className="bg-white/95 backdrop-blur-sm border-b border-slate-200/80 shrink-0 no-print"
      >
        <div className="h-14 sm:h-16 px-3 sm:px-5 md:px-7 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
          <button
            type="button"
            onClick={onOpenMobile}
            className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="relative w-full max-w-md min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Search..."
              aria-label="Search modules"
              className="sm:hidden w-full pl-9 pr-2.5 py-2 text-sm bg-slate-100/75 border border-slate-200/80 rounded-xl text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 transition-all"
            />
            <input
              type="text"
              value={query}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Jump to module, ledger, or report..."
              className="hidden sm:block w-full pl-10 pr-4 py-2 text-sm bg-slate-100/75 border border-slate-200/80 rounded-xl text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 transition-all"
            />

            {searchFocused && query.trim() && (
              <div className="fixed sm:absolute left-3 right-3 sm:left-0 sm:right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-40 max-h-80 overflow-y-auto divide-y divide-slate-100">
                {searchResults.length === 0 ? (
                  <div className="px-4 py-3.5 text-sm text-slate-500">No permitted modules match "{query}"</div>
                ) : (
                  searchResults.map((r) => (
                    <button
                      key={r.path}
                      type="button"
                      onClick={() => {
                        navigate(r.path);
                        setSearchFocused(false);
                        setQuery('');
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">{r.title}</div>
                        <div className="text-xs text-slate-500 truncate">{r.sub}</div>
                      </div>
                      <span className="text-xs font-medium text-teal-700 shrink-0">{r.type}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <div className="hidden md:flex items-center gap-2 px-3 py-2 bg-slate-100/70 border border-slate-200/80 rounded-xl text-[13px] text-slate-700">
            <Calendar className="w-4 h-4 text-slate-500" />
            <select
              value={activeFinancialYear}
              onChange={(e) => setActiveFinancialYear(e.target.value)}
              className="bg-transparent text-[13px] font-semibold focus:outline-none cursor-pointer"
              aria-label="Financial Year"
            >
              {fyOptions.map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden sm:flex items-center gap-2 px-3 py-2 bg-slate-100/70 border border-slate-200/80 rounded-xl text-[13px] text-slate-700">
            <Building2 className="w-4 h-4 text-slate-500" />
            <select
              value={activeBranchId}
              disabled={isBranchRestricted}
              onChange={(e) => setActiveBranchId(e.target.value)}
              className="bg-transparent text-[13px] font-semibold focus:outline-none max-w-[165px] disabled:opacity-75 cursor-pointer"
              aria-label="Branch"
              title={isBranchRestricted ? 'Branch access restricted by user profile' : 'Filter workspace by branch'}
            >
              {!isBranchRestricted && <option value="ALL">All Branches</option>}
              {branches
                .filter((b) => b.status === 'active')
                .map((b) => (
                  <option key={b.branch_id} value={b.branch_id}>
                    {b.branch_name} ({b.branch_code})
                  </option>
                ))}
            </select>
          </div>

          {visibleQuickLinks.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setQuickOpen((v) => !v);
                  setNotifOpen(false);
                  setProfileOpen(false);
                }}
                className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white text-[13px] font-semibold rounded-xl shadow-xs transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Quick Create</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-90" />
              </button>

              {quickOpen && (
                <div className="absolute right-0 mt-2 w-60 max-w-[calc(100vw-1.5rem)] bg-white border border-slate-200 rounded-xl shadow-xl z-40 py-1.5">
                  {visibleQuickLinks.map((item) => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        navigate(item.path);
                        setQuickOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 hover:text-teal-700 transition-colors"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                setQuickOpen(false);
                setProfileOpen(false);
              }}
              className="relative p-2 sm:p-2.5 rounded-xl border border-slate-200/90 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-[18px] h-[18px]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1 min-w-[18px] h-[18px] bg-rose-600 text-white text-[11px] font-bold rounded-full flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-[calc(100vw-1.5rem)] sm:w-80 max-w-sm bg-white border border-slate-200 rounded-xl shadow-xl z-40 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">Notifications</span>
                  <button
                    type="button"
                    disabled={unreadCount === 0}
                    onClick={markAllNotificationsRead}
                    className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:text-slate-400 disabled:no-underline disabled:cursor-not-allowed"
                  >
                    <Check className="w-3.5 h-3.5" /> Mark all read
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="px-4 py-6 text-center text-sm text-slate-500">
                      No notifications for your assigned modules yet
                    </div>
                  ) : (
                    notifications.slice(0, 8).map((n) => (
                      <div
                        key={n.notification_id}
                        onClick={() => {
                          if (!n.is_read) markNotificationRead(n.notification_id);
                          if (hasPermission('administration.notifications.view')) {
                            setNotifOpen(false);
                            navigate('/admin/notifications');
                          }
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (!n.is_read) markNotificationRead(n.notification_id);
                            if (hasPermission('administration.notifications.view')) {
                              setNotifOpen(false);
                              navigate('/admin/notifications');
                            }
                          }
                        }}
                        className={`w-full px-4 py-3 text-left hover:bg-slate-50 cursor-pointer ${!n.is_read ? 'bg-teal-50/40' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[13px] font-semibold text-slate-900">{n.title}</span>
                          {!n.is_read ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                markNotificationRead(n.notification_id);
                              }}
                              className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 cursor-pointer"
                            >
                              <Check className="w-3 h-3" /> Mark read
                            </button>
                          ) : (
                            <span className="shrink-0 text-[11px] font-medium text-slate-400">Read</span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.message}</p>
                        {n.module && (
                          <span className="inline-block mt-1 text-[10px] uppercase tracking-wider text-slate-400">
                            {String(n.module).replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
                <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 text-center">
                  {hasPermission('administration.notifications.view') ? (
                    <button
                      type="button"
                      onClick={() => {
                        navigate('/admin/notifications');
                        setNotifOpen(false);
                      }}
                      className="text-xs font-semibold text-teal-700 hover:underline"
                    >
                      View notification center
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500">Showing alerts for your assigned modules</span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Authenticated User Profile */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setProfileOpen((v) => !v);
                setQuickOpen(false);
                setNotifOpen(false);
              }}
              className="flex items-center gap-1.5 sm:gap-2.5 pl-2 sm:pl-2.5 pr-2 sm:pr-3 py-1.5 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <UserCircle2 className="w-6 h-6 text-slate-600" />
              <div className="hidden md:block text-left">
                <div className="text-[13px] font-semibold text-slate-900 leading-tight">
                  {user?.full_name || 'User'}
                </div>
                <div className="text-[11px] text-slate-500 leading-tight mt-0.5">
                  {role?.role_name || 'Authenticated'}
                  {tenant?.tenant_code ? ` · ${tenant.tenant_code}` : ''}
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] bg-white border border-slate-200 rounded-xl shadow-xl z-40 py-1.5">
                <div className="px-4 py-2.5 border-b border-slate-100">
                  <div className="text-sm font-semibold text-slate-900 truncate">{user?.full_name}</div>
                  <div className="text-xs text-slate-500 truncate mt-0.5">{user?.email}</div>
                </div>
                {hasPermission('administration.view') && (
                  <button
                    type="button"
                    onClick={() => {
                      navigate('/tenant-profile');
                      setProfileOpen(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-[13.5px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Tenant Profile
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    setPwdModalOpen(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                >
                  <KeyRound className="w-4 h-4 text-slate-400" /> Change Password
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setProfileOpen(false);
                    await logout();
                    navigate('/', { replace: true });
                  }}
                  className="w-full px-4 py-2.5 text-left text-[13.5px] font-semibold text-red-700 hover:bg-red-50 flex items-center gap-2 border-t border-slate-100 mt-1"
                >
                  <LogOut className="w-4 h-4" /> Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
        </div>

        {/* Mobile Financial Year & Branch Scope Bar */}
        <div className="md:hidden px-3 py-2 border-t border-slate-100 bg-slate-50/70 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200/90 rounded-lg text-xs text-slate-700 shrink-0">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={activeFinancialYear}
              onChange={(e) => setActiveFinancialYear(e.target.value)}
              className="bg-transparent text-xs font-semibold focus:outline-none"
              aria-label="Financial Year Mobile"
            >
              {fyOptions.map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:hidden flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200/90 rounded-lg text-xs text-slate-700 min-w-0 flex-1">
            <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <select
              value={activeBranchId}
              disabled={isBranchRestricted}
              onChange={(e) => setActiveBranchId(e.target.value)}
              className="bg-transparent text-xs font-semibold focus:outline-none w-full truncate disabled:opacity-75"
              aria-label="Branch Mobile"
            >
              {!isBranchRestricted && <option value="ALL">All Branches</option>}
              {branches
                .filter((b) => b.status === 'active')
                .map((b) => (
                  <option key={b.branch_id} value={b.branch_id}>
                    {b.branch_name} ({b.branch_code})
                  </option>
                ))}
            </select>
          </div>
        </div>
      </header>

      <Modal
        open={pwdModalOpen}
        onClose={() => setPwdModalOpen(false)}
        title="Change Account Password"
        size="sm"
      >
        <form onSubmit={handlePasswordChange} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Current Password *</label>
            <input
              type="password"
              required
              value={pwdForm.current_password}
              onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">New Password *</label>
            <input
              type="password"
              required
              minLength={6}
              value={pwdForm.new_password}
              onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPwdModalOpen(false)}
              className="px-3.5 py-2 text-xs border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pwdSaving}
              className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700 disabled:opacity-60"
            >
              {pwdSaving ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
