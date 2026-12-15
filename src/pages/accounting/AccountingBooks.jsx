import { useMemo, useState } from 'react';
import { ArrowRightLeft, Download, Printer, CheckCircle2, Plus } from 'lucide-react';
import { useERP } from '../../context/ERPContext.jsx';
import PageHeader from '../../components/ui/PageHeader.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { exportToCSV, formatDate, formatINR, round2, toISODate } from '../../utils/formatters.js';

export default function AccountingBooks({ mode = 'general-ledger' }) {
  const { state, enriched, recordBankTransfer, saveBankAccount, toggleReconcileBankTx } = useERP();

  const [selectedAccountId, setSelectedAccountId] = useState(
    mode === 'cash-book' ? '1001' : mode === 'bank-book' ? '1002' : '1101'
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState(state.customers[0]?.id || '');
  const [selectedVendorId, setSelectedVendorId] = useState(state.vendors[0]?.id || '');
  const [fromDate, setFromDate] = useState('2026-04-01');
  const [toDate, setToDate] = useState('2027-03-31');
  const [transferModal, setTransferModal] = useState(false);
  const [bankModal, setBankModal] = useState(false);

  const [transferForm, setTransferForm] = useState({
    date: toISODate(),
    fromAccountId: '1002',
    toAccountId: '1001',
    amount: 10000,
    referenceNumber: '',
    description: 'Cash withdrawal / Contra transfer',
    branchId: 'BR-JAI',
  });

  const [newBankForm, setNewBankForm] = useState({
    name: '',
    accountType: 'Bank',
    bankName: '',
    accountNumber: '',
    ifsc: '',
    branchId: 'BR-JAI',
    openingBalance: 0,
    status: 'Active',
  });

  const ledgerData = useMemo(() => {
    const entries = [...enriched.journalEntries].sort((a, b) => (a.date > b.date ? 1 : -1));

    if (mode === 'day-book') {
      const filtered = entries.filter((e) => e.date >= fromDate && e.date <= toDate);
      return { title: 'Day Book (Daily Voucher Register)', rows: filtered, opening: 0 };
    }

    if (mode === 'customer-ledger') {
      const cust = state.customers.find((c) => c.id === selectedCustomerId);
      const rows = [];
      let running = Number(cust?.openingBalance || 0);
      entries.forEach((je) => {
        if (je.status === 'Reversed') return;
        (je.lines || []).forEach((l) => {
          if (l.partyType === 'customer' && l.partyId === selectedCustomerId) {
            if (je.date < fromDate) {
              running = round2(running + Number(l.debit || 0) - Number(l.credit || 0));
            } else if (je.date <= toDate) {
              running = round2(running + Number(l.debit || 0) - Number(l.credit || 0));
              rows.push({
                date: je.date,
                voucherNo: je.voucherNo,
                type: je.voucherType,
                narration: je.narration,
                debit: l.debit,
                credit: l.credit,
                balance: running,
              });
            }
          }
        });
      });
      return { title: `Customer Ledger — ${cust?.companyName || cust?.name || ''}`, rows, opening: cust?.openingBalance || 0, closing: running };
    }

    if (mode === 'vendor-ledger') {
      const ven = state.vendors.find((v) => v.id === selectedVendorId);
      const rows = [];
      let running = 0;
      entries.forEach((je) => {
        if (je.status === 'Reversed') return;
        (je.lines || []).forEach((l) => {
          if (l.partyType === 'vendor' && l.partyId === selectedVendorId) {
            if (je.date < fromDate) {
              running = round2(running + Number(l.credit || 0) - Number(l.debit || 0));
            } else if (je.date <= toDate) {
              running = round2(running + Number(l.credit || 0) - Number(l.debit || 0));
              rows.push({
                date: je.date,
                voucherNo: je.voucherNo,
                type: je.voucherType,
                narration: je.narration,
                debit: l.debit,
                credit: l.credit,
                balance: running,
              });
            }
          }
        });
      });
      return { title: `Vendor Ledger — ${ven?.name || ''}`, rows, opening: 0, closing: running };
    }

    // General Ledger / Cash Book / Bank Book
    const targetAccId = mode === 'cash-book' ? '1001' : selectedAccountId;
    const acc = state.chartOfAccounts.find((a) => a.id === targetAccId);
    const isDebitNormal = acc?.normalBalance === 'Debit';
    let running = Number(acc?.openingBalance || 0);
    const rows = [];

    entries.forEach((je) => {
      if (je.status === 'Reversed') return;
      (je.lines || []).forEach((l) => {
        if (l.accountId === targetAccId) {
          const delta = isDebitNormal ? Number(l.debit || 0) - Number(l.credit || 0) : Number(l.credit || 0) - Number(l.debit || 0);
          if (je.date < fromDate) {
            running = round2(running + delta);
          } else if (je.date <= toDate) {
            running = round2(running + delta);
            rows.push({
              date: je.date,
              voucherNo: je.voucherNo,
              type: je.voucherType,
              narration: je.narration,
              debit: l.debit,
              credit: l.credit,
              balance: running,
            });
          }
        }
      });
    });

    const prefix =
      mode === 'cash-book'
        ? 'Cash Book (Cash in Hand)'
        : mode === 'bank-book'
        ? `Bank Book — ${acc?.name || ''}`
        : `General Ledger — ${acc?.code || ''} ${acc?.name || ''}`;

    return { title: prefix, rows, opening: acc?.openingBalance || 0, closing: running, normalBalance: acc?.normalBalance || 'Debit' };
  }, [mode, enriched.journalEntries, state, selectedAccountId, selectedCustomerId, selectedVendorId, fromDate, toDate]);

  const handleExportCSV = () => {
    if (mode === 'day-book') {
      exportToCSV(
        'day_book.csv',
        ['Date', 'Voucher #', 'Type', 'Narration', 'Amount'],
        ledgerData.rows.map((r) => [r.date, r.voucherNo, r.voucherType, r.narration, r.totalAmount])
      );
    } else {
      exportToCSV(
        `${mode}.csv`,
        ['Date', 'Voucher #', 'Type', 'Narration', 'Debit', 'Credit', 'Balance'],
        ledgerData.rows.map((r) => [r.date, r.voucherNo, r.type, r.narration, r.debit, r.credit, r.balance])
      );
    }
  };

  const bankOnlyAccounts = enriched.bankBalances.filter((b) => b.accountType === 'Bank');

  return (
    <div className="space-y-4">
      <PageHeader
        title={ledgerData.title}
        subtitle="Double-entry ledger register with running balance, date filters, print, and CSV export"
        actions={
          <>
            {(mode === 'bank-book' || mode === 'cash-book') && (
              <button
                type="button"
                onClick={() => setTransferModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-teal-600 text-white rounded-md hover:bg-teal-700"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" /> Contra Transfer
              </button>
            )}
            {mode === 'bank-book' && (
              <button
                type="button"
                onClick={() => setBankModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" /> Add Bank Account
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-md"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </>
        }
      />

      {/* Bank Account Balances Strip */}
      {mode === 'bank-book' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 no-print">
          {bankOnlyAccounts.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelectedAccountId(b.id)}
              className={`p-3.5 rounded-lg border text-left transition-colors ${
                selectedAccountId === b.id ? 'bg-teal-50/60 border-teal-500' : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="text-xs font-medium text-slate-600">{b.name}</div>
              <div className="text-base font-semibold font-mono-num text-slate-900 mt-1">{formatINR(b.currentBalance)}</div>
              <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">A/c {b.accountNumber} · {b.ifsc}</div>
            </button>
          ))}
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center gap-3 text-xs no-print">
        {mode === 'general-ledger' && (
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Select Account</label>
            <select value={selectedAccountId} onChange={(e) => setSelectedAccountId(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-md">
              {state.chartOfAccounts.map((a) => (
                <option key={a.id} value={a.id}>{a.code} - {a.name}</option>
              ))}
            </select>
          </div>
        )}
        {mode === 'bank-book' && (
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Bank Account</label>
            <select value={selectedAccountId} onChange={(e) => setSelectedAccountId(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-md">
              {bankOnlyAccounts.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}
        {mode === 'customer-ledger' && (
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Select Customer</label>
            <select value={selectedCustomerId} onChange={(e) => setSelectedCustomerId(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-md">
              {state.customers.map((c) => (
                <option key={c.id} value={c.id}>{c.companyName || c.name}</option>
              ))}
            </select>
          </div>
        )}
        {mode === 'vendor-ledger' && (
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Select Vendor</label>
            <select value={selectedVendorId} onChange={(e) => setSelectedVendorId(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-md">
              {state.vendors.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">From Date</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-md" />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">To Date</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-md" />
        </div>
        {mode !== 'day-book' && (
          <div className="ml-auto flex items-center gap-6">
            <div>
              <span className="text-slate-500 block text-[11px]">Opening Balance</span>
              <span className="font-mono-num font-semibold">{formatINR(ledgerData.opening)}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Closing Balance</span>
              <span className="font-mono-num font-bold text-teal-700">{formatINR(ledgerData.closing)}</span>
            </div>
          </div>
        )}
      </div>

      {/* Ledger Table */}
      <div className="print-container bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {mode === 'day-book' ? (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3.5 py-2.5">Date</th>
                  <th className="px-3.5 py-2.5">Voucher #</th>
                  <th className="px-3.5 py-2.5">Voucher Type</th>
                  <th className="px-3.5 py-2.5">Narration</th>
                  <th className="px-3.5 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgerData.rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-3.5 py-2 font-mono-num">{formatDate(r.date)}</td>
                    <td className="px-3.5 py-2 font-mono-num font-semibold">{r.voucherNo}</td>
                    <td className="px-3.5 py-2">{r.voucherType}</td>
                    <td className="px-3.5 py-2">{r.narration}</td>
                    <td className="px-3.5 py-2 text-right font-mono-num font-semibold">{formatINR(r.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3.5 py-2.5">Date</th>
                  <th className="px-3.5 py-2.5">Voucher #</th>
                  <th className="px-3.5 py-2.5">Type</th>
                  <th className="px-3.5 py-2.5">Particulars</th>
                  <th className="px-3.5 py-2.5 text-right">Debit</th>
                  <th className="px-3.5 py-2.5 text-right">Credit</th>
                  <th className="px-3.5 py-2.5 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="bg-slate-50/50 text-slate-600">
                  <td colSpan={6} className="px-3.5 py-2 font-medium">Opening Balance Brought Forward</td>
                  <td className="px-3.5 py-2 text-right font-mono-num font-semibold">{formatINR(ledgerData.opening)}</td>
                </tr>
                {ledgerData.rows.map((r, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="px-3.5 py-2 font-mono-num whitespace-nowrap">{formatDate(r.date)}</td>
                    <td className="px-3.5 py-2 font-mono-num font-medium">{r.voucherNo}</td>
                    <td className="px-3.5 py-2">{r.type}</td>
                    <td className="px-3.5 py-2">{r.narration}</td>
                    <td className="px-3.5 py-2 text-right font-mono-num">{r.debit > 0 ? formatINR(r.debit) : '-'}</td>
                    <td className="px-3.5 py-2 text-right font-mono-num">{r.credit > 0 ? formatINR(r.credit) : '-'}</td>
                    <td className="px-3.5 py-2 text-right font-mono-num font-semibold">{formatINR(r.balance)}</td>
                  </tr>
                ))}
                {ledgerData.rows.length === 0 && (
                  <tr><td colSpan={7} className="px-3.5 py-8 text-center text-slate-500">No transactions in selected date range.</td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Bank Reconciliation Demo Section on Bank Book */}
      {mode === 'bank-book' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden no-print">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Contra Transfers & Bank Reconciliation (Demo)</h3>
              <p className="text-[11px] text-slate-500">Click status to mark inter-bank transfers and cash deposits as reconciled</p>
            </div>
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-3.5 py-2">Date</th>
                <th className="px-3.5 py-2">Ref #</th>
                <th className="px-3.5 py-2">Description</th>
                <th className="px-3.5 py-2 text-right">Amount</th>
                <th className="px-3.5 py-2 text-right">Reconciliation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {enriched.bankTransactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="px-3.5 py-2 font-mono-num">{formatDate(tx.date)}</td>
                  <td className="px-3.5 py-2 font-mono-num">{tx.referenceNumber}</td>
                  <td className="px-3.5 py-2">{tx.description}</td>
                  <td className="px-3.5 py-2 text-right font-mono-num font-medium">{formatINR(tx.amount)}</td>
                  <td className="px-3.5 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => toggleReconcileBankTx(tx.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border ${
                        tx.reconciled
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-amber-50 border-amber-200 text-amber-700'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {tx.reconciled ? 'Reconciled' : 'Pending BRS'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Contra Transfer Modal */}
      <Modal
        open={transferModal}
        onClose={() => setTransferModal(false)}
        title="Post Contra / Bank Transfer"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setTransferModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">Cancel</button>
            <button
              type="button"
              onClick={() => {
                recordBankTransfer(transferForm);
                setTransferModal(false);
              }}
              className="px-3.5 py-1.5 text-xs font-medium bg-teal-600 text-white rounded"
            >
              Post Contra
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div><label className="block font-medium mb-1">Date</label><input type="date" value={transferForm.date} onChange={(e) => setTransferForm({ ...transferForm, date: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded" /></div>
          <div><label className="block font-medium mb-1">From Account</label><select value={transferForm.fromAccountId} onChange={(e) => setTransferForm({ ...transferForm, fromAccountId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded">{state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
          <div><label className="block font-medium mb-1">To Account</label><select value={transferForm.toAccountId} onChange={(e) => setTransferForm({ ...transferForm, toAccountId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded">{state.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
          <div><label className="block font-medium mb-1">Amount (INR)</label><input type="number" min="1" value={transferForm.amount} onChange={(e) => setTransferForm({ ...transferForm, amount: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" /></div>
          <div><label className="block font-medium mb-1">Reference #</label><input value={transferForm.referenceNumber} onChange={(e) => setTransferForm({ ...transferForm, referenceNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" /></div>
          <div><label className="block font-medium mb-1">Narration</label><input value={transferForm.description} onChange={(e) => setTransferForm({ ...transferForm, description: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded" /></div>
        </div>
      </Modal>

      {/* Add Bank Account Modal */}
      <Modal
        open={bankModal}
        onClose={() => setBankModal(false)}
        title="Add Bank Account"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setBankModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!newBankForm.name) return;
                saveBankAccount(newBankForm);
                setBankModal(false);
              }}
              className="px-3.5 py-1.5 text-xs font-medium bg-teal-600 text-white rounded"
            >
              Save Account
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div><label className="block font-medium mb-1">Account Display Name *</label><input value={newBankForm.name} onChange={(e) => setNewBankForm({ ...newBankForm, name: e.target.value })} placeholder="e.g. Axis Bank - Udaipur" className="w-full px-3 py-2 border border-slate-300 rounded" /></div>
          <div><label className="block font-medium mb-1">Bank Name</label><input value={newBankForm.bankName} onChange={(e) => setNewBankForm({ ...newBankForm, bankName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded" /></div>
          <div><label className="block font-medium mb-1">Account Number</label><input value={newBankForm.accountNumber} onChange={(e) => setNewBankForm({ ...newBankForm, accountNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" /></div>
          <div><label className="block font-medium mb-1">IFSC Code</label><input value={newBankForm.ifsc} onChange={(e) => setNewBankForm({ ...newBankForm, ifsc: e.target.value.toUpperCase() })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" /></div>
          <div><label className="block font-medium mb-1">Opening Balance (INR)</label><input type="number" value={newBankForm.openingBalance} onChange={(e) => setNewBankForm({ ...newBankForm, openingBalance: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded font-mono-num" /></div>
        </div>
      </Modal>
    </div>
  );
}
