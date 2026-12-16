import mongoose from 'mongoose';

/**
 * Check whether a value is a valid 24-hex MongoDB ObjectId.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidObjectId(value) {
  if (!value) return false;
  if (value instanceof mongoose.Types.ObjectId) return true;
  if (typeof value !== 'string') return false;
  return mongoose.Types.ObjectId.isValid(value) && String(new mongoose.Types.ObjectId(value)) === value;
}

/**
 * Normalize an ObjectId or string into a Mongoose ObjectId instance.
 * @param {string | mongoose.Types.ObjectId} value
 * @returns {mongoose.Types.ObjectId}
 */
export function toObjectId(value) {
  if (value instanceof mongoose.Types.ObjectId) return value;
  return new mongoose.Types.ObjectId(String(value));
}

/**
 * Compare two ObjectId values safely.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
export function sameObjectId(a, b) {
  if (!a || !b) return false;
  return String(a) === String(b);
}
