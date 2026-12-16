import { Router } from 'express';
import { authenticate } from '../middlewares/authenticate.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { changePassword, login, logout, me } from '../controllers/auth.controller.js';

const router = Router();

router.post('/login', login);
router.post('/logout', authenticate, enforceTenantAccess, logout);
router.get('/me', authenticate, enforceTenantAccess, me);
router.patch('/change-password', authenticate, enforceTenantAccess, changePassword);

export default router;
