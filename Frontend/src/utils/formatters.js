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

export const TRAVEL_CATEGORIES = [
  'Flight Booking',
  'Hotel Booking',
  'Holiday Package',
  'Tour Package',
  'Bus Booking',
  'Train Booking',
  'Visa Service',
  'Travel Insurance',
  'Car Rental',
  'Cruise Booking',
];

export const VENDOR_TYPES = [
  'Airline',
  'Hotel',
  'Tour Operator',
  'Transport Provider',
  'Visa Provider',
  'Insurance Provider',
  'Other Supplier',
];

export const BOOKING_STATUSES = [
  'Enquiry',
  'Quotation Sent',
  'Confirmed',
  'Partially Paid',
  'Fully Paid',
  'Completed',
  'Cancelled',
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

export const SAC_CATALOG = [
  {
    code: '998551',
    description: 'Air Transport Reservation & Ticketing Service',
    defaultGstRate: 18,
    taxNote: '18% GST on agency service fee; airfare component treated as pure agent / airline tax',
    category: 'Flight Booking',
  },
  {
    code: '998552',
    description: 'Rail, Bus & Cruise Transport Reservation Service',
    defaultGstRate: 5,
    taxNote: '5% GST on AC rail/bus reservation or cruise booking',
    category: 'Train Booking',
  },
  {
    code: '998553',
    description: 'Hotel & Accommodation Reservation Service',
    defaultGstRate: 12,
    taxNote: '12% / 18% GST depending on room tariff slab',
    category: 'Hotel Booking',
  },
  {
    code: '998554',
    description: 'Package Tour Services (Domestic & Outbound)',
    defaultGstRate: 5,
    taxNote: '5% GST without ITC (or 18% with ITC under tour operator scheme)',
    category: 'Holiday Package',
  },
  {
    code: '998555',
    description: 'Tour Operator & Sightseeing Arrangement Services',
    defaultGstRate: 5,
    taxNote: '5% GST under tour operator composite scheme',
    category: 'Tour Package',
  },
  {
    code: '998559',
    description: 'Visa Assistance & Other Travel Arrangement Services',
    defaultGstRate: 18,
    taxNote: '18% GST on visa processing & facilitation service charges',
    category: 'Visa Service',
  },
  {
    code: '997139',
    description: 'Travel Insurance Facilitation & Auxiliary Services',
    defaultGstRate: 18,
    taxNote: '18% GST on insurance service / commission',
    category: 'Travel Insurance',
  },
  {
    code: '996411',
    description: 'Local Cab, Chauffeur & Car Rental Services',
    defaultGstRate: 5,
    taxNote: '5% GST without fuel ITC or 12% with ITC',
    category: 'Car Rental',
  },
];

export function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatINRCompact(value) {
  const num = Number(value) || 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}K`;
  return formatINR(num);
}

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

export function toISODate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function round2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

export function generateId(prefix = 'ID') {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export function getStateName(code) {
  return INDIAN_STATES.find((s) => s.code === code)?.name || 'Rajasthan';
}

export function exportToCSV(filename, headers, rows) {
  const escape = (val) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function numberToWordsINR(amount) {
  const num = Math.floor(Math.abs(Number(amount) || 0));
  if (num === 0) return 'Rupees Zero Only';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n) => {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`.trim();
  };

  const threeDigits = (n) => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${h ? ones[h] + ' Hundred' : ''}${rem ? (h ? ' ' : '') + twoDigits(rem) : ''}`.trim();
  };

  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const rest = num % 1000;

  const parts = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));

  return `Rupees ${parts.join(' ')} Only`;
}

export function getCurrentFinancialYear(date = new Date()) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

export function getFinancialYearOptions(count = 3, baseDate = new Date()) {
  const current = getCurrentFinancialYear(baseDate);
  const startYear = Number(current.split('-')[0]);
  return Array.from({ length: count }, (_, idx) => {
    const sy = startYear + idx;
    const ey = String((sy + 1) % 100).padStart(2, '0');
    return `${sy}-${ey}`;
  });
}

export function isPastFinancialYear(fy, baseDate = new Date()) {
  if (!fy || typeof fy !== 'string') return false;
  const match = fy.trim().match(/^(\d{4})-(\d{2})$/);
  if (!match) return false;
  const fyStartYear = Number(match[1]);
  const currentStartYear = Number(getCurrentFinancialYear(baseDate).split('-')[0]);
  return fyStartYear < currentStartYear;
}

export function sanitizePhoneInput(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 10);
}

export function normalizeLoadedPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length > 10 ? digits.slice(-10) : digits;
}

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

export function normalizeTaxId(value) {
  return String(value || '').replace(/\s+/g, '').toUpperCase();
}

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

export function validatePanInput(value, { required = false } = {}) {
  const pan = normalizeTaxId(value);
  if (!pan) return required ? 'PAN is required (e.g. AABCR1234F)' : '';
  if (!PAN_REGEX.test(pan)) {
    return 'Invalid PAN format. Must be 10 characters: 5 letters, 4 digits, 1 letter (e.g. AABCR1234F)';
  }
  return '';
}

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

export function getSampleGstinForState(stateNameOrCode) {
  const code = resolveIndianStateCode(stateNameOrCode) || '08';
  return SAMPLE_TAX_IDS.GSTIN_BY_STATE[code] || SAMPLE_TAX_IDS.DEFAULT_GSTIN;
}
