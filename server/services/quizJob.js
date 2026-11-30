import { Video, Quiz } from '../models/Learning.js';
import { generateQuizFromVideo, generateQuizFromTranscript, extractVideoTranscript, cleanTranscriptText, geminiConfigured, GeminiError } from './gemini.js';
import { localCopy } from './storage.js';
import { emitToUser } from './realtime.js';
import { config } from '../config/env.js';
import fs from 'fs';

// One job at a time keeps us inside the Gemini free-tier rate limits (also for bulk uploads).
let chain = Promise.resolve();
let pending = 0;
const activeTranscriptJobs = new Set();
export const drainQuizQueue = () => chain;
export const queuedJobs = () => pending;

// AUDIT FIX: Recover videos stranded in 'generating' or 'processing' state if the server restarted mid-job
export async function recoverStaleQuizJobs() {
  const [quizRes, txRes] = await Promise.all([
    Video.updateMany(
      { quizStatus: 'generating' },
      { $set: { quizStatus: 'failed', quizError: 'Quiz generation was interrupted by a server restart. Regenerate to retry.' } }
    ),
    Video.updateMany(
      { transcriptStatus: { $in: ['pending', 'processing'] } },
      { $set: { transcriptStatus: 'failed', transcriptError: 'Transcription was interrupted by a server restart. Retry transcription or generate directly.' } }
    ),
  ]);
  if (quizRes.modifiedCount) {
    console.log(`Recovered ${quizRes.modifiedCount} interrupted video quiz job(s)`);
  }
  if (txRes.modifiedCount) {
    console.log(`Recovered ${txRes.modifiedCount} interrupted video transcript job(s)`);
  }
}

/**
 * Deduplicated asynchronous transcript extraction job.
 * Saves the extracted transcript to MongoDB so repeated quiz generation skips R2 download & video upload.
 */
export function queueVideoTranscript(videoId, opts = {}) {
  const key = String(videoId);
  if (activeTranscriptJobs.has(key)) return chain;
  activeTranscriptJobs.add(key);
  pending += 1;
  chain = chain
    .then(() => runTranscriptJob(videoId, opts))
    .catch(() => {})
    .finally(() => {
      activeTranscriptJobs.delete(key);
      pending -= 1;
    });
  return chain;
}

async function runTranscriptJob(videoId, { tempPath = null } = {}) {
  const startedAt = Date.now();
  const video = await Video.findById(videoId);
  if (!video) {
    if (tempPath) fs.promises.unlink(tempPath).catch(() => {});
    return;
  }
  if (video.transcript && video.transcript.trim().length >= 40) {
    if (video.transcriptStatus !== 'completed') {
      video.transcriptStatus = 'completed';
      video.transcribedAt = video.transcribedAt || new Date();
      await video.save();
    }
    if (tempPath) fs.promises.unlink(tempPath).catch(() => {});
    return;
  }
  const emit = () => emitToUser(String(video.trainer), 'video:transcript', {
    videoId: String(video._id),
    transcriptStatus: video.transcriptStatus,
    transcriptError: video.transcriptError,
    hasTranscript: Boolean(video.transcript && video.transcript.trim().length >= 40),
  });
  video.transcriptStatus = 'processing';
  video.transcriptError = '';
  await video.save();
  emit();

  let release = async () => {};
  let r2DownloadMs = 0;
  try {
    if (!geminiConfigured()) throw new GeminiError('Gemini is not configured (GEMINI_API_KEY).', { status: 503 });
    let p = tempPath && fs.existsSync(tempPath) ? tempPath : null;
    if (!p) {
      const r2Start = Date.now();
      const lc = await localCopy(video.file);
      r2DownloadMs = Date.now() - r2Start;
      p = lc.path;
      release = lc.release;
    }
    const { transcript, perf } = await extractVideoTranscript({
      filePath: p,
      fileName: video.file?.originalName || 'lesson.mp4',
      title: video.title,
      chapter: video.chapterTitle,
    });
    video.transcript = transcript;
    video.transcriptStatus = 'completed';
    video.transcriptError = '';
    video.transcribedAt = new Date();
    if (process.env.NODE_ENV !== 'test') {
      console.log('[QUIZ PERFORMANCE]', JSON.stringify({
        operation: 'background_transcription',
        videoId: String(video._id),
        r2DownloadMs,
        geminiUploadMs: perf?.geminiUploadMs || 0,
        geminiApiMs: perf?.geminiApiMs || 0,
        modelUsed: perf?.modelUsed || null,
        transcriptChars: transcript.length,
        totalMs: Date.now() - startedAt,
      }));
    }
  } catch (e) {
    video.transcriptStatus = 'failed';
    video.transcriptError = e.message?.slice(0, 400) || 'Transcript extraction failed';
  } finally {
    await release();
    if (tempPath) fs.promises.unlink(tempPath).catch(() => {});
    await video.save();
    emit();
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
  const emit = (stage = null, stageLabel = '') => emitToUser(String(video.trainer), 'quiz:generation', {
    videoId: String(video._id),
    title: video.title,
    quizStatus: video.quizStatus,
    quizSource: video.quizSource,
    stage,
    stageLabel,
    error: video.quizError,
  });
  video.quizStatus = 'generating';
  video.quizError = '';
  await video.save();
  emit('analyzing', 'Analyzing Video');
  let release = async () => {};
  try {
    if (!geminiConfigured()) throw new GeminiError('Gemini is not configured (GEMINI_API_KEY). Add questions manually or configure the key and regenerate.', { status: 503 });
    const count = config.videoQuizSize;
    let questions;
    let source = 'video';
    try {
      let p = tempPath && fs.existsSync(tempPath) ? tempPath : null;
      if (!p) {
        emit('extracting', 'Extracting Content');
        const lc = await localCopy(video.file);
        p = lc.path;
        release = lc.release;
      }
      emit('generating', 'Generating Questions');
      questions = await generateQuizFromVideo({ filePath: p, fileName: video.file.originalName, title: video.title, chapter: video.chapterTitle, count, transcript: video.transcript });
    } catch (videoErr) {
      const usableTx = cleanTranscriptText(video.transcript || '');
      if (usableTx.length < 80) {
        throw new GeminiError(`${videoErr.message}. No sufficient transcript fallback (at least 80 characters) is available. Fix the video/Gemini issue or add a detailed transcript and regenerate.`, { status: videoErr.status });
      }
      emit('generating', 'Generating Questions');
      questions = await generateQuizFromTranscript({ transcript: usableTx, title: video.title, chapter: video.chapterTitle, count });
      source = 'transcript';
    }
    emit('validating', 'Validating Questions');
    if (!Array.isArray(questions) || questions.length !== count) {
      throw new GeminiError(`Expected ${count} valid questions, but received ${questions?.length || 0}`, { status: 502 });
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
    emit(video.quizStatus === 'ready' ? 'ready' : 'failed', video.quizStatus === 'ready' ? 'Ready for Review' : 'Generation Failed');
  }
}
