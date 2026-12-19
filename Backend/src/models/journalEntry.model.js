import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/**
 * Journal Entry header model (`journal_entries` collection).
 *
 * Domain role: Double-entry general ledger voucher header for both system-generated postings
 * (sales, purchases, adjustments, payments, commissions) and manual journal adjustments/reversals.
 *
 * References:
 * - Tenant-scoped via `tenant_id` (`Tenant`) and optional `branch_id` (`Branch`).
 * - Polymorphic origin via `(source_type, source_id)` and self-referential `reversed_entry_id` (`JournalEntry`).
 * - Tracks `created_by` and `posted_by` (`User`); parent to `JournalLine` debit/credit lines.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated via `tenant_id`.
 * - Compound unique index `(tenant_id, entry_number)` enforces unique journal voucher numbers per tenant.
 * - Partial unique index `(tenant_id, source_type, source_id)` (when `source_id` is an ObjectId) guarantees idempotent 1:1 ledger posting per source document.
 * - Immutability convention: once `status` is `posted` or `reversed`, entries are treated as immutable; corrections create a linked reversal entry (`reversed_entry_id`).
 */
const journalEntrySchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    branch_id: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    entry_number: {
      type: String,
      required: true,
      trim: true,
    },
    entry_date: {
      type: Date,
      default: Date.now,
    },
    voucher_type: {
      type: String,
      enum: [
        'Sales',
        'Purchase',
        'Receipt',
        'Payment',
        'Expense',
        'Refund',
        'Advance',
        'CreditNote',
        'DebitNote',
        'Commission',
        'Journal',
        'Reversal',
      ],
      default: 'Journal',
    },
    narration: {
      type: String,
      trim: true,
      default: '',
    },
    source_type: {
      type: String,
      enum: [
        'Manual',
        'SalesInvoice',
        'PurchaseBill',
        'AdjustmentNote',
        'FinancialTransaction',
        'Commission',
        'CommissionSettlement',
        'Reversal',
      ],
      default: 'Manual',
    },
    source_id: {
      type: Schema.Types.ObjectId,
      default: null, // Null for manual vouchers; ObjectId of source document for automated system postings
    },
    reversed_entry_id: {
      type: Schema.Types.ObjectId,
      ref: 'JournalEntry',
      default: null, // Points to the original posted entry that this reversal entry offsets
    },
    total_debit: {
      type: Number,
      default: 0,
      min: 0, // Must equal total_credit before posting
    },
    total_credit: {
      type: Number,
      default: 0,
      min: 0, // Must equal total_debit before posting
    },
    status: {
      type: String,
      enum: ['draft', 'posted', 'reversed'],
      default: 'draft',
    },
    created_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    posted_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    posted_at: {
      type: Date,
      default: null,
    },
  },
  { pk: 'journal_entry_id', collection: 'journal_entries' }
);

// Enforce unique journal numbers per tenant, idempotent source posting, and chronological ledger scans
journalEntrySchema.index({ tenant_id: 1, entry_number: 1 }, { unique: true });
journalEntrySchema.index(
  { tenant_id: 1, source_type: 1, source_id: 1 },
  { unique: true, partialFilterExpression: { source_id: { $type: 'objectId' } } }
);
journalEntrySchema.index({ tenant_id: 1, entry_date: -1, status: 1 });

export const JournalEntry =
  mongoose.models.JournalEntry || mongoose.model('JournalEntry', journalEntrySchema);
