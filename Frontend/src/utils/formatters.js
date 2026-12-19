/**
 * @fileoverview Shared Indian localization, financial-year, currency formatting, phone validation,
 * and PAN/GSTIN checksum validation utilities.
 */
export const INDIAN_STATES = [
  { code: '08', name: 'Rajasthan' },
  { code: '07', name: 'Delhi' },
  { code: '27', name: 'Maharashtra' },
  { code: '24', name: 'Gujarat' },
  { code: '29', name: 'Karnataka' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '19', name: 'West Bengal' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '06', name: 'Haryana' },
  { code: '30', name: 'Goa' },
  { code: '32', name: 'Kerala' },
  { code: '01', name: 'Jammu & Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '25', name: 'Daman & Diu' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '31', name: 'Lakshadweep' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman & Nicobar Islands' },
  { code: '38', name: 'Ladakh' },
  { code: '97', name: 'Other Territory' },
];

export const PAYMENT_MODES = [
  'Bank Transfer',
  'UPI',
  'Cash',
  'Credit Card',
  'Debit Card',
  'Net Banking',
  'Cheque',
];

export const TRAVEL_SERVICE_TYPES = [
  'Flight',
  'Hotel',
  'Bus',
  'Train',
  'Visa',
  'Holiday Package',
  'Transfer',
  'Other',
];

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Salary',
  'Electricity',
  'Internet',
  'Marketing',
  'Advertisement',
  'Transportation',
  'Bank Charges',
  'Software',
  'Office Supplies',
  'Miscellaneous',
];

/**
 * Formats a numeric value in Indian Rupee (`en-IN`) currency notation with two decimal places.
 * @param {number|string} value
 * @returns {string}
 */
export function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Formats large INR values into compact Cr (Crore), L (Lakh), or K suffixes.
 * @param {number|string} value
 * @returns {string}
 */
