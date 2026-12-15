import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { buildDemoData } from '../data/demoData.js';
import {
  buildBankTransferJournal,
  buildCommissionJournal,
  buildCreditNoteJournal,
  buildCustomerReceiptJournal,
  buildDebitNoteJournal,
  buildExpenseJournal,
  buildPurchaseBillJournal,
  buildRefundJournal,
  buildSalesInvoiceJournal,
  buildVendorPaymentJournal,
  computeFinancialStatements,
  createBalancedEntry,
  validateJournalLines,
} from '../services/accountingEngine.js';
import { clearERPState, loadERPState, saveERPState } from '../services/storageService.js';
import { generateId, round2, toISODate } from '../utils/formatters.js';
import { calculateDocumentTotals } from '../utils/taxEngine.js';

const ERPContext = createContext(null);

export function ERPProvider({ children }) {
  const [state, setState] = useState(() => {
    const saved = loadERPState();
    return saved && saved.company ? saved : buildDemoData();
  });

  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    saveERPState(state);
  }, [state]);

  const showToast = (message, type = 'success') => {
    const id = generateId('TST');
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const dismissToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const activeUser = useMemo(
    () => state.users.find((u) => u.id === state.activeUserId) || state.users[0],
    [state.users, state.activeUserId]
  );

  const appendAudit = (draft, module, action, details = '') => {
    const now = new Date();
    const stamp = `${toISODate(now)} ${now.toTimeString().slice(0, 8)}`;
    const user = draft.users.find((u) => u.id === draft.activeUserId)?.name || 'System User';
    return [
      { id: generateId('AUD'), timestamp: stamp, user, module, action, details },
      ...(draft.auditLogs || []),
    ].slice(0, 200);
  };

  const nextDocNumber = (list, field, prefix) => {
    const count = list.length + 1;
    const seq = String(count).padStart(3, '0');
    const candidate = `${prefix}${seq}`;
    const exists = list.some((x) => x[field] === candidate);
    return exists ? `${prefix}${String(Date.now()).slice(-4)}` : candidate;
  };

  // Enriched computed collections (Single Source of Truth)
  const enriched = useMemo(() => {
    const today = toISODate();
    const branchFilter = (item) =>
      state.activeBranchId === 'ALL' || !item.branchId || item.branchId === state.activeBranchId;

    const invoicesWithBalance = state.salesInvoices.filter(branchFilter).map((inv) => {
      const receipts = state.customerReceipts.filter((r) => r.invoiceId === inv.id);
      const credits = state.creditNotes.filter((c) => c.invoiceId === inv.id && c.status !== 'Cancelled');
      const paidAmount = round2(receipts.reduce((s, r) => s + Number(r.amount || 0), 0));
      const creditedAmount = round2(credits.reduce((s, c) => s + Number(c.grandTotal || 0), 0));
      const outstanding =
        inv.status === 'Cancelled' || inv.status === 'Draft'
          ? 0
          : round2(Math.max(0, Number(inv.grandTotal || 0) - paidAmount - creditedAmount));

      let derivedStatus = inv.status;
      if (inv.status !== 'Draft' && inv.status !== 'Cancelled') {
        if (outstanding <= 0.5) derivedStatus = 'Paid';
        else if (paidAmount > 0) derivedStatus = inv.dueDate && inv.dueDate < today ? 'Overdue' : 'Partially Paid';
        else if (inv.dueDate && inv.dueDate < today) derivedStatus = 'Overdue';
        else derivedStatus = 'Unpaid';
      }

      const customer = state.customers.find((c) => c.id === inv.customerId);
      return {
        ...inv,
        customerName: customer?.companyName || customer?.name || 'Unknown Customer',
        paidAmount,
        creditedAmount,
        outstanding,
        status: derivedStatus,
      };
    });

    const billsWithBalance = state.purchaseBills.filter(branchFilter).map((bill) => {
      const payments = state.vendorPayments.filter((p) => p.billId === bill.id);
      const debits = state.debitNotes.filter((d) => d.billId === bill.id && d.status !== 'Cancelled');
      const paidAmount = round2(payments.reduce((s, p) => s + Number(p.amount || 0), 0));
      const debitedAmount = round2(debits.reduce((s, d) => s + Number(d.grandTotal || 0), 0));
      const netPayable = Number(bill.netPayableAfterTds ?? bill.grandTotal ?? 0);
      const outstanding =
        bill.status === 'Cancelled' || bill.status === 'Draft'
          ? 0
          : round2(Math.max(0, netPayable - paidAmount - debitedAmount));

      let derivedStatus = bill.status;
      if (bill.status !== 'Draft' && bill.status !== 'Cancelled') {
        if (outstanding <= 0.5) derivedStatus = 'Paid';
        else if (paidAmount > 0) derivedStatus = bill.dueDate && bill.dueDate < today ? 'Overdue' : 'Partially Paid';
        else if (bill.dueDate && bill.dueDate < today) derivedStatus = 'Overdue';
        else derivedStatus = 'Unpaid';
      }

      const vendor = state.vendors.find((v) => v.id === bill.vendorId);
      return {
        ...bill,
        vendorName: vendor?.name || 'Unknown Vendor',
        paidAmount,
        debitedAmount,
        outstanding,
        status: derivedStatus,
      };
    });

    const bookingsEnriched = state.bookings.filter(branchFilter).map((bkg) => {
      const customer = state.customers.find((c) => c.id === bkg.customerId);
      const vendor = state.vendors.find((v) => v.id === bkg.vendorId);
      const linkedInvoices = invoicesWithBalance.filter((i) => i.bookingId === bkg.id && i.status !== 'Cancelled');
      const linkedBills = billsWithBalance.filter((b) => b.bookingId === bkg.id && b.status !== 'Cancelled');
      const linkedReceipts = state.customerReceipts.filter((r) => r.bookingId === bkg.id);
      const linkedCommissions = state.commissions.filter((c) => c.bookingId === bkg.id);

      const totalSelling = round2(Number(bkg.sellingPrice || 0) - Number(bkg.discount || 0));
      const amountReceived = round2(linkedReceipts.reduce((s, r) => s + Number(r.amount || 0), 0));
      const invoicedTotal = round2(linkedInvoices.reduce((s, i) => s + Number(i.grandTotal || 0), 0));
      const targetCollectible = invoicedTotal > 0 ? invoicedTotal : totalSelling;
      const balanceAmount = bkg.status === 'Cancelled' ? 0 : round2(Math.max(0, targetCollectible - amountReceived));

      const vendorCommIncome = round2(
        linkedCommissions
          .filter((c) => c.direction === 'Receivable')
          .reduce((s, c) => s + Number(c.amount || 0), 0)
      );
      const agentCommCost = round2(
        linkedCommissions
          .filter((c) => c.direction === 'Payable')
          .reduce((s, c) => s + Number(c.amount || 0), 0)
      );

      // Gross booking margin = (Selling - Discount - Vendor Cost) + Vendor Commission - Agent Commission
      const grossMargin = round2(
        totalSelling - Number(bkg.vendorCost || 0) + vendorCommIncome - agentCommCost
      );

      return {
        ...bkg,
        customerName: customer?.companyName || customer?.name || 'Unknown Customer',
        vendorName: vendor?.name || 'Unknown Vendor',
        amountReceived,
        balanceAmount,
        expectedProfit: grossMargin,
        invoicedTotal,
        hasInvoice: linkedInvoices.length > 0,
        hasBill: linkedBills.length > 0,
      };
    });

    const customersEnriched = state.customers.map((c) => {
      const custInvoices = invoicesWithBalance.filter((i) => i.customerId === c.id && i.status !== 'Draft' && i.status !== 'Cancelled');
      const custReceipts = state.customerReceipts.filter((r) => r.customerId === c.id);
      const custCredits = state.creditNotes.filter((cn) => cn.customerId === c.id && cn.status !== 'Cancelled');
      const custRefunds = state.refunds.filter((rf) => rf.refundType === 'Customer Refund' && rf.partyId === c.id && rf.status === 'Processed');

      const totalBilled = round2(custInvoices.reduce((s, i) => s + Number(i.grandTotal || 0), 0));
      const totalReceived = round2(custReceipts.reduce((s, r) => s + Number(r.amount || 0), 0));
      const totalCredited = round2(custCredits.reduce((s, cn) => s + Number(cn.grandTotal || 0), 0));
      const totalRefunded = round2(custRefunds.reduce((s, rf) => s + Number(rf.netRefundAmount || 0), 0));
      const outstanding = round2(Number(c.openingBalance || 0) + totalBilled - totalReceived - totalCredited + totalRefunded);
      const txCount =
        state.bookings.filter((b) => b.customerId === c.id).length +
        custInvoices.length +
        custReceipts.length;

      return {
        ...c,
        totalBilled,
        totalReceived,
        outstanding,
        hasTransactions: txCount > 0,
      };
    });

    const vendorsEnriched = state.vendors.map((v) => {
      const venBills = billsWithBalance.filter((b) => b.vendorId === v.id && b.status !== 'Draft' && b.status !== 'Cancelled');
      const venPayments = state.vendorPayments.filter((p) => p.vendorId === v.id);
      const venDebits = state.debitNotes.filter((dn) => dn.vendorId === v.id && dn.status !== 'Cancelled');

      const totalBilled = round2(venBills.reduce((s, b) => s + Number(b.netPayableAfterTds ?? b.grandTotal ?? 0), 0));
      const totalPaid = round2(venPayments.reduce((s, p) => s + Number(p.amount || 0), 0));
      const totalDebited = round2(venDebits.reduce((s, dn) => s + Number(dn.grandTotal || 0), 0));
      const outstanding = round2(Number(v.openingBalance || 0) + totalBilled - totalPaid - totalDebited);
      const txCount =
        state.bookings.filter((b) => b.vendorId === v.id).length +
        venBills.length +
        venPayments.length;

      return {
        ...v,
        totalBilled,
        totalPaid,
        outstanding,
        hasTransactions: txCount > 0,
      };
    });

    const filteredJournal = state.journalEntries.filter(branchFilter);
    const statements = computeFinancialStatements(state.chartOfAccounts, filteredJournal);

    const bankBalances = state.bankAccounts.map((acc) => {
      const ledgerAcc = statements.balances.find((b) => b.id === acc.id);
      return {
        ...acc,
        currentBalance: ledgerAcc ? ledgerAcc.netBalance : acc.openingBalance,
      };
    });

    return {
      invoices: invoicesWithBalance,
      bills: billsWithBalance,
      bookings: bookingsEnriched,
      customers: customersEnriched,
      vendors: vendorsEnriched,
      journalEntries: filteredJournal,
      statements,
      bankBalances,
      quotations: state.quotations.filter(branchFilter),
      receipts: state.customerReceipts.filter(branchFilter),
      payments: state.vendorPayments.filter(branchFilter),
      expenses: state.expenses.filter(branchFilter),
      commissions: state.commissions.filter(branchFilter),
      creditNotes: state.creditNotes.filter(branchFilter),
      debitNotes: state.debitNotes.filter(branchFilter),
      refunds: state.refunds.filter(branchFilter),
      bankTransactions: state.bankTransactions.filter(branchFilter),
    };
  }, [state]);

  // --- CRUD & WORKFLOW ACTIONS ---

  const setActiveBranchId = (branchId) => setState((prev) => ({ ...prev, activeBranchId: branchId }));
  const setActiveFinancialYear = (fy) => setState((prev) => ({ ...prev, activeFinancialYear: fy }));
  const setActiveUserId = (userId) => setState((prev) => ({ ...prev, activeUserId: userId }));

  // Customers
  const saveCustomer = (customerData, options = {}) => {
    const isEdit = Boolean(customerData.id);
    const id = isEdit ? customerData.id : generateId('CUS');
    const record = { ...customerData, id };

    setState((prev) => {
      const customers = isEdit
        ? prev.customers.map((c) => (c.id === id ? record : c))
        : [record, ...prev.customers];
      return {
        ...prev,
        customers,
        auditLogs: appendAudit(prev, 'Customers', isEdit ? `Updated customer ${record.name}` : `Created customer ${record.name}`),
      };
    });
    if (!options.silent) {
      showToast(isEdit ? 'Customer updated successfully' : 'Customer created successfully');
    }
    return record;
  };

  const deleteOrDeactivateCustomer = (customerId) => {
    const target = enriched.customers.find((c) => c.id === customerId);
    if (!target) return;
    if (target.hasTransactions) {
      setState((prev) => ({
        ...prev,
        customers: prev.customers.map((c) => (c.id === customerId ? { ...c, status: 'Inactive' } : c)),
        auditLogs: appendAudit(prev, 'Customers', `Deactivated customer ${target.name}`, 'Linked to financial transactions'),
      }));
      showToast(`${target.name} has linked transactions and was marked Inactive instead of deleting.`, 'info');
    } else {
      setState((prev) => ({
        ...prev,
        customers: prev.customers.filter((c) => c.id !== customerId),
        auditLogs: appendAudit(prev, 'Customers', `Deleted customer ${target.name}`),
      }));
      showToast(`Customer ${target.name} deleted.`);
    }
  };

  // Vendors
  const saveVendor = (vendorData) => {
    const isEdit = Boolean(vendorData.id);
    setState((prev) => {
      const id = isEdit ? vendorData.id : generateId('VEN');
      const record = { ...vendorData, id };
      const vendors = isEdit
        ? prev.vendors.map((v) => (v.id === id ? record : v))
        : [record, ...prev.vendors];
      return {
        ...prev,
        vendors,
        auditLogs: appendAudit(prev, 'Vendors', isEdit ? `Updated vendor ${record.name}` : `Created vendor ${record.name}`),
      };
    });
    showToast(isEdit ? 'Vendor updated successfully' : 'Vendor created successfully');
  };

  const deleteOrDeactivateVendor = (vendorId) => {
    const target = enriched.vendors.find((v) => v.id === vendorId);
    if (!target) return;
    if (target.hasTransactions) {
      setState((prev) => ({
        ...prev,
        vendors: prev.vendors.map((v) => (v.id === vendorId ? { ...v, status: 'Inactive' } : v)),
        auditLogs: appendAudit(prev, 'Vendors', `Deactivated vendor ${target.name}`, 'Linked to transactions'),
      }));
      showToast(`${target.name} has linked transactions and was marked Inactive instead of deleting.`, 'info');
    } else {
      setState((prev) => ({
        ...prev,
        vendors: prev.vendors.filter((v) => v.id !== vendorId),
        auditLogs: appendAudit(prev, 'Vendors', `Deleted vendor ${target.name}`),
      }));
      showToast(`Vendor ${target.name} deleted.`);
    }
  };

  // Employees & Agents
  const saveEmployeeAgent = (data) => {
    const isEdit = Boolean(data.id);
    setState((prev) => {
      const id = isEdit ? data.id : generateId('EMP');
      const record = { ...data, id };
      const employeesAgents = isEdit
        ? prev.employeesAgents.map((e) => (e.id === id ? record : e))
        : [record, ...prev.employeesAgents];
      return {
        ...prev,
        employeesAgents,
        auditLogs: appendAudit(prev, 'Employees & Agents', isEdit ? `Updated ${record.name}` : `Added ${record.name}`),
      };
    });
    showToast(isEdit ? 'Staff/Agent record updated' : 'Staff/Agent record added');
  };

  const toggleEmployeeAgentStatus = (id) => {
    setState((prev) => ({
      ...prev,
      employeesAgents: prev.employeesAgents.map((e) =>
        e.id === id ? { ...e, status: e.status === 'Active' ? 'Inactive' : 'Active' } : e
      ),
    }));
    showToast('Status updated');
  };

  // Chart of Accounts
  const saveAccount = (accData) => {
    const isEdit = Boolean(accData.id);
    setState((prev) => {
      const id = isEdit ? accData.id : String(1000 + prev.chartOfAccounts.length + Math.floor(Math.random() * 900));
      const normalBalance = accData.type === 'Asset' || accData.type === 'Expense' ? 'Debit' : 'Credit';
      const record = { ...accData, id, normalBalance, isSystem: accData.isSystem || false };
      const chartOfAccounts = isEdit
        ? prev.chartOfAccounts.map((a) => (a.id === id ? record : a))
        : [...prev.chartOfAccounts, record];
      return {
        ...prev,
        chartOfAccounts,
        auditLogs: appendAudit(prev, 'Chart of Accounts', isEdit ? `Updated account ${record.name}` : `Created account ${record.name}`),
      };
    });
    showToast(isEdit ? 'Account updated' : 'Account created');
  };

  // Bookings
  const saveBooking = (bkgData) => {
    const isEdit = Boolean(bkgData.id);
    const id = isEdit ? bkgData.id : generateId('BKG');
    const bookingNumber = isEdit
      ? bkgData.bookingNumber
      : bkgData.bookingNumber || nextDocNumber(state.bookings, 'bookingNumber', state.numberSeries.bookingPrefix + '26');
    const savedRecord = { ...bkgData, id, bookingNumber };

    setState((prev) => {
      const bookings = isEdit
        ? prev.bookings.map((b) => (b.id === id ? savedRecord : b))
        : [savedRecord, ...prev.bookings];
      return {
        ...prev,
        bookings,
        auditLogs: appendAudit(prev, 'Bookings', isEdit ? `Updated booking ${bookingNumber}` : `Created booking ${bookingNumber}`),
      };
    });
    showToast(isEdit ? 'Booking updated' : 'Booking created');
    return savedRecord;
  };

  const cancelBooking = (bookingId, reason = 'Cancelled by user') => {
    setState((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) =>
        b.id === bookingId ? { ...b, status: 'Cancelled', notes: `${b.notes ? b.notes + ' | ' : ''}Cancelled: ${reason}` } : b
      ),
      auditLogs: appendAudit(prev, 'Bookings', `Cancelled booking ${bookingId}`, reason),
    }));
    showToast('Booking marked as Cancelled', 'info');
  };

  // Quotations
  const saveQuotation = (qtnData) => {
    const isEdit = Boolean(qtnData.id);
    setState((prev) => {
      const id = isEdit ? qtnData.id : generateId('QTN');
      const quotationNumber = isEdit
        ? qtnData.quotationNumber
        : qtnData.quotationNumber || nextDocNumber(prev.quotations, 'quotationNumber', prev.numberSeries.quotationPrefix + '26');
      const record = { ...qtnData, id, quotationNumber };
      const quotations = isEdit
        ? prev.quotations.map((q) => (q.id === id ? record : q))
        : [record, ...prev.quotations];
      return {
        ...prev,
        quotations,
        auditLogs: appendAudit(prev, 'Quotations', isEdit ? `Updated quotation ${quotationNumber}` : `Created quotation ${quotationNumber}`),
      };
    });
    showToast(isEdit ? 'Quotation updated' : 'Quotation saved');
  };

  const deleteQuotationDraft = (quotationId) => {
    const target = state.quotations.find((q) => q.id === quotationId);
    if (!target || target.status === 'Converted') {
      showToast('Converted quotations cannot be deleted.', 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      quotations: prev.quotations.filter((q) => q.id !== quotationId),
      auditLogs: appendAudit(prev, 'Quotations', `Deleted quotation ${target.quotationNumber}`),
    }));
    showToast(`Quotation ${target.quotationNumber} deleted.`);
  };

  const updateQuotationStatus = (quotationId, status) => {
    setState((prev) => ({
      ...prev,
      quotations: prev.quotations.map((q) => (q.id === quotationId ? { ...q, status } : q)),
      auditLogs: appendAudit(prev, 'Quotations', `Marked quotation ${quotationId} as ${status}`),
    }));
    showToast(`Quotation marked as ${status}`);
  };

  const convertQuotationToBooking = (quotationId) => {
    const q = state.quotations.find((item) => item.id === quotationId);
    if (!q) return null;
    if (q.status === 'Converted' && q.convertedBookingId) {
      showToast('This quotation is already converted to a booking.', 'error');
      return q.convertedBookingId;
    }
    const newBkgId = generateId('BKG');
    setState((prev) => {
      const bookingNumber = nextDocNumber(prev.bookings, 'bookingNumber', prev.numberSeries.bookingPrefix + '26');
      const newBooking = {
        id: newBkgId,
        bookingNumber,
        bookingDate: toISODate(),
        customerId: q.customerId,
        branchId: q.branchId || 'BR-JAI',
        category: q.category,
        destination: q.destination,
        departureLocation: 'Jaipur',
        travelStartDate: q.travelStartDate,
        returnDate: q.returnDate,
        adults: q.adults || 2,
        children: q.children || 0,
        passengers: [],
        vendorId: prev.vendors[0]?.id || 'VEN-01',
        vendorRef: `QTN-${q.quotationNumber}`,
        status: 'Confirmed',
        sellingPrice: Number(q.sellingPrice || 0),
        vendorCost: Number(q.vendorCost || 0),
        serviceCharges: 0,
        discount: Number(q.discount || 0),
        gstRate: Number(q.gstRate || 5),
        applyTcs: Boolean(q.applyTcs),
        tcsRate: Number(q.tcsRate || 0),
        services: [
          {
            category: q.category,
            description: `${q.category} - ${q.destination}`,
            sac: prev.gstConfig.categoryRates[q.category]?.sac || '998554',
            qty: 1,
            rate: Number(q.sellingPrice || 0),
            vendorCost: Number(q.vendorCost || 0),
            gstRate: Number(q.gstRate || 5),
          },
        ],
        assignedTo: prev.employeesAgents[2]?.id || 'EMP-03',
        notes: `Converted from Quotation ${q.quotationNumber}. ${q.notes || ''}`,
      };
      return {
        ...prev,
        bookings: [newBooking, ...prev.bookings],
        quotations: prev.quotations.map((item) =>
          item.id === quotationId ? { ...item, status: 'Converted', convertedBookingId: newBkgId } : item
        ),
        auditLogs: appendAudit(prev, 'Quotations', `Converted ${q.quotationNumber} to Booking ${bookingNumber}`),
      };
    });
    showToast(`Quotation ${q.quotationNumber} converted into Confirmed Booking`);
    return newBkgId;
  };

  // Sales Invoices
  const saveSalesInvoice = (invData) => {
    if (invData.bookingId && !invData.id) {
      const existing = state.salesInvoices.find(
        (i) => i.bookingId === invData.bookingId && i.status !== 'Cancelled'
      );
      if (existing) {
        showToast(`Booking already has invoice ${existing.invoiceNumber}. Prevented duplicate.`, 'error');
        return null;
      }
    }

    const isEdit = Boolean(invData.id);
    const cust = state.customers.find((c) => c.id === invData.customerId);
    const placeOfSupplyCode = invData.placeOfSupplyCode || cust?.stateCode || state.company.stateCode;
    const calc = calculateDocumentTotals({
      items: invData.items,
      companyStateCode: state.company.stateCode,
      placeOfSupplyCode,
      applyTcs: Boolean(invData.applyTcs),
      tcsRate: Number(invData.tcsRate || 0),
      tcsConfig: state.tcsConfig,
    });

    const id = isEdit ? invData.id : generateId('INV');
    const invoiceNumber = isEdit
      ? invData.invoiceNumber
      : invData.invoiceNumber || nextDocNumber(state.salesInvoices, 'invoiceNumber', state.numberSeries.invoicePrefix);

    const createdOrUpdated = {
      ...invData,
      id,
      invoiceNumber,
      placeOfSupplyCode,
      placeOfSupply: cust?.state || 'Rajasthan',
      ...calc,
    };

    const je =
      createdOrUpdated.status !== 'Draft' && createdOrUpdated.status !== 'Cancelled'
        ? buildSalesInvoiceJournal(createdOrUpdated, cust?.companyName || cust?.name || 'Customer')
        : null;

    setState((prev) => {
      const salesInvoices = isEdit
        ? prev.salesInvoices.map((i) => (i.id === id ? createdOrUpdated : i))
        : [createdOrUpdated, ...prev.salesInvoices];

      let journalEntries = prev.journalEntries;
      if (je) {
        const existsJe = journalEntries.some((j) => j.id === je.id);
        journalEntries = existsJe
          ? journalEntries.map((j) => (j.id === je.id ? je : j))
          : [je, ...journalEntries];
      }

      return {
        ...prev,
        salesInvoices,
        journalEntries,
        auditLogs: appendAudit(
          prev,
          'Sales Invoices',
          `${isEdit ? 'Updated' : 'Created'} Invoice ${invoiceNumber} (${createdOrUpdated.status})`
        ),
      };
    });

    showToast(isEdit ? 'Sales Invoice updated' : 'Sales Invoice saved');
    return createdOrUpdated;
  };

  const generateInvoiceFromBooking = (bookingId) => {
    const bkg = state.bookings.find((b) => b.id === bookingId);
    if (!bkg) return null;
    const dup = state.salesInvoices.find((i) => i.bookingId === bookingId && i.status !== 'Cancelled');
    if (dup) {
      showToast(`Invoice ${dup.invoiceNumber} already exists for this booking.`, 'error');
      return dup;
    }
    const cust = state.customers.find((c) => c.id === bkg.customerId);
    const items =
      bkg.services && bkg.services.length > 0
        ? bkg.services.map((s, idx) => ({
            description: s.description,
            sac: s.sac || '998554',
            qty: Number(s.qty || 1),
            rate: Number(s.rate || 0),
            discount: idx === 0 ? Number(bkg.discount || 0) : 0,
            gstRate: Number(s.gstRate ?? bkg.gstRate ?? 5),
          }))
        : [
            {
              description: `${bkg.category} - ${bkg.destination}`,
              sac: state.gstConfig.categoryRates[bkg.category]?.sac || '998554',
              qty: 1,
              rate: Number(bkg.sellingPrice || 0),
              discount: Number(bkg.discount || 0),
              gstRate: Number(bkg.gstRate ?? 5),
            },
          ];

    return saveSalesInvoice({
      invoiceDate: toISODate(),
      dueDate: toISODate(new Date(Date.now() + 15 * 86400000)),
      customerId: bkg.customerId,
      bookingId: bkg.id,
      branchId: bkg.branchId || 'BR-JAI',
      placeOfSupplyCode: cust?.stateCode || state.company.stateCode,
      applyTcs: Boolean(bkg.applyTcs),
      tcsRate: Number(bkg.tcsRate || 0),
      status: 'Unpaid',
      items,
    });
  };

  const deleteDraftInvoice = (invoiceId) => {
    const inv = state.salesInvoices.find((i) => i.id === invoiceId);
    if (!inv || inv.status !== 'Draft') {
      showToast('Only Draft invoices can be deleted. Use Cancel for posted invoices.', 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      salesInvoices: prev.salesInvoices.filter((i) => i.id !== invoiceId),
      auditLogs: appendAudit(prev, 'Sales Invoices', `Deleted draft invoice ${inv.invoiceNumber}`),
    }));
    showToast(`Draft invoice ${inv.invoiceNumber} deleted.`);
  };

  const cancelSalesInvoice = (invoiceId, reason) => {
    const inv = state.salesInvoices.find((i) => i.id === invoiceId);
    if (!inv || inv.status === 'Cancelled') return;
    setState((prev) => {
      const cust = prev.customers.find((c) => c.id === inv.customerId);
      const originalJeId = `JE-INV-${inv.id}`;
      const hasOriginalJe = prev.journalEntries.some((j) => j.id === originalJeId);
      let journalEntries = prev.journalEntries;

      if (hasOriginalJe) {
        const revJe = createBalancedEntry({
          id: `JE-REV-INV-${inv.id}`,
          voucherNo: `REV-${inv.invoiceNumber}`,
          date: toISODate(),
          voucherType: 'Journal',
          narration: `Reversal of cancelled Sales Invoice ${inv.invoiceNumber}: ${reason}`,
          referenceType: 'SalesInvoiceCancel',
          referenceId: inv.id,
          referenceNumber: inv.invoiceNumber,
          branchId: inv.branchId || 'BR-JAI',
          lines: [
            { accountId: '4001', accountName: 'Travel Package & Sales Revenue', debit: round2(inv.taxableAmount), credit: 0 },
            ...(inv.totalGst > 0 ? [{ accountId: '2002', accountName: 'Output GST Payable', debit: round2(inv.totalGst), credit: 0 }] : []),
            ...(inv.tcsAmount > 0 ? [{ accountId: '2003', accountName: 'TCS Payable (Sec 206C)', debit: round2(inv.tcsAmount), credit: 0 }] : []),
            {
              accountId: '1101',
              accountName: 'Accounts Receivable',
              debit: 0,
              credit: round2(inv.grandTotal),
              partyId: inv.customerId,
              partyType: 'customer',
              partyName: cust?.companyName || cust?.name,
            },
          ],
        });
        journalEntries = [revJe, ...journalEntries];
      }

      return {
        ...prev,
        salesInvoices: prev.salesInvoices.map((i) =>
          i.id === invoiceId ? { ...i, status: 'Cancelled', cancelReason: reason } : i
        ),
        journalEntries,
        auditLogs: appendAudit(prev, 'Sales Invoices', `Cancelled Invoice ${inv.invoiceNumber}`, reason),
      };
    });
    showToast(`Invoice ${inv.invoiceNumber} cancelled with accounting reversal.`, 'info');
  };

  // Purchase Bills
  const savePurchaseBill = (billData) => {
    if (billData.bookingId && !billData.id) {
      const existing = state.purchaseBills.find(
        (b) => b.bookingId === billData.bookingId && b.status !== 'Cancelled'
      );
      if (existing) {
        showToast(`Booking already has purchase bill ${existing.billNumber}.`, 'error');
        return null;
      }
    }

    const isEdit = Boolean(billData.id);
    const ven = state.vendors.find((v) => v.id === billData.vendorId);
    const placeOfSupplyCode = billData.placeOfSupplyCode || ven?.stateCode || state.company.stateCode;
    const calc = calculateDocumentTotals({
      items: billData.items,
      companyStateCode: state.company.stateCode,
      placeOfSupplyCode,
      applyTcs: false,
      tdsRate: Number(billData.tdsRate ?? ven?.tdsRate ?? 0),
    });

    const id = isEdit ? billData.id : generateId('PB');
    const billNumber = isEdit
      ? billData.billNumber
      : billData.billNumber || nextDocNumber(state.purchaseBills, 'billNumber', state.numberSeries.billPrefix);

    const savedBill = {
      ...billData,
      id,
      billNumber,
      placeOfSupplyCode,
      ...calc,
    };

    const je =
      savedBill.status !== 'Draft' && savedBill.status !== 'Cancelled'
        ? buildPurchaseBillJournal(savedBill, ven?.name || 'Vendor')
        : null;

    setState((prev) => {
      const purchaseBills = isEdit
        ? prev.purchaseBills.map((b) => (b.id === id ? savedBill : b))
        : [savedBill, ...prev.purchaseBills];

      let journalEntries = prev.journalEntries;
      if (je) {
        const existsJe = journalEntries.some((j) => j.id === je.id);
        journalEntries = existsJe
          ? journalEntries.map((j) => (j.id === je.id ? je : j))
          : [je, ...journalEntries];
      }

      return {
        ...prev,
        purchaseBills,
        journalEntries,
        auditLogs: appendAudit(prev, 'Purchase Bills', `${isEdit ? 'Updated' : 'Created'} Bill ${billNumber}`),
      };
    });

    showToast(isEdit ? 'Purchase Bill updated' : 'Purchase Bill saved');
    return savedBill;
  };

  const generateBillFromBooking = (bookingId) => {
    const bkg = state.bookings.find((b) => b.id === bookingId);
    if (!bkg) return null;
    const dup = state.purchaseBills.find((b) => b.bookingId === bookingId && b.status !== 'Cancelled');
    if (dup) {
      showToast(`Purchase Bill ${dup.billNumber} already exists for this booking.`, 'error');
      return dup;
    }
    const ven = state.vendors.find((v) => v.id === bkg.vendorId);
    return savePurchaseBill({
      billDate: toISODate(),
      dueDate: toISODate(new Date(Date.now() + 15 * 86400000)),
      vendorId: bkg.vendorId,
      vendorInvoiceNumber: bkg.vendorRef || `VINV-${bkg.bookingNumber}`,
      bookingId: bkg.id,
      branchId: bkg.branchId || 'BR-JAI',
      tdsRate: ven?.tdsRate || 0,
      status: 'Unpaid',
      items: [
        {
          description: `${bkg.category} B2B Supplier Cost (${bkg.destination})`,
          sac: state.gstConfig.categoryRates[bkg.category]?.sac || '998554',
          qty: 1,
          rate: Number(bkg.vendorCost || 0),
          discount: 0,
          gstRate: Number(bkg.gstRate ?? 5),
        },
      ],
    });
  };

  const deleteDraftBill = (billId) => {
    const bill = state.purchaseBills.find((b) => b.id === billId);
    if (!bill || bill.status !== 'Draft') {
      showToast('Only Draft purchase bills can be deleted.', 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      purchaseBills: prev.purchaseBills.filter((b) => b.id !== billId),
      auditLogs: appendAudit(prev, 'Purchase Bills', `Deleted draft bill ${bill.billNumber}`),
    }));
    showToast(`Draft bill ${bill.billNumber} deleted.`);
  };

  // Customer Receipts
  const recordCustomerReceipt = (receiptData) => {
    const amt = Number(receiptData.amount || 0);
    if (amt <= 0) {
      showToast('Receipt amount must be greater than zero.', 'error');
      return null;
    }
    if (receiptData.invoiceId) {
      const inv = enriched.invoices.find((i) => i.id === receiptData.invoiceId);
      if (inv && amt > inv.outstanding + 1) {
        showToast(`Receipt exceeds invoice outstanding (${inv.outstanding.toFixed(2)}).`, 'error');
        return null;
      }
    }

    const id = generateId('RCP');
    const receiptNumber = nextDocNumber(state.customerReceipts, 'receiptNumber', state.numberSeries.receiptPrefix);
    const created = {
      ...receiptData,
      id,
      receiptNumber,
      amount: round2(amt),
      isAdvance: !receiptData.invoiceId,
    };
    const cust = state.customers.find((c) => c.id === created.customerId);
    const acc = state.bankAccounts.find((b) => b.id === created.accountId);
    const je = buildCustomerReceiptJournal(created, cust?.companyName || cust?.name || 'Customer', acc?.name);

    setState((prev) => {
      // Update linked booking status if applicable
      let bookings = prev.bookings;
      if (created.bookingId) {
        const bkg = bookings.find((b) => b.id === created.bookingId);
        if (bkg && bkg.status !== 'Cancelled' && bkg.status !== 'Completed') {
          const totalPaidForBkg =
            prev.customerReceipts.filter((r) => r.bookingId === created.bookingId).reduce((s, r) => s + r.amount, 0) +
            created.amount;
          const target = bkg.sellingPrice - (bkg.discount || 0);
          const nextStatus = totalPaidForBkg >= target ? 'Fully Paid' : 'Partially Paid';
          bookings = bookings.map((b) => (b.id === created.bookingId ? { ...b, status: nextStatus } : b));
        }
      }

      return {
        ...prev,
        customerReceipts: [created, ...prev.customerReceipts],
        journalEntries: [je, ...prev.journalEntries],
        bookings,
        auditLogs: appendAudit(prev, 'Customer Receipts', `Recorded Receipt ${receiptNumber} for ₹${amt.toFixed(2)}`),
      };
    });
    showToast('Customer receipt recorded and ledger posted');
    return created;
  };

  // Vendor Payments
  const recordVendorPayment = (payData) => {
    const amt = Number(payData.amount || 0);
    if (amt <= 0) {
      showToast('Payment amount must be greater than zero.', 'error');
      return null;
    }
    if (payData.billId) {
      const bill = enriched.bills.find((b) => b.id === payData.billId);
      if (bill && amt > bill.outstanding + 1) {
        showToast(`Payment exceeds bill outstanding (${bill.outstanding.toFixed(2)}).`, 'error');
        return null;
      }
    }

    const id = generateId('PAY');
    const paymentNumber = nextDocNumber(state.vendorPayments, 'paymentNumber', state.numberSeries.paymentPrefix);
    const created = {
      ...payData,
      id,
      paymentNumber,
      amount: round2(amt),
      isAdvance: !payData.billId,
    };
    const ven = state.vendors.find((v) => v.id === created.vendorId);
    const acc = state.bankAccounts.find((b) => b.id === created.accountId);
    const je = buildVendorPaymentJournal(created, ven?.name || 'Vendor', acc?.name);

    setState((prev) => ({
      ...prev,
      vendorPayments: [created, ...prev.vendorPayments],
      journalEntries: [je, ...prev.journalEntries],
      auditLogs: appendAudit(prev, 'Vendor Payments', `Recorded Payment ${paymentNumber} for ₹${amt.toFixed(2)}`),
    }));
    showToast('Vendor payment recorded and ledger posted');
    return created;
  };

  // Expenses
  const saveExpense = (expData) => {
    const isEdit = Boolean(expData.id);
    setState((prev) => {
      const id = isEdit ? expData.id : generateId('EXP');
      const expenseNumber = isEdit
        ? expData.expenseNumber
        : nextDocNumber(prev.expenses, 'expenseNumber', prev.numberSeries.expensePrefix);
      const gstAmount = round2((Number(expData.amount || 0) * Number(expData.gstRate || 0)) / 100);
      const record = { ...expData, id, expenseNumber, amount: round2(expData.amount), gstAmount };
      const acc = prev.bankAccounts.find((b) => b.id === record.paymentAccountId);
      const je = buildExpenseJournal(record, acc?.name);

      const expenses = isEdit ? prev.expenses.map((e) => (e.id === id ? record : e)) : [record, ...prev.expenses];
      const journalEntries = isEdit
        ? prev.journalEntries.map((j) => (j.id === je.id ? je : j))
        : [je, ...prev.journalEntries];

      return {
        ...prev,
        expenses,
        journalEntries,
        auditLogs: appendAudit(prev, 'Expenses', `${isEdit ? 'Updated' : 'Recorded'} Expense ${expenseNumber}`),
      };
    });
    showToast(isEdit ? 'Expense updated' : 'Expense recorded and posted');
  };

  // Commissions
  const saveCommission = (commData) => {
    const isEdit = Boolean(commData.id);
    setState((prev) => {
      const id = isEdit ? commData.id : generateId('COM');
      const commissionNumber = isEdit
        ? commData.commissionNumber
        : nextDocNumber(prev.commissions, 'commissionNumber', prev.numberSeries.commissionPrefix);
      const record = { ...commData, id, commissionNumber, amount: round2(commData.amount) };
      const acc = prev.bankAccounts.find((b) => b.id === record.accountId);
      const je = buildCommissionJournal(record, acc?.name);

      const commissions = isEdit
        ? prev.commissions.map((c) => (c.id === id ? record : c))
        : [record, ...prev.commissions];
      const journalEntries = prev.journalEntries.some((j) => j.id === je.id)
        ? prev.journalEntries.map((j) => (j.id === je.id ? je : j))
        : [je, ...prev.journalEntries];

      return {
        ...prev,
        commissions,
        journalEntries,
        auditLogs: appendAudit(prev, 'Commissions', `${isEdit ? 'Updated' : 'Recorded'} Commission ${commissionNumber}`),
      };
    });
    showToast(isEdit ? 'Commission updated' : 'Commission recorded');
  };

  // Credit Notes & Debit Notes
  const saveCreditNote = (noteData) => {
    setState((prev) => {
      const id = generateId('CN');
      const noteNumber = nextDocNumber(prev.creditNotes, 'noteNumber', prev.numberSeries.creditNotePrefix);
      const cust = prev.customers.find((c) => c.id === noteData.customerId);
      const isIntra = (cust?.stateCode || prev.company.stateCode) === prev.company.stateCode;
      const taxable = round2(noteData.taxableAmount);
      const totalGst = round2((taxable * Number(noteData.gstRate || 0)) / 100);
      const cgst = isIntra ? round2(totalGst / 2) : 0;
      const sgst = isIntra ? round2(totalGst - cgst) : 0;
      const igst = isIntra ? 0 : totalGst;
      const grandTotal = round2(taxable + totalGst);

      const record = {
        ...noteData,
        id,
        noteNumber,
        taxableAmount: taxable,
        cgst,
        sgst,
        igst,
        totalGst,
        grandTotal,
        status: 'Issued',
      };
      const je = buildCreditNoteJournal(record, cust?.companyName || cust?.name || 'Customer');

      return {
        ...prev,
        creditNotes: [record, ...prev.creditNotes],
        journalEntries: [je, ...prev.journalEntries],
        auditLogs: appendAudit(prev, 'Credit Notes', `Issued Credit Note ${noteNumber}`),
      };
    });
    showToast('Credit Note issued and posted');
  };

  const saveDebitNote = (noteData) => {
    setState((prev) => {
      const id = generateId('DN');
      const noteNumber = nextDocNumber(prev.debitNotes, 'noteNumber', prev.numberSeries.debitNotePrefix);
      const ven = prev.vendors.find((v) => v.id === noteData.vendorId);
      const isIntra = (ven?.stateCode || prev.company.stateCode) === prev.company.stateCode;
      const taxable = round2(noteData.taxableAmount);
      const totalGst = round2((taxable * Number(noteData.gstRate || 0)) / 100);
      const cgst = isIntra ? round2(totalGst / 2) : 0;
      const sgst = isIntra ? round2(totalGst - cgst) : 0;
      const igst = isIntra ? 0 : totalGst;
      const grandTotal = round2(taxable + totalGst);

      const record = {
        ...noteData,
        id,
        noteNumber,
        taxableAmount: taxable,
        cgst,
        sgst,
        igst,
        totalGst,
        grandTotal,
        status: 'Issued',
      };
      const je = buildDebitNoteJournal(record, ven?.name || 'Vendor');

      return {
        ...prev,
        debitNotes: [record, ...prev.debitNotes],
        journalEntries: [je, ...prev.journalEntries],
        auditLogs: appendAudit(prev, 'Debit Notes', `Issued Debit Note ${noteNumber}`),
      };
    });
    showToast('Debit Note issued and posted');
  };

  // Refunds
  const saveRefund = (refData) => {
    const isEdit = Boolean(refData.id);
    setState((prev) => {
      const id = isEdit ? refData.id : generateId('REF');
      const refundNumber = isEdit
        ? refData.refundNumber
        : nextDocNumber(prev.refunds, 'refundNumber', prev.numberSeries.refundPrefix);
      const gross = round2(refData.grossAmount);
      const charges = round2(refData.cancellationCharges || 0);
      const net = round2(Math.max(0, gross - charges));
      const record = {
        ...refData,
        id,
        refundNumber,
        grossAmount: gross,
        cancellationCharges: charges,
        netRefundAmount: net,
      };
      const refunds = isEdit ? prev.refunds.map((r) => (r.id === id ? record : r)) : [record, ...prev.refunds];
      let journalEntries = prev.journalEntries;

      if (record.status === 'Processed') {
        const acc = prev.bankAccounts.find((b) => b.id === record.accountId);
        const je = buildRefundJournal(record, record.partyName, acc?.name);
        journalEntries = journalEntries.some((j) => j.id === je.id)
          ? journalEntries.map((j) => (j.id === je.id ? je : j))
          : [je, ...journalEntries];
      }

      return {
        ...prev,
        refunds,
        journalEntries,
        auditLogs: appendAudit(prev, 'Refunds', `${isEdit ? 'Updated' : 'Created'} Refund ${refundNumber} (${record.status})`),
      };
    });
    showToast(isEdit ? 'Refund updated' : 'Refund recorded');
  };

  // Bank Accounts & Contra Transfers
  const saveBankAccount = (accData) => {
    const isEdit = Boolean(accData.id);
    setState((prev) => {
      const id = isEdit ? accData.id : String(1004 + prev.bankAccounts.length);
      const record = { ...accData, id, openingBalance: round2(accData.openingBalance || 0) };
      const bankAccounts = isEdit
        ? prev.bankAccounts.map((b) => (b.id === id ? record : b))
        : [...prev.bankAccounts, record];
      const coaExists = prev.chartOfAccounts.some((a) => a.id === id);
      const chartOfAccounts = coaExists
        ? prev.chartOfAccounts.map((a) =>
            a.id === id ? { ...a, name: record.name, openingBalance: record.openingBalance } : a
          )
        : [
            ...prev.chartOfAccounts,
            {
              id,
              code: id,
              name: record.name,
              type: 'Asset',
              group: record.accountType === 'Cash' ? 'Cash & Cash Equivalents' : 'Bank Accounts',
              normalBalance: 'Debit',
              openingBalance: record.openingBalance,
              isSystem: false,
            },
          ];

      return {
        ...prev,
        bankAccounts,
        chartOfAccounts,
        auditLogs: appendAudit(prev, 'Banking', `${isEdit ? 'Updated' : 'Added'} account ${record.name}`),
      };
    });
    showToast('Bank/Cash account saved');
  };

  const recordBankTransfer = (txData) => {
    if (txData.fromAccountId === txData.toAccountId) {
      showToast('Source and destination accounts must be different.', 'error');
      return;
    }
    setState((prev) => {
      const id = generateId('BT');
      const record = { ...txData, id, amount: round2(txData.amount), reconciled: false };
      const fromAcc = prev.bankAccounts.find((b) => b.id === record.fromAccountId);
      const toAcc = prev.bankAccounts.find((b) => b.id === record.toAccountId);
      const je = buildBankTransferJournal(record, fromAcc?.name, toAcc?.name);
      return {
        ...prev,
        bankTransactions: [record, ...prev.bankTransactions],
        journalEntries: [je, ...prev.journalEntries],
        auditLogs: appendAudit(prev, 'Banking', `Contra transfer ₹${record.amount} (${fromAcc?.name} -> ${toAcc?.name})`),
      };
    });
    showToast('Contra transfer posted');
  };

  const toggleReconcileBankTx = (txId) => {
    setState((prev) => ({
      ...prev,
      bankTransactions: prev.bankTransactions.map((t) =>
        t.id === txId ? { ...t, reconciled: !t.reconciled } : t
      ),
    }));
    showToast('Reconciliation status updated');
  };

  // Manual Journal Entries
  const postManualJournalEntry = (entryData) => {
    const check = validateJournalLines(entryData.lines);
    if (!check.valid) {
      showToast(check.message, 'error');
      return false;
    }
    setState((prev) => {
      const hydratedLines = check.lines.map((l) => {
        const acc = prev.chartOfAccounts.find((a) => a.id === l.accountId);
        return { ...l, accountName: acc?.name || l.accountName };
      });
      const je = createBalancedEntry({
        ...entryData,
        voucherNo: entryData.voucherNo || `JV-26-${String(prev.journalEntries.length + 1).padStart(3, '0')}`,
        referenceType: 'Manual',
        lines: hydratedLines,
      });
      return {
        ...prev,
        journalEntries: [je, ...prev.journalEntries],
        auditLogs: appendAudit(prev, 'Journal Entries', `Posted ${je.voucherNo}`, je.narration),
      };
    });
    showToast('Balanced Journal Entry posted');
    return true;
  };

  const reverseJournalEntry = (entryId, reason = 'Manual reversal') => {
    const orig = state.journalEntries.find((j) => j.id === entryId);
    if (!orig || orig.status === 'Reversed') return;
    setState((prev) => {
      const rev = createBalancedEntry({
        voucherNo: `REV-${orig.voucherNo}`,
        date: toISODate(),
        voucherType: 'Journal',
        narration: `Reversal of ${orig.voucherNo}: ${reason}`,
        referenceType: 'Reversal',
        referenceId: orig.id,
        referenceNumber: orig.voucherNo,
        branchId: orig.branchId,
        lines: orig.lines.map((l) => ({
          ...l,
          debit: l.credit,
          credit: l.debit,
        })),
      });
      return {
        ...prev,
        journalEntries: [rev, ...prev.journalEntries.map((j) => (j.id === entryId ? { ...j, status: 'Reversed' } : j))],
        auditLogs: appendAudit(prev, 'Journal Entries', `Reversed ${orig.voucherNo}`, reason),
      };
    });
    showToast(`Journal ${orig.voucherNo} reversed with contra entry`, 'info');
  };

  // Travel Documents
  const saveTravelDocument = (docData) => {
    const isEdit = Boolean(docData.id);
    setState((prev) => {
      const id = isEdit ? docData.id : generateId('DOC');
      const record = { ...docData, id };
      const travelDocuments = isEdit
        ? prev.travelDocuments.map((d) => (d.id === id ? record : d))
        : [record, ...prev.travelDocuments];
      return {
        ...prev,
        travelDocuments,
        auditLogs: appendAudit(prev, 'Travel Documents', `${isEdit ? 'Updated' : 'Uploaded'} ${record.title}`),
      };
    });
    showToast(isEdit ? 'Document updated' : 'Document uploaded');
  };

  const deleteTravelDocument = (docId) => {
    setState((prev) => ({
      ...prev,
      travelDocuments: prev.travelDocuments.filter((d) => d.id !== docId),
      auditLogs: appendAudit(prev, 'Travel Documents', `Deleted document ${docId}`),
    }));
    showToast('Document removed');
  };

  // Users, Roles, Notifications & Settings
  const saveUser = (userData) => {
    const isEdit = Boolean(userData.id);
    setState((prev) => {
      const id = isEdit ? userData.id : generateId('USR');
      const record = { ...userData, id, lastLogin: userData.lastLogin || 'Never' };
      const users = isEdit ? prev.users.map((u) => (u.id === id ? record : u)) : [...prev.users, record];
      return {
        ...prev,
        users,
        auditLogs: appendAudit(prev, 'Users', `${isEdit ? 'Updated' : 'Created'} user ${record.name}`),
      };
    });
    showToast(isEdit ? 'User updated' : 'User created');
  };

  const toggleUserStatus = (userId) => {
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === userId ? { ...u, status: u.status === 'Active' ? 'Inactive' : 'Active' } : u
      ),
      auditLogs: appendAudit(prev, 'Users', `Toggled status for user ${userId}`),
    }));
    showToast('User status updated');
  };

  const updateRolePermissions = (roleName, permissions) => {
    setState((prev) => ({
      ...prev,
      roleDefinitions: prev.roleDefinitions.map((r) => (r.role === roleName ? { ...r, permissions } : r)),
      auditLogs: appendAudit(prev, 'Roles & Permissions', `Updated permissions for ${roleName}`),
    }));
    showToast(`Permissions updated for ${roleName}`);
  };

  const markNotificationRead = (id) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  };

  const markAllNotificationsRead = () => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  };

  const updateCompanyProfile = (companyData) => {
    setState((prev) => ({
      ...prev,
      company: { ...prev.company, ...companyData },
      auditLogs: appendAudit(prev, 'Company Profile', 'Updated company profile & bank details'),
    }));
    showToast('Company profile updated');
  };

  const updateSettingsSection = (sectionKey, value, label = 'Settings') => {
    setState((prev) => ({
      ...prev,
      [sectionKey]: value,
      auditLogs: appendAudit(prev, 'Settings', `Updated ${label}`),
    }));
    showToast(`${label} saved`);
  };

  const resetDemoData = () => {
    clearERPState();
    const fresh = buildDemoData();
    setState(fresh);
    showToast('All demo data reset to WanderNest Travels FY 2026-27 defaults', 'info');
  };

  const value = {
    state,
    enriched,
    activeUser,
    toasts,
    showToast,
    dismissToast,
    setActiveBranchId,
    setActiveFinancialYear,
    setActiveUserId,
    saveCustomer,
    deleteOrDeactivateCustomer,
    saveVendor,
    deleteOrDeactivateVendor,
    saveEmployeeAgent,
    toggleEmployeeAgentStatus,
    saveAccount,
    saveBooking,
    cancelBooking,
    saveQuotation,
    deleteQuotationDraft,
    updateQuotationStatus,
    convertQuotationToBooking,
    saveSalesInvoice,
    generateInvoiceFromBooking,
    deleteDraftInvoice,
    cancelSalesInvoice,
    savePurchaseBill,
    generateBillFromBooking,
    deleteDraftBill,
    recordCustomerReceipt,
    recordVendorPayment,
    saveExpense,
    saveCommission,
    saveCreditNote,
    saveDebitNote,
    saveRefund,
    saveBankAccount,
    recordBankTransfer,
    toggleReconcileBankTx,
    postManualJournalEntry,
    reverseJournalEntry,
    saveTravelDocument,
    deleteTravelDocument,
    saveUser,
    toggleUserStatus,
    updateRolePermissions,
    markNotificationRead,
    markAllNotificationsRead,
    updateCompanyProfile,
    updateSettingsSection,
    resetDemoData,
  };

  return <ERPContext.Provider value={value}>{children}</ERPContext.Provider>;
}

export function useERP() {
  const ctx = useContext(ERPContext);
  if (!ctx) throw new Error('useERP must be used within ERPProvider');
  return ctx;
}
