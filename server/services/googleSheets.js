import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { google } from 'googleapis';
import { config } from '../config/env.js';

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];
const HEADER_ROW = [
  'Enquiry ID',
  'Date',
  'Full Name',
  'Phone',
  'Email',
  'Program Duration',
  'Course Track',
  'Message',
  'Status',
];

function resolveKeyFileCandidates() {
  const raw = String(config.googleSheets?.keyFile || 'secrets/google-service-account.json').trim();
  const baseName = path.posix.basename(raw.replace(/\\/g, '/'));
  const candidates = [];
  if (path.isAbsolute(raw)) {
    candidates.push(raw);
    if (baseName) {
      candidates.push(path.resolve(SERVER_ROOT, baseName));
      candidates.push(path.resolve(SERVER_ROOT, 'secrets', baseName));
    }
  } else {
    candidates.push(path.resolve(SERVER_ROOT, raw));
    candidates.push(path.posix.join('/etc/secrets', raw.replace(/\\/g, '/')));
    if (baseName) {
      candidates.push(path.posix.join('/etc/secrets', baseName));
      candidates.push(path.resolve(SERVER_ROOT, baseName));
    }
  }
  const defaultRenderSecret = '/etc/secrets/google-service-account.json';
  if (!candidates.includes(defaultRenderSecret)) {
    candidates.push(defaultRenderSecret);
  }
  return [...new Set(candidates)];
}

function resolveKeyFilePath() {
  const candidates = resolveKeyFileCandidates();
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function parseServiceAccountJson(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    try {
      return JSON.parse(Buffer.from(trimmed, 'base64').toString('utf8'));
    } catch {
      throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON or base64-encoded JSON');
    }
  }
}

export function loadServiceAccountMeta() {
  const inlineJson = config.googleSheets?.serviceAccountJson;
  if (inlineJson) {
    const parsed = parseServiceAccountJson(inlineJson);
    if (!parsed?.client_email || !parsed?.private_key) {
      throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is missing client_email or private_key');
    }
    return {
      keyFile: 'env:GOOGLE_SERVICE_ACCOUNT_JSON',
      clientEmail: parsed.client_email,
      privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
      projectId: parsed.project_id || '',
    };
  }

  const envEmail = config.googleSheets?.clientEmail;
  const envKey = config.googleSheets?.privateKey;
  if (envEmail && envKey) {
    return {
      keyFile: 'env:GOOGLE_CLIENT_EMAIL',
      clientEmail: envEmail,
      privateKey: String(envKey).replace(/\\n/g, '\n'),
      projectId: '',
    };
  }

  const keyFile = resolveKeyFilePath();
  if (!fs.existsSync(keyFile)) {
    const checked = resolveKeyFileCandidates().join(', ');
    let secretDirInfo = '';
    try {
      if (fs.existsSync('/etc/secrets')) {
        const files = fs.readdirSync('/etc/secrets');
        secretDirInfo = ` (files in /etc/secrets: ${files.length ? files.join(', ') : 'none'})`;
      }
    } catch {
      // ignore directory read error
    }
    throw new Error(`Google Service Account JSON key not found (checked: ${checked})${secretDirInfo}`);
  }
  try {
    fs.accessSync(keyFile, fs.constants.R_OK);
  } catch {
    throw new Error(`Google Service Account JSON key is not readable at ${keyFile}`);
  }
  const parsed = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  const normalizedKey = String(parsed.private_key || '').replace(/\\n/g, '\n');
  if (!parsed.client_email || !normalizedKey.includes('PRIVATE KEY')) {
    throw new Error('Google Service Account JSON key is missing valid client_email or private_key');
  }
  return {
    keyFile,
    clientEmail: String(parsed.client_email).trim(),
    privateKey: normalizedKey,
    projectId: parsed.project_id || '',
  };
}

