/**
 * Tenant model (`tenants` collection).
 * Root organization entity in TravelPro's multi-tenant SaaS hierarchy
 * (Platform Super Admin -> Tenant -> Branches -> Users/ERP Data).
 * Validates optional Indian 10-digit phone, PAN, and GSTIN formats.
 */
import mongoose from 'mongoose';
import { phoneSchemaValidator } from '../utils/phone.js';
import { gstinSchemaValidator, panSchemaValidator } from '../utils/taxId.js';

const { Schema } = mongoose;

const tenantSchema = new Schema(
  {
    _id: {
      type: Schema.Types.ObjectId,
      auto: true,
      alias: 'tenant_id',
    },
    tenant_code: {
      type: String,
      required: [true, 'tenant_code is required'],
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 32,
    },
    tenant_name: {
      type: String,
      required: [true, 'tenant_name is required'],
      trim: true,
      maxlength: 150,
    },
    owner_name: {
      type: String,
      required: [true, 'owner_name is required'],
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      required: [true, 'email is required'],
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid tenant email format'],
    },
    phone: {
      type: String,
      trim: true,
      default: '',
      validate: phoneSchemaValidator,
    },
    business_type: {
      type: String,
      trim: true,
      default: 'Travel Agency',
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
    address: {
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
    country: {
      type: String,
      trim: true,
      default: 'India',
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
    },
  },
  {
    timestamps: true,
    id: false,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        ret.tenant_id = ret._id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

tenantSchema.index({ tenant_code: 1 }, { unique: true });

export const Tenant = mongoose.models.Tenant || mongoose.model('Tenant', tenantSchema);
