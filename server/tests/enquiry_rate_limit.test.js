import { EventEmitter } from 'events';
import { jest } from '@jest/globals';
import express from 'express';
import mongoose from 'mongoose';
import { google } from 'googleapis';
import { createApp } from '../app.js';
import { config } from '../config/env.js';
import { Enquiry } from '../models/Enquiry.js';
import { clearRecentEnquiries } from '../routes/enquiries.js';
import { resetSheetsClient, loadServiceAccountMeta } from '../services/googleSheets.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

function dispatch(app, { method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const lowerHeaders = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
    );
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = lowerHeaders;
    req.body = body;
    if (body !== undefined) req._body = true;
    req.socket = { remoteAddress: '127.0.0.1' };
    req.connection = req.socket;
    req.get = (name) => lowerHeaders[name.toLowerCase()];

    const resHeaders = {};
    const chunks = [];
    const res = new EventEmitter();
    res.statusCode = 200;
    res.locals = {};
    res.headersSent = false;
    res.writableEnded = false;
    res.setHeader = (k, v) => { resHeaders[k.toLowerCase()] = v; };
    res.getHeader = (k) => resHeaders[k.toLowerCase()];
    res.removeHeader = (k) => { delete resHeaders[k.toLowerCase()]; };
    res.getHeaders = () => ({ ...resHeaders });
    res.status = (code) => { res.statusCode = code; return res; };
    res.set = (k, v) => {
      if (typeof k === 'object') Object.entries(k).forEach(([a, b]) => res.setHeader(a, b));
      else res.setHeader(k, v);
      return res;
    };
    res.header = res.set;
    res.writeHead = (code, hdrs) => {
      res.statusCode = code;
      if (hdrs) Object.entries(hdrs).forEach(([k, v]) => res.setHeader(k, v));
      res.headersSent = true;
      return res;
    };
    const finish = (payload) => {
      res.headersSent = true;
      res.writableEnded = true;
      let parsed = payload;
      if (typeof payload === 'string') {
        try { parsed = JSON.parse(payload); } catch { /* keep string */ }
      }
      resolve({ status: res.statusCode, headers: resHeaders, body: parsed });
    };
    res.write = (chunk) => { chunks.push(chunk); return true; };
    res.end = (chunk) => {
      if (chunk) chunks.push(chunk);
      const raw = Buffer.concat(chunks.map((c) => (Buffer.isBuffer(c) ? c : Buffer.from(String(c))))).toString('utf8');
      finish(raw || undefined);
    };
    res.json = (obj) => { res.setHeader('content-type', 'application/json'); finish(obj); };
    res.send = (val) => finish(val);

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else finish(undefined);
    });
  });
}

