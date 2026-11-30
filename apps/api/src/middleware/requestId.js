import { randomUUID } from 'node:crypto';

// Every request gets an ID (or keeps the caller's), echoed in the response and passed to the AI service.
export function requestId(req, res, next) {
  const incoming = req.get('x-request-id');
  req.id = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.set('X-Request-Id', req.id);
  next();
}
