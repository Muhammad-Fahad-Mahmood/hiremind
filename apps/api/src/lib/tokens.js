import { settings } from './settings.js';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { config } from '../config.js';

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
export const randomToken = () => randomBytes(32).toString('base64url');

// Short-lived access token (Authorization: Bearer). Holds only the user id and an optional impersonation marker.
export const signAccessToken = (user, extra = {}) =>
  jwt.sign({ sub: String(user._id), role: user.role, ...extra }, config.JWT_ACCESS_SECRET, { expiresIn: `${settings().security.accessTokenMinutes}m`, jwtid: randomUUID() });
export const verifyAccessToken = (token) => jwt.verify(token, config.JWT_ACCESS_SECRET);
