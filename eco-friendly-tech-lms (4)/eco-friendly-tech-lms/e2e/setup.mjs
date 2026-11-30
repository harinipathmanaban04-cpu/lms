// Prepares demo content through the real REST API (used by the browser smoke test).
import fs from 'fs';
const API = process.env.API || 'http://localhost:5000/api';
const VIDEO = process.env.VIDEO_FILE || '/home/claude/lesson.webm';
const j = async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(d)}`); return d; };
const login = async (email, password, portal) => (await j(await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, portal }) }))).token;
const H = (t) => ({ Authorization: `Bearer ${t}` });
const T = await login('anita.trainer@ecofriendlytech.com', 'Trainer@12345', 'trainer');
const courses = (await j(await fetch(`${API}/trainer/courses`, { headers: H(T) }))).items;
const course = courses.find((c) => c.title === 'Solar PV Fundamentals');
const existing = (await j(await fetch(`${API}/trainer/videos?course=${course._id}`, { headers: H(T) }))).items;
if (existing.length >= 3) { console.log(JSON.stringify({ courseId: course._id, reused: true })); process.exit(0); }
const q = (i) => ({ text: `Lesson question number ${i}?`, options: ['Right answer', `Wrong ${i}a`, `Wrong ${i}b`, `Wrong ${i}c`], correctIndex: 0, explanation: `Because the right answer is right (${i}).` });
for (const [n, ch] of [[1, 'Chapter 1 – Basics'], [2, 'Chapter 1 – Basics'], [3, 'Chapter 2 – Systems']]) {
  const fd = new FormData();
  fd.append('courseId', course._id); fd.append('chapterTitle', ch); fd.append('title', `Lesson ${n}`); fd.append('durationSec', '4'); fd.append('description', `Description of lesson ${n}`);
  fd.append('video', new Blob([fs.readFileSync(VIDEO)], { type: 'video/webm' }), `lesson${n}.webm`);
  const v = (await j(await fetch(`${API}/trainer/videos`, { method: 'POST', headers: H(T), body: fd }))).video;
  // Gemini is not configured in this environment, so the quiz is created manually (the generation job reports "failed").
  for (let i = 0; i < 40; i++) { const g = (await j(await fetch(`${API}/trainer/videos/${v._id}`, { headers: H(T) }))).video; if (g.quizStatus !== 'generating') break; await new Promise((r) => setTimeout(r, 150)); }
  await j(await fetch(`${API}/trainer/quizzes/video/${v._id}`, { method: 'POST', headers: { ...H(T), 'Content-Type': 'application/json' }, body: JSON.stringify({ questions: [1, 2, 3, 4, 5].map(q) }) }));
  await j(await fetch(`${API}/trainer/videos/${v._id}/publish`, { method: 'POST', headers: H(T) }));
}
console.log(JSON.stringify({ courseId: course._id, reused: false }));
