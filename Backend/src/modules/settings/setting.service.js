import { getCurrentFinancialYear, getFinancialYearRange } from '../../utils/financialYear.js';
import { toObjectId } from '../../utils/objectId.js';
import { recordAuditLog } from '../auditLogs/auditLog.service.js';
import { Setting } from './setting.model.js';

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
