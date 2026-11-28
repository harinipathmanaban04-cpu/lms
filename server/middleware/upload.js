import multer from 'multer';
import rateLimit from 'express-rate-limit';
import os from 'os';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { config } from '../config/env.js';
import { ApiError } from '../utils/http.js';

const tmpDir = path.join(os.tmpdir(), 'lms-uploads');
fs.mkdirSync(tmpDir, { recursive: true });

const storage = multer.diskStorage({
  destination: tmpDir,
  filename: (_req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + path.extname(file.originalname).toLowerCase()),
});

export const VIDEO_EXT = ['.mp4', '.webm', '.mov', '.m4v', '.mkv'];
export const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
export const DOC_EXT = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.txt', '.csv', '.md', '.zip'];
export const CHAT_FILE_EXT = [...IMAGE_EXT, ...DOC_EXT, '.rar'];
export const ASSIGNMENT_EXT = [...DOC_EXT, ...IMAGE_EXT, ...VIDEO_EXT, '.rar'];

const BLOCKED_MIMES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/javascript',
  'text/javascript',
  'application/x-javascript',
  'application/x-msdownload',
  'application/x-dosexec',
  'application/x-executable',
  'application/x-sh',
  'application/x-bat',
  'application/x-csh',
  'text/x-shellscript',
]);

const ALLOWED_DOC_MIMES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.',
  'application/vnd.ms-powerpoint',
  'application/vnd.ms-excel',
  'text/plain',
  'text/csv',
  'text/markdown',
  'text/x-markdown',
  'application/csv',
  'application/rtf',
  'text/rtf',
];

const ALLOWED_ARCHIVE_MIMES = [
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
];

const VIDEO_MIMES = ['video/', 'application/x-matroska', 'application/mp4', 'application/quicktime', 'application/octet-stream'];
const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
const DOC_MIMES = [...ALLOWED_DOC_MIMES, ...ALLOWED_ARCHIVE_MIMES, 'application/octet-stream'];
const CERT_MIMES = ['application/pdf', ...IMAGE_MIMES, 'application/octet-stream'];
const CHAT_MIMES = [...IMAGE_MIMES, ...ALLOWED_DOC_MIMES, ...ALLOWED_ARCHIVE_MIMES, 'application/octet-stream'];
const ASSIGNMENT_MIMES = [...IMAGE_MIMES, ...VIDEO_MIMES, ...ALLOWED_DOC_MIMES, ...ALLOWED_ARCHIVE_MIMES, 'application/octet-stream'];

function isMimeAllowed(mime, allowedList) {
  const m = (mime || '').toLowerCase().split(';')[0].trim();
  if (!m || BLOCKED_MIMES.has(m)) return false;
  return allowedList.some((p) => (p.endsWith('/') || p.endsWith('.') ? m.startsWith(p) : m === p));
}

