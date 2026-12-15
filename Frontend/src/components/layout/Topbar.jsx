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
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import { ALL_NAV_ITEMS } from './navigation.js';
import { formatINR } from '../../utils/formatters.js';

const QUICK_CREATE_LINKS = [
  { label: 'New Travel Booking', path: '/bookings?new=1' },
  { label: 'New Quotation', path: '/quotations?new=1' },
  { label: 'New Sales Invoice', path: '/invoices?new=1' },
  { label: 'New Purchase Bill', path: '/bills?new=1' },
  { label: 'Record Customer Receipt', path: '/receipts?new=1' },
  { label: 'Record Vendor Payment', path: '/payments?new=1' },
  { label: 'Record Expense', path: '/expenses?new=1' },
  { label: 'Post Journal Entry', path: '/accounting/journal-entries?new=1' },
];

export default function Topbar({ onOpenMobile }) {
  const navigate = useNavigate();
  const {
    state,
    enriched,
    activeUser,
    setActiveBranchId,
    setActiveFinancialYear,
    setActiveUserId,
    markNotificationRead,
    markAllNotificationsRead,
  } = useERP();

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const containerRef = useRef(null);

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

  const unreadCount = state.notifications.filter((n) => !n.read).length;

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const results = [];

    ALL_NAV_ITEMS.filter((i) => i.label.toLowerCase().includes(q))
      .slice(0, 4)
      .forEach((i) => results.push({ type: 'Module', title: i.label, sub: i.group, path: i.path }));

    enriched.customers
      .filter((c) => c.name.toLowerCase().includes(q) || (c.companyName || '').toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((c) =>
        results.push({ type: 'Customer', title: c.companyName || c.name, sub: `O/S: ${formatINR(c.outstanding)}`, path: '/customers' })
      );

    enriched.vendors
      .filter((v) => v.name.toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((v) =>
        results.push({ type: 'Vendor', title: v.name, sub: `${v.type} · O/S: ${formatINR(v.outstanding)}`, path: '/vendors' })
      );

    enriched.bookings
      .filter((b) => b.bookingNumber.toLowerCase().includes(q) || b.destination.toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((b) =>
        results.push({ type: 'Booking', title: `${b.bookingNumber} · ${b.destination}`, sub: `${b.customerName} · ${b.status}`, path: '/bookings' })
      );

    enriched.invoices
      .filter((i) => i.invoiceNumber.toLowerCase().includes(q) || i.customerName.toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((i) =>
        results.push({ type: 'Invoice', title: i.invoiceNumber, sub: `${i.customerName} · ${formatINR(i.grandTotal)}`, path: '/invoices' })
      );

    return results.slice(0, 10);
  }, [query, enriched]);

  return (
    <header
      ref={containerRef}
      className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-3 shrink-0 no-print"
    >
      {/* Left: Mobile menu + Global Search */}
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <button
          type="button"
          onClick={onOpenMobile}
          className="lg:hidden p-2 rounded-md text-slate-600 hover:bg-slate-100"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="relative w-full max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchFocused(true);
            }}
            placeholder="Search bookings, invoices, customers, modules..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
          />

          {searchFocused && query.trim() && (
            <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-40 max-h-80 overflow-y-auto divide-y divide-slate-100">
              {searchResults.length === 0 ? (
                <div className="px-3.5 py-3 text-xs text-slate-500">No matches found for "{query}"</div>
              ) : (
                searchResults.map((r, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      navigate(r.path);
                      setSearchFocused(false);
                      setQuery('');
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 truncate">{r.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">{r.sub}</div>
                    </div>
                    <span className="text-[11px] font-medium text-teal-700 shrink-0">{r.type}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: FY, Branch, Quick Create, Notifications, Profile */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Financial Year Selector */}
        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700">
          <Calendar className="w-3.5 h-3.5 text-slate-500" />
          <select
            value={state.activeFinancialYear}
            onChange={(e) => setActiveFinancialYear(e.target.value)}
            className="bg-transparent text-xs font-medium focus:outline-none"
            aria-label="Financial Year"
          >
            <option value="2026-27">FY 2026-27</option>
            <option value="2025-26">FY 2025-26</option>
          </select>
        </div>

        {/* Branch Selector */}
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700">
          <Building2 className="w-3.5 h-3.5 text-slate-500" />
          <select
            value={state.activeBranchId}
            onChange={(e) => setActiveBranchId(e.target.value)}
            className="bg-transparent text-xs font-medium focus:outline-none max-w-[140px]"
            aria-label="Branch"
          >
            <option value="ALL">All Branches</option>
            {state.branches
              .filter((b) => b.active)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
        </div>

        {/* Quick Create */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setQuickOpen((v) => !v);
              setNotifOpen(false);
              setProfileOpen(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium rounded-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Quick Create</span>
            <ChevronDown className="w-3 h-3" />
          </button>

          {quickOpen && (
            <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-lg shadow-lg z-40 py-1">
              {QUICK_CREATE_LINKS.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => {
                    navigate(item.path);
                    setQuickOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 hover:text-teal-700"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setQuickOpen(false);
              setProfileOpen(false);
            }}
            className="relative p-2 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 px-1 min-w-[16px] h-4 bg-red-600 text-white text-[10px] font-semibold rounded-full flex items-center justify-center tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-1.5 w-80 bg-white border border-slate-200 rounded-lg shadow-lg z-40 overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Notifications</span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="text-[11px] text-teal-700 hover:underline inline-flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" /> Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                {state.notifications.slice(0, 6).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      markNotificationRead(n.id);
                      if (n.link) navigate(n.link);
                      setNotifOpen(false);
                    }}
                    className={`w-full px-3.5 py-2.5 text-left hover:bg-slate-50 ${!n.read ? 'bg-teal-50/40' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-900">{n.title}</span>
                      {!n.read && <span className="text-[10px] font-semibold text-teal-700">New</span>}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{n.message}</p>
                  </button>
                ))}
              </div>
              <div className="px-3.5 py-2 border-t border-slate-200 bg-slate-50 text-center">
                <button
                  type="button"
                  onClick={() => {
                    navigate('/admin/notifications');
                    setNotifOpen(false);
                  }}
                  className="text-xs font-medium text-teal-700 hover:underline"
                >
                  View all notifications
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User Profile */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((v) => !v);
              setQuickOpen(false);
              setNotifOpen(false);
            }}
            className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-50"
          >
            <UserCircle2 className="w-5 h-5 text-slate-600" />
            <div className="hidden md:block text-left">
              <div className="text-xs font-medium text-slate-900 leading-tight">{activeUser?.name}</div>
              <div className="text-[10px] text-slate-500 leading-tight">{activeUser?.role}</div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-lg shadow-lg z-40 py-1.5">
              <div className="px-3.5 py-1.5 text-[11px] font-semibold text-slate-400">Switch Active Role</div>
              {state.users
                .filter((u) => u.status === 'Active')
                .map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setActiveUserId(u.id);
                      setProfileOpen(false);
                    }}
                    className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between hover:bg-slate-50 ${
                      u.id === state.activeUserId ? 'text-teal-700 font-semibold bg-teal-50/40' : 'text-slate-700'
                    }`}
                  >
                    <span>{u.name}</span>
                    <span className="text-[11px] text-slate-400">{u.role}</span>
                  </button>
                ))}
              <div className="border-t border-slate-100 mt-1 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    navigate('/settings');
                    setProfileOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                >
                  Agency Settings
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
