import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/**
 * Journal Line model (`journal_lines` collection).
 *
 * Domain role: Individual Debit (Dr) or Credit (Cr) posting line belonging to a `JournalEntry`,
 * forming the atomic ledger entries used for account balances, party sub-ledgers, and financial statements.
 *
 * References:
 * - Child of `journal_entry_id` (`JournalEntry`), scoped by `tenant_id` (`Tenant`).
 * - Links to `account_id` (`Account`) and optional `party_id` (`Party`) for receivable/payable sub-ledger attribution.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound indexes on `(tenant_id, journal_entry_id)`, `(tenant_id, account_id)`, and `(tenant_id, party_id)` support fast ledger aggregation.
 * - Accounting convention: each line carries non-negative `debit_amount` (Dr) and `credit_amount` (Cr), with reversals swapping Dr and Cr sides.
 */
const journalLineSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      default: null,
    },
    journal_entry_id: {
      type: Schema.Types.ObjectId,
      ref: 'JournalEntry',
      required: true,
      index: true,
    },
    account_id: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: true,
      index: true,
    },
    debit_amount: {
      type: Number,
      default: 0,
      min: 0, // Debit (Dr) side amount; increases Asset/Expense accounts and decreases Liability/Equity/Income
    },
    credit_amount: {
      type: Number,
      default: 0,
      min: 0, // Credit (Cr) side amount; increases Liability/Equity/Income accounts and decreases Asset/Expense
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    party_id: {
      type: Schema.Types.ObjectId,
      ref: 'Party',
      default: null,
    },
  },
  { pk: 'journal_line_id', collection: 'journal_lines' }
);

// Support fast tenant-scoped lookups by voucher, GL account, and party sub-ledger
journalLineSchema.index({ tenant_id: 1, journal_entry_id: 1 });
journalLineSchema.index({ tenant_id: 1, account_id: 1 });
journalLineSchema.index({ tenant_id: 1, party_id: 1 });

export const JournalLine =
  mongoose.models.JournalLine || mongoose.model('JournalLine', journalLineSchema);
