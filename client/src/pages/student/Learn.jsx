import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Play, Pause, Volume2, VolumeX, Maximize, Minimize, Lock, CheckCircle2, PlayCircle, ClipboardCheck, RotateCcw, ArrowRight, Trophy, XCircle, ShieldCheck, Clock } from 'lucide-react';
import { api, mediaUrl, session } from '../../services/api.js';
import { useApi, useSocketEvent } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Avatar, Badge, Modal, PageLoader, ErrorState, ProgressBar, Spinner, StatusBadge, SectionCard, cx } from '../../components/ui.jsx';
import ThemeToggle from '../../components/ThemeToggle.jsx';
import { duration } from '../../utils/format.js';

/* ------------------------------------------------------------------ player */
function LessonPlayer({ video, progress, onWatched, onProgress }) {
  const vref = useRef(null);
  const wrap = useRef(null);
  const toast = useToast();
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(video.durationSec);
  const [maxPos, setMaxPos] = useState(progress.maxPosition || 0);
  const [vol, setVol] = useState(1);
  const [muted, setMuted] = useState(false);
  const [full, setFull] = useState(false);
  const [err, setErr] = useState('');
  const [ready, setReady] = useState(false);
  const [streamKey, setStreamKey] = useState(0);
  const retriedStream = useRef(false);
  const maxRef = useRef(progress.maxPosition || 0);
  const lastT = useRef(0);
  const completed = useRef(progress.watchCompleted);
  const total = dur || video.durationSec;
  const allowed = () => Math.max(maxRef.current, 0);

  const beat = useCallback(async (isPlaying) => {
    const v = vref.current;
    if (!v) return;
    try {
      const r = await api.post(`/student/videos/${video._id}/heartbeat`, { position: Math.min(v.currentTime, 100000), playing: Boolean(isPlaying) }, { silent: false });
      maxRef.current = Math.max(maxRef.current, r.maxPosition);
      setMaxPos(maxRef.current);
      onProgress?.(r);
      if (v.currentTime > r.maxPosition + 8) v.currentTime = r.maxPosition; // server is the authority on how far the student may be
      if (r.watchCompleted && !completed.current) { completed.current = true; onWatched(); }
    } catch (e) { if (e.status === 403) { toast.error(e.message); v.pause(); } }
  }, [video._id, onWatched, onProgress, toast]);

  // periodic heartbeat only while genuinely playing in a visible tab
  useEffect(() => {
    if (!playing) return undefined;
    const t = setInterval(() => beat(!document.hidden), 5000);
    return () => clearInterval(t);
  }, [playing, beat]);
  useEffect(() => {
    const vis = () => { if (document.hidden && vref.current && !vref.current.paused) { vref.current.pause(); } };
    const fs = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('visibilitychange', vis); document.addEventListener('fullscreenchange', fs);
    return () => { document.removeEventListener('visibilitychange', vis); document.removeEventListener('fullscreenchange', fs); if (vref.current) beat(false); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => { const v = vref.current; if (!v) return; v.paused ? v.play().catch(() => {}) : v.pause(); };
  const seekTo = (t) => {
    const v = vref.current; if (!v) return;
    const lim = allowed() + 1.5;
    if (t > lim) { v.currentTime = allowed(); toast.info('You can’t skip ahead. Keep watching to unlock the rest of the video.'); } else v.currentTime = Math.max(0, t);
  };
  const onKey = (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    if (e.code === 'ArrowLeft') seekTo((vref.current?.currentTime || 0) - 5);
    if (e.code === 'ArrowRight') seekTo((vref.current?.currentTime || 0) + 5);
    if (e.key === 'f') toggleFull();
  };
  const toggleFull = () => { if (document.fullscreenElement) document.exitFullscreen(); else wrap.current?.requestFullscreen?.(); };
  const pctWatched = total ? (Math.min(maxPos, total) / total) * 100 : 0;

  const srcUrl = useMemo(() => {
    const base = mediaUrl(video.streamUrl);
    if (!streamKey) return base;
    return `${base}${base.includes('?') ? '&' : '?'}r=${streamKey}`;
  }, [video.streamUrl, streamKey]);

  const handleVideoError = async () => {
    if (!retriedStream.current) {
      retriedStream.current = true;
      try {
        const res = await api.get('/auth/me', null, { silent: true });
        if (res?.mediaToken) {
          session.setMedia(res.mediaToken);
          setErr('');
          setReady(false);
          setStreamKey((k) => k + 1);
          return;
        }
      } catch {
        // Fall through to user-facing playback error
      }
    }
    setErr('This video could not be played. Please refresh or contact your trainer.');
  };

  return (
    <div ref={wrap} tabIndex={0} onKeyDown={onKey} className={cx('relative bg-black group select-none outline-none', full ? 'h-[100dvh] w-full' : 'rounded-2xl overflow-hidden aspect-video shadow-pop')}>
      <video ref={vref} src={srcUrl} className="w-full h-full bg-black" playsInline preload="metadata" disablePictureInPicture controlsList="nodownload noplaybackrate noremoteplayback" onContextMenu={(e) => e.preventDefault()} onClick={toggle}
        onLoadedMetadata={(e) => { const v = e.currentTarget; setDur(Math.round(v.duration) || video.durationSec); const start = Math.min(progress.lastPosition || 0, progress.maxPosition || 0); if (start > 1) v.currentTime = start; setReady(true); }}
        onPlay={() => { setPlaying(true); beat(false); }} onPause={() => { setPlaying(false); beat(true); }}
        onTimeUpdate={(e) => { const t = e.currentTarget.currentTime; setCur(t); if (t - lastT.current >= 0 && t - lastT.current < 1.5 && !e.currentTarget.paused) { if (t > maxRef.current) { maxRef.current = t; setMaxPos(t); } } lastT.current = t; }}
        onSeeking={(e) => { const v = e.currentTarget; if (v.currentTime > allowed() + 1.5) v.currentTime = allowed(); }}
        onRateChange={(e) => { if (e.currentTarget.playbackRate !== 1) e.currentTarget.playbackRate = 1; }}
        onEnded={() => { setPlaying(false); beat(true); }} onError={handleVideoError} />
      {!ready && !err && <div className="absolute inset-0 grid place-items-center bg-black/60"><Spinner className="h-9 w-9 !text-white" /></div>}
      {err && <div className="absolute inset-0 grid place-items-center bg-black/80 text-white text-center p-6 text-sm">{err}</div>}
      {!playing && ready && !err && <button onClick={toggle} className="absolute inset-0 grid place-items-center" aria-label="Play"><span className="h-20 w-20 rounded-full bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white grid place-items-center shadow-md hover:scale-105 transition"><Play className="h-9 w-9 ml-1" fill="currentColor" /></span></button>}
      <div className={cx('absolute inset-x-0 bottom-0 px-4 pb-3 pt-10 bg-gradient-to-t from-black/85 to-transparent transition-opacity', playing ? 'opacity-0 group-hover:opacity-100 focus-within:opacity-100' : 'opacity-100')}>
        <div className="relative h-5 flex items-center">
          <div className="absolute inset-x-0 h-1.5 rounded-full bg-white/25 overflow-hidden"><div className="h-full bg-white/40" style={{ width: `${pctWatched}%` }} /><div className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#078F91] to-[#FF704B]" style={{ width: `${total ? (cur / total) * 100 : 0}%` }} /></div>
          <input type="range" min={0} max={total || 1} step={0.1} value={Math.min(cur, total || 1)} onChange={(e) => seekTo(Number(e.target.value))} className="relative w-full h-5 opacity-0 cursor-pointer" aria-label="Seek (forward seeking is limited to what you have watched)" />
        </div>
        <div className="flex items-center gap-3 text-white mt-1.5">
          <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}</button>
          <span className="text-xs tabular-nums">{duration(cur)} / {duration(total)}</span>
          <span className="hidden sm:flex items-center gap-1.5 text-[11px] text-white/70"><ShieldCheck className="h-3.5 w-3.5" />Progress is tracked · skipping ahead is locked</span>
          <div className="ml-auto flex items-center gap-3">
            <button onClick={() => { const v = vref.current; v.muted = !v.muted; setMuted(v.muted); }} aria-label="Mute">{muted || vol === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}</button>
            <input type="range" min="0" max="1" step="0.05" value={muted ? 0 : vol} onChange={(e) => { const v = vref.current; v.volume = Number(e.target.value); v.muted = false; setVol(v.volume); setMuted(false); }} className="w-20 accent-purple-500 hidden sm:block" aria-label="Volume" />
            <button onClick={toggleFull} aria-label="Fullscreen">{full ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ quiz runner */
function QuizRunner({ quizId, courseName, chapterName, videoTitle, onClose, onPassed, nextVideo, onNext }) {
  const toast = useToast();
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [idx, setIdx] = useState(0);
  const [err, setErr] = useState('');
  const start = useCallback(async () => {
    setResult(null); setAnswers({}); setIdx(0); setAttempt(null); setErr('');
    try { setAttempt(await api.post(`/student/quizzes/${quizId}/start`)); } catch (e) { setErr(e.message); }
  }, [quizId]);
  useEffect(() => { start(); }, [start]);
  const answered = attempt ? attempt.questions.filter((q) => answers[q._id] !== undefined).length : 0;
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/student/attempts/${attempt.attemptId}/submit`, { answers: attempt.questions.map((q) => ({ questionId: q._id, selectedPosition: answers[q._id] ?? null })) });
      setResult(r);
      if (r.passed) onPassed(r);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const q = attempt?.questions[idx];
  return (
    <Modal open onClose={onClose} size="lg" dismissable={!busy} title={result ? 'Quiz result' : attempt?.title || 'Video quiz'} subtitle={result ? `${courseName || ''}${chapterName ? ` · ${chapterName}` : ''}${videoTitle ? ` · ${videoTitle}` : ''}` : attempt ? `${courseName ? `${courseName} · ` : ''}${chapterName ? `${chapterName} · ` : ''}${videoTitle ? `${videoTitle} · ` : ''}Attempt ${attempt.attemptNo} · Pass mark ${attempt.passRule} correct` : ''}
      footer={result ? <>{!result.passed && <button className="btn-primary" onClick={start}><RotateCcw className="h-4 w-4" />Retake Quiz</button>}{result.passed && nextVideo && <button className="btn-primary" onClick={onNext}>Continue to next video<ArrowRight className="h-4 w-4" /></button>}<button className="btn-ghost" onClick={onClose}>{result.passed && !nextVideo ? 'Finish' : 'Close'}</button></>
        : attempt && <><button className="btn-ghost" disabled={idx === 0} onClick={() => setIdx((i) => i - 1)}>Previous</button>{idx < attempt.questions.length - 1 ? <button className="btn-primary" onClick={() => setIdx((i) => i + 1)}>Next</button> : <button className="btn-accent" disabled={busy || answered < attempt.questions.length} onClick={submit}>{busy && <Spinner className="h-4 w-4 !text-white" />}Submit Quiz ({answered}/{attempt.questions.length})</button>}</>}>
      {err && <p className="text-coral-600 text-sm py-6 text-center">{err}</p>}
      {!attempt && !err && <PageLoader label="Preparing your quiz…" />}
      {attempt && !result && q && (
        <div>
          <div className="flex gap-1.5 mb-5">{attempt.questions.map((x, i) => <button key={x._id} onClick={() => setIdx(i)} className={cx('h-2 flex-1 rounded-full transition', i === idx ? 'bg-[#078F91]' : answers[x._id] !== undefined ? 'bg-[#16B5AA]' : 'bg-[#DFECEB]')} aria-label={`Go to question ${i + 1}`} />)}</div>
          <p className="text-xs font-bold text-[#078F91] uppercase tracking-wider">Question {idx + 1} of {attempt.questions.length}</p>
          <h3 className="text-lg font-bold text-[#142B38] mt-1.5 leading-snug">{q.text}</h3>
          <div className="mt-4 space-y-2.5" role="radiogroup" aria-label="Answer options">
            {q.options.map((o, j) => <button key={j} role="radio" aria-checked={answers[q._id] === j} onClick={() => setAnswers((a) => ({ ...a, [q._id]: j }))} className={cx('w-full flex items-start gap-3 text-left rounded-xl border-2 px-4 py-3 transition cursor-pointer', answers[q._id] === j ? 'border-[#078F91] bg-[#E9F7F6] text-[#078F91] font-semibold' : 'border-[#DFECEB] hover:border-[#078F91]/50 bg-white text-[#142B38]')}><span className={cx('h-6 w-6 rounded-full grid place-items-center text-xs font-bold shrink-0', answers[q._id] === j ? 'bg-[#078F91] text-white' : 'bg-[#F1FAF9] text-[#667984] border border-[#DFECEB]')}>{'ABCD'[j]}</span><span className="text-sm pt-0.5">{o}</span></button>)}
          </div>
        </div>)}
      {result && (
        <div>
          <div className={cx('rounded-2xl p-6 text-center border', result.passed ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200')}>
            {result.passed ? <Trophy className="h-12 w-12 text-emerald-600 mx-auto" /> : <XCircle className="h-12 w-12 text-rose-500 mx-auto" />}
            <p className="text-3xl font-extrabold mt-2 text-[#142B38]">{result.result.correct}/{result.result.total}</p>
            <p className={cx('font-semibold mt-1', result.passed ? 'text-emerald-700' : 'text-rose-700')}>{result.passed ? (result.unlockedNext ? `Well done! “${result.unlockedNext.title}” is now unlocked.` : 'Well done! You have completed the last lesson.') : `You need at least ${attempt?.passRule || `${Math.ceil(result.result.total * 0.8)}/${result.result.total}`} correct to unlock the next video. Review the explanations and try again.`}</p>
          </div>
          <ul className="mt-5 space-y-3">{result.result.review.map((r, i) => (
            <li key={r.questionId} className="rounded-xl border border-[#DFECEB] bg-white p-3.5"><p className="text-sm font-semibold flex gap-2 text-[#142B38]">{r.isCorrect ? <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" /> : <XCircle className="h-5 w-5 text-rose-500 shrink-0" />}<span>{i + 1}. {r.text}</span></p>
              <div className="mt-2 grid sm:grid-cols-2 gap-1.5 pl-7">{r.options.map((o, j) => <div key={j} className={cx('text-xs rounded-lg px-2.5 py-1.5 border', j === r.correctPosition ? 'border-emerald-300 bg-emerald-50 text-emerald-800 font-semibold' : j === r.selectedPosition ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-[#DFECEB] text-[#667984]')}>{'ABCD'[j]}. {o}{j === r.selectedPosition && ' (your answer)'}</div>)}</div>
              {r.explanation && <p className="text-xs text-[#667984] mt-2 pl-7"><b>Why:</b> {r.explanation}</p>}</li>))}</ul>
        </div>)}
    </Modal>
  );
}

/* ------------------------------------------------------------------ helpers */
const chapterRegex = new RegExp('^chapter\\s*[-' + ':#]?\\s*\\d*\\s*[-' + ':#]?\\s*', 'i');
const cleanChapterTitle = (title, index) => {
  if (!title) return `Chapter ${index + 1}`;
  const trimmed = title.trim();
  const cleaned = trimmed.replace(chapterRegex, '').trim();
  return cleaned ? `Chapter ${index + 1}: ${cleaned}` : `Chapter ${index + 1}: ${trimmed}`;
};

/* ------------------------------------------------------------------ page */
export default function Learn() {
  const { courseId, videoId } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const [quiz, setQuiz] = useState(false);
  const course = useApi(() => api.get(`/student/courses/${courseId}`), [courseId], { events: ['video:published', 'video:deleted', 'assignment:changed', 'progress:update'] });
  const state = course.data;
  const target = useMemo(() => {
    if (!state) return null;
    if (videoId) return videoId;
    const v = state.videos.find((x) => !x.locked && !x.passed) || state.videos[state.videos.length - 1];
    return v?._id || null;
  }, [state, videoId]);
  useEffect(() => { if (state && !videoId && target) nav(`/student/learn/${courseId}/${target}`, { replace: true }); }, [state, videoId, target, courseId, nav]);
  const info = useApi(() => (videoId ? api.get(`/student/videos/${videoId}`) : Promise.resolve(null)), [videoId], { events: ['video:published', 'video:deleted', 'assignment:changed', 'quiz:published'] });
  const [watched, setWatched] = useState(false);
  useEffect(() => { setWatched(false); setQuiz(false); }, [videoId]);
  useSocketEvent('progress:update', () => { course.refresh(); });

  if (course.error && !state) return <div className="p-8 max-w-xl mx-auto"><ErrorState message={course.error} onRetry={course.reload} /></div>;
  if (!state) return <PageLoader />;
  const d = info.data;
  const done = d?.progress.watchCompleted || watched;
  const passed = d?.progress.passed;
  const idx = state.videos.findIndex((v) => v._id === videoId);
  const next = state.videos[idx + 1];
  const go = (v) => { if (v.locked) return toast.info('Locked: pass the quiz of the previous video to unlock this one.'); nav(`/student/learn/${courseId}/${v._id}`); };

  return (
    <div className="h-[100dvh] bg-[#F1FAF9] text-[#142B38] flex flex-col overflow-hidden select-none">
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#DFECEB] text-[#142B38] flex items-center justify-between gap-4 px-4 shrink-0 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <Link to="/student/courses" className="flex items-center gap-1.5 text-sm text-[#667984] hover:text-[#142B38] font-medium transition-colors shrink-0">
            <ArrowLeft className="h-4 w-4" />Exit
          </Link>
          <span className="h-5 w-px bg-[#DFECEB]" />
          <p className="font-bold truncate text-[#142B38]">{state.course.title}</p>
        </div>
        <div className="flex items-center gap-3 ml-auto">
          <ThemeToggle />
          <span className="text-xs text-[#667984] font-semibold whitespace-nowrap hidden sm:inline">{state.completedVideos}/{state.totalVideos} lessons</span>
          <div className="w-20 sm:w-32 h-2 rounded-full bg-[#E6F5F4] overflow-hidden border border-[#DFECEB]">
            <div className="h-full bg-gradient-to-r from-[#078F91] to-[#FF704B] transition-all" style={{ width: `${state.progressPct}%` }} />
          </div>
        </div>
      </header>

      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto scroll-thin select-text bg-[#F1FAF9]">
          {!state.videos.length ? (
            <div className="card p-12 text-center max-w-xl mx-auto bg-white border border-[#DFECEB] shadow-xs">
              <p className="font-bold text-[#142B38]">No videos published yet</p>
              <p className="text-sm text-[#667984] mt-1">Your trainer hasn’t published lessons for this course yet. You will be notified when they do.</p>
            </div>
          ) : info.error ? (
            <ErrorState message={info.error} onRetry={info.reload} />
          ) : !d ? (
            <PageLoader />
          ) : (
            <div className="max-w-5xl mx-auto animate-fadeUp space-y-6" key={d.video._id}>
              <LessonPlayer video={d.video} progress={d.progress} onWatched={() => { setWatched(true); if (d.quiz) setQuiz(true); course.refresh(); info.refresh(); }} />
              <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#078F91]">{d.video.chapterTitle}</p>
                  <h1 className="text-2xl font-bold text-[#142B38] mt-1">{d.video.title}</h1>
                  {d.video.description && <p className="text-sm text-[#667984] mt-2 max-w-2xl">{d.video.description}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {d.quiz && done && !passed && (
                    <button className="btn-accent" onClick={() => setQuiz(true)}>
                      <ClipboardCheck className="h-4 w-4" />{d.attempts.length ? 'Retake quiz' : 'Take quiz'}
                    </button>
                  )}
                  {passed && next && !next.locked && (
                    <button className="btn-primary" onClick={() => go(next)}>
                      Next video<ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4 mt-6">
                <div className="card p-4 bg-white border border-[#DFECEB] shadow-xs">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#667984]">Lesson status</p>
                  <div className="mt-2 flex items-center gap-2">
                    {passed ? (
                      <StatusBadge status="completed" label="Completed – quiz passed" />
                    ) : done ? (
                      d.quiz
                        ? <Badge tone="amber"><Clock className="h-3 w-3" />Watched – pass the quiz (4/5) to unlock the next video</Badge>
                        : <Badge tone="amber"><Clock className="h-3 w-3" />Assessment Pending – Your trainer has not published the quiz for this lesson yet. Please wait until the assessment becomes available.</Badge>
                    ) : (
                      <Badge tone="brand">Watch the full video to unlock the quiz</Badge>
                    )}
                  </div>
                </div>
                <div className="card p-4 bg-white border border-[#DFECEB] shadow-xs">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#667984]">Quiz attempts</p>
                  {d.attempts.length ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {d.attempts.map((a) => <Badge key={a.attemptNo} tone={a.passed ? 'green' : 'red'}>#{a.attemptNo}: {a.marks}/{a.maxMarks}</Badge>)}
                    </div>
                  ) : (
                    <p className="text-sm text-[#667984] mt-2">No attempts yet</p>
                  )}
                </div>
              </div>

              {/* Course Curriculum & Lessons list */}
              <div className="mt-6">
                <SectionCard
                  title="Course content"
                  accent="teal"
                  subtitle={`${state.completedVideos}/${state.totalVideos} lessons · ${state.completedChapters}/${state.totalChapters} chapters · ${state.progressPct}% complete`}
                  bodyClass="p-0 overflow-hidden"
                >
                  <div className="divide-y divide-[#DFECEB]">
                    {state.chapters.map((ch, ci) => (
                      <div key={ch.title} className="last:border-b-0">
                        <p className="px-5 pt-3.5 pb-2 text-[11px] font-bold uppercase tracking-wider text-[#078F91] flex items-center justify-between bg-[#F1FAF9] border-b border-[#DFECEB]">
                          <span className="truncate">{cleanChapterTitle(ch.title, ci)}</span>
                          {ch.completed && <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />}
                        </p>
                        <ul className="divide-y divide-[#DFECEB]">
                          {ch.videos.map((v) => (
                            <li key={v._id}>
                              <button
                                onClick={() => go(v)}
                                className={cx(
                                  'w-full flex items-center gap-3 px-5 py-3.5 text-left transition border-l-[3px] cursor-pointer',
                                  v._id === videoId
                                    ? 'bg-[#E9F7F6] border-[#078F91] text-[#078F91] font-semibold'
                                    : 'border-transparent hover:bg-[#F1FAF9] text-[#142B38]',
                                  v.locked && 'opacity-60'
                                )}
                              >
                                <span
                                  className={cx(
                                    'h-8 w-8 rounded-full grid place-items-center shrink-0 text-xs font-semibold',
                                    v.passed
                                      ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                                      : v.locked
                                      ? 'bg-[#F1FAF9] text-[#667984] border border-[#DFECEB]'
                                      : v._id === videoId
                                      ? 'bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white shadow-xs'
                                      : 'bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25'
                                  )}
                                >
                                  {v.passed ? <CheckCircle2 className="h-4 w-4" /> : v.locked ? <Lock className="h-4 w-4" /> : <PlayCircle className="h-4 w-4" />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-semibold truncate leading-snug">{v.title}</span>
                                  <span className="block text-[11px] text-[#667984] mt-0.5">
                                    {duration(v.durationSec)}
                                    {v.locked ? ' · Locked' : v.passed ? ` · Quiz ${v.bestScore}/5` : v.watchCompleted ? ' · Quiz pending' : v.watchedPct ? ` · ${Math.round(v.watchedPct)}% watched` : ''}
                                  </span>
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </SectionCard>
              </div>
            </div>
          )}
        </main>
      </div>
      {quiz && d?.quiz && <QuizRunner quizId={d.quiz._id} courseName={course.data?.course?.title} chapterName={d.video.chapterTitle} videoTitle={d.video.title} nextVideo={next && !next.locked ? next : state.videos[idx + 1]} onClose={() => { setQuiz(false); info.refresh(); course.refresh(); }} onPassed={() => { info.refresh(); course.refresh(); }} onNext={() => { setQuiz(false); const n = state.videos[idx + 1]; if (n) nav(`/student/learn/${courseId}/${n._id}`); }} />}
    </div>
  );
}
