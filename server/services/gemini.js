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

/** Gemini Files API: resumable upload of the real video, then wait until it has been processed. */
export async function uploadToFilesApi(filePath, mime, displayName) {
  const size = (await fs.promises.stat(filePath)).size;
  const start = await fetchImpl(`${BASE}/upload/v1beta/files`, {
    method: 'POST',
    headers: headers({
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(size),
      'X-Goog-Upload-Header-Content-Type': mime,
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify({ file: { display_name: displayName.slice(0, 100) } }),
  });
  if (!start.ok) throw new GeminiError(`Gemini Files API rejected the upload (${start.status})`, { retryable: start.status >= 500 || start.status === 429 });
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!uploadUrl) throw new GeminiError('Gemini Files API did not return an upload URL');

  const up = await fetchImpl(uploadUrl, {
    method: 'POST',
    headers: { 'Content-Length': String(size), 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
    body: Readable.toWeb(fs.createReadStream(filePath)),
    duplex: 'half',
  });
  if (!up.ok) throw new GeminiError(`Gemini video upload failed (${up.status})`, { retryable: up.status >= 500 });
  let file = (await up.json()).file;

  for (let i = 0; i < 100 && file?.state === 'PROCESSING'; i++) {
    await sleep(process.env.NODE_ENV === 'test' ? 5 : 3000);
    const r = await fetchImpl(`${BASE}/v1beta/${file.name}`, { headers: headers() });
    if (!r.ok) throw new GeminiError(`Could not poll Gemini file state (${r.status})`);
    file = await r.json();
  }
  if (!file || file.state === 'FAILED') throw new GeminiError('Gemini could not process this video file');
  if (file.state === 'PROCESSING') throw new GeminiError('Gemini is still processing the video; try regenerating shortly', { retryable: true });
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
- Each question has exactly 4 plausible options and exactly one correct option. correctIndex is the 0-based index of the correct option.
- Vary the position of the correct option. Do not repeat or overlap questions.
- Keep wording clear and suitable for learners. Give a one or two sentence explanation of why the answer is correct, based on the material.
Return JSON only.`;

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

async function generate(parts, count) {
  if (!geminiConfigured()) throw new GeminiError('Gemini is not configured. Set GEMINI_API_KEY in server/.env, or create the quiz manually.', { status: 503 });
  const models = [config.gemini.model, ...config.gemini.fallbackModels].filter((m, i, a) => m && a.indexOf(m) === i);
  const requestTimeout = Number(process.env.GEMINI_VIDEO_TIMEOUT_MS) || 60000;
  let last;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      // AUDIT FIX: Bound video/transcript Gemini calls with AbortController timeout and fail fast on 401/403
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(new Error(`Gemini request timed out after ${Math.round(requestTimeout / 1000)}s`)), requestTimeout);
      try {
        const res = await fetchImpl(`${BASE}/v1beta/models/${model.replace(/^models\//, '')}:generateContent`, {
          method: 'POST',
          headers: headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM }] },
            contents: [{ role: 'user', parts }],
            generationConfig: { temperature: 0.4, responseMimeType: 'application/json', responseSchema: QUIZ_SCHEMA },
          }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (!res.ok) {
          const msg = (await res.json().catch(() => ({})))?.error?.message || `HTTP ${res.status}`;
          if (res.status === 401 || res.status === 403) {
            throw new GeminiError(`Gemini authentication failed (${res.status}): ${msg}`, { status: 401, retryable: false });
          }
          throw new GeminiError(`Gemini: ${msg}`, { retryable: [429, 500, 503].includes(res.status), modelProblem: [400, 404].includes(res.status) && /model|not found|supported/i.test(msg) });
        }
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        if (!text) throw new GeminiError('Gemini returned an empty response', { retryable: true });
        return normalizeQuestions(JSON.parse(text.replace(/^```json|```$/g, '').trim()), count);
      } catch (e) {
        clearTimeout(timeoutId);
        last = e instanceof GeminiError ? e : new GeminiError(`Gemini response could not be used: ${e.message}`, { retryable: true });
        if (last.modelProblem) break; // try next model
        if (!last.retryable) throw last;
        await sleep(process.env.NODE_ENV === 'test' ? 1 : 2500 * (attempt + 1));
      }
    }
  }
  throw last || new GeminiError('Gemini request failed');
}

