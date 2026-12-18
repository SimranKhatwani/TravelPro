import { Router } from 'express';
import { ACTIONS, MODULES, resolveAllowedNotificationModules } from '../constants/permissions.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorizePermission } from '../middlewares/authorizePermission.js';
import { enforceBranchAccess } from '../middlewares/branchAccess.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { validateObjectId } from '../middlewares/validateObjectId.js';
import { assertValidPhoneNumber } from '../utils/phone.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notification.service.js';
import { dispatchChannelNotifications } from '../services/notificationDelivery.service.js';

const router = Router();

router.use(authenticate, enforceTenantAccess, enforceBranchAccess());

router.get('/', async (req, res, next) => {
  try {
    const result = await listNotifications({
      tenantId: req.user.tenant_id,
      userId: req.user.user_id,
      branchScope: req.branchScope || null,
      allowedModules: resolveAllowedNotificationModules(req.permissionSet),
      queryParams: req.query,
    });
    res.status(200).json({ success: true, data: result.items, pagination: result.pagination });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/dispatch',
  authorizePermission(MODULES.ADMINISTRATION, ACTIONS.MANAGE),
  async (req, res, next) => {
    try {
      const recipientPhone = req.body?.recipient_phone
        ? assertValidPhoneNumber(req.body.recipient_phone, { fieldName: 'recipient_phone' })
        : '';
      const results = await dispatchChannelNotifications({
        tenantId: req.user.tenant_id,
        branchId: req.branchScope || req.body?.branch_id || null,
        module: req.body?.module || 'administration',
        templateKey: req.body?.template_key || 'custom',
        eventKey: req.body?.event_key || null,
        recipientEmail: req.body?.recipient_email || '',
        recipientPhone,
        entityType: req.body?.entity_type || 'Notification',
        entityId: req.body?.entity_id || '',
        data: req.body?.data || { title: req.body?.title, message: req.body?.message },
        channels: req.body?.channels || ['email', 'sms'],
      });
      res.status(201).json({ success: true, data: results });
    } catch (err) {
      next(err);
    }
  }
);

router.patch('/read-all', async (req, res, next) => {
  try {
    const result = await markAllNotificationsRead({
      tenantId: req.user.tenant_id,
      userId: req.user.user_id,
      branchScope: req.branchScope || null,
      allowedModules: resolveAllowedNotificationModules(req.permissionSet),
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
      branchScope: req.branchScope || null,
      allowedModules: resolveAllowedNotificationModules(req.permissionSet),
    });
    res.status(200).json({ success: true, data: notif });
  } catch (err) {
    next(err);
  }
});

export default router;
