/**
 * @fileoverview Centralized HTTP/fetch client for both Tenant ERP (`api`) and Platform Super Admin (`platformApi`),
 * enforcing strict bearer-token separation, global 401 handlers, multipart uploads, and PDF download/print helpers.
 */
export const TOKEN_STORAGE_KEY = 'travelpro_auth_token';
export const PLATFORM_TOKEN_STORAGE_KEY = 'travelpro_platform_token';

export const LOCAL_API_V1_BASE = 'http://localhost:5000/api/v1';
export const DEPLOYED_API_V1_BASE = (
  import.meta.env.VITE_DEPLOYED_API_BASE_URL || 'https://travelpro-bzdy.onrender.com/api/v1'
)
  .trim()
  .replace(/\/+$/, '');

/**
 * Resolve API v1 base URL cleanly from VITE_API_BASE_URL or active runtime host.
 * Automatically uses local Backend on localhost/127.0.0.1 and Render Backend on deployed hosts (e.g. Vercel).
 */
export function resolveApiV1BaseUrl() {
  const isLocalHost =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(String(window.location?.hostname || '').toLowerCase());
  const envRaw = String(import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const fallback = isLocalHost ? LOCAL_API_V1_BASE : DEPLOYED_API_V1_BASE;
  const raw = envRaw && (isLocalHost || !/localhost|127\.0\.0\.1/i.test(envRaw)) ? envRaw : fallback;

  if (raw.endsWith('/api/v1')) return raw;
  if (raw.endsWith('/api')) return `${raw}/v1`;
  return `${raw}/api/v1`;
}

export const API_V1_BASE = resolveApiV1BaseUrl();

/**
 * Derives the Socket.IO server origin by stripping the `/api/v1` or `/api` suffix from `API_V1_BASE`.
 * @returns {string}
 */
export function resolveSocketBaseUrl() {
  return API_V1_BASE.replace(/\/api\/v1$/, '').replace(/\/api$/, '');
}

/**
 * Structured HTTP error raised for network failures or non-2xx API responses.
 */
export class ApiError extends Error {
  constructor(message, status = 500, code = 'API_ERROR', details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let tenantUnauthorizedHandler = null;
let platformUnauthorizedHandler = null;
let tenantMutationListener = null;

export function setTenantUnauthorizedHandler(fn) {
  tenantUnauthorizedHandler = fn;
}

export function setTenantMutationListener(fn) {
  tenantMutationListener = fn;
}

export function setPlatformUnauthorizedHandler(fn) {
  platformUnauthorizedHandler = fn;
}

/**
 * Reads the JWT bearer token from `sessionStorage` for either the tenant or platform scope.
 * @param {boolean} [platform=false] - True for Super Admin token, false for Tenant token.
 * @returns {string}
 */
export function getStoredToken(platform = false) {
  try {
    return window.sessionStorage.getItem(platform ? PLATFORM_TOKEN_STORAGE_KEY : TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

/**
 * Persists or removes the JWT bearer token in `sessionStorage` for the given scope.
 * @param {string} token - JWT string; falsy clears the stored token.
 * @param {boolean} [platform=false] - True for Super Admin token, false for Tenant token.
 */
export function setStoredToken(token, platform = false) {
  try {
    const key = platform ? PLATFORM_TOKEN_STORAGE_KEY : TOKEN_STORAGE_KEY;
    if (token) window.sessionStorage.setItem(key, token);
    else window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

/**
 * Serializes query parameters, omitting empty values and the `'ALL'` branch sentinel.
 * @param {Record<string, unknown>} [params={}]
 * @returns {string} Query string prefixed with `?`, or `''`.
 */
export function buildQueryString(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '' || v === 'ALL') return;
    sp.set(k, String(v));
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

function getStrictBearerToken(explicitToken, usePlatformToken) {
  if (explicitToken) return explicitToken;
  return getStoredToken(Boolean(usePlatformToken));
}

function normalizePlatformPath(path) {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (clean === '/platform' || clean.startsWith('/platform/')) return clean;
  return `/platform${clean}`;
}

/**
 * Core JSON/multipart fetch wrapper handling bearer injection, 401 session expiry callbacks, and post-mutation hooks.
 */
async function request(method, path, { params, body, token, usePlatformToken = false, headers = {}, isMultipart = false } = {}) {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_V1_BASE}${cleanPath}${buildQueryString(params)}`;
  const activeToken = getStrictBearerToken(token, usePlatformToken);

  const reqHeaders = { ...headers };
  if (activeToken) {
    reqHeaders.Authorization = `Bearer ${activeToken}`;
  }
  let fetchBody;
  if (isMultipart && body instanceof FormData) {
    fetchBody = body;
  } else if (body !== undefined && body !== null) {
    reqHeaders['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(url, { method, headers: reqHeaders, body: fetchBody, cache: 'no-store' });
  } catch (err) {
    throw new ApiError(
      err?.message || 'Unable to connect to TravelPro backend API. Ensure the backend server is running.',
      0,
      'NETWORK_ERROR'
    );
  }

  const contentType = res.headers.get('content-type') || '';
  let payload = null;
  if (contentType.includes('application/json')) {
    payload = await res.json().catch(() => null);
  } else {
    const text = await res.text().catch(() => '');
    payload = text ? { message: text } : null;
  }

  if (!res.ok) {
    if (res.status === 401) {
      if (usePlatformToken && platformUnauthorizedHandler && !cleanPath.includes('/platform/auth/login')) {
        platformUnauthorizedHandler(payload?.message || 'Super Admin session expired. Please sign in again.');
      } else if (!usePlatformToken && tenantUnauthorizedHandler && !cleanPath.includes('/auth/login')) {
        tenantUnauthorizedHandler(payload?.message || 'Session expired. Please sign in again.');
      }
    }
    throw new ApiError(
      payload?.message || `Request failed (${res.status})`,
      res.status,
      payload?.code || 'REQUEST_FAILED',
      payload
    );
  }

  if (!usePlatformToken && tenantMutationListener && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !cleanPath.startsWith('/auth/')) {
    try {
      tenantMutationListener(cleanPath);
    } catch {
      // Ignore listener errors
    }
  }

  return payload;
}

/**
 * Downloads a binary endpoint (e.g. PDF receipt/invoice) with strict scope token and extracts `Content-Disposition` filename.
 */
async function fetchBinaryResponse(path, { params, usePlatformToken = false } = {}) {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_V1_BASE}${cleanPath}${buildQueryString(params)}`;
  const token = getStrictBearerToken(null, usePlatformToken);
  const res = await fetch(url, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    if (res.status === 401) {
      if (usePlatformToken && platformUnauthorizedHandler) {
        platformUnauthorizedHandler(errJson?.message || 'Super Admin session expired.');
      } else if (!usePlatformToken && tenantUnauthorizedHandler) {
        tenantUnauthorizedHandler(errJson?.message || 'Session expired.');
      }
    }
    throw new ApiError(
      errJson?.message || `Download failed (${res.status})`,
      res.status,
      errJson?.code || 'DOWNLOAD_FAILED'
    );
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  return { blob, filename: match?.[1] || null };
}

/**
 * Tenant-scoped API client (`travelpro_auth_token`).
 */
export const api = {
  get: (path, params, opts = {}) => request('GET', path, { ...opts, params, usePlatformToken: false }),
  post: (path, body, opts = {}) => request('POST', path, { ...opts, body, usePlatformToken: false }),
  put: (path, body, opts = {}) => request('PUT', path, { ...opts, body, usePlatformToken: false }),
  patch: (path, body, opts = {}) => request('PATCH', path, { ...opts, body, usePlatformToken: false }),
  delete: (path, opts = {}) => request('DELETE', path, { ...opts, usePlatformToken: false }),
  upload: (path, formData, opts = {}) =>
    request('POST', path, { ...opts, body: formData, isMultipart: true, usePlatformToken: false }),
  async download(path, fallbackFilename = 'download', params = {}) {
    const { blob, filename } = await fetchBinaryResponse(path, { params, usePlatformToken: false });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename || fallbackFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return filename || fallbackFilename;
  },
  async openBlob(path, params = {}) {
    const { blob } = await fetchBinaryResponse(path, { params, usePlatformToken: false });
    return URL.createObjectURL(blob);
  },
  async printPdf(path, params = {}) {
    const { blob } = await fetchBinaryResponse(path, { params, usePlatformToken: false });
    const objectUrl = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.src = objectUrl;
    document.body.appendChild(iframe);

    const cleanup = () => {
      setTimeout(() => {
        iframe.remove();
        URL.revokeObjectURL(objectUrl);
      }, 60000);
    };

    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.open(objectUrl, '_blank', 'noopener');
      } finally {
        cleanup();
      }
    };
  },
};

/**
 * Platform Super Admin API client (`travelpro_platform_token`), automatically prefixing `/platform`.
 */
export const platformApi = {
  get: (path, params, opts = {}) =>
    request('GET', normalizePlatformPath(path), { ...opts, params, usePlatformToken: true }),
  post: (path, body, opts = {}) =>
    request('POST', normalizePlatformPath(path), { ...opts, body, usePlatformToken: true }),
  put: (path, body, opts = {}) =>
    request('PUT', normalizePlatformPath(path), { ...opts, body, usePlatformToken: true }),
  patch: (path, body, opts = {}) =>
    request('PATCH', normalizePlatformPath(path), { ...opts, body, usePlatformToken: true }),
  delete: (path, opts = {}) =>
    request('DELETE', normalizePlatformPath(path), { ...opts, usePlatformToken: true }),
};
