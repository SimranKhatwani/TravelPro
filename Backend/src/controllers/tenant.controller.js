import { getTenantProfile, updateTenantProfile } from '../services/tenant.service.js';

export async function getTenantProfileHandler(req, res, next) {
  try {
    const tenant = await getTenantProfile(req.user.tenant_id);
    res.status(200).json({ success: true, data: tenant });
  } catch (err) {
    next(err);
  }
}

export async function updateTenantProfileHandler(req, res, next) {
  try {
    const tenant = await updateTenantProfile(req.user.tenant_id, req.body);
    res.status(200).json({ success: true, data: tenant });
  } catch (err) {
    next(err);
  }
}
