import { AppError } from './AppError.js';

export const STRICT_PHONE_REGEX = /^[1-9]\d{9}$/;

/**
 * Validate a strict 10-digit phone number (no country prefix, spaces, dashes,
 * leading zero, or 10 identical digits).
 */
export function isValidPhoneNumber(value, { allowEmpty = true } = {}) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return allowEmpty;
  }
  const str = String(value).trim();
  if (!STRICT_PHONE_REGEX.test(str)) return false;
  if (/^(\d)\1{9}$/.test(str)) return false;
  return true;
}

export function assertValidPhoneNumber(value, { fieldName = 'phone', allowEmpty = true } = {}) {
  if (value === undefined || value === null) return '';
  const trimmed = String(value).trim();
  if (!trimmed) {
    if (!allowEmpty) {
      throw new AppError(`${fieldName} is required and must be a valid 10-digit phone number`, 400, 'VALIDATION_ERROR');
    }
    return '';
  }
  if (!isValidPhoneNumber(trimmed, { allowEmpty })) {
    throw new AppError(
      `${fieldName} must be a valid 10-digit phone number (digits only, no leading 0 or country code)`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return trimmed;
}

export const phoneSchemaValidator = {
  validator(v) {
    return isValidPhoneNumber(v, { allowEmpty: true });
  },
  message: 'Phone number must be a valid 10-digit number (digits only, cannot start with 0 or repeat one digit)',
};
