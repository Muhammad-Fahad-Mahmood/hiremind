import argon2 from 'argon2';
import { z } from 'zod';
import { settings } from './settings.js';

// Password policy: at least one letter and one number, and the minimum length set in Security settings (default 10,
// never below 8).
export const passwordSchema = z.string().max(200)
  .regex(/[A-Za-z]/, 'Include at least one letter').regex(/\d/, 'Include at least one number')
  .superRefine((v, ctx) => {
    const min = Math.max(8, settings().security.minPasswordLength || 10);
    if (v.length < min) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Use at least ${min} characters` });
  });

export const hashPassword = (p) => argon2.hash(p, { type: argon2.argon2id });
export const verifyPassword = async (hash, p) => (hash ? argon2.verify(hash, p).catch(() => false) : false);
