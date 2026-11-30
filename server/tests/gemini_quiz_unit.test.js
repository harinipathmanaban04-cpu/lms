import path from 'path';
import { fileURLToPath } from 'url';
import {
  __setFetch,
  generateQuizFromMaterial,
  generateFlexibleQuizFromVideos,
  normalizeFlexibleQuestions,
  getGeminiModels,
  verifyGeminiHealth,
  cleanTranscriptText,
  chunkAndSelectTranscript,
} from '../services/gemini.js';

const VIDEO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'lesson.mp4');

describe('Gemini AI Quiz Generation (Unit)', () => {
  const prevKey = process.env.GEMINI_API_KEY;
  beforeAll(() => {
    process.env.GEMINI_API_KEY = 'test-key';
  });
  afterAll(() => {
    __setFetch(null);
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  });

  test('normalizeFlexibleQuestions parses MCQ, True/False, and Short Answer with difficulty', () => {
    const res = normalizeFlexibleQuestions({
      lessonSummary: 'Photovoltaic cells convert light to electricity.',
      questions: [
        { type: 'single', question: 'What converts light?', options: ['PV Cell', 'Fan', 'Pump', 'Gear'], correctIndex: 0, difficulty: 'easy', explanation: 'PV cells do.' },
        { type: 'boolean', question: 'Solar energy is renewable.', options: ['True', 'False'], correctIndex: 0, difficulty: 'easy', explanation: 'Sunlight is renewable.' },
        { type: 'text', question: 'Name the semiconductor effect.', options: [], correctText: 'Photovoltaic effect', difficulty: 'hard', explanation: 'Light creates voltage.' },
      ],
    }, 5);

    expect(res.questions).toHaveLength(3);
    expect(res.questions[0].type).toBe('single');
    expect(res.questions[1].type).toBe('boolean');
    expect(res.questions[2].type).toBe('text');
    expect(res.questions[2].correctText).toBe('Photovoltaic effect');
    expect(res.lessonSummary).toMatch(/Photovoltaic/);
  });

  test('generateQuizFromMaterial succeeds with empty topic when lesson material/transcript is provided', async () => {
    __setFetch(async () => ({
      ok: true,
      json: async () => ({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                questions: [1, 2, 3, 4, 5].map((n) => ({
                  question: `Question ${n} from transcript?`,
                  options: [`A${n}`, `B${n}`, `C${n}`, `D${n}`],
                  correctIndex: 1,
                  explanation: 'From lesson.',
                })),
              }),
            }],
          },
        }],
      }),
    }));

    const qs = await generateQuizFromMaterial({
      topic: '',
      material: 'Solar panels use photovoltaic cells to convert sunlight into DC electricity. '.repeat(3),
      count: 5,
    });
    expect(qs).toHaveLength(5);
  });

  test('generateFlexibleQuizFromVideos works with empty topic and cleans up Files API upload', async () => {
    const calls = [];
    __setFetch(async (url, opts) => {
      calls.push({ url, method: opts?.method });
      if (url.includes('/upload/v1beta/files')) {
        return { ok: true, headers: new Headers({ 'x-goog-upload-url': 'https://gen.mock/up' }) };
      }
      if (url === 'https://gen.mock/up') {
        return { ok: true, json: async () => ({ file: { name: 'files/v1', uri: 'https://gen.mock/files/v1', state: 'ACTIVE' } }) };
      }
      if (opts?.method === 'DELETE') {
        return { ok: true, json: async () => ({}) };
      }
      return {
        ok: true,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  lessonSummary: 'This lesson teaches Ohm law and circuit safety in detail.',
                  questions: [
                    { type: 'single', question: 'What is Ohm law?', options: ['V=IR', 'V=I/R', 'I=VR', 'P=IV'], correctIndex: 0, difficulty: 'easy', explanation: 'Voltage equals current times resistance.' },
                    { type: 'boolean', question: 'Resistance is measured in Ohms.', options: ['True', 'False'], correctIndex: 0, difficulty: 'medium', explanation: 'Unit is Ohm.' },
                    { type: 'text', question: 'Unit of electric current?', options: [], correctText: 'Ampere', difficulty: 'hard', explanation: 'Measured in Amperes.' },
                  ],
                }),
              }],
            },
          }],
        }),
      };
    });

    const out = await generateFlexibleQuizFromVideos({
      files: [{ filePath: VIDEO, fileName: 'lesson.mp4', title: 'Ohm Law' }],
      topic: '',
      count: 3,
      questionTypes: ['single', 'boolean', 'text'],
    });
    expect(out.questions).toHaveLength(3);
    expect(out.lessonSummary).toMatch(/Ohm law/);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
  });

  test('generateQuizFromMaterial rejects when both topic and material are empty', async () => {
    await expect(generateQuizFromMaterial({ topic: '', material: '', count: 5 })).rejects.toMatchObject({ status: 422 });
  });

  test('getGeminiModels excludes retired gemini-1.5-flash and returns current Flash models', () => {
    const models = getGeminiModels();
    expect(models).not.toContain('gemini-1.5-flash');
    expect(models.length).toBeGreaterThan(0);
  });

  test('verifyGeminiHealth checks model existence and generateContent support without exposing API key', async () => {
    __setFetch(async (url) => {
      if (url.endsWith('/v1beta/models')) {
        return {
          ok: true,
          json: async () => ({
            models: [
              { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
            ],
          }),
        };
      }
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }) };
    });

    const health = await verifyGeminiHealth({ probeGenerate: true });
    expect(health.ok).toBe(true);
    expect(health.modelExists).toBe(true);
    expect(health.supportsGenerateContent).toBe(true);
    expect(health.generateOk).toBe(true);
    expect(JSON.stringify(health)).not.toContain('test-key');
  });

  test('cleanTranscriptText strips inline timestamps and deduplicates repeated content', () => {
    const raw = `WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n[00:01] React components use props and state to render UI.\n[music]\n00:00:05.000 --> 00:00:08.000\nReact components use props and state to render UI.\n(00:09) Virtual DOM diffing minimizes direct DOM updates.`;
    const cleaned = cleanTranscriptText(raw);
    expect(cleaned).not.toContain('WEBVTT');
    expect(cleaned).not.toContain('[00:01]');
    expect(cleaned).not.toContain('(00:09)');
    expect(cleaned.match(/React components use props/g)).toHaveLength(1);
    expect(cleaned).toContain('Virtual DOM diffing minimizes direct DOM updates.');
  });

  test('chunkAndSelectTranscript preserves start, middle, and end of long transcripts', () => {
    const startMarker = 'START_CONCEPT_ALPHA';
    const midMarker = 'MIDDLE_CONCEPT_BETA';
    const endMarker = 'END_CONCEPT_GAMMA';
    const pad = 'x '.repeat(2500);
    const longText = `${startMarker} ${pad} ${midMarker} ${pad} ${endMarker}`;
    const selected = chunkAndSelectTranscript(longText, 3000);
    expect(selected.length).toBeLessThanOrEqual(3200);
    expect(selected).toContain(startMarker);
    expect(selected).toContain(midMarker);
    expect(selected).toContain(endMarker);
  });

  test('switches immediately to fallback model on 503 high demand without retrying overloaded model twice', async () => {
    const calledModels = [];
    __setFetch(async (url) => {
      const m = url.match(/models\/([^:]+):generateContent/);
      if (m) calledModels.push(m[1]);
      if (calledModels.length === 1) {
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: { message: 'This model is currently experiencing high demand.' } }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  questions: [
                    { question: 'What is HTTP?', options: ['Protocol', 'Database', 'Compiler', 'Editor'], correctIndex: 0, explanation: 'HTTP is an application protocol.' },
                  ],
                }),
              }],
            },
          }],
        }),
      };
    });

    const qs = await generateQuizFromMaterial({
      material: 'HTTP is an application-layer protocol used for web communication between clients and servers.',
      count: 1,
    });
    expect(qs).toHaveLength(1);
    expect(calledModels.length).toBe(2);
    expect(calledModels[0]).not.toBe(calledModels[1]);
  });

  test('fails immediately without retrying on invalid API key (401)', async () => {
    let calls = 0;
    __setFetch(async () => {
      calls += 1;
      return { ok: false, status: 401, json: async () => ({ error: { message: 'API key not valid' } }) };
    });
    await expect(
      generateQuizFromMaterial({ material: 'React components manage UI state with hooks like useState and useEffect.', count: 1 })
    ).rejects.toMatchObject({ status: 401 });
    expect(calls).toBe(1);
  });

  test('surfaces clear 429 rate-limit/quota error when all models return 429', async () => {
    __setFetch(async () => ({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: 'Quota exceeded for quota metric' } }),
    }));
    await expect(
      generateQuizFromMaterial({ material: 'Node.js uses an event-driven non-blocking I/O model for scalable servers.', count: 1 })
    ).rejects.toMatchObject({ status: 429 });
  });

  test('rejects malformed Gemini JSON response safely without returning fake questions', async () => {
    __setFetch(async () => ({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: 'not valid json {' }] } }] }),
    }));
    await expect(
      generateQuizFromMaterial({ material: 'Express middleware functions have access to req, res, and next.', count: 1 })
    ).rejects.toThrow();
  });

  test('maps AbortError timeout to status 504 with clear timeout message', async () => {
    __setFetch(async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    });
    await expect(
      generateQuizFromMaterial({ material: 'MongoDB stores documents in BSON collections with flexible schemas.', count: 1, timeoutMs: 1000 })
    ).rejects.toMatchObject({ status: 504 });
  });
});