async function readHead(filePath, len = 512) {
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(len);
    const { bytesRead } = await fh.read(buf, 0, len, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

function hasMagic(buf, hexOrAscii, offset = 0) {
  if (typeof hexOrAscii === 'string') {
    return buf.subarray(offset, offset + hexOrAscii.length).toString('ascii') === hexOrAscii;
  }
  if (buf.length < offset + hexOrAscii.length) return false;
  return hexOrAscii.every((b, i) => buf[offset + i] === b);
}

async function validateUploadedFile(file) {
  if (!file?.path) return;
  const ext = path.extname(file.originalname || '').toLowerCase();
  const buf = await readHead(file.path, 512);
  if (buf.length === 0) throw new ApiError(400, 'Uploaded file is empty');

  // Block executable binaries & scripts regardless of extension
  if (
    hasMagic(buf, [0x4d, 0x5a]) || // MZ (PE/DOS)
    hasMagic(buf, [0x7f, 0x45, 0x4c, 0x46]) || // ELF
    hasMagic(buf, [0xfe, 0xed, 0xfa, 0xce]) || // Mach-O
    hasMagic(buf, [0xfe, 0xed, 0xfa, 0xcf]) ||
    hasMagic(buf, [0xce, 0xfa, 0xed, 0xfe]) ||
    hasMagic(buf, [0xcf, 0xfa, 0xed, 0xfe]) ||
    hasMagic(buf, '#!')
  ) {
    throw new ApiError(400, 'Executable or script files are not allowed');
  }

  // Block HTML/SVG/script polyglots inside non-text uploads
  if (!['.txt', '.csv', '.md'].includes(ext)) {
    const headText = buf.toString('utf8').trimStart().toLowerCase();
    if (/^(?:<!doctype\s+html|<html[\s>]|<script[\s>]|<svg[\s>])/.test(headText)) {
      throw new ApiError(400, 'HTML or script content is not allowed');
    }
  }

  // Verify container magic headers for common binary types
  if (ext === '.pdf' && !hasMagic(buf, '%PDF-')) throw new ApiError(400, 'Invalid PDF file signature');
  if (ext === '.png' && !hasMagic(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) throw new ApiError(400, 'Invalid PNG image signature');
  if ((ext === '.jpg' || ext === '.jpeg') && !hasMagic(buf, [0xff, 0xd8, 0xff])) throw new ApiError(400, 'Invalid JPEG image signature');
  if (ext === '.gif' && !(hasMagic(buf, 'GIF87a') || hasMagic(buf, 'GIF89a'))) throw new ApiError(400, 'Invalid GIF image signature');
  if (ext === '.webp' && !(hasMagic(buf, 'RIFF', 0) && hasMagic(buf, 'WEBP', 8))) throw new ApiError(400, 'Invalid WebP image signature');
  if (['.zip', '.docx', '.pptx', '.xlsx'].includes(ext) && !(hasMagic(buf, [0x50, 0x4b, 0x03, 0x04]) || hasMagic(buf, [0x50, 0x4b, 0x05, 0x06]))) {
    throw new ApiError(400, `Invalid ${ext} file signature`);
  }
  if (ext === '.rar' && !hasMagic(buf, 'Rar!')) throw new ApiError(400, 'Invalid RAR file signature');
  if (['.doc', '.ppt', '.xls'].includes(ext) && !(hasMagic(buf, [0xd0, 0xcf, 0x11, 0xe0]) || hasMagic(buf, [0x50, 0x4b, 0x03, 0x04]) || (ext === '.doc' && hasMagic(buf, '{\\rtf')))) {
    throw new ApiError(400, `Invalid ${ext} file signature`);
  }
  if (['.webm', '.mkv'].includes(ext) && !hasMagic(buf, [0x1a, 0x45, 0xdf, 0xa3])) throw new ApiError(400, `Invalid ${ext} video signature`);
  if (['.mp4', '.mov', '.m4v'].includes(ext)) {
    const atom = buf.subarray(4, 8).toString('ascii');
    if (!['ftyp', 'moov', 'mdat', 'wide', 'free'].includes(atom)) {
      throw new ApiError(400, `Invalid ${ext} video signature`);
    }
  }
}

export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 10000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.is('multipart/form-data'),
  message: { message: 'Too many file uploads. Please wait a few minutes and try again.' },
});

const wrapUpload = (multerMw) => (req, res, next) => {
  uploadLimiter(req, res, (limitErr) => {
    if (limitErr) return next(limitErr);
    multerMw(req, res, async (err) => {
      if (err) return next(err);
      const files = req.file ? [req.file] : Array.isArray(req.files) ? req.files : [];
      try {
        for (const f of files) await validateUploadedFile(f);
        next();
      } catch (vErr) {
        await cleanupAll(files);
        next(vErr);
      }
    });
  });
};

const make = (exts, maxMB, allowedMimes) =>
  multer({
    storage,
    limits: { fileSize: maxMB * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!exts.includes(ext)) return cb(new ApiError(400, `File type ${ext || 'unknown'} is not allowed. Allowed: ${exts.join(', ')}`));
      if (allowedMimes && !isMimeAllowed(file.mimetype, allowedMimes)) {
        return cb(new ApiError(400, `File content type ${file.mimetype || 'unknown'} is not allowed`));
      }
      cb(null, true);
    },
  });

export const uploadVideo = wrapUpload(make(VIDEO_EXT, config.maxVideoMB, VIDEO_MIMES).single('video'));
export const uploadImage = wrapUpload(make(IMAGE_EXT, 5, IMAGE_MIMES).single('image'));
export const uploadMaterial = wrapUpload(make(DOC_EXT, config.maxFileMB, DOC_MIMES).single('file'));
export const uploadCertificate = wrapUpload(make(['.pdf', ...IMAGE_EXT], 10, CERT_MIMES).single('file'));
export const uploadChatFile = wrapUpload(make(CHAT_FILE_EXT, config.maxFileMB, CHAT_MIMES).single('file'));

const makeMultiple = (exts, maxMB, maxFiles = 5, allowedMimes) =>
  multer({
    storage,
    limits: { fileSize: maxMB * 1024 * 1024, files: maxFiles },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!exts.includes(ext)) return cb(new ApiError(400, `File type ${ext || 'unknown'} is not allowed. Allowed: ${exts.join(', ')}`));
      if (allowedMimes && !isMimeAllowed(file.mimetype, allowedMimes)) {
        return cb(new ApiError(400, `File content type ${file.mimetype || 'unknown'} is not allowed`));
      }
      cb(null, true);
    },
  });

export const uploadAssignmentFiles = wrapUpload(makeMultiple(ASSIGNMENT_EXT, config.maxFileMB, 5, ASSIGNMENT_MIMES).array('files', 5));

export const cleanup = (file) => file?.path && fs.promises.unlink(file.path).catch(() => {});
export const cleanupAll = (files = []) => Promise.all((files || []).map((f) => cleanup(f)));
