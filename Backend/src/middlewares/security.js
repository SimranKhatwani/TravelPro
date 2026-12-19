import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

/**
 * Recursively strip MongoDB operator keys ($gt, $where, etc.) and dotted keys
 * from an object in-place without reassigning Express 5 read-only getters.
 */
function stripUnsafeKeys(target, depth = 0) {
  if (!target || typeof target !== 'object' || depth > 8) return;
  if (Array.isArray(target)) {
    for (const item of target) stripUnsafeKeys(item, depth + 1);
    return;
  }
  for (const key of Object.keys(target)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete target[key];
    } else {
      stripUnsafeKeys(target[key], depth + 1);
    }
  }
}

export function noSqlInjectionGuard(req, res, next) {
  if (req.body && typeof req.body === 'object') stripUnsafeKeys(req.body);
  if (req.params && typeof req.params === 'object') stripUnsafeKeys(req.params);
  if (req.query && typeof req.query === 'object') stripUnsafeKeys(req.query);
  next();
}

export function createSecurityHeaders() {
  return helmet({
    contentSecurityPolicy: false, // Allows Swagger UI assets cleanly
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
}

export function createApiRateLimiter() {
  return rateLimit({
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
    max: Number(process.env.RATE_LIMIT_MAX || 500),
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: {
      success: false,
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests, please try again later.',
    },
  });
}

export function createAuthRateLimiter() {
  const isProd = process.env.NODE_ENV === 'production';
  return rateLimit({
    windowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
    max: Number(process.env.AUTH_RATE_LIMIT_MAX || (isProd ? 40 : 200)),
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: {
      success: false,
      code: 'AUTH_RATE_LIMIT_EXCEEDED',
      message: 'Too many authentication attempts, please try again later.',
    },
  });
}

/**
 * Structured request logger that never logs tokens, passwords, or secret payloads.
 */
export function structuredRequestLogger(req, res, next) {
  if (process.env.NODE_ENV === 'test' || process.env.LOG_LEVEL === 'silent') {
    return next();
  }

  const startedAt = Date.now();
  res.on('finish', () => {
    const entry = {
      level: res.statusCode >= 500 ? 'error' : 'info',
      timestamp: new Date().toISOString(),
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.statusCode,
      duration_ms: Date.now() - startedAt,
      tenant_id: req.user?.tenant_id ? String(req.user.tenant_id) : null,
      user_id: req.user?.user_id ? String(req.user.user_id) : null,
    };
    console.log(JSON.stringify(entry));
  });
  return next();
}
