import { getCurrentFinancialYear, getFinancialYearRange } from '../utils/financialYear.js';
import { toObjectId } from '../utils/objectId.js';
import { recordAuditLog } from './auditLog.service.js';
import { Setting } from '../models/setting.model.js';
import { Booking } from '../models/booking.model.js';
import { Enquiry } from '../models/enquiry.model.js';
import { FinancialTransaction } from '../models/financialTransaction.model.js';
import { JournalEntry } from '../models/journalEntry.model.js';
import { PurchaseBill } from '../models/purchaseBill.model.js';
import { Quotation } from '../models/quotation.model.js';
import { SalesInvoice } from '../models/salesInvoice.model.js';

export async function getOrCreateTenantSettings(tenantId) {
  const setting = await Setting.findOneAndUpdate(
    { tenant_id: toObjectId(tenantId) },
    {
      $setOnInsert: {
        tenant_id: toObjectId(tenantId),
        financial_year: getCurrentFinancialYear(),
      },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );
  return setting;
}

export async function updateTenantSettings({ tenantId, actorUserId, payload = {} }) {
  const setting = await getOrCreateTenantSettings(tenantId);

  if (payload.financial_year !== undefined) {
    getFinancialYearRange(payload.financial_year); // validates format
    setting.financial_year = payload.financial_year.trim();
  }

  const scalarFields = [
    'fy_start_month',
    'currency',
    'company_state',
    'company_state_code',
    'gst_enabled',
    'gst_registration_type',
    'tcs_enabled',
    'tcs_threshold',
  ];

  for (const field of scalarFields) {
    if (payload[field] !== undefined) {
      setting[field] = payload[field];
    }
  }

  if (payload.number_prefixes && typeof payload.number_prefixes === 'object') {
    setting.number_prefixes = {
      ...(setting.number_prefixes || {}),
      ...payload.number_prefixes,
    };
  }

  if (payload.tax_rules && typeof payload.tax_rules === 'object') {
    setting.tax_rules = {
      ...(setting.tax_rules || {}),
      ...payload.tax_rules,
    };
  }

  if (payload.general && typeof payload.general === 'object') {
    setting.general = {
      ...(setting.general || {}),
      ...payload.general,
    };
  }

  await setting.save();

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    module: 'administration',
    action: 'update_settings',
    entityType: 'Setting',
    entityId: setting._id,
    summary: 'Updated tenant application & financial year settings',
    metadata: payload,
  });

  return setting.toJSON();
}

/**
 * Derive financial years that actually contain tenant business records,
 * always including the current Indian financial year.
 */
export async function getAvailableFinancialYears(tenantId) {
  const tid = toObjectId(tenantId);
  const currentFy = getCurrentFinancialYear();
  const scope = { tenant_id: tid };

  const [
    enquiryDates,
    enquiryTravelDates,
    quotationDates,
    bookingDates,
    bookingTravelDates,
    invoiceDates,
    billDates,
    txDates,
    journalDates,
    setting,
  ] = await Promise.all([
    Enquiry.distinct('enquiry_date', scope),
    Enquiry.distinct('travel_start_date', scope),
    Quotation.distinct('quotation_date', scope),
    Booking.distinct('booking_date', scope),
    Booking.distinct('travel_start_date', scope),
    SalesInvoice.distinct('invoice_date', scope),
    PurchaseBill.distinct('bill_date', scope),
    FinancialTransaction.distinct('transaction_date', scope),
    JournalEntry.distinct('entry_date', scope),
    Setting.findOne(scope).select('financial_year').lean(),
  ]);

  const fySet = new Set([currentFy]);
  const currentStartYear = Number(currentFy.split('-')[0]);

  if (setting?.financial_year && /^\d{4}-\d{2}$/.test(setting.financial_year)) {
    const settingStartYear = Number(setting.financial_year.split('-')[0]);
    if (settingStartYear >= currentStartYear) {
      fySet.add(setting.financial_year);
    }
  }

  const allDates = [
    ...enquiryDates,
    ...enquiryTravelDates,
    ...quotationDates,
    ...bookingDates,
    ...bookingTravelDates,
    ...invoiceDates,
    ...billDates,
    ...txDates,
    ...journalDates,
  ];

  for (const rawDate of allDates) {
    if (!rawDate) continue;
    const d = new Date(rawDate);
    if (Number.isNaN(d.getTime())) continue;
    fySet.add(getCurrentFinancialYear(d));
  }

  return Array.from(fySet).sort((a, b) => Number(a.split('-')[0]) - Number(b.split('-')[0]));
}