export function getGoogleSheetsConfigStatus() {
  if (!config.googleSheets?.spreadsheetId) {
    return { configured: false, reason: 'GOOGLE_SPREADSHEET_ID is not set' };
  }
  try {
    const meta = loadServiceAccountMeta();
    return { configured: true, source: meta.keyFile };
  } catch (err) {
    return { configured: false, reason: err?.message || 'Service account credentials unavailable' };
  }
}

export function googleSheetsConfigured() {
  return getGoogleSheetsConfigStatus().configured;
}

let cachedClient = null;
let cachedKeyPath = '';

export function resetSheetsClient() {
  cachedClient = null;
  cachedKeyPath = '';
}

export async function getSheetsClient() {
  const spreadsheetId = config.googleSheets?.spreadsheetId;
  if (!spreadsheetId) {
    throw new Error('GOOGLE_SPREADSHEET_ID is not configured in server/.env');
  }
  const { keyFile, clientEmail, privateKey } = loadServiceAccountMeta();
  const cacheKey = `${keyFile}|${clientEmail}`;
  if (!cachedClient || cachedKeyPath !== cacheKey) {
    const auth = new google.auth.JWT({
      email: clientEmail,
      key: privateKey,
      scopes: SCOPES,
    });
    cachedClient = google.sheets({ version: 'v4', auth });
    cachedKeyPath = cacheKey;
  }
  return {
    sheets: cachedClient,
    spreadsheetId,
    sheetTab: config.googleSheets?.sheetTab || 'Sheet1',
  };
}

export function classifyGoogleSheetsError(err) {
  const apiError = err?.response?.data?.error;
  const googleStatus = err?.response?.status || err?.status || err?.code;
  const rawMsg = String(apiError?.message || err?.message || err || 'Unknown Google Sheets error');
  const lower = rawMsg.toLowerCase();

  if (
    googleStatus === 401 ||
    lower.includes('invalid_grant') ||
    lower.includes('unauthenticated') ||
    lower.includes('invalid jwt') ||
    lower.includes('error:1e08010c') ||
    lower.includes('private_key') ||
    lower.includes('client_email')
  ) {
    return {
      category: 'GOOGLE_AUTH_ERROR',
      code: 'SHEETS_AUTH_ERROR',
      httpStatus: 502,
      googleStatus,
      message: 'Google service account authentication failed',
    };
  }
  if (
    googleStatus === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('does not have permission') ||
    lower.includes('insufficient permission')
  ) {
    return {
      category: 'GOOGLE_PERMISSION_DENIED',
      code: 'SHEETS_PERMISSION_DENIED',
      httpStatus: 502,
      googleStatus,
      message: 'Service account lacks Editor permission on the target spreadsheet or Google Sheets API is disabled',
    };
  }
  if (
    googleStatus === 404 ||
    lower.includes('requested entity was not found') ||
    lower.includes('not_found')
  ) {
    return {
      category: 'SPREADSHEET_NOT_FOUND',
      code: 'SHEETS_SPREADSHEET_NOT_FOUND',
      httpStatus: 502,
      googleStatus,
      message: 'Configured Google Spreadsheet ID was not found',
    };
  }
  if (lower.includes('unable to parse range') || lower.includes('sheet tab')) {
    return {
      category: 'SHEET_TAB_NOT_FOUND',
      code: 'SHEETS_TAB_NOT_FOUND',
      httpStatus: 502,
      googleStatus,
      message: `Configured sheet tab "${config.googleSheets?.sheetTab || 'Sheet1'}" does not exist in the spreadsheet`,
    };
  }
  if (googleStatus === 429) {
    return {
      category: 'GOOGLE_RATE_LIMITED',
      code: 'SHEETS_RATE_LIMITED',
      httpStatus: 503,
      googleStatus,
      message: 'Google Sheets API rate limit exceeded',
    };
  }
  return {
    category: 'GOOGLE_SHEETS_API_ERROR',
    code: 'SHEETS_SAVE_FAILED',
    httpStatus: 502,
    googleStatus,
    message: rawMsg,
  };
}

