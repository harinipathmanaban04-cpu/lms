import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { config, r2Enabled } from '../config/env.js';

const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

function rfc3986(str) {
  return encodeURIComponent(String(str)).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeS3Key(key) {
  return String(key)
    .replace(/^\/+/, '')
    .split('/')
    .map((seg) => rfc3986(seg))
    .join('/');
}

function getEndpointUrl() {
  const raw = config.r2.endpoint || (config.r2.accountId ? `https://${config.r2.accountId}.r2.cloudflarestorage.com` : '');
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed;
  }
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function getSigningKey(secretAccessKey, dateStamp, region, service = 's3') {
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

function formatAmzDate(date = new Date()) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function sanitizeSegment(val, fallback = 'general') {
  const s = String(val || '').trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  return s || fallback;
}

/**
 * Build an organized, collision-free R2 object key following the LMS hierarchy:
 *  lms/courses/<courseId>/videos|documents|images/
 *  lms/assignments/<assignmentId>/submissions/<studentId>/
 *  lms/profiles/users/
 *  lms/certificates/students/
 *  lms/resources/<courseId>/
 */
export function buildObjectKey({
  kind = 'material',
  courseId,
  assignmentId,
  studentId,
  userId,
  originalName = 'file.bin',
} = {}) {
  const ext = path.extname(String(originalName)).toLowerCase().replace(/[^a-z0-9.]/g, '').slice(0, 12);
  const baseRaw = path.basename(String(originalName), path.extname(String(originalName)));
  const safeBase = baseRaw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64) || 'file';
  const unique = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const fileName = `${unique}-${safeBase}${ext}`;

  const cId = sanitizeSegment(courseId);
  const aId = sanitizeSegment(assignmentId);
  const sId = sanitizeSegment(studentId || userId, 'unknown');
  const uId = sanitizeSegment(userId);

  switch (kind) {
    case 'video':
      return `lms/courses/${cId}/videos/${fileName}`;
    case 'image':
      return `lms/courses/${cId}/images/${fileName}`;
    case 'material':
    case 'document':
      return `lms/courses/${cId}/documents/${fileName}`;
    case 'resource':
      return `lms/resources/${cId}/${fileName}`;
    case 'assignment':
      return `lms/assignments/${aId}/attachments/${fileName}`;
    case 'submission':
      return `lms/assignments/${aId}/submissions/${sId}/${fileName}`;
    case 'avatar':
    case 'profile':
      return `lms/profiles/users/${uId}/${fileName}`;
    case 'certificate':
      return `lms/certificates/students/${sId}/${fileName}`;
    default:
      return `lms/misc/${sanitizeSegment(kind, 'files')}/${fileName}`;
  }
}

function buildCanonicalQuery(queryParams = {}) {
  return Object.keys(queryParams)
    .filter((k) => queryParams[k] !== undefined && queryParams[k] !== null)
    .sort()
    .map((k) => `${rfc3986(k)}=${rfc3986(queryParams[k])}`)
    .join('&');
}

function signRequest({
  method,
  key = '',
  query = {},
  headers = {},
  payloadHash = EMPTY_SHA256,
  now = new Date(),
}) {
  if (!r2Enabled()) {
    throw new Error('Cloudflare R2 is not configured');
  }
  const endpoint = getEndpointUrl();
  const parsedEndpoint = new URL(endpoint);
  const host = parsedEndpoint.host;
  const bucket = config.r2.bucketName;
  const region = config.r2.region || 'auto';
  const { amzDate, dateStamp } = formatAmzDate(now);

  const encodedKey = key ? `/${encodeS3Key(key)}` : '';
  const canonicalUri = `/${rfc3986(bucket)}${encodedKey}`;
  const canonicalQuery = buildCanonicalQuery(query);

  const normalizedHeaders = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined && v !== null) {
      normalizedHeaders[k.toLowerCase()] = String(v).trim();
    }
  }

  const sortedHeaderKeys = Object.keys(normalizedHeaders).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${normalizedHeaders[k]}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSigningKey(config.r2.secretAccessKey, dateStamp, region, 's3');
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${config.r2.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const url = `${endpoint}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ''}`;

  return {
    url,
    headers: {
      ...normalizedHeaders,
      Authorization: authorization,
    },
  };
}

