import argon2 from 'argon2';
import { z } from 'zod';

// Password policy: 10+ characters with at least one letter and one number.
export const passwordSchema = z.string().min(10, 'Use at least 10 characters').max(200)
  .regex(/[A-Za-z]/, 'Include at least one letter').regex(/\d/, 'Include at least one number');

export const hashPassword = (p) => argon2.hash(p, { type: argon2.argon2id });
export const verifyPassword = async (hash, p) => (hash ? argon2.verify(hash, p).catch(() => false) : false);
