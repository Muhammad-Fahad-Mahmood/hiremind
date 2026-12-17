// File storage behind one interface. "local" (default) writes to STORAGE_DIR and serves files through
// short-lived HMAC-signed URLs; "s3" stores in S3/MinIO and returns presigned URLs; "db" stores files in MongoDB
// (GridFS bucket "uploads") and serves them through the same signed URLs as "local".
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { createHmac, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import mongoose from 'mongoose';
import { config } from '../config.js';

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'uploads' });
async function dbRemove(key) {
  const files = await bucket().find({ filename: key }).toArray();
  for (const f of files) await bucket().delete(f._id).catch(() => {});
}
async function dbPut(key, buffer, mimeType) {
  await dbRemove(key); // storage keys are unique, but a re-upload under the same key replaces the old copy
  await new Promise((resolve, reject) => {
    const up = bucket().openUploadStream(key, { metadata: { mimeType } });
    up.once('finish', resolve).once('error', reject);
    up.end(buffer);
  });
}
async function dbRead(key) {
  const [f] = await bucket().find({ filename: key }).sort({ uploadDate: -1 }).limit(1).toArray();
  if (!f) { const err = new Error(`File not found: ${key}`); err.code = 'ENOENT'; throw err; }
  const chunks = [];
  for await (const c of bucket().openDownloadStream(f._id)) chunks.push(c);
  return Buffer.concat(chunks);
}

let s3 = null;
async function s3Client() {
  if (s3) return s3;
  const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = await import('@aws-sdk/client-s3');
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
  const client = new S3Client({ region: config.S3_REGION, endpoint: config.S3_ENDPOINT, forcePathStyle: !!config.S3_ENDPOINT, credentials: config.S3_ACCESS_KEY ? { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY } : undefined });
  s3 = { client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, getSignedUrl };
  return s3;
}

const sign = (key, exp) => createHmac('sha256', config.FILE_URL_SECRET).update(`${key}:${exp}`).digest('base64url');
const localPath = (key) => {
  const root = path.resolve(config.STORAGE_DIR);
  const p = path.resolve(root, key);
  if (!p.startsWith(root + path.sep)) throw new Error('Invalid storage key');
  return p;
};

export const storage = {
  async put(key, buffer, mimeType) {
    if (config.STORAGE_DRIVER === 'db') return dbPut(key, buffer, mimeType);
    if (config.STORAGE_DRIVER === 's3') {
      const { client, PutObjectCommand } = await s3Client();
      await client.send(new PutObjectCommand({ Bucket: config.S3_BUCKET, Key: key, Body: buffer, ContentType: mimeType }));
      return;
    }
    const p = localPath(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, buffer);
  },
  async read(key) {
    if (config.STORAGE_DRIVER === 'db') return dbRead(key);
    if (config.STORAGE_DRIVER === 's3') {
      const { client, GetObjectCommand } = await s3Client();
      const out = await client.send(new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: key }));
      return Buffer.from(await out.Body.transformToByteArray());
    }
    return readFile(localPath(key));
  },
  async remove(key) {
    if (config.STORAGE_DRIVER === 'db') return dbRemove(key);
    if (config.STORAGE_DRIVER === 's3') { const { client, DeleteObjectCommand } = await s3Client(); await client.send(new DeleteObjectCommand({ Bucket: config.S3_BUCKET, Key: key })); return; }
    await unlink(localPath(key)).catch(() => {});
  },
  // Whether downloads go through the API's signed /api/files/:id/download route (local and db) rather than S3.
  servesDownloads: () => config.STORAGE_DRIVER !== 's3',
  // Download URL valid for `seconds` (default 5 minutes).
  async signedUrl(fileId, key, seconds = 300) {
    if (config.STORAGE_DRIVER === 's3') {
      const { client, GetObjectCommand, getSignedUrl } = await s3Client();
      return getSignedUrl(client, new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: key }), { expiresIn: seconds });
    }
    const exp = Math.floor(Date.now() / 1000) + seconds;
    return `/api/files/${fileId}/download?exp=${exp}&sig=${sign(key, exp)}`;
  },
  verifyLocalSignature(key, exp, sig) {
    if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
    const a = Buffer.from(sign(key, exp)); const b = Buffer.from(String(sig));
    return a.length === b.length && timingSafeEqual(a, b);
  },
};
