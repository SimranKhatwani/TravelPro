import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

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
      default: null,
    },
    reversed_entry_id: {
      type: Schema.Types.ObjectId,
      ref: 'JournalEntry',
      default: null,
    },
    total_debit: {
      type: Number,
      default: 0,
      min: 0,
    },
    total_credit: {
      type: Number,
      default: 0,
      min: 0,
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

journalEntrySchema.index({ tenant_id: 1, entry_number: 1 }, { unique: true });
journalEntrySchema.index(
  { tenant_id: 1, source_type: 1, source_id: 1 },
  { unique: true, partialFilterExpression: { source_id: { $type: 'objectId' } } }
);
journalEntrySchema.index({ tenant_id: 1, entry_date: -1, status: 1 });

export const JournalEntry =
  mongoose.models.JournalEntry || mongoose.model('JournalEntry', journalEntrySchema);
