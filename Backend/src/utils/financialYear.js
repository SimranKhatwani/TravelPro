import { AppError } from './AppError.js';

/**
 * Derive current Indian financial year string (April–March), e.g. "2026-27".
 */
export function getCurrentFinancialYear(date = new Date()) {
  const d = new Date(date);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  const endYearShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endYearShort}`;
}

/**
 * Parse a financial year like "2026-27" into UTC startDate and endDate.
 */
export function getFinancialYearRange(fy) {
  if (!fy || typeof fy !== 'string') {
    throw new AppError('Invalid financial_year format; expected YYYY-YY', 400, 'INVALID_FY');
  }
  const match = fy.trim().match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    throw new AppError('Invalid financial_year format; expected YYYY-YY', 400, 'INVALID_FY');
  }
  const startYear = Number(match[1]);
  const endShort = Number(match[2]);
  if ((startYear + 1) % 100 !== endShort) {
    throw new AppError('Invalid financial_year span', 400, 'INVALID_FY');
  }
  return {
    startDate: new Date(Date.UTC(startYear, 3, 1, 0, 0, 0, 0)),
    endDate: new Date(Date.UTC(startYear + 1, 2, 31, 23, 59, 59, 999)),
  };
}

/**
 * Build a MongoDB date range filter from start_date / end_date / financial_year query params.
 */
export function buildDateRangeFilter({ start_date, end_date, financial_year }) {
  let gte = null;
  let lte = null;

  if (financial_year) {
    const fyRange = getFinancialYearRange(financial_year);
    gte = fyRange.startDate;
    lte = fyRange.endDate;
  }

  if (start_date) {
    const parsedStart = new Date(start_date);
    if (Number.isNaN(parsedStart.getTime())) {
      throw new AppError('Invalid start_date', 400, 'INVALID_DATE');
    }
    parsedStart.setUTCHours(0, 0, 0, 0);
    gte = parsedStart;
  }

  if (end_date) {
    const parsedEnd = new Date(end_date);
    if (Number.isNaN(parsedEnd.getTime())) {
      throw new AppError('Invalid end_date', 400, 'INVALID_DATE');
    }
    parsedEnd.setUTCHours(23, 59, 59, 999);
    lte = parsedEnd;
  }

  if (gte && lte && gte > lte) {
    throw new AppError('start_date cannot be after end_date', 400, 'INVALID_DATE_RANGE');
  }

  if (!gte && !lte) return null;

  const range = {};
  if (gte) range.$gte = gte;
  if (lte) range.$lte = lte;
  return range;
}
