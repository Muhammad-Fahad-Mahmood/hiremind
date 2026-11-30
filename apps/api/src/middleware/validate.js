import { badRequest } from '../lib/errors.js';

// validate({ body, query, params }) with Zod schemas; replaces the request parts with parsed values.
export const validate = (schemas) => (req, _res, next) => {
  for (const part of ['body', 'query', 'params']) {
    if (!schemas[part]) continue;
    const r = schemas[part].safeParse(req[part]);
    if (!r.success) return next(badRequest('Validation failed', r.error.flatten()));
    if (part === 'query') Object.defineProperty(req, 'query', { value: r.data, writable: true });
    else req[part] = r.data;
  }
  next();
};
