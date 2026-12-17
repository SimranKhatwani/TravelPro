import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { encryptCredentials } from '../utils/crypto.js';
import { phoneSchemaValidator } from '../utils/phone.js';

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    _id: {
      type: Schema.Types.ObjectId,
      auto: true,
      alias: 'user_id',
    },
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'tenant_id is required'],
      index: true,
    },
    branch_id: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    role_id: {
      type: Schema.Types.ObjectId,
      ref: 'Role',
      required: [true, 'role_id is required'],
      index: true,
    },
    full_name: {
      type: String,
      required: [true, 'full_name is required'],
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    email: {
      type: String,
      required: [true, 'email is required'],
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid user email format'],
    },
    phone: {
      type: String,
      trim: true,
      default: '',
      validate: phoneSchemaValidator,
    },
    password: {
      type: String,
      required: [true, 'password is required'],
      minlength: 6,
      select: false,
    },
    password_encrypted: {
      type: String,
      default: '',
      select: false,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    last_login: {
      type: Date,
      default: null,
    },
    token_version: {
      type: Number,
      default: 0,
      select: false,
    },
  },
  {
    timestamps: true,
    id: false,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        ret.user_id = ret._id;
        delete ret._id;
        delete ret.__v;
        delete ret.password;
        delete ret.password_encrypted;
        delete ret.token_version;
        return ret;
      },
    },
  }
);

userSchema.index({ tenant_id: 1, email: 1 }, { unique: true });

userSchema.pre('save', async function hashPasswordIfModified() {
  if (!this.isModified('password')) return;
  const plain = String(this.password);
  this.password_encrypted = encryptCredentials({ password: plain });
  const rounds = Number(process.env.BCRYPT_SALT_ROUNDS || 10);
  const salt = await bcrypt.genSalt(rounds);
  this.password = await bcrypt.hash(plain, salt);
});

/**
 * Compare a plaintext password candidate with the user's stored bcrypt hash.
 * @param {string} candidatePassword
 * @returns {Promise<boolean>}
 */
userSchema.methods.comparePassword = async function comparePassword(candidatePassword) {
  if (!this.password) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

export const User = mongoose.models.User || mongoose.model('User', userSchema);
