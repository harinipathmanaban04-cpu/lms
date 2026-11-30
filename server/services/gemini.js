import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { config } from '../config/env.js';
import { ApiError } from '../utils/http.js';

const BASE = 'https://generativelanguage.googleapis.com';

// Injectable for tests (so the Files API workflow can be verified without a live key).
let fetchImpl = (...a) => fetch(...a);
export const __setFetch = (f) => { fetchImpl = f || ((...a) => fetch(...a)); };

const apiKey = () => process.env.GEMINI_API_KEY || config.gemini.apiKey;
export const geminiConfigured = () => Boolean(apiKey());

const RETIRED_MODELS = new Set(['gemini-1.5-flash', 'gemini-1.5-flash-latest', 'gemini-1.5-pro']);

/** Returns deduplicated, currently supported Gemini Flash models from centralized config. */
export function getGeminiModels() {
  const configured = [
    process.env.GEMINI_MODEL || config.gemini.model,
    ...(process.env.GEMINI_FALLBACK_MODELS
      ? process.env.GEMINI_FALLBACK_MODELS.split(',').map((s) => s.trim())
      : config.gemini.fallbackModels),
  ]
    .map((m) => String(m || '').replace(/^models\//, '').trim())
    .filter((m) => m && !RETIRED_MODELS.has(m));
  const defaults = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest'];
  const combined = configured.length ? configured : defaults;
  return [...new Set(combined)];
}

/** Diagnostic check for Gemini API key, authentication, model existence, and generateContent support (never exposes API key). */
export async function verifyGeminiHealth({ probeGenerate = false } = {}) {
  const configuredModel = String(process.env.GEMINI_MODEL || config.gemini.model || '').replace(/^models\//, '').trim();
  const fallbacks = getGeminiModels();
  if (!geminiConfigured()) {
    return {
      ok: false,
      configured: false,
      authOk: false,
      configuredModel,
      modelExists: false,
      supportsGenerateContent: false,
      availableFlashModels: [],
      error: 'GEMINI_API_KEY is not configured in server/.env',
    };
  }
  try {
    const res = await fetchImpl(`${BASE}/v1beta/models`, { headers: headers() });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({})))?.error?.message || `HTTP ${res.status}`;
      return {
        ok: false,
        configured: true,
        authOk: false,
        configuredModel,
        modelExists: false,
        supportsGenerateContent: false,
        availableFlashModels: [],
        error: `Gemini API authentication failed (${res.status}): ${err}`,
      };
    }
    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models : [];
    const availableFlashModels = models
      .filter((m) => m.name?.includes('flash') && (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''));
    const match = models.find((m) => m.name === `models/${configuredModel}` || m.name === configuredModel);
    const modelExists = Boolean(match);
    const supportsGenerateContent = Boolean(match?.supportedGenerationMethods?.includes('generateContent'));

    let generateOk = null;
    let generateError = null;
    if (probeGenerate && modelExists && supportsGenerateContent) {
      const gRes = await fetchImpl(`${BASE}/v1beta/models/${configuredModel}:generateContent`, {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }] }),
      });
      if (gRes.ok) {
        generateOk = true;
      } else {
        const gErr = (await gRes.json().catch(() => ({})))?.error?.message || `HTTP ${gRes.status}`;
        generateOk = false;
        generateError = gErr;
      }
    }

    const ok = modelExists && supportsGenerateContent && (probeGenerate ? generateOk === true : true);
    return {
      ok,
      configured: true,
      authOk: true,
      configuredModel,
      fallbackModels: fallbacks,
      modelExists,
      supportsGenerateContent,
      availableFlashModels,
      ...(probeGenerate ? { generateOk, generateError } : {}),
      error: !modelExists
        ? `Configured model "${configuredModel}" was not found in Gemini v1beta models. Available Flash models: ${availableFlashModels.slice(0, 6).join(', ')}`
        : !supportsGenerateContent
          ? `Configured model "${configuredModel}" does not support generateContent.`
          : generateError || null,
    };
  } catch (e) {
    return {
      ok: false,
      configured: true,
      authOk: false,
      configuredModel,
      modelExists: false,
      supportsGenerateContent: false,
      availableFlashModels: [],
      error: e?.message || 'Network error while verifying Gemini API',
    };
  }
}

export class GeminiError extends ApiError {
  constructor(message, { status = 502, retryable = false, modelProblem = false } = {}) {
    super(status, message);
    this.retryable = retryable;
    this.modelProblem = modelProblem;
  }
}

const VIDEO_MIME = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/mp4' };
export const geminiMimeFor = (name = '') => VIDEO_MIME[path.extname(name).toLowerCase()] || null; // .mkv etc. are not supported by Gemini

