import { __setFetch } from '../services/gemini.js';

/** Faithful stand-in for Google's Gemini Files API + generateContent, recording what was sent. */
export function installGeminiMock({ failModel = false, questionsFor = null } = {}) {
  process.env.GEMINI_API_KEY = 'test-key';
  const log = { uploads: [], generates: [], deletes: [] };
  const mk = (n, topic) => Array.from({ length: n }, (_, i) => ({
    question: `${topic}: question ${i + 1}?`, options: [`A${i}`, `B${i}`, `C${i}`, `D${i}`], correctIndex: i % 4, explanation: `Because of ${topic} point ${i + 1}.`,
  }));
  __setFetch(async (url, init = {}) => {
    const u = String(url);
    if (u.includes('/upload/v1beta/files')) {
      log.uploads.push({ phase: 'start', headers: init.headers });
      return new Response('{}', { status: 200, headers: { 'x-goog-upload-url': 'https://upload.mock/session/1' } });
    }
    if (u.startsWith('https://upload.mock/')) {
      let bytes = 0;
      for await (const chunk of init.body) bytes += chunk.length;
      log.uploads.push({ phase: 'bytes', bytes, command: init.headers['X-Goog-Upload-Command'] });
      return new Response(JSON.stringify({ file: { name: 'files/abc123', uri: 'https://gen.mock/files/abc123', mimeType: 'video/mp4', state: 'PROCESSING' } }), { status: 200 });
    }
    if (u.endsWith('/v1beta/files/abc123') && (init.method || 'GET') === 'GET') {
      return new Response(JSON.stringify({ name: 'files/abc123', uri: 'https://gen.mock/files/abc123', mimeType: 'video/mp4', state: 'ACTIVE' }), { status: 200 });
    }
    if (u.endsWith('/v1beta/files/abc123') && init.method === 'DELETE') { log.deletes.push(u); return new Response('{}', { status: 200 }); }
    if (u.includes(':generateContent')) {
      const body = JSON.parse(init.body);
      log.generates.push({ url: u, body });
      if (failModel && body.contents[0].parts.some((p) => p.file_data)) return new Response(JSON.stringify({ error: { message: 'Video could not be processed' } }), { status: 400 });
      const text = body.contents[0].parts.map((p) => p.text || '').join(' ');
      const topic = text.includes('TRANSCRIPT') ? 'transcript' : 'video';
      const m = /Write exactly (\d+)/.exec(text) || /exactly (\d+)/.exec(text);
      const n = m ? Number(m[1]) : 5;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: questionsFor ? questionsFor(n) : mk(n, topic) }) }] } }] }), { status: 200 });
    }
    return new Response('not mocked: ' + u, { status: 500 });
  });
  return log;
}
