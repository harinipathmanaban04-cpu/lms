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

function resolveKeyFilePath() {
  const raw = config.googleSheets?.keyFile || 'secrets/google-service-account.json';
  return path.isAbsolute(raw) ? raw : path.resolve(SERVER_ROOT, raw);
}

export function loadServiceAccountMeta() {
  const keyFile = resolveKeyFilePath();
  if (!fs.existsSync(keyFile)) {
    throw new Error(`Google Service Account JSON key not found at ${keyFile}`);
  }
  const parsed = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error('Google Service Account JSON key is missing client_email or private_key');
  }
  return {
    keyFile,
    clientEmail: parsed.client_email,
    privateKey: parsed.private_key,
    projectId: parsed.project_id || '',
  };
}

export function googleSheetsConfigured() {
  try {
    if (!config.googleSheets?.spreadsheetId) return false;
    loadServiceAccountMeta();
    return true;
  } catch {
    return false;
  }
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
  if (!cachedClient || cachedKeyPath !== keyFile) {
    const auth = new google.auth.JWT({
      email: clientEmail,
      key: privateKey,
      scopes: SCOPES,
    });
    cachedClient = google.sheets({ version: 'v4', auth });
    cachedKeyPath = keyFile;
  }
  return {
    sheets: cachedClient,
    spreadsheetId,
    sheetTab: config.googleSheets?.sheetTab || 'Sheet1',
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

export async function appendEnrollmentToSheet({
  fullName,
  phone,
  email,
  programDuration,
  courseTrack,
  message = '',
}) {
  const { sheets, spreadsheetId, sheetTab } = await getSheetsClient();
  await ensureHeaders(sheets, spreadsheetId, sheetTab);

  const enquiryId = `ENQ-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const date = new Date().toISOString();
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

  const appendRes = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${sheetTab}!A:I`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [row] },
  });

  return {
    ok: true,
    enquiryId,
    date,
    status,
    updatedRange: appendRes.data?.updates?.updatedRange || `${sheetTab}!A:I`,
  };
}