export function presignR2Url({
  method = 'GET',
  key,
  expiresIn = config.r2.presignExpiresSec || 900,
  query = {},
  now = new Date(),
}) {
  if (!r2Enabled()) {
    throw new Error('Cloudflare R2 is not configured');
  }
  const endpoint = getEndpointUrl();
  const parsedEndpoint = new URL(endpoint);
  const host = parsedEndpoint.host;
  const bucket = config.r2.bucketName;
  const region = config.r2.region || 'auto';
  const { amzDate, dateStamp } = formatAmzDate(now);
  const ttl = Math.max(1, Math.min(604800, Number(expiresIn) || 900));

  const encodedKey = key ? `/${encodeS3Key(key)}` : '';
  const canonicalUri = `/${rfc3986(bucket)}${encodedKey}`;
  const scope = `${dateStamp}/${region}/s3/aws4_request`;

  const allQuery = {
    ...query,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${config.r2.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(ttl),
    'X-Amz-SignedHeaders': 'host',
  };

  const canonicalQuery = buildCanonicalQuery(allQuery);
  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSigningKey(config.r2.secretAccessKey, dateStamp, region, 's3');
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  return `${endpoint}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export function r2PresignGet(key, { expiresIn, download = false, originalName } = {}) {
  const query = {};
  if (download && originalName) {
    const safeName = String(originalName).replace(/["\\]/g, '_');
    query['response-content-disposition'] = `attachment; filename="${safeName}"`;
  }
  return presignR2Url({ method: 'GET', key, expiresIn, query });
}

export async function r2PutObject({
  key,
  filePath,
  buffer,
  contentType = 'application/octet-stream',
  originalName,
  size,
}) {
  const headers = {
    'content-type': contentType,
  };
  if (originalName) {
    headers['x-amz-meta-original-filename'] = Buffer.from(String(originalName)).toString('base64');
  }

  let body;
  let payloadHash;
  if (buffer !== undefined && buffer !== null) {
    const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    body = buf;
    payloadHash = sha256Hex(buf);
    headers['content-length'] = String(buf.length);
  } else if (filePath) {
    const stat = fs.statSync(filePath);
    headers['content-length'] = String(size ?? stat.size);
    body = Readable.toWeb(fs.createReadStream(filePath));
    payloadHash = 'UNSIGNED-PAYLOAD';
  } else {
    throw new Error('r2PutObject requires either buffer or filePath');
  }

  const signed = signRequest({
    method: 'PUT',
    key,
    headers,
    payloadHash,
  });

  const fetchOpts = {
    method: 'PUT',
    headers: signed.headers,
    body,
  };
  if (typeof body?.getReader === 'function') {
    fetchOpts.duplex = 'half';
  }

  const res = await fetch(signed.url, fetchOpts);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`R2 upload failed (${res.status}): ${errText.slice(0, 300)}`);
  }
  return {
    key,
    etag: res.headers.get('etag')?.replace(/"/g, '') || null,
  };
}

export async function r2HeadObject(key) {
  const signed = signRequest({ method: 'HEAD', key, payloadHash: EMPTY_SHA256 });
  const res = await fetch(signed.url, { method: 'HEAD', headers: signed.headers });
  if (res.status === 404) {
    return { exists: false };
  }
  if (!res.ok) {
    return { exists: false, status: res.status };
  }
  return {
    exists: true,
    size: Number(res.headers.get('content-length') || 0),
    contentType: res.headers.get('content-type') || 'application/octet-stream',
    etag: res.headers.get('etag')?.replace(/"/g, '') || null,
  };
}

export async function r2DeleteObject(key) {
  const signed = signRequest({ method: 'DELETE', key, payloadHash: EMPTY_SHA256 });
  const res = await fetch(signed.url, { method: 'DELETE', headers: signed.headers });
  if (!res.ok && res.status !== 404 && res.status !== 204) {
    const errText = await res.text().catch(() => '');
    throw new Error(`R2 delete failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  return true;
}

export async function r2DownloadToFile(key, destPath) {
  const url = r2PresignGet(key, { expiresIn: 300 });
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`R2 download failed (${res.status})`);
  }
  const arrayBuf = await res.arrayBuffer();
  fs.writeFileSync(destPath, Buffer.from(arrayBuf));
  return destPath;
}