export async function verifySpreadsheetAccess() {
  const { sheets, spreadsheetId, sheetTab } = await getSheetsClient();
  const { clientEmail } = loadServiceAccountMeta();
  const res = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: 'spreadsheetId,properties.title,sheets.properties.title',
  });
  const tabs = (res.data.sheets || []).map((s) => s.properties?.title).filter(Boolean);
  return {
    ok: true,
    spreadsheetId: res.data.spreadsheetId,
    title: res.data.properties?.title || '',
    sheetTab,
    tabExists: tabs.includes(sheetTab),
    tabs,
    serviceAccountEmail: clientEmail,
  };
}

export async function getEnquiryDiagnostics({ dbStatus = 'unknown' } = {}) {
  const spreadsheetId = config.googleSheets?.spreadsheetId || '';
  const sheetTab = config.googleSheets?.sheetTab || 'Sheet1';
  const resolvedKeyFile = resolveKeyFilePath();
  const serviceAccountFileExists = Boolean(resolvedKeyFile && fs.existsSync(resolvedKeyFile));
  let credentialsLoaded = false;
  let credentialSource = null;
  let serviceAccountEmail = '';
  let credentialError;

  try {
    const meta = loadServiceAccountMeta();
    credentialsLoaded = true;
    credentialSource = meta.keyFile;
    serviceAccountEmail = meta.clientEmail;
  } catch (err) {
    credentialError = err?.message || 'Service account credentials unavailable';
  }

  const googleSheetsConfiguredFlag = Boolean(spreadsheetId && credentialsLoaded);

  if (!googleSheetsConfiguredFlag) {
    const status = !spreadsheetId
      ? 'not_configured'
      : !serviceAccountFileExists && !config.googleSheets?.serviceAccountJson && !config.googleSheets?.clientEmail
        ? 'file_not_found'
        : 'authentication_failed';
    return {
      ok: false,
      status,
      googleSheetsConfigured: false,
      spreadsheetIdPresent: Boolean(spreadsheetId),
      serviceAccountFileExists,
      credentialsLoaded,
      credentialsValid: credentialsLoaded,
      authenticationSuccessful: false,
      credentialSource,
      spreadsheetId,
      spreadsheetAccessible: false,
      spreadsheetTitle: '',
      sheetTab,
      tabExists: false,
      sheetTabExists: false,
      tabs: [],
      serviceAccountEmail,
      database: dbStatus,
      errorCategory: !spreadsheetId ? 'MISSING_SPREADSHEET_ID' : 'MISSING_CREDENTIALS',
      error: !spreadsheetId ? 'GOOGLE_SPREADSHEET_ID is not set' : credentialError,
    };
  }

  try {
    const access = await verifySpreadsheetAccess();
    const ok = Boolean(access.ok && access.tabExists);
    return {
      ok,
      status: ok ? 'connected' : 'tab_not_found',
      googleSheetsConfigured: true,
      spreadsheetIdPresent: true,
      serviceAccountFileExists,
      credentialsLoaded: true,
      credentialsValid: true,
      authenticationSuccessful: true,
      credentialSource,
      spreadsheetId: access.spreadsheetId || spreadsheetId,
      spreadsheetAccessible: true,
      spreadsheetTitle: access.title || '',
      sheetTab: access.sheetTab || sheetTab,
      tabExists: Boolean(access.tabExists),
      sheetTabExists: Boolean(access.tabExists),
      tabs: access.tabs || [],
      serviceAccountEmail: access.serviceAccountEmail || serviceAccountEmail,
      database: dbStatus,
      ...(access.tabExists
        ? {}
        : {
            errorCategory: 'SHEET_TAB_NOT_FOUND',
            error: `Sheet tab "${access.sheetTab || sheetTab}" does not exist in spreadsheet`,
          }),
    };
  } catch (err) {
    const classified = classifyGoogleSheetsError(err);
    const statusMap = {
      GOOGLE_AUTH_ERROR: 'authentication_failed',
      GOOGLE_PERMISSION_DENIED: 'permission_denied',
      SPREADSHEET_NOT_FOUND: 'spreadsheet_not_found',
      SHEET_TAB_NOT_FOUND: 'tab_not_found',
    };
    return {
      ok: false,
      status: statusMap[classified.category] || 'error',
      googleSheetsConfigured: true,
      spreadsheetIdPresent: true,
      serviceAccountFileExists,
      credentialsLoaded: true,
      credentialsValid: classified.category !== 'GOOGLE_AUTH_ERROR',
      authenticationSuccessful: classified.category !== 'GOOGLE_AUTH_ERROR',
      credentialSource,
      spreadsheetId,
      spreadsheetAccessible: false,
      spreadsheetTitle: '',
      sheetTab,
      tabExists: false,
      sheetTabExists: false,
      tabs: [],
      serviceAccountEmail,
      database: dbStatus,
      errorCategory: classified.category,
      error: classified.message,
    };
  }
}