export function formatINRCompact(value) {
  const num = Number(value) || 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}K`;
  return formatINR(num);
}

/**
 * Formats an ISO date string into `DD MMM YYYY` (`en-IN` locale), returning `'-'` when empty.
 * @param {string} isoDate
 * @returns {string}
 */
export function formatDate(isoDate) {
  if (!isoDate) return '-';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Converts a Date or date-like input to `YYYY-MM-DD` in local time.
 * @param {Date|string|number} [date=new Date()]
 * @returns {string}
 */
export function toISODate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Rounds a number to two decimal places using `Number.EPSILON` to mitigate floating-point drift.
 * @param {number|string} val
 * @returns {number}
 */
export function round2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

/**
 * Generates a lightweight client-side unique identifier for UI elements (e.g. toast notifications).
 * @param {string} [prefix='ID']
 * @returns {string}
 */
export function generateId(prefix = 'ID') {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

/**
 * Computes the Indian Financial Year string (`YYYY-YY`, April–March cycle) for a given date.
 * @param {Date|string|number} [date=new Date()]
 * @returns {string}
 */
export function getCurrentFinancialYear(date = new Date()) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

/**
 * Generates `count` consecutive financial year options starting from `baseDate`'s FY.
 * @param {number} [count=3]
 * @param {Date|string|number} [baseDate=new Date()]
 * @returns {string[]}
 */
export function getFinancialYearOptions(count = 3, baseDate = new Date()) {
  const current = getCurrentFinancialYear(baseDate);
  const startYear = Number(current.split('-')[0]);
  return Array.from({ length: count }, (_, idx) => {
    const sy = startYear + idx;
    const ey = String((sy + 1) % 100).padStart(2, '0');
    return `${sy}-${ey}`;
  });
}

/**
 * Returns true if the `YYYY-YY` financial year precedes the current financial year.
 * @param {string} fy
 * @param {Date|string|number} [baseDate=new Date()]
 * @returns {boolean}
 */
export function isPastFinancialYear(fy, baseDate = new Date()) {
  if (!fy || typeof fy !== 'string') return false;
  const match = fy.trim().match(/^(\d{4})-(\d{2})$/);
  if (!match) return false;
  const fyStartYear = Number(match[1]);
  const currentStartYear = Number(getCurrentFinancialYear(baseDate).split('-')[0]);
  return fyStartYear < currentStartYear;
}

/**
 * Strips non-digit characters and caps input to 10 digits for live Indian mobile inputs.
 * @param {string|number} value
 * @returns {string}
 */
export function sanitizePhoneInput(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 10);
}

/**
 * Normalizes stored phone values (e.g. `+91...`) down to the trailing 10 digits.
 * @param {string|number} value
 * @returns {string}
 */
export function normalizeLoadedPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/**
 * Validates a 10-digit Indian phone number (non-zero leading digit, rejects repeated-digit placeholders).
 * @param {string|number} value
 * @param {{ required?: boolean }} [options]
 * @returns {boolean}
 */
export function isValidPhone(value, { required = false } = {}) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return !required;
  if (!/^[1-9]\d{9}$/.test(trimmed)) return false;
  if (/^(\d)\1{9}$/.test(trimmed)) return false;
  return true;
}

export const SAMPLE_TAX_IDS = Object.freeze({
  PAN: 'AABCR1234F',
  GSTIN_BY_STATE: {
    '08': '08AABCR1234F1ZS',
    '07': '07AABCR1234F1ZU',
    '27': '27AABCR1234F1ZS',
    '24': '24AABCR1234F1ZY',
  },
  DEFAULT_GSTIN: '08AABCR1234F1ZS',
});

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const GSTIN_STRUCTURE_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const VALID_STATE_CODES = new Set([...INDIAN_STATES.map((s) => s.code), '28']);

/**
 * Uppercases and strips whitespace from PAN/GSTIN strings prior to validation.
 * @param {string} value
 * @returns {string}
 */
export function normalizeTaxId(value) {
  return String(value || '').replace(/\s+/g, '').toUpperCase();
}

/**
 * Resolves an Indian state name, alias, or 2-digit GST state code to its canonical 2-digit code.
 * @param {string} stateNameOrCode
 * @returns {string}
 */
export function resolveIndianStateCode(stateNameOrCode) {
  const raw = String(stateNameOrCode || '').trim();
  if (!raw) return '';
  if (/^[0-9]{2}$/.test(raw) && VALID_STATE_CODES.has(raw)) return raw;
  const match = INDIAN_STATES.find((s) => s.name.toLowerCase() === raw.toLowerCase());
  if (match) return match.code;
  const aliases = {
    'andhra pradesh (pre-2014)': '28',
    'jammu and kashmir': '01',
    'andaman and nicobar islands': '35',
    'dadra and nagar haveli and daman and diu': '26',
    'nct of delhi': '07',
    'new delhi': '07',
    orissa: '21',
    pondicherry: '34',
  };
  return aliases[raw.toLowerCase()] || '';
}

/**
 * Computes the 15th GSTIN checksum character from the first 14 characters using base-36 weighted mod-36.
 * @param {string} gstinFirst14
 * @returns {string} Single checksum character or `''` if input is invalid.
 */
export function computeGstinCheckChar(gstinFirst14) {
  const str = normalizeTaxId(gstinFirst14);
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

/**
 * Validates an Indian PAN (10-char `[A-Z]{5}[0-9]{4}[A-Z]`); returns error message or `''` when valid.
 * @param {string} value
 * @param {{ required?: boolean }} [options]
 * @returns {string}
 */
export function validatePanInput(value, { required = false } = {}) {
  const pan = normalizeTaxId(value);
  if (!pan) return required ? 'PAN is required (e.g. AABCR1234F)' : '';
  if (!PAN_REGEX.test(pan)) {
    return 'Invalid PAN format. Must be 10 characters: 5 letters, 4 digits, 1 letter (e.g. AABCR1234F)';
  }
  return '';
}

/**
 * Validates a 15-character GSTIN including structure, state code, mod-36 checksum, and optional PAN/state consistency.
 * @param {string} value
 * @param {{ pan?: string, state?: string, stateCode?: string, required?: boolean }} [options]
 * @returns {string} Error message or `''` when valid.
 */
export function validateGstinInput(value, { pan = '', state = '', stateCode = '', required = false } = {}) {
  const gstin = normalizeTaxId(value);
  if (!gstin) return required ? 'GSTIN is required (e.g. 08AABCR1234F1ZS)' : '';
  if (gstin.length !== 15) {
    return 'Invalid GSTIN length. GSTIN must be exactly 15 characters (e.g. 08AABCR1234F1ZS)';
  }
  if (!GSTIN_STRUCTURE_REGEX.test(gstin)) {
    return 'Invalid GSTIN format. Expected 2-digit state code + 10-char PAN + entity code + Z + checksum';
  }
  const gstStateCode = gstin.slice(0, 2);
  if (!VALID_STATE_CODES.has(gstStateCode)) {
    return `Invalid GSTIN state code "${gstStateCode}"`;
  }
  const expectedCheck = computeGstinCheckChar(gstin.slice(0, 14));
  if (!expectedCheck || gstin[14] !== expectedCheck) {
    return `Invalid GSTIN checksum character (expected "${expectedCheck}" for entered prefix)`;
  }
  const normalizedPan = normalizeTaxId(pan);
  if (normalizedPan && PAN_REGEX.test(normalizedPan) && gstin.slice(2, 12) !== normalizedPan) {
    return `GSTIN embedded PAN (${gstin.slice(2, 12)}) does not match entered PAN (${normalizedPan})`;
  }
  const expectedStateCode = resolveIndianStateCode(stateCode || state);
  if (expectedStateCode && gstStateCode !== expectedStateCode) {
    return `GSTIN state code (${gstStateCode}) does not match selected state (${expectedStateCode})`;
  }
  return '';
}

/**
 * Returns a structurally valid sample GSTIN placeholder for the given state name or code.
 * @param {string} stateNameOrCode
 * @returns {string}
 */
export function getSampleGstinForState(stateNameOrCode) {
  const code = resolveIndianStateCode(stateNameOrCode) || '08';
  return SAMPLE_TAX_IDS.GSTIN_BY_STATE[code] || SAMPLE_TAX_IDS.DEFAULT_GSTIN;
}
