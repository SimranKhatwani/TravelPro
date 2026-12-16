import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { authenticatePlatformAdmin } from '../middlewares/platformAdmin.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import {
  createProvider,
  listProviders,
  updateProvider,
} from '../services/bookingProvider.service.js';

const router = Router();

// Tenant users can read active catalog only
router.get(
  '/',
  authenticate,
  enforceTenantAccess,
  authorizePermission(MODULES.BOOKING_INTEGRATIONS, ACTIONS.VIEW),
  async (req, res, next) => {
    try {
      const providers = await listProviders({ status: req.query?.status });
      res.status(200).json({ success: true, data: providers });
    } catch (err) {
      next(err);
    }
  }
);

// Only Platform Super Admin can create or modify the global provider catalog
router.post('/', authenticatePlatformAdmin, async (req, res, next) => {
  try {
    const provider = await createProvider(req.body);
    res.status(201).json({ success: true, data: provider });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', authenticatePlatformAdmin, validateObjectId('id'), async (req, res, next) => {
  try {
    const provider = await updateProvider(req.params.id, req.body);
    res.status(200).json({ success: true, data: provider });
  } catch (err) {
    next(err);
  }
});

export default router;
