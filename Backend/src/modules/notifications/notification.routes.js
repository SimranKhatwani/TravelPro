import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { enforceBranchAccess } from '../../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../../middlewares/tenantAccess.js';
import { validateObjectId } from '../../middlewares/validateObjectId.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notification.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

router.get('/', async (req, res, next) => {
  try {
    const result = await listNotifications({
      tenantId: req.user.tenant_id,
      userId: req.user.user_id,
      branchScope: req.branchScope || null,
      queryParams: req.query,
    });
    res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
  } catch (err) {
    next(err);
  }
});

router.patch('/read-all', async (req, res, next) => {
  try {
    const result = await markAllNotificationsRead({
      tenantId: req.user.tenant_id,
      userId: req.user.user_id,
    });
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', validateObjectId('id'), async (req, res, next) => {
  try {
    const notif = await markNotificationRead({
      tenantId: req.user.tenant_id,
      notificationId: req.params.id,
    });
    res.status(200).json({ success: true, data: notif });
  } catch (err) {
    next(err);
  }
});

export default router;
