/**
 * @fileoverview Unified Financial Management hub page.
 * Coordinates URL-synchronized tabs for Customer Receipts & Booking Payments,
 * Vendor Payments, Operating Expenses, Refunds & Reversals, and Commissions.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Percent, RotateCcw, Wallet } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader.jsx';
import ReceiptsView from '../../components/financial/ReceiptsView.jsx';
import VendorPaymentsView from '../../components/financial/VendorPaymentsView.jsx';
import ExpensesView from '../../components/financial/ExpensesView.jsx';
import RefundsView from '../../components/financial/RefundsView.jsx';
import CommissionsView from '../../components/financial/CommissionsView.jsx';

const TABS = [
  { id: 'receipts', label: 'Customer Receipts & Booking Payments', icon: ArrowDownLeft },
  { id: 'payments', label: 'Vendor Payments', icon: ArrowUpRight },
  { id: 'expenses', label: 'Operating Expenses', icon: Wallet },
  { id: 'refunds', label: 'Refunds & Reversals', icon: RotateCcw },
  { id: 'commissions', label: 'Commissions & Settlements', icon: Percent },
];

/**
 * Tabbed Financial Management workspace container.
 * Supports deep linking via `?tab=` and auto-opening creation modals via `?new=1`.
 */
export default function FinancialManagement() {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');
  const validTab = TABS.some((t) => t.id === paramTab) ? paramTab : 'receipts';
  const [activeTab, setActiveTab] = useState(validTab);
  const [openNew, setOpenNew] = useState(searchParams.get('new') === '1');

  // Sync active tab and `new=1` trigger when URL search params change
  useEffect(() => {
    if (TABS.some((t) => t.id === paramTab)) {
      setActiveTab(paramTab);
    }
    if (searchParams.get('new') === '1') {
      setOpenNew(true);
    }
  }, [paramTab, searchParams]);

  /** Switches active financial sub-view and updates URL query parameters. */
  const handleSelectTab = (id) => {
    setActiveTab(id);
    setOpenNew(false);
    setSearchParams({ tab: id }, { replace: true });
  };

  /** Resets the `openNew` flag after a child view consumes the deep-link modal trigger. */
  const consumeNew = () => {
    setOpenNew(false);
    setSearchParams({ tab: activeTab }, { replace: true });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Financial Management"
        subtitle="Unified receipts, booking payments, vendor disbursements, expenses, refunds, allocations, and commissions"
      />

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-0.5 text-xs font-medium">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 border-b-2 transition-colors ${
                isActive
                  ? 'border-teal-600 text-teal-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'receipts' && <ReceiptsView openNew={openNew} onConsumeNew={consumeNew} />}
      {activeTab === 'payments' && <VendorPaymentsView />}
      {activeTab === 'expenses' && <ExpensesView openNew={openNew} onConsumeNew={consumeNew} />}
      {activeTab === 'refunds' && <RefundsView />}
      {activeTab === 'commissions' && <CommissionsView />}
    </div>
  );
}