const headers = (extra = {}) => ({ 'x-goog-api-key': apiKey(), ...extra });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Structured Gemini diagnostic logger (never logs API keys or student PII). */
function logGeminiEvent({ operation, model, startedAt, status = null, category = 'info', retryCount = 0, videoProcessing = null, error = null }) {
  if (process.env.NODE_ENV === 'test') return;
  console[error ? 'error' : 'log']('[GEMINI]', JSON.stringify({
    operation,
    model: model || null,
    startedAt: new Date(startedAt).toISOString(),
    durationMs: Date.now() - startedAt,
    status,
    category,
    retryCount,
    ...(videoProcessing ? { videoProcessing } : {}),
    ...(error ? { error } : {}),
  }));
}

/** Gemini Files API: resumable upload of the real video, then wait until it has been processed. */
export async function uploadToFilesApi(filePath, mime, displayName) {
  const startedAt = Date.now();
  const size = (await fs.promises.stat(filePath)).size;
  const startCtrl = new AbortController();
  const startTimer = setTimeout(() => startCtrl.abort(new Error('Gemini Files API start timed out')), 20000);
  let start;
  try {
    start = await fetchImpl(`${BASE}/upload/v1beta/files`, {
      method: 'POST',
      headers: headers({
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(size),
        'X-Goog-Upload-Header-Content-Type': mime,
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({ file: { display_name: displayName.slice(0, 100) } }),
      signal: startCtrl.signal,
    });
  } finally {
    clearTimeout(startTimer);
  }
  if (!start.ok) {
    logGeminiEvent({ operation: 'files_upload_start', startedAt, status: start.status, category: 'upload_error', error: `HTTP ${start.status}` });
    throw new GeminiError(`Gemini Files API rejected the upload (${start.status})`, { status: start.status === 401 || start.status === 403 ? 401 : 502, retryable: start.status >= 500 || start.status === 429 });
  }
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!uploadUrl) throw new GeminiError('Gemini Files API did not return an upload URL');

  const upTimeout = Number(process.env.GEMINI_UPLOAD_TIMEOUT_MS) || 120000;
  const upCtrl = new AbortController();
  const upTimer = setTimeout(() => upCtrl.abort(new Error(`Gemini video upload timed out after ${Math.round(upTimeout / 1000)}s`)), upTimeout);
  let up;
  try {
    up = await fetchImpl(uploadUrl, {
      method: 'POST',
      headers: { 'Content-Length': String(size), 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
      body: Readable.toWeb(fs.createReadStream(filePath)),
      duplex: 'half',
      signal: upCtrl.signal,
    });
  } finally {
    clearTimeout(upTimer);
  }
  if (!up.ok) {
    logGeminiEvent({ operation: 'files_upload_finalize', startedAt, status: up.status, category: 'upload_error', error: `HTTP ${up.status}` });
    throw new GeminiError(`Gemini video upload failed (${up.status})`, { retryable: up.status >= 500 });
  }
  let file = (await up.json()).file;

  for (let i = 0; i < 180 && file?.state === 'PROCESSING'; i++) {
    await sleep(process.env.NODE_ENV === 'test' ? 5 : 1000);
    const pollCtrl = new AbortController();
    const pollTimer = setTimeout(() => pollCtrl.abort(new Error('Gemini file state poll timed out')), 15000);
    let r;
    try {
      r = await fetchImpl(`${BASE}/v1beta/${file.name}`, { headers: headers(), signal: pollCtrl.signal });
    } finally {
      clearTimeout(pollTimer);
    }
    if (!r.ok) {
      logGeminiEvent({ operation: 'files_poll', startedAt, status: r.status, category: 'poll_error', videoProcessing: 'pending', error: `HTTP ${r.status}` });
      throw new GeminiError(`Could not poll Gemini file state (${r.status})`);
    }
    file = await r.json();
  }
  if (!file || file.state === 'FAILED') {
    logGeminiEvent({ operation: 'files_poll', startedAt, status: 422, category: 'video_processing_failed', videoProcessing: 'failed', error: 'Gemini video processing failed' });
    throw new GeminiError('Gemini could not process this video file');
  }
  if (file.state === 'PROCESSING') {
    logGeminiEvent({ operation: 'files_poll', startedAt, status: 504, category: 'video_processing_pending', videoProcessing: 'pending', error: 'Still processing' });
    throw new GeminiError('Video processing is still in progress on Gemini; please retry shortly', { status: 504, retryable: true });
  }
  return file; // { name, uri, mimeType, state }
}

export async function deleteFromFilesApi(file) {
  try { await fetchImpl(`${BASE}/v1beta/${file.name}`, { method: 'DELETE', headers: headers() }); } catch { /* best effort */ }
}

const QUIZ_SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          options: { type: 'ARRAY', items: { type: 'STRING' } },
          correctIndex: { type: 'INTEGER' },
          explanation: { type: 'STRING' },
        },
        required: ['question', 'options', 'correctIndex', 'explanation'],
      },
    },
  },
  required: ['questions'],
};

