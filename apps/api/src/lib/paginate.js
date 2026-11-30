import { z } from 'zod';

export const pageQuery = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
export const pageResult = (items, total, { page, pageSize }) => ({ items, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) });
