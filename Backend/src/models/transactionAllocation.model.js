import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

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
    allocation_type: {
      type: String,
      enum: ['allocation', 'refund_reversal'],
      default: 'allocation',
    },
    parent_allocation_id: {
      type: Schema.Types.ObjectId,
      ref: 'TransactionAllocation',
      default: null,
    },
    source_refund_transaction_id: {
      type: Schema.Types.ObjectId,
      ref: 'FinancialTransaction',
      default: null,
    },
    allocated_amount: { type: Number, required: true },
    allocation_date: { type: Date, default: Date.now },
    created_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { pk: 'allocation_id', collection: 'transaction_allocations' }
);

transactionAllocationSchema.pre('validate', function validateAllocationAmount() {
  if (this.allocation_type === 'refund_reversal') {
    if (!(this.allocated_amount < 0)) {
      this.invalidate(
        'allocated_amount',
        'Refund reversal allocations must record a negative allocated_amount'
      );
    }
  } else if (!(this.allocated_amount >= 0.01)) {
    this.invalidate('allocated_amount', 'Allocated amount must be at least 0.01');
  }
});

transactionAllocationSchema.index({ tenant_id: 1, transaction_id: 1 });
transactionAllocationSchema.index({ tenant_id: 1, target_invoice_id: 1 });
transactionAllocationSchema.index({ tenant_id: 1, target_bill_id: 1 });
transactionAllocationSchema.index(
  { tenant_id: 1, source_refund_transaction_id: 1, parent_allocation_id: 1 },
  {
    unique: true,
    partialFilterExpression: { source_refund_transaction_id: { $type: 'objectId' } },
  }
);

export const TransactionAllocation =
  mongoose.models.TransactionAllocation ||
  mongoose.model('TransactionAllocation', transactionAllocationSchema);