const ctx = ({ title, chapter }) => `Course context (for reference only, do NOT base questions on it): chapter "${chapter || '-'}", video "${title || '-'}".`;

/** Primary path: analyse the real uploaded video through the Gemini Files API. */
export async function generateQuizFromVideo({ filePath, fileName, title, chapter, count = 5, transcript = '' }) {
  const mime = geminiMimeFor(fileName);
  if (!mime) throw new GeminiError('This video format cannot be analysed by Gemini (use MP4, WebM or MOV, or provide a transcript)', { status: 422 });
  const file = await uploadToFilesApi(filePath, mime, title || fileName);
  try {
    const extra = transcript ? `\nThe trainer also supplied a transcript to help you (the video remains the primary source):\n${transcript.slice(0, 20000)}` : '';
    return await generate(
      [
        { file_data: { mime_type: file.mimeType || mime, file_uri: file.uri } },
        { text: `Watch this lesson video and write exactly ${count} multiple-choice questions that test what it teaches. ${ctx({ title, chapter })}${extra}` },
      ],
      count
    );
  } finally {
    deleteFromFilesApi(file);
  }
}

/** Fallback path: trainer supplied transcript / subtitles. */
export async function generateQuizFromTranscript({ transcript, title, chapter, count = 5 }) {
  if (!transcript || transcript.trim().length < 80) throw new GeminiError('A transcript of at least a few sentences is required for transcript-based quiz generation', { status: 422 });
  return generate([{ text: `Write exactly ${count} multiple-choice questions based ONLY on this lesson transcript.\n${ctx({ title, chapter })}\n\nTRANSCRIPT:\n${transcript.slice(0, 40000)}` }], count);
}

/**
 * Intelligent transcript cleaner and deduplicator.
 * Removes WebVTT/SRT headers, cues, timestamps, bracketed audio cues, and duplicate lines.
 */
