import { generateId, round2 } from '../utils/formatters.js';

export const DEFAULT_CHART_OF_ACCOUNTS = [
  // Assets
  { id: '1001', code: '1001', name: 'Cash in Hand', type: 'Asset', group: 'Cash & Cash Equivalents', normalBalance: 'Debit', openingBalance: 145000, isSystem: true },
  { id: '1002', code: '1002', name: 'HDFC Bank - Current A/c', type: 'Asset', group: 'Bank Accounts', normalBalance: 'Debit', openingBalance: 1280000, isSystem: true },
  { id: '1003', code: '1003', name: 'ICICI Bank - Operations A/c', type: 'Asset', group: 'Bank Accounts', normalBalance: 'Debit', openingBalance: 640000, isSystem: true },
  { id: '1101', code: '1101', name: 'Accounts Receivable', type: 'Asset', group: 'Current Assets', normalBalance: 'Debit', openingBalance: 0, isSystem: true },
  { id: '1102', code: '1102', name: 'Vendor Advances', type: 'Asset', group: 'Current Assets', normalBalance: 'Debit', openingBalance: 0, isSystem: true },
  { id: '1103', code: '1103', name: 'Input GST Receivable (ITC)', type: 'Asset', group: 'Duties & Taxes', normalBalance: 'Debit', openingBalance: 24500, isSystem: true },
  { id: '1104', code: '1104', name: 'Commission Receivable', type: 'Asset', group: 'Current Assets', normalBalance: 'Debit', openingBalance: 0, isSystem: true },

  // Liabilities
  { id: '2001', code: '2001', name: 'Accounts Payable', type: 'Liability', group: 'Current Liabilities', normalBalance: 'Credit', openingBalance: 0, isSystem: true },
  { id: '2002', code: '2002', name: 'Output GST Payable', type: 'Liability', group: 'Duties & Taxes', normalBalance: 'Credit', openingBalance: 0, isSystem: true },
  { id: '2003', code: '2003', name: 'TCS Payable (Sec 206C)', type: 'Liability', group: 'Duties & Taxes', normalBalance: 'Credit', openingBalance: 0, isSystem: true },
  { id: '2004', code: '2004', name: 'Customer Advances', type: 'Liability', group: 'Current Liabilities', normalBalance: 'Credit', openingBalance: 0, isSystem: true },
  { id: '2005', code: '2005', name: 'TDS Payable', type: 'Liability', group: 'Duties & Taxes', normalBalance: 'Credit', openingBalance: 0, isSystem: true },

  // Equity
  { id: '3001', code: '3001', name: "Owner's Capital", type: 'Equity', group: 'Capital Account', normalBalance: 'Credit', openingBalance: 1850000, isSystem: true },
  { id: '3002', code: '3002', name: 'Retained Earnings', type: 'Equity', group: 'Reserves & Surplus', normalBalance: 'Credit', openingBalance: 239500, isSystem: true },

  // Income
  { id: '4001', code: '4001', name: 'Travel Package & Sales Revenue', type: 'Income', group: 'Direct Income', normalBalance: 'Credit', openingBalance: 0, isSystem: true },
  { id: '4002', code: '4002', name: 'Service Charge Income', type: 'Income', group: 'Direct Income', normalBalance: 'Credit', openingBalance: 0, isSystem: true },
  { id: '4003', code: '4003', name: 'Commission Income', type: 'Income', group: 'Indirect Income', normalBalance: 'Credit', openingBalance: 0, isSystem: true },

  // Expenses
  { id: '5001', code: '5001', name: 'Travel Service Costs', type: 'Expense', group: 'Direct Expenses', normalBalance: 'Debit', openingBalance: 0, isSystem: true },
  { id: '5002', code: '5002', name: 'Office & Admin Expenses', type: 'Expense', group: 'Indirect Expenses', normalBalance: 'Debit', openingBalance: 0, isSystem: true },
  { id: '5003', code: '5003', name: 'Staff Salaries & Incentives', type: 'Expense', group: 'Indirect Expenses', normalBalance: 'Debit', openingBalance: 0, isSystem: true },
  { id: '5004', code: '5004', name: 'Agent Commission Expense', type: 'Expense', group: 'Direct Expenses', normalBalance: 'Debit', openingBalance: 0, isSystem: true },
  { id: '5005', code: '5005', name: 'Marketing & Advertising', type: 'Expense', group: 'Indirect Expenses', normalBalance: 0, normal: 'Debit', openingBalance: 0, isSystem: true },
  { id: '5006', code: '5006', name: 'Bank Charges & Gateway Fees', type: 'Expense', group: 'Indirect Expenses', normalBalance: 'Debit', openingBalance: 0, isSystem: true },
  { id: '5007', code: '5007', name: 'Cancellation & Refund Charges', type: 'Expense', group: 'Indirect Expenses', normalBalance: 'Debit', openingBalance: 0, isSystem: true },
];

