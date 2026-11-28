import { jest } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config, r2Enabled, assertConfig } from '../config/env.js';
import {
  buildObjectKey,
  r2GetCors,
  r2HeadObject,
  r2HealthCheck,
  r2PresignGet,
  r2PresignUploadPart,
} from '../services/r2.js';
import { checkStoredExists, deletePublicImage, deleteStored, persistFile, persistPublicImage } from '../services/storage.js';

describe('Cloudflare R2 storage & config unit tests', () => {
  const savedR2 = { ...config.r2 };
  const savedJwt = config.jwtSecret;
  const savedNodeEnv = config.nodeEnv;

  afterEach(() => {
    Object.assign(config.r2, savedR2);
    config.jwtSecret = savedJwt;
    config.nodeEnv = savedNodeEnv;
  });

  test('buildObjectKey generates organized LMS object hierarchy without collisions', () => {
    const vKey1 = buildObjectKey({ kind: 'video', courseId: 'c101', originalName: 'Intro Video.mp4' });
    const vKey2 = buildObjectKey({ kind: 'video', courseId: 'c101', originalName: 'Intro Video.mp4' });
    expect(vKey1).toMatch(/^lms\/courses\/c101\/videos\/\d+-[a-f0-9]+-Intro_Video\.mp4$/);
    expect(vKey1).not.toBe(vKey2);

    expect(buildObjectKey({ kind: 'material', courseId: 'c101', originalName: 'notes.pdf' }))
      .toMatch(/^lms\/courses\/c101\/documents\/\d+-[a-f0-9]+-notes\.pdf$/);

    expect(buildObjectKey({ kind: 'image', courseId: 'c101', originalName: 'cover.png' }))
      .toMatch(/^lms\/courses\/c101\/images\/\d+-[a-f0-9]+-cover\.png$/);

    expect(buildObjectKey({ kind: 'resource', courseId: 'c101', originalName: 'guide.pdf' }))
      .toMatch(/^lms\/resources\/c101\/\d+-[a-f0-9]+-guide\.pdf$/);

    expect(buildObjectKey({ kind: 'submission', assignmentId: 'a55', studentId: 's99', originalName: 'hw.zip' }))
      .toMatch(/^lms\/assignments\/a55\/submissions\/s99\/\d+-[a-f0-9]+-hw\.zip$/);

    expect(buildObjectKey({ kind: 'avatar', userId: 'u42', originalName: 'me.jpg' }))
      .toMatch(/^lms\/profiles\/users\/u42\/\d+-[a-f0-9]+-me\.jpg$/);

    expect(buildObjectKey({ kind: 'certificate', studentId: 's99', originalName: 'CERT-1.pdf' }))
      .toMatch(/^lms\/certificates\/students\/s99\/\d+-[a-f0-9]+-CERT-1\.pdf$/);
  });

  test('r2PresignGet and r2PresignUploadPart produce valid AWS4-HMAC-SHA256 presigned URLs', () => {
    Object.assign(config.r2, {
      accountId: 'acc123456',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      bucketName: 'learninghub-media',
      endpoint: 'https://acc123456.r2.cloudflarestorage.com',
      region: 'auto',
      presignExpiresSec: 900,
    });

    expect(r2Enabled()).toBe(true);

    const getUrl = new URL(
      r2PresignGet('lms/courses/c1/videos/test.mp4', {
        expiresIn: 600,
        download: true,
        originalName: 'Lesson 1.mp4',
      })
    );
    expect(getUrl.origin).toBe('https://acc123456.r2.cloudflarestorage.com');
    expect(getUrl.pathname).toBe('/learninghub-media/lms/courses/c1/videos/test.mp4');
    expect(getUrl.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(getUrl.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(getUrl.searchParams.get('X-Amz-SignedHeaders')).toBe('host');
    expect(getUrl.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/);
    expect(getUrl.searchParams.get('response-content-disposition')).toBe('attachment; filename="Lesson 1.mp4"');

    const partUrl = new URL(
      r2PresignUploadPart({
        key: 'lms/courses/c1/videos/large.mp4',
        uploadId: 'upload-xyz',
        partNumber: 2,
      })
    );
    expect(partUrl.searchParams.get('partNumber')).toBe('2');
    expect(partUrl.searchParams.get('uploadId')).toBe('upload-xyz');
    expect(partUrl.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/);
  });

  test('assertConfig rejects partial R2 credentials and accepts complete or empty R2 config', () => {
    config.nodeEnv = 'development';
    Object.assign(config.r2, {
      accountId: 'acc1',
      accessKeyId: 'key1',
      secretAccessKey: '',
      bucketName: '',
    });
    expect(() => assertConfig()).toThrow(/Partial Cloudflare R2 configuration/);

    Object.assign(config.r2, {
      accountId: 'acc1',
      accessKeyId: 'key1',
      secretAccessKey: 'sec1',
      bucketName: 'bucket1',
      endpoint: 'https://acc1.r2.cloudflarestorage.com',
    });
    expect(() => assertConfig()).not.toThrow();
  });

  test('checkStoredExists reports unconfigured when provider is r2 without credentials', async () => {
    Object.assign(config.r2, {
      accountId: '',
      accessKeyId: '',
      secretAccessKey: '',
      bucketName: '',
    });
    const res = await checkStoredExists({ provider: 'r2', key: 'lms/courses/c1/videos/v.mp4' });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('storage_unconfigured');
  });

  test('normalizes R2_ENDPOINT when bucket path is appended in env', () => {
    Object.assign(config.r2, {
      accountId: 'acc123456',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      bucketName: 'eco-friendly-storage',
      endpoint: 'https://acc123456.r2.cloudflarestorage.com/eco-friendly-storage',
      region: 'auto',
      presignExpiresSec: 900,
    });

    const getUrl = new URL(r2PresignGet('lms/courses/c1/videos/test.mp4'));
    expect(getUrl.origin).toBe('https://acc123456.r2.cloudflarestorage.com');
    expect(getUrl.pathname).toBe('/eco-friendly-storage/lms/courses/c1/videos/test.mp4');
  });

  test('performs full R2 upload, head, presigned download, CORS check, and delete against mocked S3-compatible endpoint', async () => {
    const store = new Map();
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init = {}) => {
      const url = new URL(String(input));
      const method = (init.method || 'GET').toUpperCase();
      if (method === 'GET' && url.searchParams.has('list-type')) {
        return new Response('<ListBucketResult></ListBucketResult>', { status: 200, headers: { 'Content-Type': 'application/xml' } });
      }
      if (method === 'GET' && url.searchParams.has('cors')) {
        return new Response('<CORSConfiguration><CORSRule><AllowedOrigin>*</AllowedOrigin></CORSRule></CORSConfiguration>', { status: 200, headers: { 'Content-Type': 'application/xml' } });
      }
      const key = url.pathname.replace(/^\/test-bucket\//, '');
      if (method === 'PUT') {
        const chunks = [];
        if (init.body && typeof init.body.getReader === 'function') {
          const reader = init.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(Buffer.from(value));
          }
        } else if (init.body) {
          chunks.push(Buffer.from(init.body));
        }
        const buf = Buffer.concat(chunks);
        store.set(key, { body: buf, contentType: init.headers?.['content-type'] || 'application/octet-stream' });
        return new Response('', { status: 200, headers: { ETag: '"etag-123"' } });
      }
      if (method === 'HEAD') {
        const item = store.get(key);
        if (!item) return new Response(null, { status: 404 });
        return new Response(null, {
          status: 200,
          headers: { 'Content-Length': String(item.body.length), 'Content-Type': item.contentType, ETag: '"etag-123"' },
        });
      }
      if (method === 'GET') {
        const item = store.get(key);
        if (!item) return new Response(null, { status: 404 });
        return new Response(item.body, {
          status: 200,
          headers: { 'Content-Length': String(item.body.length), 'Content-Type': item.contentType },
        });
      }
      if (method === 'DELETE') {
        store.delete(key);
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 400 });
    });

    try {
      Object.assign(config.r2, {
        accountId: 'test-acc',
        accessKeyId: 'test-key',
        secretAccessKey: 'test-secret',
        bucketName: 'test-bucket',
        endpoint: 'https://test-acc.r2.cloudflarestorage.com/test-bucket',
        region: 'auto',
        presignExpiresSec: 900,
      });

      const health = await r2HealthCheck();
      expect(health.ok).toBe(true);

      const cors = await r2GetCors();
      expect(cors.ok).toBe(true);
      expect(cors.configured).toBe(true);

      const tmpSrc = path.join(os.tmpdir(), `r2-test-${Date.now()}.txt`);
      fs.writeFileSync(tmpSrc, 'hello-r2-lms');

      const desc = await persistFile(
        { path: tmpSrc, originalname: 'notes.pdf', mimetype: 'application/pdf', size: 12 },
        { kind: 'material', courseId: 'c99' }
      );
      expect(desc.provider).toBe('r2');
      expect(desc.key).toMatch(/^lms\/courses\/c99\/documents\//);
      expect(fs.existsSync(tmpSrc)).toBe(false);

      const head = await checkStoredExists(desc);
      expect(head).toEqual({ ok: true, size: 12 });

      const presigned = r2PresignGet(desc.key, { download: true, originalName: 'notes.pdf' });
      const dlRes = await fetch(presigned);
      expect(dlRes.status).toBe(200);
      expect(await dlRes.text()).toBe('hello-r2-lms');

      await deleteStored(desc);
      const afterDel = await r2HeadObject(desc.key);
      expect(afterDel.exists).toBe(false);

      const tmpImg = path.join(os.tmpdir(), `r2-img-${Date.now()}.png`);
      fs.writeFileSync(tmpImg, 'png-bytes');
      const pubUrl = await persistPublicImage(
        { path: tmpImg, originalname: 'avatar.png', mimetype: 'image/png', size: 9 },
        { userId: 'u1', kind: 'avatar' }
      );
      expect(pubUrl).toMatch(/^\/api\/storage\/public\?key=lms%2Fprofiles%2Fusers%2Fu1%2F/);
      await deletePublicImage(pubUrl);
      const pubKey = new URL(pubUrl, 'http://localhost').searchParams.get('key');
      expect((await r2HeadObject(pubKey)).exists).toBe(false);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
