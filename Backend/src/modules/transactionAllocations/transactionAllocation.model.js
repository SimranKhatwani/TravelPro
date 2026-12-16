import mongoose from 'mongoose';
import { createEntitySchema } from '../../utils/schemaHelper.js';

const { Schema } = mongoose;

const transactionAllocationSchema = createEntitySchema(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    transaction_id: {
      type: Schema.Types.ObjectId,
      ref: 'FinancialTransaction',
      required: true,
      index: true,
    },
    target_type: {
      type: String,
      required: true,
      enum: ['SalesInvoice', 'PurchaseBill'],
    },
    target_invoice_id: { type: Schema.Types.ObjectId, ref: 'SalesInvoice', default: null },
    target_bill_id: { type: Schema.Types.ObjectId, ref: 'PurchaseBill', default: null },
    allocated_amount: { type: Number, required: true, min: 0.01 },
    allocation_date: { type: Date, default: Date.now },
    created_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { pk: 'allocation_id', collection: 'transaction_allocations' }
);

export const TransactionAllocation =
  mongoose.models.TransactionAllocation ||
  mongoose.model('TransactionAllocation', transactionAllocationSchema);
