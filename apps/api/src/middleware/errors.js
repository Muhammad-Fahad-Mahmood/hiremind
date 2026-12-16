import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`));
}

// One error shape for the whole API: { error: { code, message, details?, requestId } }
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  const known = err instanceof AppError;
  const status = known ? err.status : err.type === 'entity.parse.failed' ? 400 : 500;
  if (status >= 500) { logger.error({ err, requestId: req.id }, 'Unhandled error'); if (process.env.DEBUG_ERRORS) console.error(err); }
  res.status(status).json({
    error: {
      code: known ? err.code : status === 400 ? 'BAD_JSON' : 'INTERNAL',
      message: known || status === 400 ? err.message : 'Something went wrong. Please try again.',
      ...(known && err.details ? { details: err.details } : {}),
      requestId: req.id,
    },
  });
}
