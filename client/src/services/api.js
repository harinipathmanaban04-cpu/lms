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

async function handle(res, silent) {
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json().catch(() => ({})) : null;
  if (!res.ok) {
    const fallbackMsg = res.status >= 500
      ? `Cannot reach the backend server (${res.status}). Ensure the backend server is running and try again.`
      : `Request failed (${res.status})`;
    const err = new ApiError(data?.message || fallbackMsg, res.status, data?.code, data);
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

async function request(method, path, { body, params, form, silent } = {}) {
  const headers = {};
  if (session.token) headers.Authorization = `Bearer ${session.token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try { res = await fetch(`${BASE}/api${path}${qs(params)}`, { method, headers, body: payload }); }
  catch { throw new ApiError('Cannot reach the server. Check your connection.', 0); }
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
