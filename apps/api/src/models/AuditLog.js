import mongoose from 'mongoose';

// Append-only record of sensitive actions (blueprint section 9). Never updated or deleted by application code.
const auditSchema = new mongoose.Schema({
  at: { type: Date, default: Date.now, index: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  actorName: String,
  actorRole: String,
  action: { type: String, required: true, index: true },
  targetType: String,
  targetId: String,
  target: String,
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null, index: true },
  meta: mongoose.Schema.Types.Mixed,
  ip: String,
  userAgent: String,
  requestId: String,
});

auditSchema.index({ companyId: 1, at: -1 }); // a company's own audit log
export const AuditLog = mongoose.model('AuditLog', auditSchema);
