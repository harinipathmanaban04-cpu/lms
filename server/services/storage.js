import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { pipeline } from 'stream/promises';
import { config, cloudinaryEnabled, r2Enabled } from '../config/env.js';
import { ApiError } from '../utils/http.js';
import {
  buildObjectKey,
  r2DeleteObject,
  r2DownloadToFile,
  r2HeadObject,
  r2PresignGet,
  r2PutObject,
} from './r2.js';

export const UPLOAD_ROOT = path.resolve(process.env.UPLOAD_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads'));
export const PUBLIC_DIR = path.join(UPLOAD_ROOT, 'public');
export const PRIVATE_DIR = path.join(UPLOAD_ROOT, 'private');
fs.mkdirSync(PUBLIC_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_DIR, { recursive: true });

let cld;
async function cloud() {
  if (!cld) {
    const { v2 } = await import('cloudinary');
    v2.config({ cloud_name: config.cloudinary.name, api_key: config.cloudinary.key, api_secret: config.cloudinary.secret, secure: true });
    cld = v2;
  }
  return cld;
}

const VIDEO_EXT = ['.mp4', '.webm', '.mov', '.m4v', '.mkv'];
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];

const resourceTypeFor = (mime = '', kind = '', fileNameOrKey = '') => {
  const ext = path.extname(fileNameOrKey || '').toLowerCase();
  if (kind === 'video' || VIDEO_EXT.includes(ext) || mime?.startsWith('video/') || mime === 'application/x-matroska' || mime === 'application/mp4') {
    return 'video';
  }
  if (kind === 'image' || IMAGE_EXT.includes(ext) || mime?.startsWith('image/')) {
    return 'image';
  }
  return 'raw';
};

/**
 * Stores a temporary upload permanently.
 * Returns a file descriptor { provider, key, url?, originalName, mime, size }.
 * - protected files are never publicly addressable; they are streamed through authorised API routes.
 * - when Cloudinary is configured the file is uploaded there (authenticated delivery); the local temp file is kept
 *   by the caller until post-processing (e.g. Gemini analysis) finishes.
 */
export async function persistFile(file, { kind = 'material', keepTemp = false, courseId, assignmentId, studentId, userId } = {}) {
  const base = { originalName: file.originalname, mime: file.mimetype, size: file.size };
  if (r2Enabled()) {
    const key = buildObjectKey({ kind, courseId, assignmentId, studentId, userId, originalName: file.originalname });
    await r2PutObject({
      key,
      filePath: file.path,
      contentType: file.mimetype || 'application/octet-stream',
      originalName: file.originalname,
      size: file.size,
    });
    if (!keepTemp) await fs.promises.unlink(file.path).catch(() => {});
    return { ...base, provider: 'r2', key };
  }
  if (cloudinaryEnabled()) {
    const c = await cloud();
    const resource_type = resourceTypeFor(file.mimetype, kind, file.originalname);
    const opts = { resource_type, type: 'authenticated', folder: `lms/${kind}` };
    const r = resource_type === 'video' ? await c.uploader.upload_large(file.path, { ...opts, chunk_size: 20 * 1024 * 1024 }) : await c.uploader.upload(file.path, opts);
    if (!keepTemp) await fs.promises.unlink(file.path).catch(() => {});
    return { ...base, provider: 'cloudinary', key: r.public_id, url: r.secure_url };
  }
  const name = crypto.randomBytes(16).toString('hex') + path.extname(file.originalname).toLowerCase();
  await moveFile(file.path, path.join(PRIVATE_DIR, name));
  return { ...base, provider: 'local', key: name };
}

/** Public images (avatars, course covers). Returns a URL string. */
export async function persistPublicImage(file, { userId, courseId, kind = 'avatar' } = {}) {
  if (r2Enabled()) {
    const key = buildObjectKey({ kind, userId, courseId, originalName: file.originalname });
    await r2PutObject({
      key,
      filePath: file.path,
      contentType: file.mimetype || 'image/png',
      originalName: file.originalname,
      size: file.size,
    });
    await fs.promises.unlink(file.path).catch(() => {});
    return `/api/storage/public?key=${encodeURIComponent(key)}`;
  }
  if (cloudinaryEnabled()) {
    const c = await cloud();
    const r = await c.uploader.upload(file.path, { resource_type: 'image', folder: 'lms/public', transformation: [{ width: 800, crop: 'limit' }] });
    await fs.promises.unlink(file.path).catch(() => {});
    return r.secure_url;
  }
  const name = crypto.randomBytes(16).toString('hex') + path.extname(file.originalname).toLowerCase();
  await moveFile(file.path, path.join(PUBLIC_DIR, name));
  return `/uploads/public/${name}`;
}

/** Deletes a previously persisted public image (avatar or course cover) if stored in R2 or local public dir. */
export async function deletePublicImage(urlOrPath) {
  if (!urlOrPath || typeof urlOrPath !== 'string') return;
  try {
    if (urlOrPath.startsWith('/api/storage/public')) {
      const u = new URL(urlOrPath, 'http://localhost');
      const key = u.searchParams.get('key');
      if (key && r2Enabled()) await r2DeleteObject(key);
    } else if (urlOrPath.startsWith('/uploads/public/')) {
      const full = path.join(PUBLIC_DIR, path.basename(urlOrPath));
      await fs.promises.unlink(full).catch(() => {});
    }
  } catch (err) {
    console.error('deletePublicImage error:', err?.message || err);
  }
}

async function moveFile(from, to) {
  try {
    await fs.promises.rename(from, to);
  } catch {
    await fs.promises.copyFile(from, to);
    await fs.promises.unlink(from).catch(() => {});
  }
}

