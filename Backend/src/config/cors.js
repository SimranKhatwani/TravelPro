/**
 * Origin whitelist builder combining local dev URLs, deployed production Vercel origin,
 * and optional comma-separated overrides from CORS_ORIGIN / *_URL env variables.
 */
const DEFAULT_DEPLOYED_ORIGINS = ['https://travel-pro-flax.vercel.app'];
const DEFAULT_LOCAL_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function toOrigin(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed;
  }
}

/**
 * Resolve the complete Set of allowed browser origins for Express CORS and Socket.IO.
 * @returns {Set<string>}
 */
export function resolveAllowedOrigins() {
  const envOrigins = [
    process.env.CORS_ORIGIN,
    process.env.CLIENT_URL,
    process.env.TENANT_PORTAL_URL,
    process.env.SUPER_ADMIN_PORTAL_URL,
    process.env.DEPLOYED_CLIENT_URL,
  ]
    .filter(Boolean)
    .flatMap((v) => String(v).split(','))
    .map(toOrigin)
    .filter(Boolean);

  return new Set([
    ...DEFAULT_LOCAL_ORIGINS,
    ...DEFAULT_DEPLOYED_ORIGINS,
    ...envOrigins,
  ]);
}

export function createCorsOriginValidator() {
  const allowedOriginSet = resolveAllowedOrigins();
  return function corsOriginValidator(origin, callback) {
    if (!origin || allowedOriginSet.has(toOrigin(origin))) {
      return callback(null, true);
    }
    return callback(new Error(`Origin ${origin} not allowed by CORS`));
  };
}
