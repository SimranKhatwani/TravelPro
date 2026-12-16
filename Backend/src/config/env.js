/**
 * Validate required runtime environment variables at startup.
 * Fails fast in production if critical secrets or database URIs are missing or weak.
 */
export function validateEnvironment() {
  const env = process.env.NODE_ENV || 'development';
  const isProd = env === 'production';

  const errors = [];

  if (!process.env.MONGODB_URI && !process.env.MONGO_URI) {
    errors.push('MONGODB_URI is required');
  }

  if (!process.env.JWT_SECRET) {
    if (isProd) errors.push('JWT_SECRET is required in production');
  } else if (
    isProd &&
    (process.env.JWT_SECRET.length < 24 || /change_in_production|replace_with/i.test(process.env.JWT_SECRET))
  ) {
    errors.push('JWT_SECRET must be a strong secret (min 24 chars) in production');
  }

  if (isProd && !process.env.CREDENTIALS_ENCRYPTION_KEY) {
    errors.push('CREDENTIALS_ENCRYPTION_KEY is required in production');
  }

  if (isProd && !process.env.PLATFORM_ADMIN_SECRET && !process.env.PLATFORM_ADMIN_API_KEY) {
    errors.push('PLATFORM_ADMIN_SECRET or PLATFORM_ADMIN_API_KEY is required in production');
  }

  if (isProd && String(process.env.PAYMENT_MODE || '').toLowerCase() === 'demo') {
    if (process.env.ALLOW_DEMO_PAYMENT_IN_PROD !== 'true') {
      errors.push(
        'PAYMENT_MODE=demo cannot be enabled in production without explicit ALLOW_DEMO_PAYMENT_IN_PROD=true'
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(`Environment configuration validation failed:\n- ${errors.join('\n- ')}`);
  }
}
