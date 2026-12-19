/**
 * @fileoverview Accounting Books & Bank Reconciliation page.
 * Renders double-entry ledger books derived strictly from posted journals:
 * General Ledger, Customer Ledger (AR), Vendor Ledger (AP), Cash Book,
 * Bank Book with Bank Reconciliation statements, and chronological Day Book.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, CheckCircle2, Plus } from 'lucide-react';
import { api } from '../../services/apiClient.js';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatusLabel from '../../components/ui/StatusLabel.jsx';
import { ErrorState, LoadingState } from '../../components/ui/StateBanner.jsx';
import { formatDate, formatINR, toISODate } from '../../utils/formatters.js';

const MODE_LABELS = {
  'general-ledger': 'General Account Ledger',
  'customer-ledger': 'Customer Ledger (Accounts Receivable)',
  'vendor-ledger': 'Vendor Ledger (Accounts Payable)',
  'cash-book': 'Cash Book',
  'bank-book': 'Bank Book & Bank Reconciliation',
  'day-book': 'Day Book (Chronological Journal Register)',
};

const BOOK_TABS = [
  { id: 'general-ledger', label: 'General Ledger' },
  { id: 'customer-ledger', label: 'Customer Ledger' },
  { id: 'vendor-ledger', label: 'Vendor Ledger' },
  { id: 'cash-book', label: 'Cash Book' },
  { id: 'bank-book', label: 'Bank Book & Recon' },
  { id: 'day-book', label: 'Day Book' },
];

/**
 * Accounting Books view supporting URL-synchronized book tabs (`?book=`, `?account_id=`)
 * and bank reconciliation statement creation/finalization.
 */