const SYSTEM = `You write multiple-choice questions for an e-learning platform.
Rules:
- Base EVERY question strictly on the actual teaching content (speech, slides, demonstrations, on-screen text) of the supplied material.
- Never write questions from the title or chapter name alone, and never use outside knowledge that the material does not teach.
- Balance difficulty across the 5 questions: 2 Easy (recall/definition), 2 Medium (conceptual understanding), and 1 Application-based question.
- Each question has exactly 4 plausible options and exactly one correct option. correctIndex is the 0-based index of the correct option.
- Vary the position of the correct option. Do not repeat or overlap questions.
- Keep wording clear and suitable for learners. In explanation, give 1-2 concise sentences explaining why the answer is correct and reference the relevant video topic or timestamp when available.
Return JSON only.`;

const MIN_TRANSCRIPT_CHARS = 80;

export function normalizeQuestions(raw, count) {
  const list = Array.isArray(raw?.questions) ? raw.questions : Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  for (const q of list) {
    const text = String(q?.question ?? q?.text ?? '').trim();
    const options = Array.isArray(q?.options) ? q.options.map((o) => String(o).trim()) : [];
    const correctIndex = Number(q?.correctIndex);
    if (!text || options.length !== 4 || options.some((o) => !o) || new Set(options.map((o) => o.toLowerCase())).size !== 4) continue;
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) continue;
    if (seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    out.push({ text, options, correctIndex, explanation: String(q?.explanation || '').trim() });
  }
  if (out.length < count) throw new GeminiError(`Gemini returned only ${out.length} valid questions (needed ${count})`, { retryable: true });
  return out.slice(0, count);
}

async function generate(parts, count, { timeoutMs } = {}) {
  const maxOutputTokens = Math.min(8192, Math.max(1200, count * 280));
  const { parsed } = await requestGeminiJson({
    systemInstruction: SYSTEM,
    parts,
    responseSchema: QUIZ_SCHEMA,
    timeoutMs: timeoutMs || Number(process.env.GEMINI_VIDEO_TIMEOUT_MS) || Number(process.env.GEMINI_REQUEST_TIMEOUT_MS) || 90000,
    maxOutputTokens,
    temperature: 0.35,
  });
  return normalizeQuestions(parsed, count);
}

const ctx = ({ title, chapter }) => `Course context (for reference only, do NOT base questions on it): chapter "${chapter || '-'}", video "${title || '-'}".`;

function usableTranscript(raw) {
  const transcript = cleanTranscriptText(raw);
  return transcript.length >= MIN_TRANSCRIPT_CHARS ? transcript : '';
}

/** Primary path: reuse cached transcript if available, otherwise analyse the real uploaded video through the Gemini Files API. */
export async function generateQuizFromVideo({ filePath, fileName, title, chapter, count = 5, transcript = '' }) {
  const cleanTranscript = usableTranscript(transcript);
  if (cleanTranscript) {
    return await generateQuizFromTranscript({ transcript: cleanTranscript, title, chapter, count });
  }
  const mime = geminiMimeFor(fileName);
  if (!mime) throw new GeminiError('This video format cannot be analysed by Gemini (use MP4, WebM or MOV, or provide a transcript)', { status: 422 });
  const file = await uploadToFilesApi(filePath, mime, title || fileName);
  try {
    return await generate(
      [
        { file_data: { mime_type: file.mimeType || mime, file_uri: file.uri } },
        { text: `Watch this lesson video and write exactly ${count} multiple-choice questions that test what it teaches. ${ctx({ title, chapter })}` },
      ],
      count
    );
  } finally {
    deleteFromFilesApi(file);
  }
}

/** Fallback path: trainer supplied transcript / subtitles. */
export async function generateQuizFromTranscript({ transcript, title, chapter, count = 5 }) {
  const cleanTranscript = usableTranscript(transcript);
  if (!cleanTranscript) throw new GeminiError(`Transcript is insufficient for quiz generation. Provide at least ${MIN_TRANSCRIPT_CHARS} characters of readable lesson transcript or subtitles, then regenerate.`, { status: 422 });
  const textTimeout = Number(process.env.GEMINI_REQUEST_TIMEOUT_MS) || Number(process.env.GEMINI_WEEKLY_TIMEOUT_MS) || 35000;
  return generate(
    [{ text: `Write exactly ${count} multiple-choice questions based ONLY on this lesson transcript.\n${ctx({ title, chapter })}\n\nTRANSCRIPT:\n${chunkAndSelectTranscript(cleanTranscript, 16000)}` }],
    count,
    { timeoutMs: textTimeout }
  );
}

