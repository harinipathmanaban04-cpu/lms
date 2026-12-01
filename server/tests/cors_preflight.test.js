import { EventEmitter } from 'events';
import { createApp } from '../app.js';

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
    req.ip = '127.0.0.1';
    req.socket = { remoteAddress: '127.0.0.1' };
    req.connection = req.socket;
    req.get = (name) => lowerHeaders[name.toLowerCase()];

    const resHeaders = {};
    const chunks = [];
    const res = new EventEmitter();
    res.statusCode = 200;
    res.locals = {};
    res.headersSent = false;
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

describe('Production CORS and preflight configuration', () => {
  const app = createApp();

  test.each([
    'https://learninghub.eco-friendly.tech',
    'https://lms-1-hv75.onrender.com',
  ])('OPTIONS /api/auth/login returns CORS headers for %s', async (origin) => {
    const res = await dispatch(app, {
      method: 'OPTIONS',
      url: '/api/auth/login',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, Authorization',
      },
    });

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers['access-control-allow-methods']).toContain('POST');
    expect(res.headers['access-control-allow-methods']).toContain('OPTIONS');
    expect(res.headers['access-control-allow-headers']).toContain('Content-Type');
    expect(res.headers['access-control-allow-headers']).toContain('Authorization');
  });

  test('OPTIONS /api/auth/login does not allow unauthorized origins', async () => {
    const res = await dispatch(app, {
      method: 'OPTIONS',
      url: '/api/auth/login',
      headers: {
        Origin: 'https://unauthorized.example.com',
        'Access-Control-Request-Method': 'POST',
      },
    });

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('POST /api/auth/login returns Access-Control-Allow-Origin for allowed origin', async () => {
    const res = await dispatch(app, {
      method: 'POST',
      url: '/api/auth/login',
      headers: { Origin: 'https://learninghub.eco-friendly.tech' },
      body: {},
    });

    expect(res.status).toBe(400);
    expect(res.headers['access-control-allow-origin']).toBe('https://learninghub.eco-friendly.tech');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });
});
