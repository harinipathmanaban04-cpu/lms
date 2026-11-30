import {
  cleanTranscriptText,
  generateQuizFromTranscript,
  prepareWeeklyMaterial,
  generateWeeklyQuizOptimized,
  generateQuizFromMaterial,
  __setFetch,
} from '../services/gemini.js';

describe('Isolated Weekly Quiz Optimization', () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-api-key';
  });

  afterEach(() => {
    __setFetch(null);
  });

  describe('cleanTranscriptText', () => {
    test('removes WebVTT headers, cues, timestamps, and bracketed audio', () => {
      const raw = `WEBVTT

1
00:00:01.000 --> 00:00:04.500
[Music]
Welcome to the course on web development.

2
00:00:04.600 --> 00:00:08.000
Welcome to the course on web development.

3
00:00:08.500 --> 00:00:12.000
HTML forms the backbone of any web page.
[Applause]`;

      const cleaned = cleanTranscriptText(raw);
      expect(cleaned).not.toMatch(/WEBVTT/);
      expect(cleaned).not.toMatch(/-->/);
      expect(cleaned).not.toMatch(/\[Music\]/);
      expect(cleaned).not.toMatch(/\[Applause\]/);
      expect(cleaned).toContain('Welcome to the course on web development.');
      expect(cleaned).toContain('HTML forms the backbone of any web page.');
      // Duplicate consecutive line removed
      const occurrences = cleaned.split('Welcome to the course on web development.').length - 1;
      expect(occurrences).toBe(1);
    });

    describe('video quiz transcript fallback', () => {
      test('rejects unreadable or short transcripts before any Gemini request', async () => {
        let calls = 0;
        __setFetch(async () => {
          calls++;
          return new Response('{}', { status: 200 });
        });

        await expect(generateQuizFromTranscript({
          transcript: 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\n[music]',
          title: 'Lesson',
          chapter: 'Chapter 1',
          count: 5,
        })).rejects.toThrow(/transcript is insufficient.*80 characters of readable/i);
        expect(calls).toBe(0);
      });
    });

    test('handles empty or non-string inputs safely', () => {
      expect(cleanTranscriptText('')).toBe('');
      expect(cleanTranscriptText(null)).toBe('');
      expect(cleanTranscriptText(undefined)).toBe('');
    });
  });

  describe('prepareWeeklyMaterial', () => {
    test('allocates balanced budgets across multiple lessons', () => {
      const videos = [
        { chapterTitle: 'Ch 1', title: 'Tags', transcript: 'A'.repeat(10000) },
        { chapterTitle: 'Ch 2', title: 'Attributes', transcript: 'B'.repeat(10000) },
      ];
      const material = prepareWeeklyMaterial(videos, 6000);
      expect(material).toContain('### Lesson: Ch 1 — Tags');
      expect(material).toContain('### Lesson: Ch 2 — Attributes');
      // Total size is bounded
      expect(material.length).toBeLessThan(7000);
    });

    test('falls back to video description if transcript is absent', () => {
      const videos = [
        { chapterTitle: 'Ch 1', title: 'Intro', description: 'Overview of web semantics.' },
      ];
      const material = prepareWeeklyMaterial(videos);
      expect(material).toContain('Overview of web semantics.');
    });
  });

  describe('generateWeeklyQuizOptimized', () => {
    test('generates exact question count with structured schema', async () => {
      const mockQuestions = [
        { question: 'What is <div>?', options: ['Block', 'Inline', 'Table', 'Script'], correctIndex: 0, explanation: 'div is block-level.' },
        { question: 'What is <span>?', options: ['Inline', 'Block', 'Table', 'Script'], correctIndex: 0, explanation: 'span is inline.' },
        { question: 'What is <a>?', options: ['Anchor', 'Audio', 'Article', 'Aside'], correctIndex: 0, explanation: 'a creates hyperlinks.' },
      ];

      __setFetch(async (url, init) => {
        const body = JSON.parse(init.body);
        expect(body.systemInstruction.parts[0].text).toContain('weekly e-learning revision quizzes');
        expect(body.contents[0].parts[0].text).toContain('Write exactly 3');
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: mockQuestions }) }] } }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      });

      const res = await generateWeeklyQuizOptimized({ topic: 'HTML basics', count: 3 });
      expect(res).toHaveLength(3);
      expect(res[0].text).toBe('What is <div>?');
      expect(res[0].options).toHaveLength(4);
      expect(res[0].correctIndex).toBe(0);
      expect(res[0].explanation).toBe('div is block-level.');
    });

    test('aborts immediately with 401 on authentication error without sleeping or retrying', async () => {
      let callCount = 0;
      __setFetch(async () => {
        callCount++;
        return new Response(JSON.stringify({ error: { message: 'API key not valid' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' }
        });
      });

      await expect(generateWeeklyQuizOptimized({ topic: 'Test', count: 3 })).rejects.toThrow(/authentication failed/i);
      expect(callCount).toBe(1); // Never retried
    });

    test('instantly falls back to next model on 404/400 modelProblem without sleep', async () => {
      const calls = [];
      __setFetch(async (url) => {
        calls.push(url);
        if (calls.length === 1) {
          return new Response(JSON.stringify({ error: { message: 'models/gemini-3.1-flash-lite is not found' } }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({
            questions: [
              { question: 'Q1?', options: ['A', 'B', 'C', 'D'], correctIndex: 0, explanation: 'Exp 1' },
              { question: 'Q2?', options: ['A', 'B', 'C', 'D'], correctIndex: 1, explanation: 'Exp 2' },
              { question: 'Q3?', options: ['A', 'B', 'C', 'D'], correctIndex: 2, explanation: 'Exp 3' },
            ]
          }) }] } }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      });

      const start = Date.now();
      const res = await generateWeeklyQuizOptimized({ topic: 'Test fallback', count: 3 });
      const elapsed = Date.now() - start;
      expect(res).toHaveLength(3);
      expect(calls.length).toBeGreaterThanOrEqual(2);
      expect(elapsed).toBeLessThan(1000); // Switched models immediately without delay
    });
  });

  describe('generateQuizFromMaterial backward compatibility', () => {
    test('routes through optimized weekly quiz generation seamlessly', async () => {
      __setFetch(async () => {
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({
            questions: [
              { question: 'Q1?', options: ['A', 'B', 'C', 'D'], correctIndex: 0, explanation: 'Exp 1' },
              { question: 'Q2?', options: ['A', 'B', 'C', 'D'], correctIndex: 1, explanation: 'Exp 2' },
              { question: 'Q3?', options: ['A', 'B', 'C', 'D'], correctIndex: 2, explanation: 'Exp 3' },
            ]
          }) }] } }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      });

      const res = await generateQuizFromMaterial({ topic: 'Weekly CSS', material: 'Selectors and flexbox', count: 3 });
      expect(res).toHaveLength(3);
    });
  });
});