async function ensureHeaders(sheets, spreadsheetId, sheetTab) {
  const existing = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetTab}!A1:I1`,
  });
  const firstRow = existing.data?.values?.[0] || [];
  if (firstRow.length === 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${sheetTab}!A1:I1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [HEADER_ROW] },
    });
  }
}

function isTransientGoogleError(err) {
  const status = err?.response?.status || err?.status;
  const code = String(err?.code || '').toUpperCase();
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) return true;
  if (['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'ENETUNREACH'].includes(code)) return true;
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('timeout') || msg.includes('socket hang up') || msg.includes('network');
}

async function findExistingEnquiryRow(sheets, spreadsheetId, sheetTab, enquiryId) {
  try {
    const res = await sheets.spreadsheets.values.get(
      { spreadsheetId, range: `${sheetTab}!A:A` },
      { timeout: 10000 }
    );
    const rows = res.data?.values || [];
    const idx = rows.findIndex((r) => String(r?.[0] || '').trim() === enquiryId);
    if (idx >= 0) {
      const rowNum = idx + 1;
      return `${sheetTab}!A${rowNum}:I${rowNum}`;
    }
  } catch {
    // ignore lookup error; caller will proceed
  }
  return null;
}

export async function appendEnrollmentToSheet({
  enquiryId: providedEnquiryId,
  date: providedDate,
  fullName,
  phone,
  email,
  programDuration,
  courseTrack,
  message = '',
}) {
  const { sheets, spreadsheetId, sheetTab } = await getSheetsClient();
  await ensureHeaders(sheets, spreadsheetId, sheetTab);

  const enquiryId =
    providedEnquiryId ||
    `ENQ-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const date = providedDate || new Date().toISOString();
  const status = 'New';

  const row = [
    enquiryId,
    date,
    String(fullName || '').trim(),
    String(phone || '').trim(),
    String(email || '').trim(),
    String(programDuration || '').trim(),
    String(courseTrack || '').trim(),
    String(message || '').trim(),
    status,
  ];

  const maxAttempts = 3;
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (attempt > 1) {
      const existingRange = await findExistingEnquiryRow(sheets, spreadsheetId, sheetTab, enquiryId);
      if (existingRange) {
        return {
          ok: true,
          enquiryId,
          date,
          status,
          updatedRange: existingRange,
          deduplicatedRetry: true,
        };
      }
    }
    try {
      const appendRes = await sheets.spreadsheets.values.append(
        {
          spreadsheetId,
          range: `${sheetTab}!A:I`,
          valueInputOption: 'USER_ENTERED',
          insertDataOption: 'INSERT_ROWS',
          requestBody: { values: [row] },
        },
        { timeout: 15000 }
      );

      const updatedRange = appendRes.data?.updates?.updatedRange;
      if (!updatedRange) {
        throw new Error('Google Sheets append did not return an updatedRange confirmation');
      }

      return {
        ok: true,
        enquiryId,
        date,
        status,
        updatedRange,
      };
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts && isTransientGoogleError(err)) {
        await new Promise((r) => setTimeout(r, attempt * 300));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}
