import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`));
}

// One error shape for the whole API: { error: { code, message, details?, requestId } }
export function errorHandler(err, req, res, _next) {
  const known = err instanceof AppError;
  // Errors from the body parser carry their own status: malformed JSON (400), too large (413), wrong encoding (415).
  const PARSER = { 'entity.parse.failed': [400, 'BAD_JSON', 'The request body isn’t valid JSON.'], 'entity.too.large': [413, 'PAYLOAD_TOO_LARGE', 'The request is too large.'],
    'encoding.unsupported': [415, 'UNSUPPORTED_ENCODING', 'Unsupported content encoding.'], 'charset.unsupported': [415, 'UNSUPPORTED_ENCODING', 'Unsupported character set.'] };
  const parser = !known && PARSER[err.type];
  const status = known ? err.status : parser ? parser[0] : 500;
  if (status >= 500) { logger.error({ err, requestId: req.id }, 'Unhandled error'); if (process.env.DEBUG_ERRORS) console.error(err); }
  res.status(status).json({
    error: {
      code: known ? err.code : parser ? parser[1] : 'INTERNAL',
      message: known ? err.message : parser ? parser[2] : 'Something went wrong. Please try again.',
      ...(known && err.details ? { details: err.details } : {}),
      requestId: req.id,
    },
  });
}
