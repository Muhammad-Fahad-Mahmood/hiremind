import { badRequest } from '../lib/errors.js';

// Rejects MongoDB operators smuggled in through a request: {"email": {"$ne": null}} in a body, or ?status[$ne]=x in a
// query (the app also uses the simple query parser, so query values are strings or arrays of strings, never objects).
// Zod validation already rejects most of these; this is the backstop for routes that read a value directly.
const MAX_DEPTH = 20;

function findOperator(value, path, depth = 0) {
  if (depth > MAX_DEPTH) return path || '(root)';
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = findOperator(value[i], `${path}[${i}]`, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value)) {
    for (const key of Object.keys(value)) {
      if (key.startsWith('$') || key === '__proto__' || key === 'constructor' || key === 'prototype') return `${path ? `${path}.` : ''}${key}`;
      const hit = findOperator(value[key], path ? `${path}.${key}` : key, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

export function rejectOperators(req, _res, next) {
  for (const part of ['body', 'query', 'params']) {
    const hit = findOperator(req[part], '');
    if (hit) return next(badRequest(`Field names can't start with "$" (${part}: ${hit})`, { field: hit }));
  }
  // A repeated query key (?stage=a&stage=b) arrives as an array; the API's lists are comma-separated, so join them.
  for (const [k, v] of Object.entries(req.query || {})) if (Array.isArray(v)) req.query[k] = v.map(String).join(',');
  next();
}