/**
 * Intelligent transcript cleaner and deduplicator.
 * Removes WebVTT/SRT headers, cues, inline timestamps, bracketed audio cues, and duplicate lines/blocks.
 */
export function cleanTranscriptText(raw = '') {
  if (!raw || typeof raw !== 'string') return '';
  const lines = raw
    .replace(/^WEBVTT[^\n]*\n+/i, '')
    .replace(/STYLE[\s\S]*?-->[\s\S]*?\n\n/gi, '')
    .replace(/NOTE[\s\S]*?\n\n/gi, '')
    .replace(/^\s*\d{1,2}:[0-5]\d(?::[0-5]\d)?(?:[.,]\d+)?\s*-->\s*\d{1,2}:[0-5]\d(?::[0-5]\d)?(?:[.,]\d+)?.*$/gm, '')
    .replace(/[\[(]\s*\d{1,2}:[0-5]\d(?::[0-5]\d)?(?:[.,]\d+)?\s*[\])]/g, '')
    .replace(/^\s*\d+\s*$/gm, '')
    .replace(/\[(?:music|applause|intro|outro|laughter|silence|inaudible|crosstalk)\]/gi, '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const deduplicated = [];
  const seenBlocks = new Set();
  let prev = '';
  for (const l of lines) {
    const key = l.toLowerCase();
    if (key === prev) continue;
    // Deduplicate repeated long lines/paragraphs across the transcript while keeping short connectors
    if (key.length > 35 && seenBlocks.has(key)) continue;
    if (key.length > 35) seenBlocks.add(key);
    deduplicated.push(l);
    prev = key;
  }
  return deduplicated.join('\n').trim();
}

/**
 * Intelligent overlapping chunk selector for long transcripts.
 * Preserves concepts across the beginning, middle, and end of long lessons without blind truncation.
 */
export function chunkAndSelectTranscript(text = '', maxChars = 14000) {
  if (!text || text.length <= maxChars) return text;
  const chunkCount = 3;
  const overlap = 250;
  const sliceSize = Math.floor((maxChars - overlap * (chunkCount - 1)) / chunkCount);
  if (sliceSize < 400) return text.slice(0, maxChars);

  const totalLen = text.length;
  const step = Math.floor((totalLen - sliceSize) / (chunkCount - 1));
  const chunks = [];
  for (let i = 0; i < chunkCount; i++) {
    const rawStart = i === chunkCount - 1 ? totalLen - sliceSize : i * step;
    const start = Math.max(0, rawStart - (i > 0 ? overlap : 0));
    const end = Math.min(totalLen, rawStart + sliceSize);
    let segment = text.slice(start, end).trim();
    if (start > 0) {
      const firstSpace = segment.indexOf(' ');
      if (firstSpace > 0 && firstSpace < 60) segment = segment.slice(firstSpace + 1);
    }
    if (end < totalLen) {
      const lastPeriod = segment.lastIndexOf('. ');
      if (lastPeriod > segment.length * 0.7) segment = segment.slice(0, lastPeriod + 1);
    }
    chunks.push(segment);
  }
  return chunks.join('\n[...]\n');
}

/**
 * Prepares and balances lesson material for quizzes.
 * Intelligently bounds total context size while giving each selected lesson fair representation.
 */
export function prepareWeeklyMaterial(videos = [], totalMaxChars = 14000) {
  if (!videos || !videos.length) return '';
  const numLessons = videos.length;
  const perLessonBudget = Math.max(1200, Math.min(8000, Math.floor(totalMaxChars / numLessons)));

  const sections = [];
  for (const v of videos) {
    const rawContent = (v.transcript && v.transcript.trim().length > 40)
      ? cleanTranscriptText(v.transcript)
      : (v.description && v.description.trim().length >= 80 ? v.description.trim() : '');
    if (!rawContent) continue;

    const excerpt = chunkAndSelectTranscript(rawContent, perLessonBudget);
    sections.push(`### Lesson: ${v.chapterTitle || 'Chapter'} — ${v.title || 'Untitled'}\n${excerpt}`);
  }
  return sections.join('\n\n');
}

const WEEKLY_SYSTEM = `You write multiple-choice questions for weekly e-learning revision quizzes.
Rules:
- Base questions strictly on the supplied topic and lesson material.
- Write EXACTLY the requested number of questions.
- Each question has exactly 4 plausible, distinct options and exactly one correct option.
- correctIndex is the 0-based integer index of the correct option (0, 1, 2, or 3).
- Vary the correct option position across 0, 1, 2, and 3.
- Keep questions clear, focused, and direct.
- In 'explanation', provide a single concise sentence (under 25 words) explaining why the answer is correct based on the material.
Return JSON only matching the schema.`;

/**
 * Shared structured-JSON Gemini caller with:
 * - Centralized model hierarchy (getGeminiModels())
 * - Fast-fail on 401/403/422
 * - Instant fallback to next model on 400/404/429/503 (avoids sleeping on an overloaded model)
 * - Output token limit + AbortController timeout + timing telemetry
 */
async function requestGeminiJson({ systemInstruction, parts, responseSchema, timeoutMs, maxOutputTokens = 4096, temperature = 0.35 }) {
  if (!geminiConfigured()) {
    throw new GeminiError('Gemini is not configured. Set GEMINI_API_KEY in server/.env, or create the quiz manually.', { status: 503 });
  }
  const models = getGeminiModels();
  const requestTimeout = timeoutMs || Number(process.env.GEMINI_WEEKLY_TIMEOUT_MS) || 30000;
  let lastError;
  let geminiRequests = 0;
  const apiStart = Date.now();

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const cleanModel = models[mIdx].replace(/^models\//, '');
    const hasNextModel = mIdx < models.length - 1;
    const maxAttempts = hasNextModel ? 1 : 2;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort(new Error(`Gemini API request timed out after ${Math.round(requestTimeout / 1000)}s`));
      }, requestTimeout);

      try {
        geminiRequests += 1;
        const generationConfig = {
          temperature,
          maxOutputTokens,
          responseMimeType: 'application/json',
          responseSchema,
          // Disable dynamic thinking on Gemini 2.5 models so video/quiz JSON generation doesn't stall for 30-60s+
          ...(cleanModel.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        };
        const res = await fetchImpl(`${BASE}/v1beta/models/${cleanModel}:generateContent`, {
          method: 'POST',
          headers: headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: 'user', parts }],
            generationConfig,
          }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          const msg = errBody?.error?.message || `HTTP ${res.status}`;
          if (res.status === 401 || res.status === 403) {
            logGeminiEvent({ operation: 'generateContent', model: cleanModel, startedAt: apiStart, status: res.status, category: 'auth_error', retryCount: geminiRequests - 1, error: msg });
            throw new GeminiError(`Invalid Gemini API key or unauthorized access (${res.status}): ${msg}. Verify GEMINI_API_KEY in backend environment variables.`, { status: 401 });
          }
          if (res.status === 400 && !/model|not found|supported/i.test(msg)) {
            logGeminiEvent({ operation: 'generateContent', model: cleanModel, startedAt: apiStart, status: 400, category: 'bad_request', retryCount: geminiRequests - 1, error: msg });
            throw new GeminiError(`Gemini rejected the request (400): ${msg}`, { status: 400, retryable: false });
          }
          if (res.status === 400 || res.status === 404) {
            logGeminiEvent({ operation: 'generateContent', model: cleanModel, startedAt: apiStart, status: res.status, category: 'unsupported_model', retryCount: geminiRequests - 1, error: msg });
            lastError = new GeminiError(`Unsupported or unavailable Gemini model (${cleanModel}): ${msg}`, { status: res.status, modelProblem: true });
            break;
          }
          if (res.status === 429) {
            logGeminiEvent({ operation: 'generateContent', model: cleanModel, startedAt: apiStart, status: 429, category: 'rate_limit_or_quota', retryCount: geminiRequests - 1, error: msg });
            throw new GeminiError(`Gemini API rate limit or quota exceeded (429): ${msg}. Please wait a moment and try again.`, { status: 429, retryable: true });
          }
          const isRetryable = [500, 503].includes(res.status);
          logGeminiEvent({ operation: 'generateContent', model: cleanModel, startedAt: apiStart, status: res.status, category: 'service_unavailable', retryCount: geminiRequests - 1, error: msg });
          throw new GeminiError(`Gemini service temporarily unavailable (${cleanModel}, HTTP ${res.status}): ${msg}`, { status: 503, retryable: isRetryable });
        }

        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        if (!text) throw new GeminiError('Gemini returned an empty response', { retryable: true });

        const parseStart = Date.now();
        const parsed = JSON.parse(text.replace(/^```json|```$/g, '').trim());
        const jsonParseMs = Date.now() - parseStart;
        return {
          parsed,
          perf: {
            modelUsed: cleanModel,
            geminiRequests,
            geminiApiMs: Date.now() - apiStart,
            jsonParseMs,
          },
        };
      } catch (e) {
        clearTimeout(timeoutId);
        const isAbort = e?.name === 'AbortError' || controller.signal.aborted;
        const causeDetail = e?.cause?.code || e?.cause?.message || '';
        const rawMsg = isAbort
          ? (controller.signal.reason?.message || `Gemini API request timed out after ${Math.round(requestTimeout / 1000)}s`)
          : `${e.message}${causeDetail ? ` (${causeDetail})` : ''}`;
        if (!(e instanceof GeminiError)) {
          logGeminiEvent({
            operation: 'generateContent',
            model: cleanModel,
            startedAt: apiStart,
            status: isAbort ? 504 : 502,
            category: isAbort ? 'timeout' : 'network_error',
            retryCount: geminiRequests - 1,
            error: rawMsg,
          });
        }
        lastError = e instanceof GeminiError
          ? e
          : new GeminiError(
              isAbort ? rawMsg : `Network error communicating with Gemini API: ${rawMsg}`,
              { status: isAbort ? 504 : 502, retryable: isAbort || /fetch failed|ECONNRESET|ETIMEDOUT|UND_ERR/i.test(rawMsg) }
            );
        if (lastError.status === 400 || lastError.status === 401 || lastError.status === 403 || lastError.status === 422) throw lastError;
        if (lastError.modelProblem) break;
        // If another fallback model is available, switch immediately instead of sleeping on an overloaded model
        if (hasNextModel || !lastError.retryable || attempt >= maxAttempts - 1) break;
        await sleep(process.env.NODE_ENV === 'test' ? 1 : 800 * (attempt + 1));
      }
    }
  }
  throw lastError || new GeminiError('Gemini quiz generation failed across available models');
}

