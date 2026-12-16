import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError } from '../utils/AppError.js';

function safeStringEqual(a = '', b = '') {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getPlatformAdminConfig() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    email: process.env.PLATFORM_ADMIN_EMAIL || (isProd ? '' : 'superadmin@travelpro.platform'),
    password: process.env.PLATFORM_ADMIN_PASSWORD || (isProd ? '' : 'PlatformAdmin@123'),
    secret:
      process.env.PLATFORM_ADMIN_SECRET ||
      process.env.JWT_SECRET ||
      (isProd ? '' : 'travelpro_platform_dev_secret'),
    apiKey: process.env.PLATFORM_ADMIN_API_KEY || '',
  };
}

export function issuePlatformAdminToken(email) {
  const cfg = getPlatformAdminConfig();
  if (!cfg.secret) {
    throw new AppError('Platform admin JWT secret not configured', 500, 'SERVER_MISCONFIGURED');
  }
  return jwt.sign(
    {
      sub: 'platform_super_admin',
      email,
      role: 'PLATFORM_SUPER_ADMIN',
      scope: 'platform_super_admin',
    },
    cfg.secret,
    { expiresIn: process.env.PLATFORM_JWT_EXPIRES_IN || '8h' }
  );
}

/**
 * Restrict access strictly to Platform Super Admin callers.
 * Tenant-scoped JWTs are always rejected with 403 PLATFORM_ADMIN_REQUIRED.
 */
export function authenticatePlatformAdmin(req, res, next) {
  const cfg = getPlatformAdminConfig();

  const headerKey = req.headers['x-platform-admin-key'];
  if (headerKey && cfg.apiKey && safeStringEqual(headerKey, cfg.apiKey)) {
    req.platformAdmin = { role: 'PLATFORM_SUPER_ADMIN', auth_method: 'api_key' };
    return next();
  }

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return next(
      new AppError('Platform Super Admin authentication required', 401, 'UNAUTHORIZED')
    );
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(
      new AppError('Platform Super Admin authentication required', 401, 'UNAUTHORIZED')
    );
  }

  // First try platform secret; if different from JWT_SECRET, tenant tokens fail or fail scope check
  let decoded = null;
  try {
    decoded = jwt.verify(token, cfg.secret);
  } catch {
    // Check if it's a valid tenant JWT (if JWT_SECRET !== cfg.secret) to return 403 instead of 401
    if (process.env.JWT_SECRET && process.env.JWT_SECRET !== cfg.secret) {
      try {
        const tenantDecoded = jwt.verify(token, process.env.JWT_SECRET);
        if (tenantDecoded?.tenant_id) {
          return next(
            new AppError(
              'Forbidden: Platform Super Admin privileges required',
              403,
              'PLATFORM_ADMIN_REQUIRED'
            )
          );
        }
      } catch {
        // invalid token
      }
    }
    return next(new AppError('Invalid or expired platform admin token', 401, 'INVALID_TOKEN'));
  }

  if (
    decoded?.scope !== 'platform_super_admin' ||
    decoded?.role !== 'PLATFORM_SUPER_ADMIN' ||
    decoded?.tenant_id
  ) {
    return next(
      new AppError(
        'Forbidden: Platform Super Admin privileges required',
        403,
        'PLATFORM_ADMIN_REQUIRED'
      )
    );
  }

  req.platformAdmin = {
    role: 'PLATFORM_SUPER_ADMIN',
    email: decoded.email,
    auth_method: 'jwt',
  };
  return next();
}

export function verifyPlatformAdminCredentials(email, password) {
  const cfg = getPlatformAdminConfig();
  if (!cfg.email || !cfg.password) {
    throw new AppError(
      'Platform Super Admin credentials are not configured',
      500,
      'SERVER_MISCONFIGURED'
    );
  }
  const emailOk = safeStringEqual(String(email || '').trim().toLowerCase(), cfg.email.toLowerCase());
  const pwdOk = safeStringEqual(String(password || ''), cfg.password);
  return emailOk && pwdOk;
}
