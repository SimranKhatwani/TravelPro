import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

const journalLineSchema = createEntitySchema(
  {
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

export const JournalLine =
  mongoose.models.JournalLine || mongoose.model('JournalLine', journalLineSchema);
