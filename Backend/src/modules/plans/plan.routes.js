import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { listPlans } from '../subscriptions/subscription.service.js';

const router = Router();

router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const plans = await listPlans({ status: req.query?.status });
    res.status(200).json({ success: true, data: plans });
  } catch (err) {
    next(err);
  }
});

export default router;
