import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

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
      min: 0,
    },
    credit_amount: {
      type: Number,
      default: 0,
      min: 0,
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

journalLineSchema.index({ tenant_id: 1, journal_entry_id: 1 });
journalLineSchema.index({ tenant_id: 1, account_id: 1 });
journalLineSchema.index({ tenant_id: 1, party_id: 1 });

export const JournalLine =
  mongoose.models.JournalLine || mongoose.model('JournalLine', journalLineSchema);
