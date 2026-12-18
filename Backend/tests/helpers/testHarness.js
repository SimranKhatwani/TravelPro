import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { createApp } from '../../src/app.js';
import { closeSocket, initializeSocket } from '../../src/realtime/socket.js';
import { seedSampleData } from '../../src/seed/seedRbac.js';
import mongoose from 'mongoose';

function buildIsolatedTestUri(suiteName) {
  const baseUri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/travelpro_test_default';
  if (/mongodb\+srv:/i.test(baseUri) || !/127\.0\.0\.1|localhost/i.test(baseUri)) {
    throw new Error(
      `Refusing to run destructive test suite against non-local database URI: ${baseUri}`
    );
  }
  const url = new URL(baseUri);
  url.pathname = `/travelpro_test_${suiteName}`;
  return url.toString();
}

export async function startTestContext(suiteName) {
  process.env.NODE_ENV = 'test';
  process.env.PAYMENT_MODE = 'demo';
  process.env.STORAGE_DRIVER = 'local';
  process.env.STORAGE_PROVIDER = 'local';
  process.env.EMAIL_PROVIDER = 'sandbox';
  process.env.SMS_PROVIDER = 'sandbox';
  process.env.JWT_SECRET = 'test_jwt_secret_key_for_isolated_tests_min_32_chars';
  process.env.JWT_ACCESS_EXPIRES_IN = '1d';
  process.env.CREDENTIALS_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef';
  process.env.PLATFORM_ADMIN_EMAIL = 'superadmin@travelpro.platform';
  process.env.PLATFORM_ADMIN_PASSWORD = 'PlatformAdmin@123';
  process.env.PLATFORM_ADMIN_SECRET = 'test_platform_admin_secret_min_32_chars';
  process.env.PLATFORM_ADMIN_API_KEY = 'test-platform-api-key-2026';

  const uploadTempDir = path.join(os.tmpdir(), `travelpro_uploads_${suiteName}_${Date.now()}`);
  process.env.LOCAL_UPLOAD_DIR = uploadTempDir;

  const uri = buildIsolatedTestUri(suiteName);
  process.env.MONGODB_URI = uri;
  delete process.env.MONGODB_DB_NAME;

  await connectDatabase(uri);
  await mongoose.connection.dropDatabase();
  await seedSampleData();

  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  initializeSocket(server);
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function request(method, routePath, { token = null, headers = {}, body = null } = {}) {
    const reqHeaders = { ...headers };
    if (token) reqHeaders.Authorization = `Bearer ${token}`;

    let fetchBody;
    if (body instanceof FormData) {
      fetchBody = body;
    } else if (body !== null && body !== undefined) {
      reqHeaders['Content-Type'] = 'application/json';
      fetchBody = JSON.stringify(body);
    }

    const response = await fetch(`${baseUrl}${routePath}`, {
      method,
      headers: reqHeaders,
      body: fetchBody,
    });

    const contentType = response.headers.get('content-type') || '';
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    let json = null;
    if (contentType.includes('application/json')) {
      json = JSON.parse(buffer.toString('utf8'));
    }

    return {
      status: response.status,
      headers: response.headers,
      json,
      buffer,
      text: buffer.toString('utf8'),
    };
  }

  async function loginTenant(tenant_code, email, password = 'Password@123') {
    const res = await request('POST', '/api/v1/auth/login', {
      body: { tenant_code, email, password },
    });
    assert.equal(res.status, 200, `Login failed for ${tenant_code}/${email}: ${res.text}`);
    return res.json.data;
  }

  async function loginPlatformAdmin() {
    const res = await request('POST', '/api/v1/platform/auth/login', {
      body: {
        email: process.env.PLATFORM_ADMIN_EMAIL,
        password: process.env.PLATFORM_ADMIN_PASSWORD,
      },
    });
    assert.equal(res.status, 200, `Platform admin login failed: ${res.text}`);
    return res.json.data.token;
  }

  async function close() {
    await closeSocket();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
    await fs.rm(uploadTempDir, { recursive: true, force: true }).catch(() => {});
  }

  return {
    baseUrl,
    request,
    loginTenant,
    loginPlatformAdmin,
    close,
  };
}