/**
 * High-performance, isolated weekly quiz question generator.
 */
export async function generateWeeklyQuizOptimized({ topic = '', material = '', count = 10, timeoutMs } = {}) {
  const cleanMat = typeof material === 'string' ? chunkAndSelectTranscript(cleanTranscriptText(material), 16000) : '';
  if (!topic?.trim() && !cleanMat?.trim()) {
    throw new GeminiError('Provide a topic or select lessons to generate from', { status: 422 });
  }
  const promptText = `Write exactly ${count} multiple-choice questions for a weekly revision quiz.\nTopic / instructions from the trainer: ${topic || '(Cover the selected lesson material thoroughly)'}\n\nLESSON MATERIAL (transcripts / summaries) to base the questions on:\n${cleanMat || '(none supplied: stay strictly within the topic above)'}`;
  const maxOutputTokens = Math.min(8192, Math.max(1200, count * 280));
  const { parsed, perf } = await requestGeminiJson({
    systemInstruction: WEEKLY_SYSTEM,
    parts: [{ text: promptText }],
    responseSchema: QUIZ_SCHEMA,
    timeoutMs: timeoutMs || Number(process.env.GEMINI_WEEKLY_TIMEOUT_MS) || 25000,
    maxOutputTokens,
  });
  const questions = normalizeQuestions(parsed, count);
  Object.defineProperty(questions, '_perf', { value: perf, enumerable: false });
  return questions;
}

