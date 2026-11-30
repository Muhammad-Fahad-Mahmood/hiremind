// Fetch wrapper used by every live adapter. Adds the access token, retries once after a silent refresh on 401,
// and turns error responses into ApiError with the server's message.
import { API_BASE } from './config';

let accessToken = null;
let onSessionLost = () => {};
export const setAccessToken = (t) => { accessToken = t; };
export const getAccessToken = () => accessToken;
export const onSessionExpired = (fn) => { onSessionLost = fn; };

export class ApiError extends Error {
  constructor(message, { status, code, requestId, details } = {}) {
    super(message);
    this.status = status; this.code = code; this.requestId = requestId; this.details = details;
  }
  // First field message from a validation error, if any
  get fieldMessage() {
    const f = this.details?.fieldErrors;
    return f ? Object.values(f).flat()[0] : undefined;
  }
}

let refreshing = null;
export async function refreshSession() {
  refreshing ||= fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: 'include' })
    .then(async (r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .finally(() => setTimeout(() => { refreshing = null; }, 0));
  const data = await refreshing;
  setAccessToken(data?.accessToken || null);
  return data;
}

async function send(path, { method = 'GET', body, headers = {}, signal, raw } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  return fetch(`${API_BASE}${path}`, {
    method, signal, credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
}

export async function http(path, opts = {}) {
  let res = await send(path, opts);
  if (res.status === 401 && !path.startsWith('/auth/') && accessToken) {
    const s = await refreshSession();
    if (s) res = await send(path, opts);
    else onSessionLost();
  }
  if (opts.raw) {
    if (!res.ok) throw new ApiError(`Request failed (${res.status})`, { status: res.status });
    return res;
  }
  const requestId = res.headers.get('x-request-id') || undefined;
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : null;
  if (!res.ok) {
    const e = data?.error || {};
    const err = new ApiError(e.message || `Request failed (${res.status})`, { status: res.status, code: e.code, requestId, details: e.details });
    if (err.fieldMessage && e.code === 'BAD_REQUEST') err.message = err.fieldMessage;
    throw err;
  }
  return data;
}
