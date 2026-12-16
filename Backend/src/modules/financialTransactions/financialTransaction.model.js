import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

const financialTransactionSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    transaction_number: { type: String, required: true, trim: true },
    transaction_type: {
      type: String,
      required: true,
      enum: ['receipt', 'payment', 'expense', 'refund', 'advance_received', 'advance_paid'],
    },
    party_id: { type: Schema.Types.ObjectId, ref: 'Party', default: null },
    booking_id: { type: Schema.Types.ObjectId, ref: 'Booking', default: null },
    transaction_date: { type: Date, default: Date.now },
    payment_mode: {
      type: String,
      enum: [
        'Cash',
        'Bank Transfer',
        'UPI',
        'Cheque',
        'Card',
        'Credit Card',
        'Debit Card',
        'Net Banking',
      ],
      default: 'Bank Transfer',
    },
    account_id: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
    expense_category: { type: String, trim: true, default: '' },
    amount: { type: Number, required: true, min: 0.01 },
    tax_amount: { type: Number, default: 0, min: 0 },
    total_amount: { type: Number, required: true, min: 0.01 },
    allocated_amount: { type: Number, default: 0, min: 0 },
    unallocated_amount: { type: Number, default: 0, min: 0 },
    reference_number: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: ['pending', 'posted', 'rejected', 'cancelled'],
      default: 'posted',
    },
    created_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    approved_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { pk: 'transaction_id', collection: 'financial_transactions' }
);

financialTransactionSchema.index({ tenant_id: 1, transaction_number: 1 }, { unique: true });
financialTransactionSchema.index({ tenant_id: 1, transaction_type: 1, transaction_date: -1 });

export const FinancialTransaction =
  mongoose.models.FinancialTransaction ||
  mongoose.model('FinancialTransaction', financialTransactionSchema);
