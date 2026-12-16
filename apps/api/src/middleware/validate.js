import { badRequest } from '../lib/errors.js';

import { z } from 'zod';

// A PATCH version of a create schema: every field optional and NO defaults. (Zod 4 applies .default() values even
// inside .partial(), so a reschedule that didn't mention `duration` would quietly reset it to the default.)
export const patchOf = (schema) => z.object(Object.fromEntries(Object.entries(schema.shape)
  .map(([k, v]) => [k, (v.def?.type === 'default' ? v.removeDefault() : v).optional()])));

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
