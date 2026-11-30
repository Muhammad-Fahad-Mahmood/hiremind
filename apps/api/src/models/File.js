import mongoose from 'mongoose';

// Metadata for uploaded files. The bytes live in object storage (S3/MinIO) or on disk; only the key is stored here.
const fileSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null },
  purpose: { type: String, enum: ['resume', 'verification-document', 'avatar', 'attachment'], required: true },
  originalName: String,
  mimeType: String,
  size: Number,
  storageKey: { type: String, required: true, unique: true },
}, { timestamps: true });

export const File = mongoose.model('File', fileSchema);
