import { jest } from '@jest/globals';
import { google } from 'googleapis';
import { config } from '../config/env.js';
import enquiriesRouter, { clearRecentEnquiries } from '../routes/enquiries.js';
import { errorHandler } from '../middleware/error.js';
import { loadServiceAccountMeta, resetSheetsClient } from '../services/googleSheets.js';

function invokeRouter(router, { method = 'GET', url = '/', body = {}, headers = {} } = {}) {
  return new Promise((resolve) => {
    const req = {
      method,
      url,
      originalUrl: url,
      path: url,
      body,
      headers,
      ip: '127.0.0.1',
      app: { get: () => false },
      get: (h) => headers[String(h).toLowerCase()],
      header: (h) => headers[String(h).toLowerCase()],
    };
    const res = {
      statusCode: 200,
      headers: {},
      body: undefined,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      getHeader(k) { return this.headers[k.toLowerCase()]; },
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.body = payload; resolve({ status: this.statusCode, body: payload }); return this; },
      send(payload) { this.body = payload; resolve({ status: this.statusCode, body: payload }); return this; },
    };
    router.handle(req, res, (err) => {
      if (err) {
        errorHandler(err, req, res, () => {});
        return;
      }
      resolve({ status: res.statusCode, body: res.body });
    });
  });
}

describe('Google Sheets Enrollment & Enquiry API', () => {
  const savedSheets = { ...config.googleSheets };

  afterEach(() => {
    Object.assign(config.googleSheets, savedSheets);
    clearRecentEnquiries();
    resetSheetsClient();
    jest.restoreAllMocks();
  });

  test('loads service account credentials securely from backend secrets folder', () => {
    const meta = loadServiceAccountMeta();
    expect(meta.clientEmail).toBe('learninghub-sheets@learninghub-integration-516105.iam.gserviceaccount.com');
    expect(meta.privateKey).toContain('BEGIN PRIVATE KEY');
    expect(meta.keyFile).toMatch(/secrets[\\/]+google-service-account\.json$/);
  });

  test('POST /api/enquiries validates required fields and rejects invalid input with 400', async () => {
    const res = await invokeRouter(enquiriesRouter, {
      method: 'POST',
      url: '/',
      body: { fullName: 'A', phone: 'abc', email: 'not-an-email', programDuration: '', courseTrack: '' },
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toBeTruthy();
  });

  test('POST /api/enquiries appends row with status New and returns 201 only after saving', async () => {
    config.googleSheets.spreadsheetId = 'test-spreadsheet-id';
    config.googleSheets.sheetTab = 'Sheet1';

    const getMock = jest.fn().mockResolvedValue({ data: { values: [['Enquiry ID']] } });
    const updateMock = jest.fn();
    const appendMock = jest.fn().mockResolvedValue({
      data: { updates: { updatedRange: 'Sheet1!A2:I2' } },
    });

    jest.spyOn(google, 'sheets').mockReturnValue({
      spreadsheets: {
        values: { get: getMock, update: updateMock, append: appendMock },
      },
    });

    const payload = {
      fullName: 'Ananya Sharma',
      phone: '+91 98765 43210',
      email: 'ananya@example.com',
      programDuration: '3-Month Course (Certificate + Placement Support)',
      courseTrack: 'MERN Full Stack Development',
      message: 'Weekend batch preferred',
    };

    const res = await invokeRouter(enquiriesRouter, { method: 'POST', url: '/', body: payload });
    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.body.enquiry).toMatchObject({
      fullName: 'Ananya Sharma',
      phone: '+91 98765 43210',
      email: 'ananya@example.com',
      programDuration: '3-Month Course (Certificate + Placement Support)',
      courseTrack: 'MERN Full Stack Development',
      message: 'Weekend batch preferred',
      status: 'New',
    });
    expect(res.body.enquiry.enquiryId).toMatch(/^ENQ-/);

    expect(appendMock).toHaveBeenCalledTimes(1);
    const appendArgs = appendMock.mock.calls[0][0];
    expect(appendArgs.spreadsheetId).toBe('test-spreadsheet-id');
    expect(appendArgs.range).toBe('Sheet1!A:I');
    const [row] = appendArgs.requestBody.values;
    expect(row).toHaveLength(9);
    expect(row[0]).toBe(res.body.enquiry.enquiryId);
    expect(row[2]).toBe('Ananya Sharma');
    expect(row[3]).toBe('+91 98765 43210');
    expect(row[4]).toBe('ananya@example.com');
    expect(row[5]).toBe('3-Month Course (Certificate + Placement Support)');
    expect(row[6]).toBe('MERN Full Stack Development');
    expect(row[7]).toBe('Weekend batch preferred');
    expect(row[8]).toBe('New');
  });

  test('POST /api/enquiries returns 502 and does not report success when Google Sheets append fails', async () => {
    config.googleSheets.spreadsheetId = 'test-spreadsheet-id';

    jest.spyOn(google, 'sheets').mockReturnValue({
      spreadsheets: {
        values: {
          get: jest.fn().mockResolvedValue({ data: { values: [['Enquiry ID']] } }),
          update: jest.fn(),
          append: jest.fn().mockRejectedValue(new Error('Google Sheets API error')),
        },
      },
    });

    const res = await invokeRouter(enquiriesRouter, {
      method: 'POST',
      url: '/',
      body: {
        fullName: 'Rohan Verma',
        phone: '+91 91234 56789',
        email: 'rohan@example.com',
        programDuration: '30-Day Course (Certificate Only)',
        courseTrack: 'Python Full Stack',
        message: '',
      },
    });

    expect(res.status).toBe(502);
    expect(res.body.ok).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('private_key');
  });

  test('GET /api/enquiries/health requires authentication', async () => {
    const res = await invokeRouter(enquiriesRouter, { method: 'GET', url: '/health' });
    expect(res.status).toBe(401);
  });

  test('POST /api/enquiries prevents accidental duplicate submissions within window', async () => {
    config.googleSheets.spreadsheetId = 'test-spreadsheet-id';
    config.googleSheets.sheetTab = 'Sheet1';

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

    const payload = {
      fullName: 'Meera Nair',
      phone: '+91 99887 76655',
      email: 'meera@example.com',
      programDuration: '3-Month Course (Certificate + Placement Support)',
      courseTrack: 'Data Science',
      message: 'Morning slot',
    };

    const first = await invokeRouter(enquiriesRouter, { method: 'POST', url: '/', body: payload });
    expect(first.status).toBe(201);

    const dup = await invokeRouter(enquiriesRouter, { method: 'POST', url: '/', body: payload });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('DUPLICATE_ENQUIRY');
    expect(appendMock).toHaveBeenCalledTimes(1);
  });
});
