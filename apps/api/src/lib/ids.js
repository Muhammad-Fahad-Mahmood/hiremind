import mongoose from 'mongoose';
import { config } from '../config.js';

// Seeded records keep their prototype id (seedKey, e.g. "job-101") as their public id, so links and mock data
// from the prototype keep working. Records created through the app use their ObjectId.
export const publicId = (doc) => (doc ? doc.seedKey || String(doc._id) : null);
export const isObjectId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);
export const byPublicId = (id) => (isObjectId(id) ? { _id: new mongoose.Types.ObjectId(id) } : { seedKey: String(id) });
// Calendar date (YYYY-MM-DD) in the app's time zone, so "today" matches what users see on their clock.
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: config.APP_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
export const isoDate = (d) => (d ? dayFmt.format(new Date(d)) : null);
export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
