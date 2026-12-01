const PROD_FALLBACK_API_URL = 'https://lms-u0fy.onrender.com';

function resolveApiBase() {
  const configured = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (import.meta.env.PROD && typeof window !== 'undefined') {
    const { hostname, origin } = window.location;
    if (hostname && hostname !== 'localhost' && hostname !== '127.0.0.1') {
      return origin === PROD_FALLBACK_API_URL ? '' : PROD_FALLBACK_API_URL;
    }
  }
  return '';
}

export const API_BASE = resolveApiBase();
const BASE = API_BASE;
const TOKEN_KEY = 'lms.token';
const MEDIA_KEY = 'lms.media';

export const session = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  get media() { return localStorage.getItem(MEDIA_KEY); },
  set(token, media) { localStorage.setItem(TOKEN_KEY, token); if (media) localStorage.setItem(MEDIA_KEY, media); },
  setMedia(m) { localStorage.setItem(MEDIA_KEY, m); },
  clear() { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(MEDIA_KEY); },
};

let onAuthLost = (err) => {
  if (typeof window !== 'undefined' && window.__onAuthLost) {
    window.__onAuthLost(err);
  }
};
export const setAuthLostHandler = (fn) => {
  onAuthLost = fn;
  if (typeof window !== 'undefined') window.__onAuthLost = fn;
};

export class ApiError extends Error {
  constructor(message, status, code, data) { super(message); this.status = status; this.code = code; this.data = data; }
}

const qs = (params) => {
  const p = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.append(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

function defaultHttpMessage(status) {
  if (status === 400) return 'Invalid request (400). Please check your input.';
  if (status === 401) return 'Authentication failed (401). Invalid email or password.';
  if (status === 403) return 'Access denied (403). You do not have permission for this action.';
  if (status === 404) return 'API endpoint not found (404).';
  if (status >= 500) return `Server error (${status}). Please try again shortly.`;
  return `Request failed (${status})`;
}

async function handle(res, silent) {
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json().catch(() => ({})) : null;
  if (!res.ok) {
    console.warn('[api] HTTP error', { status: res.status, url: res.url, code: data?.code });
    const err = new ApiError(data?.message || defaultHttpMessage(res.status), res.status, data?.code, data);
    if (!silent && (res.status === 401 || data?.code === 'ACCOUNT_INACTIVE' || data?.code === 'SESSION_INVALID')) {
      session.clear();
      onAuthLost(err);
    }
    if (!silent && res.status === 403 && data?.code === 'FORBIDDEN') {
      if (typeof window !== 'undefined' && window.__onRoleConflict) {
        window.__onRoleConflict();
      }
    }
    throw err;
  }
  return data;
}

async function request(method, path, { body, params, form, silent, timeoutMs = 30000 } = {}) {
  const headers = {};
  if (session.token) headers.Authorization = `Bearer ${session.token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const url = `${BASE}/api${path}${qs(params)}`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let res;
  try {
    res = await fetch(url, { method, headers, body: payload, signal: controller?.signal });
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    console.error('[api] Request failed', {
      method,
      url,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      online: typeof navigator !== 'undefined' ? navigator.onLine : undefined,
      errorName: err?.name,
      errorMessage: err?.message,
    });
    if (isTimeout) throw new ApiError('Request timed out. The server took too long to respond—please try again.', 408, 'TIMEOUT');
    if (isOffline) throw new ApiError('No internet connection. Check your network and try again.', 0, 'OFFLINE');
    throw new ApiError('Unable to reach the API server (network error or CORS policy blocked the request).', 0, 'NETWORK_OR_CORS');
  } finally {
    if (timer) clearTimeout(timer);
  }
  return handle(res, silent);
}

export const api = {
  get: (p, params, opts) => request('GET', p, { params, ...opts }),
  post: (p, body, opts) => request('POST', p, { body, ...opts }),
  put: (p, body) => request('PUT', p, { body }),
  patch: (p, body) => request('PATCH', p, { body }),
  del: (p, body) => request('DELETE', p, body ? { body } : undefined),
  form: (p, form, method = 'POST') => request(method, p, { form }),
};

/** Multipart upload with progress (fetch cannot report upload progress). */
export function upload(path, form, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE}/api${path}`);
    if (session.token) xhr.setRequestHeader('Authorization', `Bearer ${session.token}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* empty */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new ApiError(data.message || `Upload failed (${xhr.status})`, xhr.status, data.code));
    };
    xhr.onerror = () => reject(new ApiError('Upload failed. Check your connection.', 0));
    xhr.send(form);
  });
}

/** URL for protected media (video, materials, chat files) using the short-lived media token. */
export const mediaUrl = (path, extra = '') => `${BASE}${path}${path.includes('?') ? '&' : '?'}t=${encodeURIComponent(session.media || '')}${extra}`;
export const assetUrl = (p) => (!p ? '' : p.startsWith('http') ? p : `${BASE}${p}`);

/** Authenticated download (CSV / PDF exports, certificates). */
export async function download(path, params, fallbackName = 'download') {
  const res = await fetch(`${BASE}/api${path}${qs(params)}`, { headers: { Authorization: `Bearer ${session.token}` } });
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new ApiError(d.message || 'Download failed', res.status); }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const name = /filename="?([^";]+)"?/.exec(cd)?.[1] || fallbackName;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
