export const TOKEN_STORAGE_KEY = 'travelpro_auth_token';
export const PLATFORM_TOKEN_STORAGE_KEY = 'travelpro_platform_token';

/**
 * Resolve API v1 base URL cleanly from VITE_API_BASE_URL.
 * Accepts http://localhost:5000, http://localhost:5000/api, or http://localhost:5000/api/v1.
 */
export function resolveApiV1BaseUrl() {
  const raw = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1').trim().replace(/\/+$/, '');
  if (raw.endsWith('/api/v1')) return raw;
  if (raw.endsWith('/api')) return `${raw}/v1`;
  return `${raw}/api/v1`;
}

export const API_V1_BASE = resolveApiV1BaseUrl();

export class ApiError extends Error {
  constructor(message, status = 500, code = 'API_ERROR', details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler = null;
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export function getStoredToken(platform = false) {
  try {
    return window.sessionStorage.getItem(platform ? PLATFORM_TOKEN_STORAGE_KEY : TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token, platform = false) {
  try {
    const key = platform ? PLATFORM_TOKEN_STORAGE_KEY : TOKEN_STORAGE_KEY;
    if (token) window.sessionStorage.setItem(key, token);
    else window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function buildQueryString(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '' || v === 'ALL') return;
    sp.set(k, String(v));
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

function getActiveBearerToken(explicitToken, usePlatformToken) {
  if (explicitToken) return explicitToken;
  if (usePlatformToken) {
    return getStoredToken(true) || getStoredToken(false);
  }
  return getStoredToken(false) || getStoredToken(true);
}

async function request(method, path, { params, body, token, usePlatformToken = false, headers = {}, isMultipart = false } = {}) {
  const url = `${API_V1_BASE}${path.startsWith('/') ? path : `/${path}`}${buildQueryString(params)}`;
  const activeToken = getActiveBearerToken(token, usePlatformToken);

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
    res = await fetch(url, { method, headers: reqHeaders, body: fetchBody });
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
    if (res.status === 401 && unauthorizedHandler && !path.includes('/auth/login') && !path.includes('/platform/auth/login')) {
      unauthorizedHandler(payload?.message || 'Session expired. Please sign in again.');
    }
    throw new ApiError(
      payload?.message || `Request failed (${res.status})`,
      res.status,
      payload?.code || 'REQUEST_FAILED',
      payload
    );
  }

  return payload;
}

async function fetchBinaryResponse(path, { params, usePlatformToken = false } = {}) {
  const url = `${API_V1_BASE}${path.startsWith('/') ? path : `/${path}`}${buildQueryString(params)}`;
  const token = getActiveBearerToken(null, usePlatformToken);
  const res = await fetch(url, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    if (res.status === 401 && unauthorizedHandler) {
      unauthorizedHandler(errJson?.message || 'Session expired.');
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

export const api = {
  get: (path, params, opts = {}) => request('GET', path, { ...opts, params }),
  post: (path, body, opts = {}) => request('POST', path, { ...opts, body }),
  put: (path, body, opts = {}) => request('PUT', path, { ...opts, body }),
  patch: (path, body, opts = {}) => request('PATCH', path, { ...opts, body }),
  delete: (path, opts = {}) => request('DELETE', path, opts),
  upload: (path, formData, opts = {}) =>
    request('POST', path, { ...opts, body: formData, isMultipart: true }),
  async download(path, fallbackFilename = 'download', params = {}) {
    const { blob, filename } = await fetchBinaryResponse(path, { params });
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
    const { blob } = await fetchBinaryResponse(path, { params });
    return URL.createObjectURL(blob);
  },
};