export default function AccountingBooks({ mode: initialMode = 'general-ledger' }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramBook = searchParams.get('book');
  const paramAccountId = searchParams.get('account_id');
  const resolvedInitial = BOOK_TABS.some((t) => t.id === paramBook) ? paramBook : initialMode;
  const [mode, setMode] = useState(resolvedInitial);

  useEffect(() => {
    if (BOOK_TABS.some((t) => t.id === paramBook)) {
      setMode(paramBook);
    }
  }, [paramBook]);

  const handleSelectBook = (nextBook) => {
    setMode(nextBook);
    setSearchParams({ book: nextBook }, { replace: true });
  };
  const { activeBranchId, activeFinancialYear, scopeQuery, hasPermission, showToast } = useERP();
  const canCreateRecon = hasPermission('accounting_taxation.create');
  const canApproveRecon = hasPermission('accounting_taxation.approve');

  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [ledgerData, setLedgerData] = useState(null);
  const [dayBookEntries, setDayBookEntries] = useState([]);
  const [cashSummary, setCashSummary] = useState(null);
  const [recons, setRecons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Bank reconciliation modal state and default statement line item
  const [reconModal, setReconModal] = useState(false);
  const [reconForm, setReconForm] = useState({
    account_id: '',
    statement_start_date: toISODate(),
    statement_end_date: toISODate(),
    opening_balance: 0,
    closing_balance: 0,
    items: [{ statement_date: toISODate(), description: 'Bank Statement Deposit', entry_type: 'deposit', amount: 0 }],
  });

  /**
   * Loads tenant Chart of Accounts, resolves the default target account for the
   * active book mode (e.g. 1001 Cash, 1002 Bank, 1101 AR, 2001 AP), and loads book lines.
   */
  const loadInitialAccounts = async () => {
    setLoading(true);
    setError('');
    try {
      const accRes = await api.get('/accounts');
      const accs = Array.isArray(accRes?.data) ? accRes.data : [];
      setAccounts(accs);

      let targetId = '';
      if (paramAccountId) {
        const matched = accs.find((a) => String(a.account_id) === String(paramAccountId));
        targetId = matched?.account_id || (mode === 'general-ledger' ? 'ALL' : accs[0]?.account_id || '');
      } else if (mode === 'general-ledger') {
        targetId = 'ALL';
      } else {
        let defaultAcc = accs[0];
        if (mode === 'cash-book') defaultAcc = accs.find((a) => a.account_code === '1001') || defaultAcc;
        else if (mode === 'bank-book') defaultAcc = accs.find((a) => a.account_code === '1002') || defaultAcc;
        else if (mode === 'customer-ledger') defaultAcc = accs.find((a) => a.account_code === '1101') || defaultAcc;
        else if (mode === 'vendor-ledger') defaultAcc = accs.find((a) => a.account_code === '2001') || defaultAcc;
        targetId = defaultAcc?.account_id || '';
      }

      setSelectedAccountId(targetId);
      setReconForm((p) => ({
        ...p,
        account_id: accs.find((a) => a.account_code === '1002')?.account_id || accs[0]?.account_id || '',
      }));

      await loadBookData(targetId);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  /**
   * Fetches either Day Book journal entries or account ledger lines, cash/bank summary,
   * and bank reconciliation records depending on the active book mode.
   */
  const loadBookData = async (accountId = selectedAccountId) => {
    setLoading(true);
    setError('');
    try {
      if (mode === 'day-book') {
        const res = await api.get('/journal-entries', scopeQuery({ limit: 50 }));
        setDayBookEntries(Array.isArray(res?.data) ? res.data : []);
      } else {
        const calls = [
          accountId === 'ALL'
            ? api.get('/reports/accounting/account-ledger', scopeQuery())
            : accountId
              ? api.get(`/reports/accounting/account-ledger/${accountId}`, scopeQuery())
              : Promise.resolve({ data: null }),
          api.get('/reports/financial/cash-bank-summary', scopeQuery()).catch(() => ({ data: null })),
        ];
        if (mode === 'bank-book') {
          calls.push(api.get('/bank-reconciliations', scopeQuery()).catch(() => ({ data: [] })));
        }
        const [ledRes, cbRes, recRes] = await Promise.all(calls);
        setLedgerData(ledRes?.data || null);
        setCashSummary(cbRes?.data || null);
        if (recRes) setRecons(Array.isArray(recRes?.data) ? recRes.data : []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInitialAccounts();
  }, [mode, activeBranchId, activeFinancialYear]);

  /** Submits a new bank reconciliation statement with parsed numeric balances/items. */
  const handleCreateRecon = async (e) => {
    e.preventDefault();
    try {
      await api.post('/bank-reconciliations', {
        ...reconForm,
        opening_balance: Number(reconForm.opening_balance || 0),
        closing_balance: Number(reconForm.closing_balance || 0),
        items: reconForm.items.map((i) => ({ ...i, amount: Number(i.amount || 0) })),
      });
      showToast('Bank reconciliation statement saved');
      setReconModal(false);
      await loadBookData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  /** Finalizes an in-progress bank reconciliation statement (`POST .../complete`). */
  const handleCompleteRecon = async (id) => {
    try {
      await api.post(`/bank-reconciliations/${id}/complete`, {});
      showToast('Bank reconciliation finalized');
      await loadBookData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={MODE_LABELS[mode] || 'Accounting Book'}
        subtitle={`Double-entry ledger book derived strictly from posted journals (FY ${activeFinancialYear})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {mode !== 'day-book' && (
              <select
                value={selectedAccountId}
                onChange={(e) => {
                  setSelectedAccountId(e.target.value);
                  loadBookData(e.target.value);
                }}
                className="w-full sm:w-auto max-w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                {mode === 'general-ledger' && <option value="ALL">All Accounts</option>}
                {accounts.map((a) => (
                  <option key={a.account_id} value={a.account_id}>
                    {a.account_code} - {a.account_name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => loadBookData()}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            {mode === 'bank-book' && canCreateRecon && (
              <button
                type="button"
                onClick={() => setReconModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
              >
                <Plus className="w-3.5 h-3.5" /> New Reconciliation
              </button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 text-xs font-medium">
        {BOOK_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => handleSelectBook(t.id)}
            className={`px-3 py-2 border-b-2 transition-colors ${
              mode === t.id
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ErrorState message={error} onRetry={() => loadBookData()} />

      {loading ? (
        <LoadingState label="Loading accounting book from backend..." />
      ) : mode === 'day-book' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100 text-xs">
            {dayBookEntries.length === 0 ? (
              <div className="px-4 py-8 text-center text-slate-500">No journal entries in selected period.</div>
            ) : (
              dayBookEntries.map((je) => (
                <div key={je.journal_entry_id} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono-num font-semibold text-slate-900">{je.entry_number}</div>
                      <div className="text-[11px] font-mono-num text-slate-500">{formatDate(je.entry_date)} · {je.voucher_type}</div>
                    </div>
                    <StatusLabel status={je.status} />
                  </div>
                  <div className="text-slate-600 break-words">{je.narration}</div>
                  <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 font-mono-num">
                    <div><span className="text-slate-400">Dr:</span> <strong>{formatINR(je.total_debit)}</strong></div>
                    <div className="text-right"><span className="text-slate-400">Cr:</span> <strong>{formatINR(je.total_credit)}</strong></div>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Entry #</th>
                  <th className="px-4 py-2.5">Voucher / Source</th>
                  <th className="px-4 py-2.5">Narration</th>
                  <th className="px-4 py-2.5 text-right">Debit</th>
                  <th className="px-4 py-2.5 text-right">Credit</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dayBookEntries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No journal entries in selected period.</td>
                  </tr>
                ) : (
                  dayBookEntries.map((je) => (
                    <tr key={je.journal_entry_id}>
                      <td className="px-4 py-2.5 font-mono-num">{formatDate(je.entry_date)}</td>
                      <td className="px-4 py-2.5 font-mono-num font-semibold">{je.entry_number}</td>
                      <td className="px-4 py-2.5">{je.voucher_type} ({je.source_type})</td>
                      <td className="px-4 py-2.5">{je.narration}</td>
                      <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(je.total_debit)}</td>
                      <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(je.total_credit)}</td>
                      <td className="px-4 py-2.5"><StatusLabel status={je.status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {cashSummary && (mode === 'cash-book' || mode === 'bank-book') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              {(cashSummary.accounts || []).map((acc) => (
                <div key={acc.account_id} className="bg-white border border-slate-200 rounded-lg p-3.5">
                  <div className="text-slate-500">{acc.account_code} - {acc.account_name}</div>
                  <div className="text-base font-semibold font-mono-num text-teal-700 mt-1">
                    {formatINR(acc.closing_debit - acc.closing_credit)}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 break-words">
                {ledgerData?.is_all_accounts
                  ? 'Ledger: All Accounts'
                  : `Ledger: ${ledgerData?.account?.account_code || ''} - ${ledgerData?.account?.account_name || ''}`}
              </span>
              {ledgerData?.is_all_accounts ? (
                <span className="font-mono-num text-slate-600">
                  Total Dr: <strong className="text-slate-900">{formatINR(ledgerData?.total_debit || 0)}</strong>
                  <span className="mx-2 text-slate-300">|</span>
                  Total Cr: <strong className="text-slate-900">{formatINR(ledgerData?.total_credit || 0)}</strong>
                </span>
              ) : (
                <span className="font-mono-num text-slate-600">
                  Closing Balance: <strong className="text-slate-900">{formatINR(ledgerData?.closing_balance || 0)}</strong>
                </span>
              )}
            </div>
            <div className="md:hidden divide-y divide-slate-100 text-xs">
              {(ledgerData?.entries || []).length === 0 ? (
                <div className="px-4 py-8 text-center text-slate-500">No posted ledger lines for this account in the selected period.</div>
              ) : (
                ledgerData.entries.map((row, idx) => (
                  <div key={idx} className="p-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono-num font-semibold text-slate-900">{row.entry_number}</span>
                      <span className="font-mono-num text-slate-500">{formatDate(row.entry_date)}</span>
                    </div>
                    {ledgerData?.is_all_accounts && row.account_code && (
                      <div className="text-[11px] font-medium text-teal-700">
                        {row.account_code} - {row.account_name}
                      </div>
                    )}
                    <div className="text-slate-700 break-words">{row.description || row.narration}</div>
                    <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-slate-100 font-mono-num">
                      <div><span className="text-slate-400 block text-[10px]">Dr</span>{row.debit_amount ? formatINR(row.debit_amount) : '-'}</div>
                      <div><span className="text-slate-400 block text-[10px]">Cr</span>{row.credit_amount ? formatINR(row.credit_amount) : '-'}</div>
                      <div className="text-right"><span className="text-slate-400 block text-[10px]">Balance</span><strong>{formatINR(row.running_balance)}</strong></div>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Entry #</th>
                    {ledgerData?.is_all_accounts && <th className="px-4 py-2.5">Account</th>}
                    <th className="px-4 py-2.5">Particulars</th>
                    <th className="px-4 py-2.5 text-right">Debit</th>
                    <th className="px-4 py-2.5 text-right">Credit</th>
                    <th className="px-4 py-2.5 text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(ledgerData?.entries || []).length === 0 ? (
                    <tr>
                      <td colSpan={ledgerData?.is_all_accounts ? 7 : 6} className="px-4 py-8 text-center text-slate-500">No posted ledger lines for this account in the selected period.</td>
                    </tr>
                  ) : (
                    ledgerData.entries.map((row, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-2.5 font-mono-num">{formatDate(row.entry_date)}</td>
                        <td className="px-4 py-2.5 font-mono-num font-semibold">{row.entry_number}</td>
                        {ledgerData?.is_all_accounts && (
                          <td className="px-4 py-2.5 font-medium text-slate-800 whitespace-nowrap">
                            {row.account_code} - {row.account_name}
                          </td>
                        )}
                        <td className="px-4 py-2.5">{row.description || row.narration}</td>
                        <td className="px-4 py-2.5 text-right font-mono-num">{row.debit_amount ? formatINR(row.debit_amount) : '-'}</td>
                        <td className="px-4 py-2.5 text-right font-mono-num">{row.credit_amount ? formatINR(row.credit_amount) : '-'}</td>
                        <td className="px-4 py-2.5 text-right font-mono-num font-semibold">{formatINR(row.running_balance)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {mode === 'bank-book' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold text-slate-900">
                Bank Reconciliation Statements ({recons.length})
              </div>
              <div className="md:hidden divide-y divide-slate-100 text-xs">
                {recons.length === 0 ? (
                  <div className="px-4 py-6 text-center text-slate-500">No bank reconciliations created yet.</div>
                ) : (
                  recons.map((rc) => (
                    <div key={rc.reconciliation_id} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono-num font-semibold text-slate-900">
                          {formatDate(rc.statement_start_date)} → {formatDate(rc.statement_end_date)}
                        </span>
                        <StatusLabel status={rc.status} />
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono-num pt-1 border-t border-slate-100">
                        <div><span className="text-slate-400 block text-[10px]">Opening</span>{formatINR(rc.opening_balance)}</div>
                        <div><span className="text-slate-400 block text-[10px]">Closing</span>{formatINR(rc.closing_balance)}</div>
                        <div className="text-right"><span className="text-slate-400 block text-[10px]">Matched</span>{formatINR(rc.matched_total)}</div>
                      </div>
                      {canApproveRecon && rc.status === 'in_progress' && (
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleApproveRecon(rc.reconciliation_id)}
                            className="px-2.5 py-1 text-xs font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700"
                          >
                            Approve
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                    <tr>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5 text-right">Opening</th>
                      <th className="px-4 py-2.5 text-right">Closing</th>
                      <th className="px-4 py-2.5 text-right">Matched</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recons.length === 0 ? (
                      <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-500">No bank reconciliations created yet.</td></tr>
                    ) : (
                      recons.map((rc) => (
                        <tr key={rc.reconciliation_id}>
                          <td className="px-4 py-2.5 font-mono-num">{formatDate(rc.statement_start_date)} → {formatDate(rc.statement_end_date)}</td>
                          <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(rc.opening_balance)}</td>
                          <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(rc.closing_balance)}</td>
                          <td className="px-4 py-2.5 text-right font-mono-num">{formatINR(rc.matched_total)}</td>
                          <td className="px-4 py-2.5"><StatusLabel status={rc.status} /></td>
                          <td className="px-4 py-2.5">
                            {canApproveRecon && rc.status === 'in_progress' && (
                              <button type="button" onClick={() => handleCompleteRecon(rc.reconciliation_id)} className="inline-flex items-center gap-1 text-emerald-700 hover:underline">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Complete
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <Modal open={reconModal} onClose={() => setReconModal(false)} title="Create Bank Reconciliation Statement" size="md">
        <form onSubmit={handleCreateRecon} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Start Date *</label>
              <input type="date" required value={reconForm.statement_start_date} onChange={(e) => setReconForm({ ...reconForm, statement_start_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">End Date *</label>
              <input type="date" required value={reconForm.statement_end_date} onChange={(e) => setReconForm({ ...reconForm, statement_end_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Statement Opening</label>
              <input type="number" step="0.01" value={reconForm.opening_balance} onChange={(e) => setReconForm({ ...reconForm, opening_balance: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Statement Closing</label>
              <input type="number" step="0.01" value={reconForm.closing_balance} onChange={(e) => setReconForm({ ...reconForm, closing_balance: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono-num" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setReconModal(false)} className="px-3.5 py-2 border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-teal-600 text-white font-medium rounded-md">Save Statement</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
