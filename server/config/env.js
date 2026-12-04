import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();
dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env') });

const isTest = process.env.NODE_ENV === 'test';
const num = (v, d) => (v === undefined || v === '' ? d : Number(v));
const cleanEnv = (v) => String(v || '').trim().replace(/^['"]|['"]$/g, '').trim();

export const config = {
  env: process.env.NODE_ENV || 'development',
  isTest,
  isProd: process.env.NODE_ENV === 'production',
  port: num(process.env.PORT, 5000),
  clientUrl: process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/lms',
  mongoStandardUri: (process.env.MONGODB_STANDARD_URI || '').trim(),
  jwtSecret: process.env.JWT_SECRET || (isTest ? 'test-secret-test-secret-test-secret' : ''),
  jwtExpires: process.env.JWT_EXPIRES_IN || '12h',
  mediaTokenExpires: process.env.MEDIA_TOKEN_EXPIRES_IN || '6h',
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
    fallbackModels: (process.env.GEMINI_FALLBACK_MODELS || 'gemini-2.0-flash,gemini-flash-latest').split(',').map((s) => s.trim()).filter(Boolean),
  },
  cloudinary: {
    name: process.env.CLOUDINARY_CLOUD_NAME || '',
    key: process.env.CLOUDINARY_API_KEY || '',
    secret: process.env.CLOUDINARY_API_SECRET || '',
  },
  r2: {
    accountId: process.env.R2_ACCOUNT_ID || '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
    bucketName: process.env.R2_BUCKET_NAME || '',
    endpoint: process.env.R2_ENDPOINT || (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : ''),
    region: process.env.R2_REGION || 'auto',
    presignExpiresSec: num(process.env.R2_PRESIGN_EXPIRES_SEC, 900),
  },
  googleSheets: {
    spreadsheetId: cleanEnv(process.env.GOOGLE_SPREADSHEET_ID),
    sheetTab: cleanEnv(process.env.GOOGLE_SHEET_NAME || process.env.GOOGLE_SHEETS_TAB) || 'Sheet1',
    keyFile: cleanEnv(process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH || process.env.GOOGLE_SERVICE_ACCOUNT_KEY_FILE)
      || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../secrets/google-service-account.json'),
    serviceAccountJson: cleanEnv(process.env.GOOGLE_SERVICE_ACCOUNT_JSON),
    clientEmail: cleanEnv(process.env.GOOGLE_CLIENT_EMAIL),
    privateKey: cleanEnv(process.env.GOOGLE_PRIVATE_KEY),
  },
  jitsiDomain: process.env.JITSI_DOMAIN || '8x8.vc',
  jaas: {
    domain: (process.env.JAAS_DOMAIN || process.env.JITSI_DOMAIN || '8x8.vc').trim(),
    appId: (process.env.JAAS_APP_ID || '').trim(),
    apiKeyId: (process.env.JAAS_API_KEY_ID || '').trim(),
    privateKeyPath: (process.env.JAAS_PRIVATE_KEY_PATH || './secrets/jaas_private.pem').trim(),
    tokenTtlSec: num(process.env.JAAS_TOKEN_TTL_SEC, 7200),
  },
  maxVideoMB: num(process.env.MAX_VIDEO_MB, 500),
  maxFileMB: num(process.env.MAX_FILE_MB, 25),
  watchCompletionRatio: num(process.env.WATCH_COMPLETION_RATIO, 0.95),
  passMarkVideoQuiz: 4,
  videoQuizSize: 5,
  adminSeed: {
    email: process.env.ADMIN_EMAIL || 'admin@ecofriendlytech.com',
    password: process.env.ADMIN_PASSWORD || '',
    name: process.env.ADMIN_NAME || 'Super Admin',
  },
  specialUploader: {
    email: (process.env.SPECIAL_UPLOAD_TRAINER_EMAIL || 'sakthiganesh@ecofriendlytech.com').trim().toLowerCase(),
    password: process.env.SPECIAL_UPLOAD_TRAINER_PASSWORD || '',
    name: (process.env.SPECIAL_UPLOAD_TRAINER_NAME || 'Sakthiganesh').trim(),
  },
};

export const cloudinaryEnabled = () => Boolean(config.cloudinary.name && config.cloudinary.key && config.cloudinary.secret);
export const r2Enabled = () => Boolean(config.r2.accessKeyId && config.r2.secretAccessKey && config.r2.bucketName && config.r2.endpoint);

const PROD_FRONTEND_ORIGINS = [
  'https://lms-1-hv75.onrender.com',
  'https://learninghub.eco-friendly.tech',
];

export function corsOrigins() {
  const raw = [process.env.CLIENT_URL, process.env.FRONTEND_URL, config.clientUrl]
    .filter(Boolean)
    .join(',');
  const configured = [...new Set([
    ...raw
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    ...PROD_FRONTEND_ORIGINS,
  ])];
  return config.isProd
    ? configured
    : [...configured, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
}

export function assertConfig() {
  if (!config.jwtSecret || config.jwtSecret.length < 24) {
    throw new Error('JWT_SECRET is missing or too short (min 24 chars). Copy .env.example to server/.env and set it.');
  }
  if (config.isProd && (config.jwtSecret.length < 32 || config.jwtSecret.includes('test-secret'))) {
    throw new Error('Production JWT_SECRET must be a strong secret of at least 32 characters.');
  }
  if (!Number.isFinite(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error('PORT must be a valid TCP port (1-65535).');
  }
  if (!Number.isFinite(config.watchCompletionRatio) || config.watchCompletionRatio <= 0 || config.watchCompletionRatio > 1) {
    throw new Error('WATCH_COMPLETION_RATIO must be between 0 and 1.');
  }
  if (!config.mongoUri) {
    throw new Error('MONGODB_URI is required.');
  }
  const anyR2 = Boolean(config.r2.accountId || config.r2.accessKeyId || config.r2.secretAccessKey || config.r2.bucketName || process.env.R2_ENDPOINT);
  if (anyR2 && !r2Enabled()) {
    throw new Error('Partial Cloudflare R2 configuration detected. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, and R2_ENDPOINT.');
  }
}