export function validateJournalLines(lines = []) {
  const validLines = lines.filter((l) => Number(l.debit || 0) > 0 || Number(l.credit || 0) > 0);
  if (validLines.length < 2) {
    return { valid: false, message: 'A journal entry requires at least two lines (debit and credit).' };
  }
  const totalDebit = round2(validLines.reduce((s, l) => s + Number(l.debit || 0), 0));
  const totalCredit = round2(validLines.reduce((s, l) => s + Number(l.credit || 0), 0));
  if (Math.abs(totalDebit - totalCredit) > 0.05) {
    return {
      valid: false,
      message: `Unbalanced entry: Debit (${totalDebit.toFixed(2)}) must equal Credit (${totalCredit.toFixed(2)}).`,
    };
  }
  return { valid: true, totalDebit, totalCredit, lines: validLines };
}

export function createBalancedEntry({
  id,
  voucherNo,
  date,
  voucherType = 'Journal',
  narration = '',
  referenceType = '',
  referenceId = '',
  referenceNumber = '',
  branchId = 'BR-JAI',
  lines = [],
  status = 'Posted',
}) {
  const cleanLines = lines
    .map((l) => ({
      accountId: l.accountId,
      accountName: l.accountName || '',
      debit: round2(l.debit || 0),
      credit: round2(l.credit || 0),
      partyId: l.partyId || null,
      partyType: l.partyType || null,
      partyName: l.partyName || null,
    }))
    .filter((l) => l.debit > 0 || l.credit > 0);

  const totalDebit = round2(cleanLines.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(cleanLines.reduce((s, l) => s + l.credit, 0));

  // Auto-balance tiny rounding delta (< 1 INR) into Service Charge or Sales
  const diff = round2(totalDebit - totalCredit);
  if (Math.abs(diff) > 0 && Math.abs(diff) <= 1 && cleanLines.length > 0) {
    if (diff > 0) {
      cleanLines[cleanLines.length - 1].credit = round2(cleanLines[cleanLines.length - 1].credit + diff);
    } else {
      cleanLines[0].debit = round2(cleanLines[0].debit + Math.abs(diff));
    }
  }

  return {
    id: id || generateId('JE'),
    voucherNo: voucherNo || `JV-${Date.now().toString().slice(-5)}`,
    date,
    voucherType,
    narration,
    referenceType,
    referenceId,
    referenceNumber,
    branchId,
    status,
    lines: cleanLines,
    totalAmount: round2(cleanLines.reduce((s, l) => s + l.debit, 0)),
    createdAt: new Date().toISOString(),
  };
}

export function buildSalesInvoiceJournal(invoice, customerName) {
  const serviceFeeTotal = round2(
    (invoice.items || [])
      .filter((i) => /service fee|fee|markup|visa/i.test(i.description || ''))
      .reduce((s, i) => s + Number(i.taxableAmount || 0), 0)
  );
  const travelSalesAmount = round2(Math.max(0, Number(invoice.taxableAmount || 0) - serviceFeeTotal + Number(invoice.roundOff || 0)));
  const gst = round2(invoice.totalGst || 0);
  const tcs = round2(invoice.tcsAmount || 0);
  const grandTotal = round2(invoice.grandTotal || 0);

  const lines = [
    {
      accountId: '1101',
      accountName: 'Accounts Receivable',
      debit: grandTotal,
      credit: 0,
      partyId: invoice.customerId,
      partyType: 'customer',
      partyName: customerName,
    },
  ];

  if (travelSalesAmount > 0) {
    lines.push({
      accountId: '4001',
      accountName: 'Travel Package & Sales Revenue',
      debit: 0,
      credit: travelSalesAmount,
    });
  }
  if (serviceFeeTotal > 0) {
    lines.push({
      accountId: '4002',
      accountName: 'Service Charge Income',
      debit: 0,
      credit: serviceFeeTotal,
    });
  }
  if (gst > 0) {
    lines.push({
      accountId: '2002',
      accountName: 'Output GST Payable',
      debit: 0,
      credit: gst,
    });
  }
  if (tcs > 0) {
    lines.push({
      accountId: '2003',
      accountName: 'TCS Payable (Sec 206C)',
      debit: 0,
      credit: tcs,
    });
  }

  return createBalancedEntry({
    id: `JE-INV-${invoice.id}`,
    voucherNo: `SV-${invoice.invoiceNumber}`,
    date: invoice.invoiceDate,
    voucherType: 'Sales',
    narration: `Sales Invoice ${invoice.invoiceNumber} raised to ${customerName}`,
    referenceType: 'SalesInvoice',
    referenceId: invoice.id,
    referenceNumber: invoice.invoiceNumber,
    branchId: invoice.branchId || 'BR-JAI',
    lines,
  });
}

export function buildPurchaseBillJournal(bill, vendorName) {
  const taxable = round2(Number(bill.taxableAmount || 0) + Number(bill.roundOff || 0));
  const gst = round2(bill.totalGst || 0);
  const tds = round2(bill.tdsAmount || 0);
  const netPayable = round2(bill.netPayableAfterTds ?? bill.grandTotal - tds);

  const lines = [
    {
      accountId: '5001',
      accountName: 'Travel Service Costs',
      debit: taxable,
      credit: 0,
    },
  ];
  if (gst > 0) {
    lines.push({
      accountId: '1103',
      accountName: 'Input GST Receivable (ITC)',
      debit: gst,
      credit: 0,
    });
  }
  lines.push({
    accountId: '2001',
    accountName: 'Accounts Payable',
    debit: 0,
    credit: netPayable,
    partyId: bill.vendorId,
    partyType: 'vendor',
    partyName: vendorName,
  });
  if (tds > 0) {
    lines.push({
      accountId: '2005',
      accountName: 'TDS Payable',
      debit: 0,
      credit: tds,
    });
  }

  return createBalancedEntry({
    id: `JE-BILL-${bill.id}`,
    voucherNo: `PV-${bill.billNumber}`,
    date: bill.billDate,
    voucherType: 'Purchase',
    narration: `Purchase Bill ${bill.billNumber} from ${vendorName}`,
    referenceType: 'PurchaseBill',
    referenceId: bill.id,
    referenceNumber: bill.billNumber,
    branchId: bill.branchId || 'BR-JAI',
    lines,
  });
}

export function buildCustomerReceiptJournal(receipt, customerName, accountName) {
  const targetCreditAccount = receipt.isAdvance
    ? { accountId: '2004', accountName: 'Customer Advances' }
    : { accountId: '1101', accountName: 'Accounts Receivable' };

  return createBalancedEntry({
    id: `JE-RCP-${receipt.id}`,
    voucherNo: `RV-${receipt.receiptNumber}`,
    date: receipt.date,
    voucherType: 'Receipt',
    narration: `Receipt ${receipt.receiptNumber} from ${customerName} via ${receipt.paymentMode}`,
    referenceType: 'CustomerReceipt',
    referenceId: receipt.id,
    referenceNumber: receipt.receiptNumber,
    branchId: receipt.branchId || 'BR-JAI',
    lines: [
      {
        accountId: receipt.accountId || '1002',
        accountName: accountName || 'HDFC Bank - Current A/c',
        debit: round2(receipt.amount),
        credit: 0,
      },
      {
        ...targetCreditAccount,
        debit: 0,
        credit: round2(receipt.amount),
        partyId: receipt.customerId,
        partyType: 'customer',
        partyName: customerName,
      },
    ],
  });
}

export function buildVendorPaymentJournal(payment, vendorName, accountName) {
  const targetDebitAccount = payment.isAdvance
    ? { accountId: '1102', accountName: 'Vendor Advances' }
    : { accountId: '2001', accountName: 'Accounts Payable' };

  return createBalancedEntry({
    id: `JE-PAY-${payment.id}`,
    voucherNo: `PM-${payment.paymentNumber}`,
    date: payment.date,
    voucherType: 'Payment',
    narration: `Payment ${payment.paymentNumber} to ${vendorName} via ${payment.paymentMode}`,
    referenceType: 'VendorPayment',
    referenceId: payment.id,
    referenceNumber: payment.paymentNumber,
    branchId: payment.branchId || 'BR-JAI',
    lines: [
      {
        ...targetDebitAccount,
        debit: round2(payment.amount),
        credit: 0,
        partyId: payment.vendorId,
        partyType: 'vendor',
        partyName: vendorName,
      },
      {
        accountId: payment.accountId || '1002',
        accountName: accountName || 'HDFC Bank - Current A/c',
        debit: 0,
        credit: round2(payment.amount),
      },
    ],
  });
}

export function buildExpenseJournal(expense, accountName) {
  let expenseAccount = { accountId: '5002', accountName: 'Office & Admin Expenses' };
  if (expense.category === 'Salary') {
    expenseAccount = { accountId: '5003', accountName: 'Staff Salaries & Incentives' };
  } else if (expense.category === 'Marketing' || expense.category === 'Advertisement') {
    expenseAccount = { accountId: '5005', accountName: 'Marketing & Advertising' };
  } else if (expense.category === 'Bank Charges') {
    expenseAccount = { accountId: '5006', accountName: 'Bank Charges & Gateway Fees' };
  }

  const base = round2(expense.amount || 0);
  const gst = round2(expense.gstAmount || 0);
  const total = round2(base + gst);

  const lines = [
    { ...expenseAccount, debit: base, credit: 0 },
  ];
  if (gst > 0) {
    lines.push({ accountId: '1103', accountName: 'Input GST Receivable (ITC)', debit: gst, credit: 0 });
  }
  lines.push({
    accountId: expense.paymentAccountId || '1002',
    accountName: accountName || 'HDFC Bank - Current A/c',
    debit: 0,
    credit: total,
  });

  return createBalancedEntry({
    id: `JE-EXP-${expense.id}`,
    voucherNo: `EX-${expense.expenseNumber}`,
    date: expense.date,
    voucherType: 'Payment',
    narration: `${expense.category}: ${expense.description}`,
    referenceType: 'Expense',
    referenceId: expense.id,
    referenceNumber: expense.expenseNumber,
    branchId: expense.branchId || 'BR-JAI',
    lines,
  });
}

export function buildCreditNoteJournal(note, customerName) {
  const taxable = round2(note.taxableAmount || 0);
  const gst = round2(note.totalGst || 0);
  const total = round2(note.grandTotal || taxable + gst);
  const lines = [
    { accountId: '4001', accountName: 'Travel Package & Sales Revenue', debit: taxable, credit: 0 },
  ];
  if (gst > 0) {
    lines.push({ accountId: '2002', accountName: 'Output GST Payable', debit: gst, credit: 0 });
  }
  lines.push({
    accountId: '1101',
    accountName: 'Accounts Receivable',
    debit: 0,
    credit: total,
    partyId: note.customerId,
    partyType: 'customer',
    partyName: customerName,
  });

  return createBalancedEntry({
    id: `JE-CN-${note.id}`,
    voucherNo: `CN-${note.noteNumber}`,
    date: note.date,
    voucherType: 'Credit Note',
    narration: `Credit Note ${note.noteNumber} for ${customerName}: ${note.reason || 'Adjustment'}`,
    referenceType: 'CreditNote',
    referenceId: note.id,
    referenceNumber: note.noteNumber,
    branchId: note.branchId || 'BR-JAI',
    lines,
  });
}

export function buildDebitNoteJournal(note, vendorName) {
  const taxable = round2(note.taxableAmount || 0);
  const gst = round2(note.totalGst || 0);
  const total = round2(note.grandTotal || taxable + gst);
  const lines = [
    {
      accountId: '2001',
      accountName: 'Accounts Payable',
      debit: total,
      credit: 0,
      partyId: note.vendorId,
      partyType: 'vendor',
      partyName: vendorName,
    },
    { accountId: '5001', accountName: 'Travel Service Costs', debit: 0, credit: taxable },
  ];
  if (gst > 0) {
    lines.push({ accountId: '1103', accountName: 'Input GST Receivable (ITC)', debit: 0, credit: gst });
  }

  return createBalancedEntry({
    id: `JE-DN-${note.id}`,
    voucherNo: `DN-${note.noteNumber}`,
    date: note.date,
    voucherType: 'Debit Note',
    narration: `Debit Note ${note.noteNumber} to ${vendorName}: ${note.reason || 'Vendor adjustment'}`,
    referenceType: 'DebitNote',
    referenceId: note.id,
    referenceNumber: note.noteNumber,
    branchId: note.branchId || 'BR-JAI',
    lines,
  });
}

export function buildRefundJournal(refund, partyName, bankAccountName) {
  const netRefund = round2(refund.netRefundAmount || 0);
  const charges = round2(refund.cancellationCharges || 0);
  const gross = round2(refund.grossAmount || netRefund + charges);

  if (refund.refundType === 'Customer Refund') {
    const lines = [
      {
        accountId: '4001',
        accountName: 'Travel Package & Sales Revenue',
        debit: gross,
        credit: 0,
      },
      {
        accountId: refund.accountId || '1002',
        accountName: bankAccountName || 'HDFC Bank - Current A/c',
        debit: 0,
        credit: netRefund,
      },
    ];
    if (charges > 0) {
      lines.push({
        accountId: '4002',
        accountName: 'Service Charge Income',
        debit: 0,
        credit: charges,
      });
    }
    return createBalancedEntry({
      id: `JE-REF-${refund.id}`,
      voucherNo: `RF-${refund.refundNumber}`,
      date: refund.date,
      voucherType: 'Payment',
      narration: `Customer Refund ${refund.refundNumber} to ${partyName}`,
      referenceType: 'Refund',
      referenceId: refund.id,
      referenceNumber: refund.refundNumber,
      branchId: refund.branchId || 'BR-JAI',
      lines,
    });
  }

  // Vendor Refund received back
  const lines = [
    {
      accountId: refund.accountId || '1002',
      accountName: bankAccountName || 'HDFC Bank - Current A/c',
      debit: netRefund,
      credit: 0,
    },
    {
      accountId: '5001',
      accountName: 'Travel Service Costs',
      debit: 0,
      credit: gross,
    },
  ];
  if (charges > 0) {
    lines.push({
      accountId: '5007',
      accountName: 'Cancellation & Refund Charges',
      debit: charges,
      credit: 0,
    });
  }

  return createBalancedEntry({
    id: `JE-REF-${refund.id}`,
    voucherNo: `RF-${refund.refundNumber}`,
    date: refund.date,
    voucherType: 'Receipt',
    narration: `Vendor Refund ${refund.refundNumber} from ${partyName}`,
    referenceType: 'Refund',
    referenceId: refund.id,
    referenceNumber: refund.refundNumber,
    branchId: refund.branchId || 'BR-JAI',
    lines,
  });
}

export function buildCommissionJournal(comm, bankAccountName) {
  const amt = round2(comm.amount || 0);
  if (comm.commissionType === 'Vendor Commission' || comm.direction === 'Receivable') {
    const isReceived = comm.status === 'Received';
    return createBalancedEntry({
      id: `JE-COM-${comm.id}`,
      voucherNo: `CM-${comm.commissionNumber}`,
      date: comm.date,
      voucherType: isReceived ? 'Receipt' : 'Journal',
      narration: `${comm.commissionType} ${comm.commissionNumber} (${comm.partyName})`,
      referenceType: 'Commission',
      referenceId: comm.id,
      referenceNumber: comm.commissionNumber,
      branchId: comm.branchId || 'BR-JAI',
      lines: [
        {
          accountId: isReceived ? (comm.accountId || '1002') : '1104',
          accountName: isReceived ? (bankAccountName || 'HDFC Bank - Current A/c') : 'Commission Receivable',
          debit: amt,
          credit: 0,
        },
        {
          accountId: '4003',
          accountName: 'Commission Income',
          debit: 0,
          credit: amt,
        },
      ],
    });
  }

  // Employee / Agent commission payable/paid
  const isPaid = comm.status === 'Paid';
  return createBalancedEntry({
    id: `JE-COM-${comm.id}`,
    voucherNo: `CM-${comm.commissionNumber}`,
    date: comm.date,
    voucherType: isPaid ? 'Payment' : 'Journal',
    narration: `${comm.commissionType} ${comm.commissionNumber} (${comm.partyName})`,
    referenceType: 'Commission',
    referenceId: comm.id,
    referenceNumber: comm.commissionNumber,
    branchId: comm.branchId || 'BR-JAI',
    lines: [
      { accountId: '5004', accountName: 'Agent Commission Expense', debit: amt, credit: 0 },
      {
        accountId: isPaid ? (comm.accountId || '1002') : '2001',
        accountName: isPaid ? (bankAccountName || 'HDFC Bank - Current A/c') : 'Accounts Payable',
        debit: 0,
        credit: amt,
      },
    ],
  });
}

export function buildBankTransferJournal(tx, fromName, toName) {
  return createBalancedEntry({
    id: `JE-BT-${tx.id}`,
    voucherNo: `CT-${tx.referenceNumber || tx.id.slice(-5)}`,
    date: tx.date,
    voucherType: 'Contra',
    narration: tx.description || `Contra transfer from ${fromName} to ${toName}`,
    referenceType: 'BankTransfer',
    referenceId: tx.id,
    referenceNumber: tx.referenceNumber,
    branchId: tx.branchId || 'BR-JAI',
    lines: [
      { accountId: tx.toAccountId, accountName: toName, debit: round2(tx.amount), credit: 0 },
      { accountId: tx.fromAccountId, accountName: fromName, debit: 0, credit: round2(tx.amount) },
    ],
  });
}

export function computeAccountBalances(accounts = [], journalEntries = [], fromDate = null, toDate = null) {
  const map = {};
  accounts.forEach((acc) => {
    const ob = Number(acc.openingBalance || 0);
    map[acc.id] = {
      ...acc,
      openingDebit: acc.normalBalance === 'Debit' ? ob : 0,
      openingCredit: acc.normalBalance === 'Credit' ? ob : 0,
      periodDebit: 0,
      periodCredit: 0,
      closingDebit: 0,
      closingCredit: 0,
      netBalance: 0,
    };
  });

  const activeEntries = journalEntries.filter((e) => e.status !== 'Reversed' && e.status !== 'Cancelled');

  activeEntries.forEach((entry) => {
    if (toDate && entry.date > toDate) return;

    const inPeriod = !fromDate || entry.date >= fromDate;
    (entry.lines || []).forEach((line) => {
      const target = map[line.accountId];
      if (!target) return;
      const dr = Number(line.debit || 0);
      const cr = Number(line.credit || 0);
      if (inPeriod) {
        target.periodDebit = round2(target.periodDebit + dr);
        target.periodCredit = round2(target.periodCredit + cr);
      } else {
        target.openingDebit = round2(target.openingDebit + dr);
        target.openingCredit = round2(target.openingCredit + cr);
      }
    });
  });

  return Object.values(map).map((acc) => {
    const totalDr = round2(acc.openingDebit + acc.periodDebit);
    const totalCr = round2(acc.openingCredit + acc.periodCredit);
    const netDrMinusCr = round2(totalDr - totalCr);
    const netBalance = acc.normalBalance === 'Debit' ? netDrMinusCr : round2(-netDrMinusCr);
    return {
      ...acc,
      totalDebit: totalDr,
      totalCredit: totalCr,
      closingDebit: netDrMinusCr > 0 ? netDrMinusCr : 0,
      closingCredit: netDrMinusCr < 0 ? Math.abs(netDrMinusCr) : 0,
      netBalance,
    };
  });
}

export function computeFinancialStatements(accounts, journalEntries, fromDate = null, toDate = null) {
  const balances = computeAccountBalances(accounts, journalEntries, fromDate, toDate);

  const trialDebit = round2(balances.reduce((s, a) => s + a.closingDebit, 0));
  const trialCredit = round2(balances.reduce((s, a) => s + a.closingCredit, 0));

  const incomeAccounts = balances.filter((a) => a.type === 'Income');
  const directExpenseAccounts = balances.filter((a) => a.type === 'Expense' && a.group === 'Direct Expenses');
  const indirectExpenseAccounts = balances.filter((a) => a.type === 'Expense' && a.group !== 'Direct Expenses');

  const totalIncome = round2(incomeAccounts.reduce((s, a) => s + a.netBalance, 0));
  const totalDirectExpenses = round2(directExpenseAccounts.reduce((s, a) => s + a.netBalance, 0));
  const grossProfit = round2(totalIncome - totalDirectExpenses);
  const totalIndirectExpenses = round2(indirectExpenseAccounts.reduce((s, a) => s + a.netBalance, 0));
  const netProfit = round2(grossProfit - totalIndirectExpenses);

  const assetAccounts = balances.filter((a) => a.type === 'Asset');
  const liabilityAccounts = balances.filter((a) => a.type === 'Liability');
  const equityAccounts = balances.filter((a) => a.type === 'Equity');

  const totalAssets = round2(assetAccounts.reduce((s, a) => s + a.netBalance, 0));
  const totalLiabilities = round2(liabilityAccounts.reduce((s, a) => s + a.netBalance, 0));
  const baseEquity = round2(equityAccounts.reduce((s, a) => s + a.netBalance, 0));
  const totalEquityWithProfit = round2(baseEquity + netProfit);

  const cashAccount = balances.find((a) => a.id === '1001')?.netBalance || 0;
  const bankAccounts = balances.filter((a) => a.group === 'Bank Accounts');
  const totalBankBalance = round2(bankAccounts.reduce((s, a) => s + a.netBalance, 0));

  return {
    balances,
    trialBalance: {
      rows: balances.filter((a) => a.totalDebit > 0 || a.totalCredit > 0 || a.openingBalance !== 0),
      totalDebit: trialDebit,
      totalCredit: trialCredit,
      isBalanced: Math.abs(trialDebit - trialCredit) < 1,
    },
    profitAndLoss: {
      incomeAccounts,
      directExpenseAccounts,
      indirectExpenseAccounts,
      totalIncome,
      totalDirectExpenses,
      grossProfit,
      totalIndirectExpenses,
      netProfit,
    },
    balanceSheet: {
      assetAccounts,
      liabilityAccounts,
      equityAccounts,
      currentYearProfit: netProfit,
      totalAssets,
      totalLiabilities,
      baseEquity,
      totalEquityWithProfit,
      totalLiabilitiesAndEquity: round2(totalLiabilities + totalEquityWithProfit),
    },
    cashSummary: {
      cashBalance: round2(cashAccount),
      bankBalance: totalBankBalance,
      totalLiquidity: round2(cashAccount + totalBankBalance),
    },
  };
}
