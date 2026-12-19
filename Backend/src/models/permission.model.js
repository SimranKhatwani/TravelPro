/**
 * Permission model (`permissions` collection).
 * Normalized RBAC permission grants linked to a `Role` (`role_id`).
 * Enforces `module[.submodule].action` consistency via the `pre('validate')` hook
 * and prevents duplicate grants per role with the unique `{ role_id, permission_key }` index.
 */
import mongoose from 'mongoose';
import {
  ACTION_LIST,
  MODULE_LIST,
  getPermissionDescriptor,
  isValidPermission,
} from '../constants/permissions.js';

const { Schema } = mongoose;

const permissionSchema = new Schema(
  {
    _id: {
      type: Schema.Types.ObjectId,
      auto: true,
      alias: 'permission_id',
    },
    role_id: {
      type: Schema.Types.ObjectId,
      ref: 'Role',
      required: [true, 'role_id is required'],
      index: true,
    },
    permission_key: {
      type: String,
      required: [true, 'permission_key is required'],
      trim: true,
      lowercase: true,
    },
    module: {
      type: String,
      required: [true, 'module is required'],
      enum: MODULE_LIST,
    },
    submodule: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    action: {
      type: String,
      required: [true, 'action is required'],
      enum: ACTION_LIST,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
    id: false,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        ret.permission_id = ret._id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

permissionSchema.index({ role_id: 1, permission_key: 1 }, { unique: true });

permissionSchema.pre('validate', function validatePermissionFields() {
  if ((!this.module || !this.action) && this.permission_key) {
    const descriptor = getPermissionDescriptor(this.permission_key);
    if (descriptor) {
      this.module = descriptor.module;
      this.submodule = descriptor.submodule || '';
      this.action = descriptor.action;
      if (!this.description) {
        this.description = descriptor.description;
      }
    }
  }

  const submod = this.submodule ? String(this.submodule).trim().toLowerCase() : '';
  if (!isValidPermission(this.module, this.action, submod)) {
    this.invalidate(
      'permission_key',
      `Invalid permission combination: ${this.module}${submod ? `.${submod}` : ''}.${this.action}`
    );
    return;
  }

  const expectedKey = submod ? `${this.module}.${submod}.${this.action}` : `${this.module}.${this.action}`;
  if (!this.permission_key) {
    this.permission_key = expectedKey;
  } else if (this.permission_key !== expectedKey) {
    this.invalidate(
      'permission_key',
      `permission_key (${this.permission_key}) must match module${submod ? '.submodule' : ''}.action (${expectedKey})`
    );
  }
});

export const Permission =
  mongoose.models.Permission || mongoose.model('Permission', permissionSchema);
