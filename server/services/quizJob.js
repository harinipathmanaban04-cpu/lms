import { Video, Quiz } from '../models/Learning.js';
import { generateQuizFromVideo, generateQuizFromTranscript, geminiConfigured, GeminiError } from './gemini.js';
import { localCopy } from './storage.js';
import { emitToUser } from './realtime.js';
import { config } from '../config/env.js';
import fs from 'fs';

// One job at a time keeps us inside the Gemini free-tier rate limits (also for bulk uploads).
let chain = Promise.resolve();
let pending = 0;
export const drainQuizQueue = () => chain;
export const queuedJobs = () => pending;

// AUDIT FIX: Recover videos stranded in 'generating' state if the server restarted mid-job
export async function recoverStaleQuizJobs() {
  const res = await Video.updateMany(
    { quizStatus: 'generating' },
    { $set: { quizStatus: 'failed', quizError: 'Quiz generation was interrupted by a server restart. Regenerate to retry.' } }
  );
  if (res.modifiedCount) {
    console.log(`Recovered ${res.modifiedCount} interrupted video quiz job(s)`);
  }
}

export function queueVideoQuiz(videoId, opts = {}) {
  pending += 1;
  chain = chain.then(() => runJob(videoId, opts)).catch(() => {}).finally(() => { pending -= 1; });
  return chain;
}

async function runJob(videoId, { tempPath = null } = {}) {
  const video = await Video.findById(videoId);
  if (!video) return;
  const emit = () => emitToUser(String(video.trainer), 'quiz:generation', { videoId: String(video._id), quizStatus: video.quizStatus, quizSource: video.quizSource, error: video.quizError });
  video.quizStatus = 'generating';
  video.quizError = '';
  await video.save();
  emit();
  let release = async () => {};
  try {
    if (!geminiConfigured()) throw new GeminiError('Gemini is not configured (GEMINI_API_KEY). Add questions manually or configure the key and regenerate.', { status: 503 });
    const count = config.videoQuizSize;
    let questions;
    let source = 'video';
    try {
      let p = tempPath && fs.existsSync(tempPath) ? tempPath : null;
      if (!p) {
        const lc = await localCopy(video.file);
        p = lc.path;
        release = lc.release;
      }
      questions = await generateQuizFromVideo({ filePath: p, fileName: video.file.originalName, title: video.title, chapter: video.chapterTitle, count, transcript: video.transcript });
    } catch (videoErr) {
      if (!video.transcript?.trim()) {
        throw new GeminiError(`${videoErr.message}. Paste the lesson transcript/subtitles and regenerate to use the transcript fallback.`, { status: videoErr.status });
      }
      questions = await generateQuizFromTranscript({ transcript: video.transcript, title: video.title, chapter: video.chapterTitle, count });
      source = 'transcript';
    }
    const quiz = await Quiz.findOne({ video: video._id });
    if (quiz && quiz.status === 'published') throw new GeminiError('The quiz is published; unpublish it before regenerating');
    await Quiz.findOneAndUpdate(
      { video: video._id },
      { $set: { kind: 'video', course: video.course, trainer: video.trainer, title: `${video.title} – Quiz`, questions, source, status: 'draft' } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    video.quizStatus = 'ready';
    video.quizSource = source;
  } catch (e) {
    video.quizStatus = 'failed';
    video.quizError = e.message?.slice(0, 400) || 'Quiz generation failed';
  } finally {
    await release();
    if (tempPath) fs.promises.unlink(tempPath).catch(() => {});
    await video.save();
    emit();
  }
}