const FLEXIBLE_QUIZ_SCHEMA = {
  type: 'OBJECT',
  properties: {
    lessonSummary: { type: 'STRING' },
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING' },
          question: { type: 'STRING' },
          options: { type: 'ARRAY', items: { type: 'STRING' } },
          correctIndex: { type: 'INTEGER' },
          correctText: { type: 'STRING' },
          difficulty: { type: 'STRING' },
          explanation: { type: 'STRING' },
        },
        required: ['type', 'question', 'difficulty', 'explanation'],
      },
    },
  },
  required: ['questions'],
};

export function normalizeFlexibleQuestions(raw, count) {
  const list = Array.isArray(raw?.questions) ? raw.questions : Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  for (const q of list) {
    const text = String(q?.question ?? q?.text ?? '').trim();
    if (!text || seen.has(text.toLowerCase())) continue;
    const rawType = String(q?.type || 'single').toLowerCase();
    const type = rawType === 'boolean' || rawType === 'true_false' ? 'boolean' : rawType === 'text' || rawType === 'short_answer' ? 'text' : 'single';
    const rawDiff = String(q?.difficulty || 'medium').toLowerCase();
    const difficulty = ['easy', 'medium', 'hard'].includes(rawDiff) ? rawDiff : 'medium';
    const explanation = String(q?.explanation || '').trim();

    if (type === 'boolean') {
      const idx = Number(q?.correctIndex) === 1 || String(q?.correctText || '').trim().toLowerCase() === 'false' ? 1 : 0;
      seen.add(text.toLowerCase());
      out.push({ type: 'boolean', text, options: ['True', 'False'], correctIndex: idx, correctIndices: [], correctText: '', difficulty, explanation });
    } else if (type === 'text') {
      const correctText = String(q?.correctText || '').trim();
      if (!correctText) continue;
      seen.add(text.toLowerCase());
      out.push({ type: 'text', text, options: [], correctIndex: 0, correctIndices: [], correctText, difficulty, explanation });
    } else {
      const options = Array.isArray(q?.options) ? q.options.map((o) => String(o).trim()).filter(Boolean) : [];
      const correctIndex = Number(q?.correctIndex);
      if (options.length < 2 || new Set(options.map((o) => o.toLowerCase())).size !== options.length) continue;
      if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) continue;
      seen.add(text.toLowerCase());
      out.push({ type: 'single', text, options: options.slice(0, 4), correctIndex, correctIndices: [], correctText: '', difficulty, explanation });
    }
  }
  if (!out.length) throw new GeminiError('Gemini returned no valid questions', { retryable: true });
  return {
    questions: out.slice(0, count),
    lessonSummary: String(raw?.lessonSummary || '').trim(),
  };
}

