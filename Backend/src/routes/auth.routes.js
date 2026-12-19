/**
 * @file Tenant User Authentication routes.
 * @module routes/auth
 *
 * Mount path: `/api/v1/auth` (rate-limited by `createAuthRateLimiter()` in `app.js`).
 *
 * Global router middlewares:
 * - None at the router level because `/login` is a public endpoint; protected endpoints attach
 *   `authenticate` and `enforceTenantAccess` individually.
 * - Platform Super Admin authentication is completely separate under `/api/v1/platform/auth/*`.
 *
 * RBAC permission boundaries:
 * - Authenticated tenant users may inspect their own session (`/me`), change their own password,
 *   and log out without additional module permissions.
 */
import { Router } from 'express';
import { authenticate } from '../middlewares/authenticate.js';
import { createAuthRateLimiter } from '../middlewares/security.js';
import { enforceTenantAccess } from '../middlewares/tenantAccess.js';
import { changePassword, login, logout, me } from '../controllers/auth.controller.js';

const router = Router();

// Public tenant-user login; brute-force rate limiter applies ONLY to this login route
router.post('/login', createAuthRateLimiter(), login);
// Authenticated session teardown for the current tenant user
router.post('/logout', authenticate, enforceTenantAccess, logout);
// Return authenticated tenant user profile, role, and resolved permission set
router.get('/me', authenticate, enforceTenantAccess, me);
// Allow the authenticated tenant user to rotate their own password
router.patch('/change-password', authenticate, enforceTenantAccess, changePassword);

export default router;