export function cleanTranscriptText(raw = '') {
  if (!raw || typeof raw !== 'string') return '';
  const lines = raw
    .replace(/^WEBVTT[^\n]*\n+/i, '')
    .replace(/STYLE[\s\S]*?-->[\s\S]*?\n\n/gi, '')
    .replace(/NOTE[\s\S]*?\n\n/gi, '')
    .replace(/^\s*\d{1,2}:[0-5]\d(?::[0-5]\d)?(?:[.,]\d+)?\s*-->\s*\d{1,2}:[0-5]\d(?::[0-5]\d)?(?:[.,]\d+)?.*$/gm, '')
    .replace(/^\s*\d+\s*$/gm, '')
    .replace(/\[(?:music|applause|intro|outro|laughter|silence|inaudible)\]/gi, '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const deduplicated = [];
  let prev = '';
  for (const l of lines) {
    if (l.toLowerCase() !== prev.toLowerCase()) {
      deduplicated.push(l);
      prev = l;
    }
  }
  return deduplicated.join('\n').trim();
}

/**
 * Prepares and balances lesson material for weekly quizzes.
 * Intelligently bounds total context size while giving each selected lesson fair representation.
 */
export function prepareWeeklyMaterial(videos = [], totalMaxChars = 14000) {
  if (!videos || !videos.length) return '';
  const numLessons = videos.length;
  const perLessonBudget = Math.max(1200, Math.min(6000, Math.floor(totalMaxChars / numLessons)));

  const sections = [];
  for (const v of videos) {
    const rawContent = (v.transcript && v.transcript.trim().length > 40)
      ? cleanTranscriptText(v.transcript)
      : (v.description || '').trim();
    if (!rawContent) continue;

    let excerpt = rawContent.slice(0, perLessonBudget);
    if (rawContent.length > perLessonBudget) {
      const lastPeriod = excerpt.lastIndexOf('. ');
      if (lastPeriod > perLessonBudget * 0.7) {
        excerpt = excerpt.slice(0, lastPeriod + 1);
      }
    }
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
 * High-performance, isolated weekly quiz question generator.
 * Optimized with:
 * - Concise token output constraints (under 25 words per explanation)
 * - Cleaned, balanced transcript context
 * - AbortController timeout protection
 * - Fast-fail on auth errors & instant fallback on model errors without artificial sleep delays
 * - Limited exponential backoff only for true 429/503 rate limits
 */
export async function generateWeeklyQuizOptimized({ topic = '', material = '', count = 10, timeoutMs } = {}) {
  if (!geminiConfigured()) {
    throw new GeminiError('Gemini is not configured. Set GEMINI_API_KEY in server/.env, or create the quiz manually.', { status: 503 });
  }
  const cleanMat = typeof material === 'string' ? cleanTranscriptText(material).slice(0, 16000) : '';
  if (!topic?.trim() && !cleanMat?.trim()) {
    throw new GeminiError('Provide a topic or select lessons to generate from', { status: 422 });
  }

  // Model hierarchy: configured primary -> fallbacks -> known high-speed models
  const configuredModels = [config.gemini.model, ...config.gemini.fallbackModels].filter(Boolean);
  const fastModels = ['gemini-1.5-flash', 'gemini-2.0-flash'];
  const models = [...configuredModels, ...fastModels].filter((m, i, a) => m && a.indexOf(m) === i);

  const requestTimeout = timeoutMs || Number(process.env.GEMINI_WEEKLY_TIMEOUT_MS) || 25000;
  const promptText = `Write exactly ${count} multiple-choice questions for a weekly revision quiz.\nTopic / instructions from the trainer: ${topic || '(Cover the selected lesson material thoroughly)'}\n\nLESSON MATERIAL (transcripts / summaries) to base the questions on:\n${cleanMat || '(none supplied: stay strictly within the topic above)'}`;

  let lastError;

  for (const model of models) {
    const cleanModel = model.replace(/^models\//, '');
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort(new Error(`Gemini API request timed out after ${Math.round(requestTimeout / 1000)}s`));
      }, requestTimeout);

      try {
        const res = await fetchImpl(`${BASE}/v1beta/models/${cleanModel}:generateContent`, {
          method: 'POST',
          headers: headers({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: WEEKLY_SYSTEM }] },
            contents: [{ role: 'user', parts: [{ text: promptText }] }],
            generationConfig: {
              temperature: 0.35,
              responseMimeType: 'application/json',
              responseSchema: QUIZ_SCHEMA,
            },
          }),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          const msg = errBody?.error?.message || `HTTP ${res.status}`;

          // Authentication error: fail immediately without retrying
          if (res.status === 401 || res.status === 403) {
            throw new GeminiError(`Gemini authentication failed (${res.status}): ${msg}. Verify GEMINI_API_KEY in server/.env`, { status: 401 });
          }

          // Model not found or invalid: break to next model immediately without sleeping
          if (res.status === 400 || res.status === 404) {
            lastError = new GeminiError(`Gemini model ${cleanModel}: ${msg}`, { status: res.status, modelProblem: true });
            break;
          }

          // Rate limit or server error: retryable
          const isRetryable = [429, 500, 503].includes(res.status);
          throw new GeminiError(`Gemini: ${msg}`, { status: res.status === 429 ? 429 : 502, retryable: isRetryable });
        }

        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        if (!text) throw new GeminiError('Gemini returned an empty response', { retryable: true });

        const parsed = JSON.parse(text.replace(/^```json|```$/g, '').trim());
        return normalizeQuestions(parsed, count);
      } catch (e) {
        clearTimeout(timeoutId);
        lastError = e instanceof GeminiError ? e : new GeminiError(`Gemini response could not be used: ${e.message}`, { retryable: false });

        // If auth error or non-retryable error, throw immediately
        if (lastError.status === 401 || lastError.status === 403 || lastError.status === 422) {
          throw lastError;
        }

        // If model problem, skip to next model immediately (no sleep)
        if (lastError.modelProblem) {
          break;
        }

        // If not retryable or on last attempt, break to next model
        if (!lastError.retryable || attempt >= 1) {
          break;
        }

        // Short exponential backoff for true 429/503 rate limits only
        await sleep(process.env.NODE_ENV === 'test' ? 1 : 1000 * (attempt + 1));
      }
    }
  }

  throw lastError || new GeminiError('Gemini quiz generation failed across available models');
}

/** Weekly quizzes: built from the trainer's topic plus the lesson material of the selected videos. */
export async function generateQuizFromMaterial({ topic, material, count = 10, timeoutMs }) {
  return generateWeeklyQuizOptimized({ topic, material, count, timeoutMs });
}