const FLEXIBLE_SYSTEM = `You write assessment questions for an e-learning platform.
Rules:
- Base EVERY question strictly on the actual teaching content of the supplied video(s) or transcript.
- Write EXACTLY the requested number of questions.
- Follow the requested question types:
  - "single": 4 distinct plausible options, correctIndex (0-3).
  - "boolean": True/False question with options ["True", "False"], correctIndex (0 for True, 1 for False).
  - "text": Short Answer question with options [], and a concise expected answer in correctText (1-6 words).
- Set difficulty to "easy", "medium", or "hard" as requested.
- In explanation, provide one concise sentence (under 25 words) explaining why the answer is correct.
- If a video is provided, also include a concise 3-6 sentence lessonSummary capturing the core concepts taught.
Return JSON only matching the schema.`;

async function callGeminiFlexible(parts, count, timeoutMs) {
  const maxOutputTokens = Math.min(8192, Math.max(1400, count * 300));
  const { parsed, perf } = await requestGeminiJson({
    systemInstruction: FLEXIBLE_SYSTEM,
    parts,
    responseSchema: FLEXIBLE_QUIZ_SCHEMA,
    timeoutMs: timeoutMs || Number(process.env.GEMINI_WEEKLY_TIMEOUT_MS) || 35000,
    maxOutputTokens,
  });
  const normalized = normalizeFlexibleQuestions(parsed, count);
  Object.defineProperty(normalized, '_perf', { value: perf, enumerable: false });
  return normalized;
}

const TRANSCRIPT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcript: { type: 'STRING' },
  },
  required: ['transcript'],
};

/**
 * Extracts a clean, faithful lesson transcript & core concepts from an uploaded video file
 * so future quiz generations can reuse the cached MongoDB transcript without re-downloading from R2.
 */
export async function extractVideoTranscript({ filePath, fileName, title = '', chapter = '', timeoutMs } = {}) {
  if (!geminiConfigured()) {
    throw new GeminiError('Gemini is not configured (GEMINI_API_KEY).', { status: 503 });
  }
  const mime = geminiMimeFor(fileName);
  if (!mime) {
    throw new GeminiError('Unsupported video format for transcript extraction.', { status: 422 });
  }
  const uploaded = [];
  const upStart = Date.now();
  try {
    const gFile = await uploadToFilesApi(filePath, mime, title || fileName);
    uploaded.push({ ...gFile, mime });
    const geminiUploadMs = Date.now() - upStart;
    const { parsed, perf } = await requestGeminiJson({
      systemInstruction: 'Transcribe and summarize the actual spoken teaching, code examples, slides, and on-screen concepts of this lesson video faithfully without inventing outside facts. Return JSON only.',
      parts: [
        { file_data: { mime_type: gFile.mimeType || mime, file_uri: gFile.uri } },
        { text: `Lesson: ${chapter ? `${chapter} — ` : ''}${title || fileName}. Extract a comprehensive, clean lesson transcript/notes (no timestamps, no filler) capturing all technical concepts taught.` },
      ],
      responseSchema: TRANSCRIPT_SCHEMA,
      timeoutMs: timeoutMs || Number(process.env.GEMINI_VIDEO_TIMEOUT_MS) || 60000,
      maxOutputTokens: 4096,
      temperature: 0.2,
    });
    const transcript = cleanTranscriptText(String(parsed?.transcript || ''));
    if (transcript.length < 40) {
      throw new GeminiError('Video did not contain enough extractable speech or on-screen text for a transcript.', { status: 422 });
    }
    return { transcript: transcript.slice(0, 55000), perf: { ...perf, geminiUploadMs } };
  } finally {
    await Promise.all(uploaded.map((u) => deleteFromFilesApi(u)));
  }
}

