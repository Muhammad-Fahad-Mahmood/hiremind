import mongoose from 'mongoose';

// Seeded records keep their prototype id (seedKey, e.g. "job-101") as their public id, so links and mock data
// from the prototype keep working. Records created through the app use their ObjectId.
export const publicId = (doc) => (doc ? doc.seedKey || String(doc._id) : null);
export const isObjectId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);
export const byPublicId = (id) => (isObjectId(id) ? { _id: new mongoose.Types.ObjectId(id) } : { seedKey: String(id) });
export const isoDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
