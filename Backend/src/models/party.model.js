/**
 * Party model (`parties` collection).
 * Unified tenant-scoped master directory for customers, vendors, suppliers,
 * agents, and corporate accounts referenced by enquiries, quotations, bookings,
 * sales invoices, purchase bills, receipts, payments, and commissions.
 */
import mongoose from 'mongoose';
import { createEntitySchema } from '../utils/schemaHelper.js';
import { phoneSchemaValidator } from '../utils/phone.js';
import { gstinSchemaValidator, panSchemaValidator } from '../utils/taxId.js';

const { Schema } = mongoose;

const partySchema = createEntitySchema(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenant_id is required'],
      index: true,
    },
    party_type: {
      type: String,
      required: [true, 'party_type is required'],
      enum: ['customer', 'vendor', 'agent', 'corporate', 'supplier'],
      lowercase: true,
      trim: true,
    },
    party_name: {
      type: String,
      required: [true, 'party_name is required'],
      trim: true,
      maxlength: 160,
    },
    contact_person: {
      type: String,
      trim: true,
      default: '',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
      validate: phoneSchemaValidator,
    },
    GSTIN: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      validate: gstinSchemaValidator,
    },
    PAN: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      validate: panSchemaValidator,
    },
    billing_address: {
      type: String,
      trim: true,
      default: '',
    },
    city: {
      type: String,
      trim: true,
      default: '',
    },
    state: {
      type: String,
      trim: true,
      default: '',
    },
    state_code: {
      type: String,
      trim: true,
      default: '',
    },
    opening_balance: {
      type: Number,
      default: 0,
    },
    credit_limit: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  { pk: 'party_id', collection: 'parties' }
);

partySchema.index({ tenant_id: 1, party_type: 1, party_name: 1 });

export const Party = mongoose.models.Party || mongoose.model('Party', partySchema);