/** Generate flexible questions (MCQ / True-False / Short Answer) from uploaded video files + optional cached material/topic in ONE request. */
export async function generateFlexibleQuizFromVideos({ files = [], topic = '', material = '', count = 5, questionTypes = ['single'], difficulty = 'mixed', timeoutMs } = {}) {
  if (!geminiConfigured()) {
    throw new GeminiError('Gemini is not configured. Set GEMINI_API_KEY in server/.env, or create the quiz manually.', { status: 503 });
  }
  const uploaded = [];
  const upStart = Date.now();
  try {
    for (const f of files) {
      const mime = geminiMimeFor(f.fileName);
      if (!mime) continue;
      const gFile = await uploadToFilesApi(f.filePath, mime, f.title || f.fileName);
      uploaded.push({ ...gFile, mime });
    }
    const geminiUploadMs = files.length ? Date.now() - upStart : 0;
    if (!uploaded.length && !material?.trim() && !topic?.trim()) {
      throw new GeminiError('Selected video format is not supported for direct analysis and no transcript is available.', { status: 422 });
    }
    const typeList = (Array.isArray(questionTypes) && questionTypes.length ? questionTypes : ['single']).join(', ');
    const diffRule = difficulty && difficulty !== 'mixed' ? `Target difficulty: ${difficulty}.` : 'Mix difficulties across easy, medium, and hard.';
    const parts = uploaded.map((u) => ({ file_data: { mime_type: u.mimeType || u.mime, file_uri: u.uri } }));
    const topicLine = topic?.trim() ? `\nOptional focus topic / emphasis: ${topic.trim()}` : '';
    const cleanedMat = material?.trim() ? chunkAndSelectTranscript(cleanTranscriptText(material), 14000) : '';
    const matLine = cleanedMat ? `\n\nADDITIONAL LESSON TRANSCRIPT / NOTES:\n${cleanedMat}` : '';
    parts.push({
      text: `Analyze the supplied lesson video(s) and content, then write exactly ${count} questions.\nAllowed question types: ${typeList}.\n${diffRule}${topicLine}${matLine}`,
    });
    const res = await callGeminiFlexible(parts, count, timeoutMs || Number(process.env.GEMINI_VIDEO_TIMEOUT_MS) || 90000);
    if (res._perf) {
      res._perf.geminiUploadMs = geminiUploadMs;
    }
    return res;
  } finally {
    await Promise.all(uploaded.map((u) => deleteFromFilesApi(u)));
  }
}

/** Weekly quizzes: built from the trainer's optional topic plus the lesson material of the selected videos/transcript. */
export async function generateQuizFromMaterial({ topic = '', material = '', count = 10, questionTypes = ['single'], difficulty = 'mixed', timeoutMs } = {}) {
  const cleanMat = typeof material === 'string' ? chunkAndSelectTranscript(cleanTranscriptText(material), 16000) : '';
  if (!topic?.trim() && !cleanMat?.trim()) {
    throw new GeminiError('Select at least one video, paste a transcript, or enter a focus topic to generate questions.', { status: 422 });
  }
  // Preserve legacy 4-option path if only default single MCQ requested without flexible metadata
  const isDefaultSingle = Array.isArray(questionTypes) && questionTypes.length === 1 && questionTypes[0] === 'single' && (!difficulty || difficulty === 'mixed');
  if (isDefaultSingle) {
    return generateWeeklyQuizOptimized({ topic, material: cleanMat, count, timeoutMs });
  }
  const typeList = (Array.isArray(questionTypes) && questionTypes.length ? questionTypes : ['single']).join(', ');
  const diffRule = difficulty && difficulty !== 'mixed' ? `Target difficulty: ${difficulty}.` : 'Mix difficulties across easy, medium, and hard.';
  const topicLine = topic?.trim() ? `Focus topic / instructions: ${topic.trim()}\n` : '';
  const promptText = `Write exactly ${count} assessment questions.\nAllowed question types: ${typeList}.\n${diffRule}\n${topicLine}\nLESSON MATERIAL:\n${cleanMat || '(none supplied: stay strictly within the focus topic above)'}`;
  const res = await callGeminiFlexible([{ text: promptText }], count, timeoutMs);
  if (res._perf) {
    Object.defineProperty(res.questions, '_perf', { value: res._perf, enumerable: false });
  }
  return res.questions;
}