export const buffersToFile = async (buffer, ext = '.pdf') => {
  const p = path.join(os.tmpdir(), crypto.randomBytes(12).toString('hex') + ext);
  await fs.promises.writeFile(p, buffer);
  return p;
};

async function signedUrl(f) {
  const c = await cloud();
  const resource_type = resourceTypeFor(f.mime, '', f.originalName || f.key);
  return c.url(f.key, { resource_type, type: 'authenticated', sign_url: true, secure: true, expires_at: Math.floor(Date.now() / 1000) + 3600 });
}

/** Checks whether a stored file is present and accessible without streaming its bytes. */
export async function checkStoredExists(f) {
  if (!f?.key) return { ok: false, reason: 'missing_url', message: 'Video file URL or storage key is missing from this record.' };
  if (f.provider === 'r2') {
    if (!r2Enabled()) return { ok: false, reason: 'storage_unconfigured', message: 'Cloudflare R2 storage is not configured on the server.' };
    try {
      const head = await r2HeadObject(f.key);
      if (!head.exists) {
        return { ok: false, reason: 'file_deleted', message: 'This file could not be found in R2 storage. It may have been deleted.' };
      }
      return { ok: true, size: head.size };
    } catch {
      return { ok: false, reason: 'storage_error', message: 'Unable to verify file in Cloudflare R2 storage.' };
    }
  }
  if (f.provider === 'cloudinary') {
    if (!cloudinaryEnabled()) return { ok: false, reason: 'storage_unconfigured', message: 'Cloud video storage is not configured on the server.' };
    return { ok: true };
  }
  const full = path.join(PRIVATE_DIR, path.basename(f.key));
  try {
    const stat = await fs.promises.stat(full);
    return { ok: true, size: stat.size };
  } catch {
    return { ok: false, reason: 'file_deleted', message: 'This video file could not be found in storage. It may have been deleted.' };
  }
}

function inferVideoMime(f) {
  if (f.mime && f.mime !== 'application/octet-stream') return f.mime;
  const ext = path.extname(f.originalName || f.key || '').toLowerCase();
  if (ext === '.mp4' || ext === '.m4v') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.mkv') return 'video/x-matroska';
  return f.mime || 'application/octet-stream';
}

/** Streams a stored file to the client, with HTTP Range support for local video. */
export async function sendStored(req, res, f, { download = false } = {}) {
  if (!f?.key) throw new ApiError(404, 'File not found');
  const disposition = `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(f.originalName || 'file')}`;
  if (f.provider === 'r2') {
    if (!r2Enabled()) throw new ApiError(503, 'Cloudflare R2 storage is not configured');
    return res.redirect(302, r2PresignGet(f.key, { download, originalName: f.originalName }));
  }
  if (f.provider === 'cloudinary') return res.redirect(302, await signedUrl(f));
  const full = path.join(PRIVATE_DIR, path.basename(f.key));
  let stat;
  try {
    stat = await fs.promises.stat(full);
  } catch {
    throw new ApiError(404, 'File not found');
  }
  const mime = inferVideoMime(f);
  const activeContent = /html|svg|javascript|ecmascript|xml/i.test(mime);
  // AUDIT FIX: Force attachment download and safe MIME for active/scriptable content types
  const safeDisposition = (download || activeContent)
    ? `attachment; filename*=UTF-8''${encodeURIComponent(f.originalName || 'file')}`
    : disposition;
  res.setHeader('Content-Type', activeContent ? 'application/octet-stream' : mime);
  res.setHeader('Content-Disposition', safeDisposition);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=0, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m && m[1] ? parseInt(m[1], 10) : 0;
    let end = m && m[2] ? parseInt(m[2], 10) : stat.size - 1;
    if (!m || start >= stat.size || end >= stat.size || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`);
      return res.end();
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    res.setHeader('Content-Length', end - start + 1);
    return pipeline(fs.createReadStream(full, { start, end }), res).catch(() => {});
  }
  res.setHeader('Content-Length', stat.size);
  return pipeline(fs.createReadStream(full), res).catch(() => {});
}

export async function deleteStored(f) {
  if (!f?.key) return;
  try {
    if (f.provider === 'r2') {
      if (r2Enabled()) await r2DeleteObject(f.key);
    } else if (f.provider === 'cloudinary') {
      const c = await cloud();
      const resource_type = resourceTypeFor(f.mime, '', f.originalName || f.key);
      await c.uploader.destroy(f.key, { resource_type, type: 'authenticated' });
    } else {
      const full = path.join(PRIVATE_DIR, path.basename(f.key));
      try {
        await fs.promises.unlink(full);
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
    }
  } catch (err) {
    console.error('deleteStored error:', err?.message || err);
    /* already gone */
  }
}

/** Returns a local path for a stored file (downloads cloud files to a temp path). Caller must call release(). */
export async function localCopy(f) {
  if (f.provider === 'local') return { path: path.join(PRIVATE_DIR, path.basename(f.key)), release: async () => {} };
  const tmp = path.join(os.tmpdir(), crypto.randomBytes(12).toString('hex') + path.extname(f.originalName || '.mp4'));
  if (f.provider === 'r2') {
    await r2DownloadToFile(f.key, tmp);
    return { path: tmp, release: () => fs.promises.unlink(tmp).catch(() => {}) };
  }
  const res = await fetch(await signedUrl(f));
  if (!res.ok) throw new ApiError(502, 'Could not read the stored file');
  await pipeline(res.body, fs.createWriteStream(tmp));
  return { path: tmp, release: () => fs.promises.unlink(tmp).catch(() => {}) };
}
