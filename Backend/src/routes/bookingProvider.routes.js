import { Router } from 'express';
import { ACTIONS, MODULES } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { createProvider, listProviders } from '../services/bookingProvider.service.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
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

router.post(
  '/',
  authorizePermission(MODULES.BOOKING_INTEGRATIONS, ACTIONS.CREATE),
  async (req, res, next) => {
    try {
      const provider = await createProvider(req.body);
      res.status(201).json({ success: true, data: provider });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
