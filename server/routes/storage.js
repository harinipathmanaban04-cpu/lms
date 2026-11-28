import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, validate, ApiError } from '../utils/http.js';
import { assertTrainerOwnsCourse, assertTrainerCanUploadToCourse } from '../services/access.js';
import { isDbReady } from '../config/db.js';
import { cloudinaryEnabled, r2Enabled } from '../config/env.js';
import {
  buildObjectKey,
  r2AbortMultipartUpload,
  r2CompleteMultipartUpload,
  r2CreateMultipartUpload,
  r2HealthCheck,
  r2PresignGet,
  r2PresignUploadPart,
} from '../services/r2.js';

const router = Router();

const PUBLIC_IMAGE_PREFIXES = ['lms/profiles/users/', 'lms/courses/'];
function isAllowedPublicImageKey(key = '') {
  if (!key || key.includes('..')) return false;
  if (key.startsWith('lms/profiles/users/')) return true;
  return /^lms\/courses\/[^/]+\/images\//.test(key);
}

async function assertKeyOwnership(req, key) {
  if (!key || !key.startsWith('lms/') || key.includes('..')) {
    throw new ApiError(400, 'Invalid storage key');
  }
  if (req.user.role === 'admin') return;
  const courseMatch = /^lms\/(?:courses|resources)\/([^/]+)\//.exec(key);
  if (courseMatch && courseMatch[1] !== 'general') {
    await assertTrainerCanUploadToCourse(req.user, courseMatch[1]);
    return;
  }
  throw new ApiError(403, 'Not authorized to manage this storage key');
}

router.get(
  '/health',
  authenticate,
  requireRole('admin', 'trainer'),
  asyncHandler(async (_req, res) => {
    const r2 = await r2HealthCheck();
    res.json({
      ok: isDbReady() && (!r2Enabled() || r2.ok),
      database: { ok: isDbReady(), provider: 'mongodb' },
      storage: {
        provider: r2Enabled() ? 'r2' : cloudinaryEnabled() ? 'cloudinary' : 'local',
        r2,
      },
    });
  })
);

router.get(
  '/public',
  asyncHandler(async (req, res) => {
    const key = String(req.query.key || '');
    if (!isAllowedPublicImageKey(key) || !PUBLIC_IMAGE_PREFIXES.some((p) => key.startsWith(p))) {
      throw new ApiError(403, 'Access denied');
    }
    if (!r2Enabled()) throw new ApiError(503, 'Cloudflare R2 is not configured');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.redirect(302, r2PresignGet(key, { expiresIn: 900 }));
  })
);

router.get(
  '/presign',
  authenticate,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const key = String(req.query.key || '');
    if (!key.startsWith('lms/') || key.includes('..')) throw new ApiError(400, 'Invalid storage key');
    if (!r2Enabled()) throw new ApiError(503, 'Cloudflare R2 is not configured');
    const download = req.query.download === '1' || req.query.download === 'true';
    const originalName = req.query.name ? String(req.query.name) : undefined;
    const url = r2PresignGet(key, { download, originalName });
    res.json({ url, expiresIn: 900 });
  })
);

const initSchema = z.object({
  courseId: z.string().min(1),
  kind: z.enum(['video', 'material', 'document', 'image', 'resource']).default('video'),
  originalName: z.string().min(1).max(255),
  contentType: z.string().min(1).max(150).default('application/octet-stream'),
});

router.post(
  '/multipart/init',
  authenticate,
  requireRole('trainer', 'admin'),
  asyncHandler(async (req, res) => {
    if (!r2Enabled()) throw new ApiError(503, 'Cloudflare R2 is not configured');
    const { courseId, kind, originalName, contentType } = validate(initSchema, req.body);
    if (req.user.role === 'trainer') {
      await assertTrainerCanUploadToCourse(req.user, courseId);
    }
    const key = buildObjectKey({ kind, courseId, originalName });
    const { uploadId } = await r2CreateMultipartUpload({ key, contentType, originalName });
    res.status(201).json({ uploadId, key, partSize: 10 * 1024 * 1024 });
  })
);

const partUrlSchema = z.object({
  key: z.string().min(1),
  uploadId: z.string().min(1),
  partNumber: z.number().int().min(1).max(10000),
});

router.post(
  '/multipart/part-url',
  authenticate,
  requireRole('trainer', 'admin'),
  asyncHandler(async (req, res) => {
    if (!r2Enabled()) throw new ApiError(503, 'Cloudflare R2 is not configured');
    const { key, uploadId, partNumber } = validate(partUrlSchema, req.body);
    await assertKeyOwnership(req, key);
    const url = r2PresignUploadPart({ key, uploadId, partNumber });
    res.json({ url, partNumber });
  })
);

const completeSchema = z.object({
  key: z.string().min(1),
  uploadId: z.string().min(1),
  parts: z.array(z.object({ partNumber: z.number().int().min(1), etag: z.string().min(1) })).min(1),
});

router.post(
  '/multipart/complete',
  authenticate,
  requireRole('trainer', 'admin'),
  asyncHandler(async (req, res) => {
    if (!r2Enabled()) throw new ApiError(503, 'Cloudflare R2 is not configured');
    const { key, uploadId, parts } = validate(completeSchema, req.body);
    await assertKeyOwnership(req, key);
    await r2CompleteMultipartUpload({ key, uploadId, parts });
    res.json({ ok: true, key, provider: 'r2' });
  })
);

const abortSchema = z.object({
  key: z.string().min(1),
  uploadId: z.string().min(1),
});

router.post(
  '/multipart/abort',
  authenticate,
  requireRole('trainer', 'admin'),
  asyncHandler(async (req, res) => {
    if (!r2Enabled()) throw new ApiError(503, 'Cloudflare R2 is not configured');
    const { key, uploadId } = validate(abortSchema, req.body);
    await assertKeyOwnership(req, key);
    await r2AbortMultipartUpload({ key, uploadId });
    res.json({ ok: true });
  })
);

export default router;
