import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';

const { Schema } = mongoose;

/**
 * Chart of Accounts model (`accounts` collection).
 *
 * Domain role: Stores general ledger accounts used for double-entry bookkeeping,
 * financial transactions, bank reconciliations, and trial balance reporting.
 *
 * References & hierarchy:
 * - Tenant-scoped via `tenant_id` (`Tenant`); self-references `parent_account_id` (`Account`) for hierarchical sub-accounts.
 * - Referenced by `JournalLine`, `FinancialTransaction`, `BankReconciliation`, and `CommissionSettlement`.
 *
 * Isolation & constraints:
 * - Multi-tenant isolated on `tenant_id`.
 * - Compound unique index `(tenant_id, account_code)` prevents duplicate account codes within a tenant while allowing reuse across tenants.
 * - System-seeded accounts (`is_system_account`) and inactive status flags guard core ledger mappings.
 */
const accountSchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenant_id is required'],
      index: true,
    },
    account_code: {
      type: String,
      required: [true, 'account_code is required'],
      trim: true,
      maxlength: 32,
    },
    account_name: {
      type: String,
      required: [true, 'account_name is required'],
      trim: true,
      maxlength: 150,
    },
    account_type: {
      type: String,
      required: [true, 'account_type is required'],
      enum: ['Asset', 'Liability', 'Equity', 'Income', 'Expense'],
    },
    account_group: {
      type: String,
      trim: true,
      default: '',
    },
    normal_balance: {
      type: String,
      enum: ['Debit', 'Credit'],
      required: true, // Standard Dr/Cr side that increases this account (Asset/Expense=Debit, Liability/Equity/Income=Credit)
    },
    parent_account_id: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      default: null,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    opening_balance: {
      type: Number,
      default: 0,
    },
    is_system_account: {
      type: Boolean,
      default: false, // True for seeded default COA accounts protected from deletion
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  { pk: 'account_id', collection: 'accounts' }
);

// Enforce unique account codes per tenant and accelerate filtered COA lookups by type
accountSchema.index({ tenant_id: 1, account_code: 1 }, { unique: true });
accountSchema.index({ tenant_id: 1, account_type: 1 });

export const Account = mongoose.models.Account || mongoose.model('Account', accountSchema);
