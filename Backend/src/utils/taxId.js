import { AppError } from './AppError.js';

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const GSTIN_STRUCTURE_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const INDIAN_STATE_CODE_MAP = Object.freeze({
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman & Diu',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh (Pre-2014)',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
});

const STATE_NAME_TO_CODE = new Map([
  ...Object.entries(INDIAN_STATE_CODE_MAP).map(([code, name]) => [name.toLowerCase(), code]),
  ['andhra pradesh', '37'],
  ['jammu and kashmir', '01'],
  ['andaman and nicobar islands', '35'],
  ['dadra and nagar haveli and daman and diu', '26'],
  ['dadra and nagar haveli', '26'],
  ['daman and diu', '25'],
  ['nct of delhi', '07'],
  ['new delhi', '07'],
  ['orissa', '21'],
  ['pondicherry', '34'],
]);

/**
 * Resolve a 2-digit Indian GST state/UT code from either a state code or state name.
 */
export function resolveIndianStateCode(stateNameOrCode) {
  const raw = String(stateNameOrCode || '').trim();
  if (!raw) return '';
  if (/^[0-9]{2}$/.test(raw) && INDIAN_STATE_CODE_MAP[raw]) return raw;
  return STATE_NAME_TO_CODE.get(raw.toLowerCase()) || '';
}

/**
 * Compute the 15th mod-36 GSTIN check character from the first 14 characters.
 */
export function computeGstinCheckChar(gstinFirst14) {
  const str = String(gstinFirst14 || '').trim().toUpperCase();
  if (str.length !== 14) return '';
  let factor = 1;
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const codePoint = GSTIN_CHARSET.indexOf(str[i]);
    if (codePoint < 0) return '';
    let product = codePoint * factor;
    factor = factor === 2 ? 1 : 2;
    product = Math.floor(product / 36) + (product % 36);
    sum += product;
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  return GSTIN_CHARSET[checkCodePoint];
}

export function normalizeTaxId(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim().toUpperCase();
}

export function validatePanValue(value, { allowEmpty = true } = {}) {
  const normalized = normalizeTaxId(value);
  if (!normalized) {
    return allowEmpty
      ? { valid: true, value: '', error: '' }
      : { valid: false, value: '', error: 'PAN is required (format: AABCR1234F)' };
  }
  if (!PAN_REGEX.test(normalized)) {
    return {
      valid: false,
      value: normalized,
      error: 'PAN must be 10 characters in valid Indian format (5 uppercase letters, 4 digits, 1 uppercase letter, e.g. AABCR1234F)',
    };
  }
  return { valid: true, value: normalized, error: '' };
}

export function validateGstinValue(
  value,
  { pan = '', state = '', stateCode = '', allowEmpty = true } = {}
) {
  const normalized = normalizeTaxId(value);
  if (!normalized) {
    return allowEmpty
      ? { valid: true, value: '', error: '' }
      : { valid: false, value: '', error: 'GSTIN is required (15 characters)' };
  }

  if (normalized.length !== 15) {
    return {
      valid: false,
      value: normalized,
      error: 'GSTIN must be exactly 15 characters (e.g. 08AABCR1234F1ZS)',
    };
  }

  const gstStateCode = normalized.slice(0, 2);
  if (!INDIAN_STATE_CODE_MAP[gstStateCode]) {
    return {
      valid: false,
      value: normalized,
      error: `GSTIN state code "${gstStateCode}" is not a valid Indian GST state/UT code`,
    };
  }

  const embeddedPan = normalized.slice(2, 12);
  if (!PAN_REGEX.test(embeddedPan)) {
    return {
      valid: false,
      value: normalized,
      error: 'Characters 3–12 of GSTIN must be a valid 10-character PAN (e.g. AABCR1234F)',
    };
  }

  if (!GSTIN_STRUCTURE_REGEX.test(normalized)) {
    return {
      valid: false,
      value: normalized,
      error: 'Invalid GSTIN structure: 13th char must be entity code (1-9/A-Z), 14th must be "Z", 15th alphanumeric checksum',
    };
  }

  const expectedChecksum = computeGstinCheckChar(normalized.slice(0, 14));
  if (normalized[14] !== expectedChecksum) {
    return {
      valid: false,
      value: normalized,
      error: `Invalid GSTIN checksum character (expected "${expectedChecksum}" for ${normalized.slice(0, 14)}, got "${normalized[14]}")`,
    };
  }

  const normPan = normalizeTaxId(pan);
  if (normPan && embeddedPan !== normPan) {
    return {
      valid: false,
      value: normalized,
      error: `GSTIN embedded PAN (${embeddedPan}) must match PAN (${normPan})`,
    };
  }

  const expectedStateCode = resolveIndianStateCode(stateCode) || resolveIndianStateCode(state);
  if (expectedStateCode && gstStateCode !== expectedStateCode) {
    return {
      valid: false,
      value: normalized,
      error: `GSTIN state code (${gstStateCode} - ${INDIAN_STATE_CODE_MAP[gstStateCode]}) does not match selected state (${state || expectedStateCode})`,
    };
  }

  return { valid: true, value: normalized, error: '' };
}

export function validateAndNormalizeTaxIds({
  PAN = '',
  GSTIN = '',
  state = '',
  state_code = '',
} = {}) {
  const panCheck = validatePanValue(PAN, { allowEmpty: true });
  if (!panCheck.valid) {
    throw new AppError(panCheck.error, 400, 'VALIDATION_ERROR');
  }

  const gstinCheck = validateGstinValue(GSTIN, {
    pan: panCheck.value,
    state,
    stateCode: state_code,
    allowEmpty: true,
  });
  if (!gstinCheck.valid) {
    throw new AppError(gstinCheck.error, 400, 'VALIDATION_ERROR');
  }

  return {
    PAN: panCheck.value,
    GSTIN: gstinCheck.value,
  };
}

export const panSchemaValidator = {
  validator(v) {
    return validatePanValue(v, { allowEmpty: true }).valid;
  },
  message: (props) => validatePanValue(props.value, { allowEmpty: true }).error || 'Invalid PAN format',
};

export const gstinSchemaValidator = {
  validator(v) {
    return validateGstinValue(v, {
      pan: this?.PAN || '',
      state: this?.state || '',
      stateCode: this?.state_code || '',
      allowEmpty: true,
    }).valid;
  },
  message(props) {
    const doc = this;
    return (
      validateGstinValue(props.value, {
        pan: doc?.PAN || '',
        state: doc?.state || '',
        stateCode: doc?.state_code || '',
        allowEmpty: true,
      }).error || 'Invalid GSTIN format'
    );
  },
};