export async function r2GetCors() {
  if (!r2Enabled()) {
    return { ok: false, configured: false, rules: [] };
  }
  try {
    const signed = signRequest({
      method: 'GET',
      key: '',
      query: { cors: '' },
      payloadHash: EMPTY_SHA256,
    });
    const res = await fetch(signed.url, { method: 'GET', headers: signed.headers });
    if (res.status === 404) {
      return { ok: true, configured: false, rules: [], reason: 'No CORS policy configured on bucket' };
    }
    const text = await res.text().catch(() => '');
    if (res.status === 403) {
      return {
        ok: true,
        configured: 'unknown',
        status: 403,
        permissionDenied: true,
        reason: 'R2 API token lacks Admin Read (GetBucketCORS) permission; object upload/download/delete operations are unaffected.',
      };
    }
    if (!res.ok) {
      return { ok: false, configured: false, status: res.status, reason: text.slice(0, 200) };
    }
    return { ok: true, configured: true, rawXml: text };
  } catch (err) {
    return { ok: false, configured: false, reason: err.message };
  }
}

export async function r2HealthCheck() {
  if (!r2Enabled()) {
    return { ok: false, configured: false, reason: 'R2 credentials not configured' };
  }
  try {
    const signed = signRequest({
      method: 'GET',
      key: '',
      query: { 'list-type': '2', 'max-keys': '1' },
      payloadHash: EMPTY_SHA256,
    });
    const res = await fetch(signed.url, { method: 'GET', headers: signed.headers });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { ok: false, configured: true, status: res.status, reason: errText.slice(0, 200) };
    }
    return { ok: true, configured: true, bucket: config.r2.bucketName, region: config.r2.region };
  } catch (err) {
    return { ok: false, configured: true, reason: err.message };
  }
}

export async function r2CreateMultipartUpload({ key, contentType = 'application/octet-stream', originalName }) {
  const headers = { 'content-type': contentType };
  if (originalName) {
    headers['x-amz-meta-original-filename'] = Buffer.from(String(originalName)).toString('base64');
  }
  const signed = signRequest({
    method: 'POST',
    key,
    query: { uploads: '' },
    headers,
    payloadHash: EMPTY_SHA256,
  });
  const res = await fetch(signed.url, { method: 'POST', headers: signed.headers });
  const xml = await res.text();
  if (!res.ok) {
    throw new Error(`R2 CreateMultipartUpload failed (${res.status}): ${xml.slice(0, 250)}`);
  }
  const match = xml.match(/<UploadId>([^<]+)<\/UploadId>/);
  if (!match) {
    throw new Error('R2 CreateMultipartUpload did not return UploadId');
  }
  return { uploadId: match[1], key };
}

export function r2PresignUploadPart({ key, uploadId, partNumber, expiresIn = 900 }) {
  return presignR2Url({
    method: 'PUT',
    key,
    expiresIn,
    query: {
      partNumber: String(partNumber),
      uploadId: String(uploadId),
    },
  });
}

export async function r2CompleteMultipartUpload({ key, uploadId, parts = [] }) {
  const sorted = [...parts]
    .map((p) => ({ partNumber: Number(p.partNumber), etag: String(p.etag || '').replace(/"/g, '') }))
    .filter((p) => p.partNumber >= 1 && p.etag)
    .sort((a, b) => a.partNumber - b.partNumber);

  const xmlBody = [
    '<CompleteMultipartUpload>',
    ...sorted.map((p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>"${p.etag}"</ETag></Part>`),
    '</CompleteMultipartUpload>',
  ].join('');
  const buf = Buffer.from(xmlBody, 'utf8');

  const signed = signRequest({
    method: 'POST',
    key,
    query: { uploadId: String(uploadId) },
    headers: {
      'content-type': 'application/xml',
      'content-length': String(buf.length),
    },
    payloadHash: sha256Hex(buf),
  });

  const res = await fetch(signed.url, {
    method: 'POST',
    headers: signed.headers,
    body: buf,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`R2 CompleteMultipartUpload failed (${res.status}): ${text.slice(0, 250)}`);
  }
  return { key, completed: true };
}

export async function r2AbortMultipartUpload({ key, uploadId }) {
  const signed = signRequest({
    method: 'DELETE',
    key,
    query: { uploadId: String(uploadId) },
    payloadHash: EMPTY_SHA256,
  });
  const res = await fetch(signed.url, { method: 'DELETE', headers: signed.headers });
  if (!res.ok && res.status !== 204 && res.status !== 404) {
    const text = await res.text().catch(() => '');
    throw new Error(`R2 AbortMultipartUpload failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return true;
}
