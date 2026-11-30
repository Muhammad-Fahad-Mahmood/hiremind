// Small fetch wrapper used by every live adapter.
import { API_BASE } from './config';

let accessToken = null;
export const setAccessToken = (t) => { accessToken = t; };

export class ApiError extends Error {
  constructor(message, { status, code, requestId, details } = {}) {
    super(message);
    this.status = status; this.code = code; this.requestId = requestId; this.details = details;
  }
}

export async function http(path, { method = 'GET', body, headers = {}, signal } = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    signal,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const requestId = res.headers.get('x-request-id') || undefined;
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : null;
  if (!res.ok) {
    throw new ApiError(data?.error?.message || `Request failed (${res.status})`, { status: res.status, code: data?.error?.code, requestId, details: data?.error?.details });
  }
  return data;
}
