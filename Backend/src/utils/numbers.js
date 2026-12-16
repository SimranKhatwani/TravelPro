import { AppError } from './AppError.js';

/**
 * Round a numeric value to 2 decimal places safely.
 * @param {number | string} value
 * @returns {number}
 */
export function round2(value) {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Assert a strictly positive financial amount (> 0).
 */
export function assertPositiveAmount(value, fieldName = 'amount') {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new AppError(`${fieldName} must be greater than 0`, 400, 'INVALID_AMOUNT');
  }
  return round2(num);
}

/**
 * Assert a non-negative financial amount (>= 0).
 */
export function assertNonNegativeAmount(value, fieldName = 'amount') {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(`${fieldName} must be 0 or greater`, 400, 'INVALID_AMOUNT');
  }
  return round2(num);
}

/**
 * Compare two monetary values within floating-point tolerance.
 */
export function approxEqual(a, b, tolerance = 0.05) {
  return Math.abs(round2(a) - round2(b)) <= tolerance;
}
