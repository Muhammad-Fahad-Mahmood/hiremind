// Upload rules shared by /files and /resumes: allowed types per purpose, checked by content (magic bytes).
export const TYPES = {
  pdf: { mime: 'application/pdf', magic: (b) => b.subarray(0, 4).toString() === '%PDF' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: (b) => b[0] === 0x50 && b[1] === 0x4b },
  png: { mime: 'image/png', magic: (b) => b[0] === 0x89 && b.subarray(1, 4).toString() === 'PNG' },
  jpg: { mime: 'image/jpeg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
};
export const ALLOWED = { resume: ['pdf', 'docx'], 'verification-document': ['pdf', 'png', 'jpg'], avatar: ['png', 'jpg'], attachment: ['pdf', 'docx', 'png', 'jpg'] };

// Checks the real file content, not just the extension or the browser's claimed MIME type.
export const detect = (buffer, allowed) => allowed.find((t) => TYPES[t].magic(buffer));
export const humanSize = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
