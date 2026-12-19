/**
 * @fileoverview HTTP request handlers for reading and updating the authenticated tenant's profile.
 * All operations are strictly scoped to `req.user.tenant_id` established by `authenticate`.
 */

import { getTenantProfile, updateTenantProfile } from '../services/tenant.service.js';

/**
 * Retrieve the authenticated tenant agency's profile, tax identifiers, and settings.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function getTenantProfileHandler(req, res, next) {
  try {
    const tenant = await getTenantProfile(req.user.tenant_id);
    res.status(200).json({ success: true, data: tenant });
  } catch (err) {
    next(err);
  }
}

/**
 * Update the authenticated tenant agency's profile fields (e.g., contact details, GSTIN, PAN, address).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {Promise<void>}
 */
export async function updateTenantProfileHandler(req, res, next) {
  try {
    const tenant = await updateTenantProfile(req.user.tenant_id, req.body);
    res.status(200).json({ success: true, data: tenant });
  } catch (err) {
    next(err);
  }
}
