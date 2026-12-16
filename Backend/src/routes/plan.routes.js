import { Router } from 'express';
import { authenticate } from '../middlewares/authenticate.js';
import { authenticatePlatformAdmin } from '../middlewares/platformAdmin.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { createPlan, listPlans, updatePlan } from '../services/subscription.service.js';

const router = Router();

router.get('/', authenticate, async (req, res, next) => {
  try {
    const plans = await listPlans({ status: req.query?.status });
    res.status(200).json({ success: true, data: plans });
  } catch (err) {
    next(err);
  }
});

router.post('/', authenticatePlatformAdmin, async (req, res, next) => {
  try {
    const plan = await createPlan(req.body);
    res.status(201).json({ success: true, data: plan });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', authenticatePlatformAdmin, validateObjectId('id'), async (req, res, next) => {
  try {
    const plan = await updatePlan(req.params.id, req.body);
    res.status(200).json({ success: true, data: plan });
  } catch (err) {
    next(err);
  }
});

export default router;
