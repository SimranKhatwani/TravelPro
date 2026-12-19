/**
 * Role model (`roles` collection).
 * Tenant-scoped RBAC role entity separate from `Permission` grants.
 * `is_system_role` protects built-in roles (e.g., Tenant Admin) from deletion;
 * `role_name` is unique within each tenant.
 */
import mongoose from 'mongoose';

const { Schema } = mongoose;

const roleSchema = new Schema(
  {
    _id: {
      type: Schema.Types.ObjectId,
      auto: true,
      alias: 'role_id',
    },
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenant_id is required'],
      index: true,
    },
    role_name: {
      type: String,
      required: [true, 'role_name is required'],
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    is_system_role: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    created_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updated_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    id: false,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        ret.role_id = ret._id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

roleSchema.index({ tenant_id: 1, role_name: 1 }, { unique: true });

export const Role = mongoose.models.Role || mongoose.model('Role', roleSchema);