describe('Enquiry API, Rate Limiting & Proxy Trust', () => {
  const savedSheets = { ...config.googleSheets };
  const savedReadyState = mongoose.connection._readyState;

  afterEach(() => {
    Object.assign(config.googleSheets, savedSheets);
    mongoose.connection._readyState = savedReadyState;
    clearRecentEnquiries();
    resetSheetsClient();
    jest.restoreAllMocks();
  });

  test('app configures trust proxy to 1 hop for Render without blindly trusting arbitrary proxies', () => {
    const app = createApp();
    expect(app.get('trust proxy')).toBe(1);
  });

  test('supports inline GOOGLE_SERVICE_ACCOUNT_JSON env var when key file is absent', () => {
    config.googleSheets.keyFile = '/nonexistent/path/google-service-account.json';
    config.googleSheets.serviceAccountJson = JSON.stringify({
      client_email: 'sheets@example.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----\\n',
      project_id: 'demo-proj',
    });
    const meta = loadServiceAccountMeta();
    expect(meta.clientEmail).toBe('sheets@example.iam.gserviceaccount.com');
    expect(meta.privateKey).toContain('\nABC\n');
    expect(meta.keyFile).toBe('env:GOOGLE_SERVICE_ACCOUNT_JSON');
  });

  test('POST /api/enquiries preserves enquiry in MongoDB with failed sync status and returns 503 when Google Sheets is not configured', async () => {
    config.googleSheets.spreadsheetId = '';
    config.googleSheets.keyFile = '/nonexistent/path/google-service-account.json';
    config.googleSheets.serviceAccountJson = '';
    config.googleSheets.clientEmail = '';
    config.googleSheets.privateKey = '';

    mongoose.connection._readyState = 1;
    const mockDoc = {
      enquiryId: 'ENQ-TEST-1',
      sheetsSyncStatus: 'pending',
      sheetsSyncError: '',
      save: jest.fn().mockResolvedValue(true),
    };
    const createMock = jest.spyOn(Enquiry, 'create').mockResolvedValue(mockDoc);

    const app = createApp();
    const res = await dispatch(app, {
      method: 'POST',
      url: '/api/enquiries',
      headers: { 'X-Forwarded-For': '203.0.113.10' },
      body: {
        fullName: 'Karthik Rao',
        phone: '+91 98765 00001',
        email: 'karthik@example.com',
        programDuration: '3-Month Course (Certificate + Placement Support)',
        courseTrack: 'MERN Full Stack Development',
        message: 'Looking for evening batch',
      },
    });

    expect(res.status).toBe(503);
    expect(res.body.ok).toBeUndefined();
    expect(res.body.code).toBe('SHEETS_NOT_CONFIGURED');
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(mockDoc.sheetsSyncStatus).toBe('failed');
    expect(mockDoc.save).toHaveBeenCalledTimes(1);
  });

  test('POST /api/enquiries returns 503 only when both Google Sheets and MongoDB are unavailable', async () => {
    config.googleSheets.spreadsheetId = '';
    config.googleSheets.keyFile = '/nonexistent/path/google-service-account.json';
    config.googleSheets.serviceAccountJson = '';
    mongoose.connection._readyState = 0;

    const app = createApp();
    const res = await dispatch(app, {
      method: 'POST',
      url: '/api/enquiries',
      headers: { 'X-Forwarded-For': '203.0.113.11' },
      body: {
        fullName: 'Priya Menon',
        phone: '+91 98765 00002',
        email: 'priya@example.com',
        programDuration: '30-Day Course (Certificate Only)',
        courseTrack: 'Data Science',
      },
    });

    expect(res.status).toBe(503);
    expect(res.body.message).toMatch(/temporarily unavailable/i);
  });

  test('POST /api/enquiries works with Google Sheets and X-Forwarded-For, and /api/health stays operational', async () => {
    config.googleSheets.spreadsheetId = 'test-spreadsheet-id';
    config.googleSheets.sheetTab = 'Sheet1';
    mongoose.connection._readyState = 0;

    const appendMock = jest.fn().mockResolvedValue({
      data: { updates: { updatedRange: 'Sheet1!A2:I2' } },
    });
    jest.spyOn(google, 'sheets').mockReturnValue({
      spreadsheets: {
        values: {
          get: jest.fn().mockResolvedValue({ data: { values: [['Enquiry ID']] } }),
          update: jest.fn(),
          append: appendMock,
        },
      },
    });

    const app = createApp();
    const res = await dispatch(app, {
      method: 'POST',
      url: '/api/enquiries',
      headers: { 'X-Forwarded-For': '203.0.113.12' },
      body: {
        fullName: 'Vikram Singh',
        phone: '+91 98765 00003',
        email: 'vikram@example.com',
        programDuration: '3-Month Course (Certificate + Placement Support)',
        courseTrack: 'Cloud & DevOps',
        message: 'Interested in weekend classes',
      },
    });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.headers['ratelimit-limit']).toBeDefined();
    expect(res.headers['ratelimit-remaining']).toBeDefined();

    const healthRes = await dispatch(app, { method: 'GET', url: '/api/health' });
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.ok).toBe(true);
  });

  test('createRateLimiter enforces per-IP limits with MemoryStore and returns 429 on excess requests', async () => {
    const miniApp = express();
    miniApp.set('trust proxy', 1);
    miniApp.post(
      '/limited',
      createRateLimiter('test-enquiries', {
        windowMs: 60 * 1000,
        limit: 2,
        message: { message: 'Too many enquiries submitted. Please wait a few minutes and try again.' },
      }),
      (_req, res) => res.status(201).json({ ok: true })
    );

    const r1 = await dispatch(miniApp, { method: 'POST', url: '/limited', headers: { 'X-Forwarded-For': '198.51.100.1' } });
    const r2 = await dispatch(miniApp, { method: 'POST', url: '/limited', headers: { 'X-Forwarded-For': '198.51.100.1' } });
    const r3 = await dispatch(miniApp, { method: 'POST', url: '/limited', headers: { 'X-Forwarded-For': '198.51.100.1' } });
    const rOtherIp = await dispatch(miniApp, { method: 'POST', url: '/limited', headers: { 'X-Forwarded-For': '198.51.100.2' } });

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r3.status).toBe(429);
    expect(r3.body.message).toMatch(/Too many enquiries/);
    expect(rOtherIp.status).toBe(201);
  });
});
