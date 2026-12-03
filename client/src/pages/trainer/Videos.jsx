import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload, Plus, Film, Trash2, Pencil, Eye, Sparkles, RefreshCw, ArrowUp, ArrowDown,
  Rocket, EyeOff, FileText, X, CheckCircle2, AlertCircle, ListChecks, Link2, BookOpen, Clock,
  Users, UserCheck, Search, CheckSquare, Square,
} from 'lucide-react';
import { api, upload, mediaUrl } from '../../services/api.js';
import { getSocket } from '../../socket/socket.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  PageHeader, Modal, Field, Select, StatusBadge, Badge, EmptyState, Avatar,
  PageLoader, ErrorState, Spinner, useConfirm, useAction, Tabs, Menu, MenuItem, ProgressBar, SectionCard, cx,
} from '../../components/ui.jsx';
import { QuestionsEditor, QuizPreview, blankQuestion, validateQuestions, cleanQuestions } from '../../components/QuizEditor.jsx';
import { duration, bytes, fmtDate } from '../../utils/format.js';

const readDuration = (file) =>
  new Promise((resolve) => {
    let done = false;
    let timer;
    let url = '';
    const finish = (val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (url) {
        try { URL.revokeObjectURL(url); } catch {}
      }
      resolve(Math.round(val) || 60);
    };
    timer = setTimeout(() => finish(60), 2500);
    try {
      const v = document.createElement('video');
      v.preload = 'metadata';
      url = URL.createObjectURL(file);
      v.onloadedmetadata = () => finish(v.duration || 60);
      v.onerror = () => finish(60);
      v.src = url;
    } catch {
      finish(60);
    }
  });

/* =========================================================================
   SHARED STUDENT ASSIGNMENT SELECTOR (Matches Live Class UI Pattern)
   ========================================================================= */
function StudentAssignmentSelector({ courseId, selectedIds, onChange, disabled = false }) {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!courseId) {
      setStudents([]);
      onChange([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    api.get('/trainer/videos/trainer-students', { courseId })
      .then((res) => {
        if (cancelled) return;
        const list = res?.items || [];
        setStudents(list);
        const validSet = new Set(list.map((s) => String(s._id)));
        onChange((prev) => prev.filter((id) => validSet.has(String(id))));
      })
      .catch((e) => {
        if (cancelled) return;
        setStudents([]);
        setError(e.message || 'Could not load assigned students');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [courseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) =>
      (s.name || '').toLowerCase().includes(q) ||
      (s.email || '').toLowerCase().includes(q) ||
      (s.teamName || '').toLowerCase().includes(q)
    );
  }, [students, search]);

  const selectedSet = useMemo(() => new Set(selectedIds.map(String)), [selectedIds]);
  const selectedStudentsList = useMemo(
    () => students.filter((s) => selectedSet.has(String(s._id))),
    [students, selectedSet]
  );

  const toggleStudent = (id) => {
    if (disabled) return;
    const sid = String(id);
    onChange((prev) => (prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]));
  };
  const selectAll = () => !disabled && onChange(students.map((s) => String(s._id)));
  const clearAll = () => !disabled && onChange([]);

  return (
    <section className="rounded-2xl border border-[#C7E6E5] bg-[#F7FCFC] p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-bold text-[#142C3A] flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[#078F91]" />
            Assign Video To Students
          </h3>
          <p className="text-xs text-[#647681] mt-0.5">
            {selectedIds.length} of {students.length} student{students.length === 1 ? '' : 's'} selected
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={selectAll}
            disabled={disabled || !students.length || selectedIds.length === students.length}
            className="btn-ghost btn-sm !text-xs !py-1 !px-2.5 disabled:opacity-40"
          >
            <CheckSquare className="h-3.5 w-3.5 text-[#078F91]" /> Select All
          </button>
          <button
            type="button"
            onClick={clearAll}
            disabled={disabled || selectedIds.length === 0}
            className="btn-ghost btn-sm !text-xs !py-1 !px-2.5 text-rose-600 hover:!bg-rose-50 disabled:opacity-40"
          >
            <Square className="h-3.5 w-3.5" /> Clear Selection
          </button>
        </div>
      </div>

      {selectedStudentsList.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {selectedStudentsList.map((s) => (
            <span
              key={s._id}
              className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-full text-xs font-medium bg-white border border-[#9AD3D4] text-[#142C3A] shadow-xs"
            >
              <Avatar user={s} size={18} />
              <span className="max-w-[140px] truncate">{s.name}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => toggleStudent(s._id)}
                className="p-0.5 rounded-full text-[#647681] hover:text-rose-600 hover:bg-rose-50 transition"
                aria-label={`Remove ${s.name}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="relative mb-3">
        <Search className="h-4 w-4 text-[#647681] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          className="input !pl-9 !bg-white"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          disabled={disabled}
          placeholder="Search students by name, email, or team…"
        />
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-[#647681] flex items-center justify-center gap-2">
          <Spinner className="h-4 w-4" /> Loading assigned students…
        </div>
      ) : error ? (
        <p className="text-xs text-rose-600 py-3">{error}</p>
      ) : filteredStudents.length === 0 ? (
        <div className="py-6 text-center text-xs text-[#647681] bg-white rounded-xl border border-dashed border-[#DCEBEA]">
          {students.length === 0
            ? 'No active students are assigned to your team for this course yet.'
            : 'No students match your search.'}
        </div>
      ) : (
        <div className="max-h-56 overflow-y-auto scroll-thin grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
          {filteredStudents.map((s) => {
            const checked = selectedSet.has(String(s._id));
            return (
              <label
                key={s._id}
                className={cx(
                  'flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition-all select-none',
                  checked
                    ? 'border-[#078F91] bg-white ring-1 ring-[#078F91]/30 shadow-xs'
                    : 'border-[#DCEBEA] bg-white/80 hover:bg-white hover:border-[#9AD3D4]'
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => toggleStudent(s._id)}
                  className="h-4 w-4 rounded border-[#9AD3D4] text-[#078F91] focus:ring-[#078F91] shrink-0"
                />
                <Avatar user={s} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#142C3A] truncate">{s.name}</p>
                  <p className="text-[11px] text-[#647681] truncate">{s.email}</p>
                  {s.teamName && (
                    <p className="text-[10px] text-[#078F91] font-medium truncate">{s.teamName}</p>
                  )}
                </div>
              </label>
            );
          })}
        </div>
      )}

      {!loading && !error && selectedIds.length === 0 && (
        <p className="text-xs font-medium text-rose-600 mt-2.5 flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          Select at least one student before saving or publishing this video.
        </p>
      )}
    </section>
  );
}

/* =========================================================================
   OPTION 1: INDEPENDENT VIDEO UPLOAD MODAL (NO QUIZ REQUIRED)
   ========================================================================= */
function UploadVideoModal({ courses, defaultCourse, onClose, onDone }) {
  const toast = useToast();
  const [courseId, setCourseId] = useState(defaultCourse || courses[0]?._id || '');
  const [chapterTitle, setChapterTitle] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationSec, setDurationSec] = useState(60);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [file, setFile] = useState(null);
  const [pct, setPct] = useState(0);
  const [running, setRunning] = useState(false);
  const input = useRef(null);

  useEffect(() => {
    if (!courseId && courses.length) setCourseId(String(courses[0]._id));
  }, [courseId, courses]);

  const handleFile = async (f) => {
    if (!f) return;
    if (!/^video\//i.test(f.type) && !/\.(mp4|webm|mov)$/i.test(f.name)) {
      return toast.error('Only MP4, WebM, and MOV video files are supported');
    }
    setFile(f);
    if (!title.trim()) {
      setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
    }
    const dur = await readDuration(f);
    if (dur > 0) setDurationSec(dur);
  };

  const submit = async (publishNow) => {
    if (!courses.some((c) => String(c._id) === String(courseId))) return toast.error('Select a course');
    if (!chapterTitle.trim()) return toast.error('Enter a chapter name');
    if (!title.trim()) return toast.error('Enter a lesson title');
    if (!file) return toast.error('Select a video file to upload');
    if (selectedStudentIds.length === 0) return toast.error('Select at least one student for this video');

    setRunning(true);
    setPct(0);
    const fd = new FormData();
    fd.append('courseId', courseId);
    fd.append('chapterTitle', chapterTitle.trim());
    fd.append('title', title.trim());
    fd.append('description', description.trim());
    fd.append('durationSec', String(Math.max(1, Number(durationSec) || 60)));
    fd.append('assignedStudents', JSON.stringify(selectedStudentIds));
    fd.append('skipQuiz', 'true');
    fd.append('status', publishNow ? 'published' : 'draft');
    fd.append('video', file);

    try {
      await upload('/trainer/videos', fd, setPct);
      toast.success(publishNow ? 'Video uploaded and published to selected students.' : 'Video saved as draft for selected students.');
      onDone?.();
      onClose();
    } catch (e) {
      toast.error(e.message || 'Video upload failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Modal
      open
      onClose={running ? undefined : onClose}
      dismissable={!running}
      size="lg"
      title="Upload Video"
      subtitle="Upload a lesson video and assign it to specific students."
      footer={
        <>
          <button type="button" className="btn-ghost" disabled={running} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-soft" disabled={running || !file || selectedStudentIds.length === 0} onClick={() => submit(false)}>
            {running ? <Spinner className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
            Save Video
          </button>
          <button type="button" className="btn-primary" disabled={running || !file || selectedStudentIds.length === 0} onClick={() => submit(true)}>
            {running ? <Spinner className="h-4 w-4 !text-white" /> : <Rocket className="h-4 w-4" />}
            Publish Video
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Course">
            <Select value={courseId} onChange={(e) => setCourseId(e.target.value)} disabled={running}>
              {courses.map((c) => (
                <option key={c._id} value={c._id}>{c.title}</option>
              ))}
            </Select>
          </Field>
          <Field label="Chapter">
            <input
              className="input"
              value={chapterTitle}
              onChange={(e) => setChapterTitle(e.target.value)}
              placeholder="e.g. Chapter 1 – Introduction"
              disabled={running}
            />
          </Field>
          <Field label="Lesson Title" className="sm:col-span-2">
            <input
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Setting up the development environment"
              disabled={running}
            />
          </Field>
          <Field label="Video Description" className="sm:col-span-2">
            <textarea
              className="input min-h-[84px]"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief overview of what students will learn in this lesson…"
              disabled={running}
            />
          </Field>
          <Field label="Duration (seconds)" hint={`Auto-detected: ${duration(durationSec)}`}>
            <input
              type="number"
              min="1"
              className="input"
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              disabled={running}
            />
          </Field>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => !running && input.current?.click()}
          className="border-2 border-dashed border-[#DFECEB] hover:border-[#078F91] bg-[#F1FAF9] rounded-2xl p-6 text-center cursor-pointer transition"
        >
          <Upload className="h-8 w-8 text-[#078F91] mx-auto" />
          <p className="font-semibold text-[#142B38] mt-2">
            {file ? file.name : 'Drop video file here or click to browse'}
          </p>
          <p className="text-xs text-[#667984] mt-1">
            {file ? `${bytes(file.size)} · ${duration(durationSec)}` : 'Supports MP4, WebM, and MOV'}
          </p>
          <input
            ref={input}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
            className="sr-only"
            onChange={(e) => {
              handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>

        {running && (
          <div>
            <ProgressBar value={pct} showLabel />
            <p className="text-xs text-[#667984] mt-1">Uploading video…</p>
          </div>
        )}

        <StudentAssignmentSelector
          courseId={courseId}
          selectedIds={selectedStudentIds}
          onChange={setSelectedStudentIds}
          disabled={running}
        />
      </div>
    </Modal>
  );
}

/* =========================================================================
   OPTION 2: INDEPENDENT QUIZ UPLOAD / CREATION MODAL (MANUAL OR GEMINI AI)
   ========================================================================= */
function UploadQuizModal({ initial, courses, defaultCourse, onClose, onSaved }) {
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const [method, setMethod] = useState(initial ? 'manual' : 'manual'); // 'manual' | 'ai'
  const [tab, setTab] = useState('questions'); // 'questions' | 'preview'
  const [aiSource, setAiSource] = useState('video'); // 'video' | 'transcript'
  const [gen, setGen] = useState(false);
  const [genError, setGenError] = useState(null);
  const [genStage, setGenStage] = useState(null);
  const genRef = useRef(false);

  const [f, setF] = useState({
    courseId: initial?.course?._id || initial?.course || defaultCourse || courses[0]?._id || '',
    videoId: initial?.video?._id || initial?.video || '',
    chapterTitle: initial?.chapterTitle || '',
    title: initial?.title || '',
    description: initial?.description || '',
    durationMin: initial?.durationMin || 15,
    maxMarks: initial?.maxMarks || 10,
    passMarks: initial?.passMarks || 4,
    maxAttempts: initial?.maxAttempts || 1,
  });

  const [qs, setQs] = useState(
    initial?.questions?.length ? initial.questions.map((q) => ({ ...q })) : [blankQuestion('single')]
  );
  const [aiCfg, setAiCfg] = useState({
    selectedVideoIds: [],
    transcript: '',
    topic: '',
    count: 5,
    typeMode: 'single',
    difficulty: 'mixed',
  });

  const vidsApi = useApi(
    () => (f.courseId ? api.get('/trainer/videos', { course: f.courseId }) : Promise.resolve({ items: [] })),
    [f.courseId],
    { events: ['video:transcript', 'video:new', 'video:deleted'] }
  );
  const courseVideos = vidsApi.data?.items || [];
  const published = initial?.status === 'published';

  useEffect(() => {
    if (!gen) return undefined;
    const s = getSocket();
    if (!s) return undefined;
    const onStage = (payload) => {
      if (payload?.stage) setGenStage(payload);
    };
    s.on('quiz:generate:stage', onStage);
    return () => s.off('quiz:generate:stage', onStage);
  }, [gen]);

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  const toggleAiVideo = (vid) => {
    setAiCfg((s) => ({
      ...s,
      selectedVideoIds: s.selectedVideoIds.includes(vid)
        ? s.selectedVideoIds.filter((x) => x !== vid)
        : [...s.selectedVideoIds, vid],
    }));
  };

  const generateWithAi = async () => {
    if (genRef.current || gen || published) return;
    if (aiSource === 'video' && !aiCfg.selectedVideoIds.length) {
      return toast.error('Select at least one uploaded lesson video');
    }
    if (aiSource === 'transcript' && aiCfg.transcript.trim().length < 40) {
      return toast.error('Enter or paste a lesson transcript (at least 40 characters)');
    }
    const typeMap = {
      single: ['single'],
      mixed: ['single', 'boolean', 'text'],
      boolean: ['boolean'],
      text: ['text'],
    };
    genRef.current = true;
    setGen(true);
    setGenError(null);
    const allCached = aiSource === 'video' && aiCfg.selectedVideoIds.every((id) => courseVideos.find((v) => v._id === id)?.hasTranscript);
    setGenStage({ stage: 1, label: 'Retrieving lesson transcript', cached: allCached });
    try {
      const r = await api.post('/trainer/quizzes/generate', {
        courseId: f.courseId,
        topic: aiCfg.topic.trim(),
        count: Number(aiCfg.count) || 5,
        videoIds: aiSource === 'video' ? aiCfg.selectedVideoIds : [],
        transcript: aiSource === 'transcript' ? aiCfg.transcript.trim() : '',
        questionTypes: typeMap[aiCfg.typeMode] || ['single'],
        difficulty: aiCfg.difficulty || 'mixed',
      });
      setGenStage({ stage: 5, label: 'Generation completed', cached: Boolean(r.perf?.cachedTranscriptUsed) });
      const generated = (r.questions || []).map((q) => ({
        type: q.type || 'single',
        text: q.text,
        options: q.options || [],
        correctIndex: q.correctIndex ?? 0,
        correctIndices: q.correctIndices || [],
        correctText: q.correctText || '',
        marks: 1,
        negativeMarks: 0,
        difficulty: q.difficulty || 'medium',
        explanation: q.explanation || '',
      }));
      if (!generated.length) throw new Error('Gemini returned 0 questions. Please try again.');
      setQs(generated);
      if (!f.title.trim()) {
        const refVid = courseVideos.find((v) => String(v._id) === String(aiCfg.selectedVideoIds[0]));
        setF((s) => ({
          ...s,
          title: refVid ? `${refVid.title} – Quiz` : 'AI Generated Quiz',
          chapterTitle: s.chapterTitle || refVid?.chapterTitle || '',
          videoId: s.videoId || (aiCfg.selectedVideoIds.length === 1 ? aiCfg.selectedVideoIds[0] : ''),
        }));
      }
      setMethod('manual');
      setTab('questions');
      vidsApi.refresh();
      const perfNote = r.perf?.totalMs
        ? ` (${r.perf.cachedTranscriptUsed ? 'reused cached transcript · ' : ''}${(r.perf.totalMs / 1000).toFixed(1)}s)`
        : '';
      toast.success(`Generated ${generated.length} questions${perfNote}. Review and edit before saving.`);
    } catch (e) {
      const msg = e?.message || 'AI quiz generation failed. Please try again.';
      setGenError(msg);
      toast.error(msg);
    } finally {
      genRef.current = false;
      setGen(false);
    }
  };

  const saveQuiz = async (publish) => {
    if (!f.courseId) return toast.error('Select a course');
    if (f.title.trim().length < 2) return toast.error('Enter a quiz title');
    if (Number(f.passMarks) > Number(f.maxMarks)) return toast.error('Pass marks cannot exceed total marks');
    const err = validateQuestions(qs);
    if (err) return toast.error(err);

    const payload = {
      courseId: f.courseId,
      videoId: f.videoId || null,
      title: f.title.trim(),
      description: f.description.trim(),
      chapterTitle: f.chapterTitle.trim(),
      durationMin: Number(f.durationMin) || 15,
      maxMarks: Number(f.maxMarks) || qs.reduce((s, q) => s + (Number(q.marks) || 1), 0),
      passMarks: Number(f.passMarks) || 0,
      maxAttempts: Number(f.maxAttempts) || 1,
      source: aiSource === 'transcript' ? 'transcript' : aiCfg.selectedVideoIds.length ? 'video' : 'manual',
      questions: cleanQuestions(qs, true),
    };

    const r = await run(async () => {
      const res = initial
        ? await api.put(`/trainer/quizzes/${initial._id}`, payload)
        : await api.post('/trainer/quizzes/weekly', payload);
      if (publish) await api.post(`/trainer/quizzes/${res.quiz._id}/publish`);
      return res;
    }, publish ? 'Quiz published to students' : 'Quiz saved as draft');

    if (r) {
      onSaved?.();
      onClose();
    }
  };

  const totalMarksComputed = qs.reduce((sum, q) => sum + (Number(q.marks) > 0 ? Number(q.marks) : 1), 0);

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={initial ? `Edit Quiz · ${initial.title}` : 'Upload / Create Quiz'}
      subtitle="Create a quiz manually or generate questions with Gemini AI — works with or without a video."
      footer={
        published ? (
          <button type="button" className="btn-primary" onClick={onClose}>Close</button>
        ) : (
          <>
            <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
            <button type="button" className="btn-soft" disabled={busy || gen} onClick={() => saveQuiz(false)}>
              <FileText className="h-4 w-4" />Save Quiz as Draft
            </button>
            <button type="button" className="btn-primary" disabled={busy || gen} onClick={() => saveQuiz(true)}>
              <Rocket className="h-4 w-4" />Publish Quiz
            </button>
          </>
        )
      }
    >
      {!initial && (
        <Tabs
          variant="capsule"
          value={method}
          onChange={setMethod}
          tabs={[
            { id: 'manual', label: 'Create Quiz Manually' },
            { id: 'ai', label: 'AI Quiz Generation (Gemini)' },
          ]}
        />
      )}

      {method === 'ai' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAiSource('video')}
              className={cx(
                'px-4 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer',
                aiSource === 'video' ? 'border-[#078F91] bg-[#E9F7F6] text-[#078F91]' : 'border-[#DFECEB] bg-white text-[#667984]'
              )}
            >
              1. From Uploaded Lesson Video
            </button>
            <button
              type="button"
              onClick={() => setAiSource('transcript')}
              className={cx(
                'px-4 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer',
                aiSource === 'transcript' ? 'border-[#078F91] bg-[#E9F7F6] text-[#078F91]' : 'border-[#DFECEB] bg-white text-[#667984]'
              )}
            >
              2. From Manual Transcript
            </button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Field label="Course">
              <Select value={f.courseId} onChange={set('courseId')}>
                {courses.map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
              </Select>
            </Field>
            <Field label="Question Count">
              <input
                type="number"
                min="1"
                max="30"
                className="input"
                value={aiCfg.count}
                onChange={(e) => setAiCfg((s) => ({ ...s, count: Number(e.target.value) }))}
              />
            </Field>
            <Field label="Question Types">
              <Select value={aiCfg.typeMode} onChange={(e) => setAiCfg((s) => ({ ...s, typeMode: e.target.value }))}>
                <option value="single">MCQ Only</option>
                <option value="mixed">Mixed (MCQ, True/False, Short Answer)</option>
                <option value="boolean">True / False Only</option>
                <option value="text">Short Answer Only</option>
              </Select>
            </Field>
            <Field label="Difficulty">
              <Select value={aiCfg.difficulty} onChange={(e) => setAiCfg((s) => ({ ...s, difficulty: e.target.value }))}>
                <option value="mixed">Mixed (Easy, Medium, Hard)</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </Select>
            </Field>
            <Field label="Focus Topic (optional)" className="sm:col-span-2 lg:col-span-4">
              <input
                className="input"
                value={aiCfg.topic}
                onChange={(e) => setAiCfg((s) => ({ ...s, topic: e.target.value }))}
                placeholder="Optional: emphasize a specific subtopic (leave blank to cover the whole video)"
              />
            </Field>
          </div>

          {aiSource === 'video' ? (
            <Field label="Select Uploaded Lesson Video(s)">
              {!courseVideos.length ? (
                <p className="text-xs text-[#667984] bg-[#F1FAF9] border border-[#DFECEB] rounded-xl p-4">
                  No uploaded videos in this course yet. Upload a video first or switch to “From Manual Transcript”.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto scroll-thin p-1">
                  {courseVideos.map((v) => {
                    const checked = aiCfg.selectedVideoIds.includes(v._id);
                    const txStatus = v.transcriptStatus || (v.hasTranscript ? 'completed' : 'none');
                    const txLabel = txStatus === 'completed' || v.hasTranscript
                      ? 'Transcript ready'
                      : txStatus === 'processing'
                        ? 'Transcribing…'
                        : txStatus === 'pending'
                          ? 'Queued'
                          : txStatus === 'failed'
                            ? 'Direct video'
                            : 'Direct video';
                    const txTone = (txStatus === 'completed' || v.hasTranscript)
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : (txStatus === 'processing' || txStatus === 'pending')
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-slate-50 text-slate-600 border-slate-200';
                    return (
                      <button
                        type="button"
                        key={v._id}
                        onClick={() => toggleAiVideo(v._id)}
                        className={cx(
                          'flex items-center gap-2.5 rounded-xl border p-3 text-left text-xs transition cursor-pointer',
                          checked ? 'border-[#078F91] bg-[#E9F7F6] text-[#142B38]' : 'border-[#DFECEB] bg-white text-[#667984]'
                        )}
                      >
                        <Film className="h-4 w-4 text-[#078F91] shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-[#142B38] truncate">{v.title}</span>
                          <span className="block text-[11px] text-[#667984] truncate">{v.chapterTitle}</span>
                        </span>
                        <span className={cx('shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium', txTone)}>
                          {txLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Field>
          ) : (
            <Field label="Paste or Enter Lesson Transcript">
              <textarea
                className="input min-h-[160px]"
                value={aiCfg.transcript}
                onChange={(e) => setAiCfg((s) => ({ ...s, transcript: e.target.value }))}
                placeholder="Paste your lesson notes, lecture transcript, or study text here…"
              />
            </Field>
          )}

          {gen && (
            <div className="rounded-xl bg-[#E9F7F6] border border-[#078F91]/25 px-4 py-3 text-xs text-[#142B38] space-y-2">
              <div className="flex items-center gap-2.5 font-medium">
                <Spinner className="h-4 w-4 shrink-0" />
                <span>{genStage?.label || 'Generating questions with Gemini…'}</span>
                {genStage?.cached && (
                  <span className="ml-auto rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-semibold">
                    Cached transcript
                  </span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-1.5 pt-0.5">
                {[
                  [1, 'Retrieving transcript'],
                  [2, 'Preparing content'],
                  [3, 'Gemini generation'],
                  [4, 'Preparing preview'],
                  [5, 'Completed'],
                ].map(([num, short]) => {
                  const active = (genStage?.stage || 1) === num;
                  const done = (genStage?.stage || 1) > num;
                  return (
                    <div
                      key={num}
                      className={cx(
                        'rounded-lg px-2 py-1 text-[10px] text-center border truncate',
                        done
                          ? 'bg-[#078F91]/15 border-[#078F91]/30 text-[#078F91] font-semibold'
                          : active
                            ? 'bg-white border-[#078F91] text-[#142B38] font-semibold'
                            : 'bg-white/50 border-[#DFECEB] text-[#667984]'
                      )}
                    >
                      {short}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {genError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-700 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{genError}</span>
              </span>
              <button type="button" className="btn-soft btn-sm shrink-0" onClick={generateWithAi}>
                <RefreshCw className="h-3.5 w-3.5" />Retry
              </button>
            </div>
          )}

          <button type="button" className="btn-primary" disabled={gen} onClick={generateWithAi}>
            {gen ? <Spinner className="h-4 w-4 !text-white" /> : <Sparkles className="h-4 w-4" />}
            {gen ? 'Generating Questions…' : 'Generate Questions with Gemini'}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field label="Course">
              <Select value={f.courseId} onChange={set('courseId')} disabled={Boolean(initial) || published}>
                {courses.map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
              </Select>
            </Field>
            <Field label="Chapter">
              <input className="input" value={f.chapterTitle} onChange={set('chapterTitle')} placeholder="e.g. Chapter 1" disabled={published} />
            </Field>
            <Field label="Associate with Lesson Video (Optional)">
              <Select value={f.videoId} onChange={set('videoId')} disabled={published}>
                <option value="">None (Standalone Quiz)</option>
                {courseVideos.map((v) => (
                  <option key={v._id} value={v._id}>{v.title} ({v.chapterTitle})</option>
                ))}
              </Select>
            </Field>
            <Field label="Quiz Title" className="sm:col-span-2">
              <input className="input" value={f.title} onChange={set('title')} placeholder="e.g. Module 1 Assessment" disabled={published} />
            </Field>
            <Field label="Duration (minutes)">
              <input type="number" min="1" className="input" value={f.durationMin} onChange={set('durationMin')} disabled={published} />
            </Field>
            <Field label="Instructions / Description" className="sm:col-span-3">
              <textarea className="input min-h-[68px]" value={f.description} onChange={set('description')} placeholder="Instructions for students…" disabled={published} />
            </Field>
            <Field label={`Total Marks (Questions sum: ${totalMarksComputed})`}>
              <input type="number" min="1" className="input" value={f.maxMarks} onChange={set('maxMarks')} disabled={published} />
            </Field>
            <Field label="Pass Marks">
              <input type="number" min="0" className="input" value={f.passMarks} onChange={set('passMarks')} disabled={published} />
            </Field>
            <Field label="Max Attempts">
              <input type="number" min="1" max="10" className="input" value={f.maxAttempts} onChange={set('maxAttempts')} disabled={published} />
            </Field>
          </div>

          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'questions', label: `Questions (${qs.length})` },
              { id: 'preview', label: 'Preview Quiz' },
            ]}
          />
          {tab === 'questions' ? (
            <QuestionsEditor questions={qs} onChange={setQs} readOnly={published} flexible />
          ) : (
            <QuizPreview questions={qs} />
          )}
        </div>
      )}
    </Modal>
  );
}

/* =========================================================================
   LEGACY VIDEO-QUIZ REVIEW MODAL (FOR EXISTING 5-QUESTION VIDEO QUIZZES)
   ========================================================================= */
function QuizReview({ videoId, initialTab = 'edit', onClose, onChanged }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, run] = useAction(toast);
  const [qs, setQs] = useState(null);
  const [tab, setTab] = useState(initialTab);
  const [totalQuestions, setTotalQuestions] = useState(5);
  const [countInput, setCountInput] = useState('5');
  const [quizMeta, setQuizMeta] = useState({ title: '', description: '', durationMin: 0 });
  const { data, reload } = useApi(() => api.get(`/trainer/videos/${videoId}`), [videoId]);

  useEffect(() => {
    if (data) {
      const initialCount = data.quiz?.questions?.length || 5;
      setQs(
        data.quiz?.questions?.length
          ? data.quiz.questions.map((q) => ({ ...q }))
          : Array.from({ length: initialCount }, () => blankQuestion('single'))
      );
      setTotalQuestions(initialCount);
      setCountInput(String(initialCount));
      setQuizMeta({
        title: data.quiz?.title || `${data.video.title} – Quiz`,
        description: data.quiz?.description || '',
        durationMin: data.quiz?.durationMin || 0,
      });
    }
  }, [data?.video?._id, data?.quiz?._id, data?.quiz?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || !qs) return <Modal open onClose={onClose} title="Video Quiz"><PageLoader /></Modal>;
  const { video, quiz } = data;
  const videoPublished = video.status === 'published';
  const quizPublished = quiz?.status === 'published';
  const passingMarks = Math.max(1, Math.ceil(totalQuestions * 0.8));

  const applyQuestionCount = async (rawVal) => {
    if (quizPublished) return;
    const parsed = Math.max(1, Math.min(100, Math.round(Number(rawVal) || 1)));
    setCountInput(String(parsed));
    if (parsed === qs.length) {
      setTotalQuestions(parsed);
      return;
    }
    if (parsed > qs.length) {
      const extra = Array.from({ length: parsed - qs.length }, () => blankQuestion('single'));
      setQs([...qs, ...extra]);
      setTotalQuestions(parsed);
      return;
    }
    const removed = qs.slice(parsed);
    const hasData = removed.some(
      (q) =>
        (q.text || '').trim().length > 0 ||
        (q.options || []).some((o) => String(o).trim().length > 0) ||
        (q.explanation || '').trim().length > 0
    );
    if (hasData) {
      const ok = await confirm({
        title: 'Reduce total questions?',
        message: `Questions ${parsed + 1} to ${qs.length} contain entered data and will be removed.`,
        confirmLabel: 'Remove questions',
        tone: 'danger',
      });
      if (!ok) {
        setCountInput(String(qs.length));
        setTotalQuestions(qs.length);
        return;
      }
    }
    setQs(qs.slice(0, parsed));
    setTotalQuestions(parsed);
  };

  const handleQuestionsChange = (nextQs) => {
    if (nextQs.length < 1) {
      toast.error('A quiz must have at least 1 question');
      return;
    }
    setQs(nextQs);
    setTotalQuestions(nextQs.length);
    setCountInput(String(nextQs.length));
  };

  const save = async (silent) => {
    if (!quizMeta.title.trim()) { toast.error('Enter a quiz title'); return null; }
    if (qs.length !== totalQuestions) {
      toast.error(`Question count (${qs.length}) must match Total Questions (${totalQuestions}).`);
      return null;
    }
    const err = validateQuestions(qs, totalQuestions);
    if (err) { toast.error(err); return null; }
    const body = {
      title: quizMeta.title.trim(),
      description: quizMeta.description.trim(),
      durationMin: Math.max(0, Number(quizMeta.durationMin) || 0),
      totalQuestions,
      passMarks: passingMarks,
      questions: cleanQuestions(qs),
    };
    const r = await run(
      () => (quiz ? api.put(`/trainer/quizzes/${quiz._id}`, body) : api.post(`/trainer/quizzes/video/${video._id}`, body)),
      silent ? '' : 'Quiz saved as draft'
    );
    if (r) { reload(); onChanged(); }
    return r;
  };
  const publishQuizOnly = async () => {
    const saved = await save(true);
    if (!saved) return;
    const targetQuizId = saved.quiz?._id || quiz?._id;
    const r = await run(() => api.post(`/trainer/quizzes/${targetQuizId}/publish`, { independent: true }), 'Quiz published');
    if (r) { reload(); onChanged(); }
  };
  const unpublishQuizOnly = async () => {
    if (!quiz?._id) return;
    const r = await run(() => api.post(`/trainer/quizzes/${quiz._id}/unpublish`, { independent: true }), 'Quiz unpublished (now draft)');
    if (r) { reload(); onChanged(); }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={quiz ? `Edit Quiz · ${video.title}` : `Add Quiz · ${video.title}`}
      subtitle={`${video.chapterTitle} · Video: ${videoPublished ? 'Published' : 'Draft'} · Quiz: ${quizPublished ? 'Quiz Published' : quiz ? 'Quiz Draft' : 'Quiz Not Added'}`}
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          {tab === 'edit' && (
            <button type="button" className="btn-soft" onClick={() => setTab('preview')}>
              <Eye className="h-4 w-4" />Preview Quiz
            </button>
          )}
          {!quizPublished && (
            <button type="button" className="btn-soft" disabled={busy} onClick={() => save(false)}>Save as Draft</button>
          )}
          {quizPublished ? (
            <button type="button" className="btn-danger" disabled={busy} onClick={unpublishQuizOnly}><EyeOff className="h-4 w-4" />Unpublish Quiz</button>
          ) : (
            <button type="button" className="btn-primary" disabled={busy} onClick={publishQuizOnly}><Rocket className="h-4 w-4" />Publish Quiz</button>
          )}
        </>
      }
    >
      <div className="grid sm:grid-cols-12 gap-3 mb-4">
        <Field label="Quiz Title" className="sm:col-span-6">
          <input
            className="input"
            value={quizMeta.title}
            disabled={quizPublished}
            onChange={(e) => setQuizMeta((s) => ({ ...s, title: e.target.value }))}
            placeholder="e.g. Introduction – Assessment"
          />
        </Field>
        <Field label="Duration (minutes, optional)" className="sm:col-span-3">
          <input
            type="number"
            min="0"
            max="600"
            className="input"
            value={quizMeta.durationMin}
            disabled={quizPublished}
            onChange={(e) => setQuizMeta((s) => ({ ...s, durationMin: Number(e.target.value) }))}
          />
        </Field>
        <Field label="Total Questions" className="sm:col-span-3">
          <input
            type="number"
            min="1"
            max="100"
            className="input"
            value={countInput}
            disabled={quizPublished}
            onChange={(e) => {
              const val = e.target.value;
              setCountInput(val);
              const n = Number(val);
              if (Number.isInteger(n) && n >= 1 && n <= 100 && n >= qs.length) {
                applyQuestionCount(n);
              }
            }}
            onBlur={() => applyQuestionCount(countInput)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyQuestionCount(countInput);
              }
            }}
          />
        </Field>
        <Field label="Quiz Description / Instructions" className="sm:col-span-12">
          <input
            className="input"
            value={quizMeta.description}
            disabled={quizPublished}
            onChange={(e) => setQuizMeta((s) => ({ ...s, description: e.target.value }))}
            placeholder={`Instructions shown to students before starting (${totalQuestions} questions · ${passingMarks}/${totalQuestions} required to pass)`}
          />
        </Field>
      </div>

      <div className="flex flex-wrap gap-2 mb-4 text-xs">
        <Badge tone="brand">Total Questions: {totalQuestions}</Badge>
        <Badge tone="green">Passing Marks: {passingMarks} / {totalQuestions}</Badge>
        <Badge tone="slate">Marks / Question: 1 (Total: {totalQuestions})</Badge>
        <Badge tone={quizPublished ? 'green' : quiz ? 'amber' : 'slate'}>
          {quizPublished ? 'Quiz Published' : quiz ? 'Quiz Draft' : 'Quiz Not Added'}
        </Badge>
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'edit', label: quizPublished ? `Questions (${qs.length})` : `Edit Questions (${qs.length})` },
          { id: 'preview', label: 'Preview Quiz' },
        ]}
      />
      {tab === 'edit' && <QuestionsEditor questions={qs} onChange={handleQuestionsChange} readOnly={quizPublished} fixedCount={totalQuestions} />}
      {tab === 'preview' && (qs.length ? <QuizPreview questions={qs} title={quizMeta.title} passingScore={passingMarks} /> : <EmptyState compact title="Nothing to preview" />)}
    </Modal>
  );
}

/* =========================================================================
   EDIT / REPLACE VIDEO MODAL
   ========================================================================= */
function EditVideo({ video, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({
    title: video.title,
    chapterTitle: video.chapterTitle,
    description: video.description || '',
    durationSec: video.durationSec,
  });
  const [selectedStudentIds, setSelectedStudentIds] = useState(() =>
    Array.isArray(video.assignedStudents)
      ? video.assignedStudents.map((s) => String(s._id || s))
      : []
  );
  const [newFile, setNewFile] = useState(null);
  const [pct, setPct] = useState(0);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  const save = async () => {
    if (selectedStudentIds.length === 0) {
      return toast.error('Select at least one student for this video');
    }
    setBusy(true);
    try {
      await api.patch(`/trainer/videos/${video._id}`, {
        ...f,
        durationSec: Number(f.durationSec) || 60,
        assignedStudents: selectedStudentIds,
      });
      if (newFile) {
        const fd = new FormData();
        fd.append('durationSec', String(Number(f.durationSec) || 60));
        fd.append('video', newFile);
        await upload(`/trainer/videos/${video._id}/file`, fd, setPct);
      }
      toast.success('Video updated');
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e.message || 'Failed to update video');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      size="lg"
      title="Edit Video"
      footer={
        <>
          <button className="btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || selectedStudentIds.length === 0} onClick={save}>
            {busy && <Spinner className="h-4 w-4 !text-white" />}Save Changes
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Lesson Title" className="sm:col-span-2">
            <input className="input" value={f.title} onChange={set('title')} />
          </Field>
          <Field label="Chapter">
            <input className="input" value={f.chapterTitle} onChange={set('chapterTitle')} />
          </Field>
          <Field label="Duration (seconds)">
            <input className="input" type="number" min="1" value={f.durationSec} onChange={set('durationSec')} />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <textarea className="input min-h-[84px]" value={f.description} onChange={set('description')} />
          </Field>
          <Field label="Replace Video File (optional)" className="sm:col-span-2">
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
              className="input !py-2 text-xs"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setNewFile(file);
                const d = await readDuration(file);
                if (d > 0) setF((s) => ({ ...s, durationSec: d }));
              }}
            />
            {busy && newFile && <div className="mt-2"><ProgressBar value={pct} showLabel /></div>}
          </Field>
        </div>

        <StudentAssignmentSelector
          courseId={video.course?._id || video.course}
          selectedIds={selectedStudentIds}
          onChange={setSelectedStudentIds}
          disabled={busy}
        />
      </div>
    </Modal>
  );
}

/* =========================================================================
   ASSOCIATE EXISTING QUIZ WITH EXISTING VIDEO MODAL
   ========================================================================= */
function AssociateQuizModal({ quiz, videos, onClose, onSaved }) {
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const sameCourseVideos = videos.filter((v) => String(v.course?._id || v.course) === String(quiz.course?._id || quiz.course));
  const [videoId, setVideoId] = useState(quiz.video?._id || quiz.video || '');

  const save = async () => {
    const r = await run(
      () => api.patch(`/trainer/quizzes/${quiz._id}/associate`, { videoId: videoId || null }),
      videoId ? 'Quiz associated with lesson video' : 'Quiz unlinked from lesson video'
    );
    if (r) {
      onSaved();
      onClose();
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Associate Quiz with Lesson"
      subtitle={quiz.title}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy} onClick={save}>Save Association</button>
        </>
      }
    >
      <Field label="Lesson Video (same course)">
        <Select value={videoId} onChange={(e) => setVideoId(e.target.value)}>
          <option value="">None (Standalone Quiz)</option>
          {sameCourseVideos.map((v) => (
            <option key={v._id} value={v._id}>{v.title} — {v.chapterTitle}</option>
          ))}
        </Select>
      </Field>
    </Modal>
  );
}

/* =========================================================================
   MAIN PAGE: TRAINER VIDEOS & QUIZZES
   ========================================================================= */
export default function Videos() {
  const toast = useToast();
  const confirm = useConfirm();
  const { user } = useAuth();
  const [course, setCourse] = useState('');
  const [chapter, setChapter] = useState('');
  const [status, setStatus] = useState('');
  const [modal, setModal] = useState(null);

  const courses = useApi(() => api.get('/trainer/courses'), []);
  const { data, setData, loading, error, reload, refresh } = useApi(
    () => api.get('/trainer/videos', { course, status }),
    [course, status],
    { events: ['quiz:generation', 'video:transcript', 'progress:update', 'video:new', 'video:deleted', 'video:changed'] }
  );
  const quizzesApi = useApi(
    () => api.get('/trainer/quizzes', { course, status }),
    [course, status],
    { events: ['quiz:published', 'quiz:generation'] }
  );
  const specialVideosApi = useApi(
    () => api.get('/trainer/videos/special-received', { course }),
    [course],
    { events: ['special-video:received', 'video:published', 'quiz:published', 'video:deleted'] }
  );
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const cl = courses.data?.items || [];
  const allVideos = data?.items || [];
  const allQuizzes = quizzesApi.data?.items || [];
  const specialVideos = specialVideosApi.data?.items || [];

  const chapters = useMemo(() => {
    const set = new Set();
    allVideos.forEach((v) => v.chapterTitle && set.add(v.chapterTitle));
    allQuizzes.forEach((q) => (q.chapterTitle || q.video?.chapterTitle) && set.add(q.chapterTitle || q.video?.chapterTitle));
    return [...set].sort();
  }, [allVideos, allQuizzes]);

  const filteredVideos = useMemo(
    () => (chapter ? allVideos.filter((v) => v.chapterTitle === chapter) : allVideos),
    [allVideos, chapter]
  );

  const filteredQuizzes = useMemo(
    () => (chapter ? allQuizzes.filter((q) => (q.chapterTitle || q.video?.chapterTitle) === chapter) : allQuizzes),
    [allQuizzes, chapter]
  );

  const canUpload = cl.length > 0 || Boolean(user?.canUploadWithoutTeam);

  const groupedVideos = useMemo(() => {
    const m = new Map();
    filteredVideos.forEach((v) => {
      const k = v.course?._id;
      if (!m.has(k)) m.set(k, { course: v.course, chapters: new Map() });
      const g = m.get(k);
      if (!g.chapters.has(v.chapterTitle)) g.chapters.set(v.chapterTitle, []);
      g.chapters.get(v.chapterTitle).push(v);
    });
    return [...m.values()];
  }, [filteredVideos]);

  const reloadAll = () => {
    refresh();
    quizzesApi.refresh();
    specialVideosApi.refresh();
  };

  const act = async (fn, ok) => {
    try {
      await fn();
      if (ok) toast.success(ok);
      reloadAll();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const confirmDeleteVideo = async (v, courseTitle) => {
    if (await confirm({
      title: `Delete “${v.title}”?`,
      message: `The video file and student watch progress will be permanently removed.\n\nCourse: ${courseTitle || ''} · Duration: ${duration(v.durationSec)}`,
      confirmLabel: 'Delete video',
      tone: 'danger',
    })) {
      try {
        setData((prev) => (prev ? { ...prev, items: (prev.items || []).filter((item) => item._id !== v._id) } : prev));
        await api.del(`/trainer/videos/${v._id}`);
        toast.success(`“${v.title}” deleted`);
        reloadAll();
      } catch (e) {
        toast.error(e.message || 'Failed to delete video');
        reload();
      }
    }
  };

  const confirmDeleteQuiz = async (q) => {
    if (await confirm({
      title: `Delete quiz “${q.title}”?`,
      message: 'This quiz and its student attempts will be permanently deleted. Any linked video will remain intact.',
      confirmLabel: 'Delete quiz',
      tone: 'danger',
    })) {
      await act(() => api.del(`/trainer/quizzes/${q._id}`), `“${q.title}” deleted`);
    }
  };

  const openEditQuiz = async (q) => {
    try {
      const r = await api.get(`/trainer/quizzes/${q._id}`);
      setModal({ type: 'uploadQuiz', quiz: r.quiz });
    } catch (e) {
      toast.error(e.message);
    }
  };

  const openPreviewQuiz = async (q) => {
    try {
      const r = await api.get(`/trainer/quizzes/${q._id}`);
      setModal({ type: 'previewQuiz', quiz: r.quiz });
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Videos & Quizzes"
        subtitle="Upload lesson videos and create quizzes independently — publish each on its own schedule."
        actions={
          <>
            <Select className="w-44" value={course} onChange={(e) => { setCourse(e.target.value); setChapter(''); }}>
              <option value="">All courses</option>
              {cl.map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
            </Select>
            <Select className="w-40" value={chapter} onChange={(e) => setChapter(e.target.value)}>
              <option value="">All chapters</option>
              {chapters.map((ch) => <option key={ch} value={ch}>{ch}</option>)}
            </Select>
            <Select className="w-36" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All status</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
            </Select>
            <button type="button" className="btn-primary" disabled={!canUpload} onClick={() => setModal({ type: 'uploadVideo' })}>
              <Upload className="h-4 w-4" />Upload Video
            </button>
          </>
        }
      />

      {/* SECTION 0: VIDEOS RECEIVED FROM SPECIAL UPLOADER */}
      <SectionCard
        title="Videos Received from Special Uploader"
        subtitle={`${specialVideos.length} video${specialVideos.length === 1 ? '' : 's'} received for your assigned courses`}
        accent="teal"
        bodyClass="p-0"
      >
        {specialVideos.length === 0 ? (
          <div className="p-6">
            <EmptyState
              compact
              title="No videos received from Special Uploader yet"
              text="When Sakthiganesh uploads a video to one of your assigned courses, it will appear here for review, quiz creation, and publishing."
            />
          </div>
        ) : (
          <ul className="divide-y divide-[#DFECEB]">
            {specialVideos.map((v) => (
              <li key={v._id} className="px-5 py-3.5 flex flex-wrap items-center gap-x-4 gap-y-2.5 hover:bg-[#F1FAF9] transition">
                <button
                  type="button"
                  onClick={() => setModal({ type: 'previewVideo', video: v })}
                  className="h-11 w-16 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 grid place-items-center shrink-0 hover:bg-blue-600 hover:text-white transition cursor-pointer"
                  title="Preview video"
                >
                  <Film className="h-5 w-5" />
                </button>
                <div className="min-w-[220px] flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-[#142B38]">{v.title}</p>
                    <Badge tone="blue">#{v.sequence}</Badge>
                    {v.uploadedByName && <Badge tone="slate">From {v.uploadedByName}</Badge>}
                  </div>
                  <p className="text-xs text-[#667984] mt-0.5">
                    {v.course?.title} · {v.chapterTitle} · {duration(v.durationSec)} · Uploaded {fmtDate(v.createdAt)}
                  </p>
                  {v.description && <p className="text-xs text-[#8CA0AB] line-clamp-1 mt-0.5">{v.description}</p>}
                  {v.rejectionReason && <p className="text-xs text-rose-600 mt-0.5">Rejection reason: {v.rejectionReason}</p>}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <StatusBadge status={v.specialStatus || v.status} />
                  {v.quiz ? (
                    <Badge tone={v.quiz.status === 'published' ? 'green' : 'amber'}>
                      Quiz ({v.quiz.questionCount}/5)
                    </Badge>
                  ) : (
                    <Badge tone="slate">Quiz Not Added</Badge>
                  )}
                </div>
                <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                  <button type="button" className="btn-ghost btn-sm !px-2" title="Move up" onClick={() => act(() => api.post(`/trainer/videos/${v._id}/move`, { direction: 'up' }))}>
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className="btn-ghost btn-sm !px-2" title="Move down" onClick={() => act(() => api.post(`/trainer/videos/${v._id}/move`, { direction: 'down' }))}>
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className="btn-soft btn-sm" onClick={() => setModal({ type: 'previewVideo', video: v })}>
                    <Eye className="h-3.5 w-3.5" />Preview
                  </button>
                  {v.specialStatus === 'AWAITING_TRAINER_REVIEW' && (
                    <>
                      <button type="button" className="btn-soft btn-sm text-emerald-700" onClick={() => act(() => api.post(`/trainer/videos/${v._id}/approve`), 'Video approved')}>
                        <CheckCircle2 className="h-3.5 w-3.5" />Approve
                      </button>
                      <button type="button" className="btn-ghost btn-sm text-rose-600" onClick={() => { setRejectTarget(v); setRejectReason(''); }}>
                        <X className="h-3.5 w-3.5" />Reject
                      </button>
                    </>
                  )}
                  <button type="button" className="btn-soft btn-sm" onClick={() => setModal({ type: 'quizReview', video: v, initialTab: 'edit' })}>
                    <Plus className="h-3.5 w-3.5" />{v.quiz ? 'Edit Quiz' : 'Add Quiz'}
                  </button>
                  {v.status === 'published' ? (
                    <button type="button" className="btn-ghost btn-sm" onClick={() => act(() => api.post(`/trainer/videos/${v._id}/unpublish`, { independent: !v.quiz }), 'Video unpublished')}>
                      <EyeOff className="h-3.5 w-3.5" />Unpublish
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      onClick={() => {
                        if (!Array.isArray(v.assignedStudents) || v.assignedStudents.length === 0) {
                          toast.info('Select at least one student to assign before publishing.');
                          setModal({ type: 'editVideo', video: v });
                          return;
                        }
                        act(() => api.post(`/trainer/videos/${v._id}/publish`, { independent: !v.quiz }), 'Published to students');
                      }}
                    >
                      <Rocket className="h-3.5 w-3.5" />Publish
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      {rejectTarget && (
        <Modal
          open
          onClose={() => setRejectTarget(null)}
          title={`Reject "${rejectTarget.title}"`}
          subtitle="Provide feedback for Sakthiganesh explaining why this video was rejected."
          footer={
            <>
              <button type="button" className="btn-ghost" onClick={() => setRejectTarget(null)}>Cancel</button>
              <button
                type="button"
                className="btn-primary bg-rose-600 hover:bg-rose-700"
                onClick={async () => {
                  if (rejectReason.trim().length < 2) return toast.error('Enter a reason for rejection');
                  await act(() => api.post(`/trainer/videos/${rejectTarget._id}/reject`, { reason: rejectReason.trim() }), 'Video rejected');
                  setRejectTarget(null);
                }}
              >
                Confirm Reject
              </button>
            </>
          }
        >
          <textarea
            className="input min-h-[90px]"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="e.g. Audio is out of sync after 12:00, please re-upload."
          />
        </Modal>
      )}

      {/* SECTION 1: VIDEOS */}
      <SectionCard
        title="Videos"
        subtitle={`${filteredVideos.length} lesson video${filteredVideos.length === 1 ? '' : 's'}`}
        accent="purple"
        bodyClass="p-0"
      >
        {loading && !data ? (
          <div className="p-6"><PageLoader /></div>
        ) : !groupedVideos.length ? (
          <div className="p-6">
            <EmptyState
              compact
              title="No videos yet"
              text={canUpload ? 'Upload a lesson video independently using Upload Video.' : 'You have no assigned courses yet.'}
              action={canUpload ? <button className="btn-primary" onClick={() => setModal({ type: 'uploadVideo' })}><Upload className="h-4 w-4" />Upload Video</button> : null}
            />
          </div>
        ) : (
          <div className="divide-y divide-[#DFECEB]">
            {groupedVideos.map((g) => (
              <div key={g.course?._id}>
                <div className="px-5 py-2.5 bg-[#E6F5F4]/60 border-b border-[#DFECEB] flex items-center justify-between">
                  <span className="font-bold text-sm text-[#142B38]">{g.course?.title}</span>
                  <span className="text-xs text-[#667984]">{[...g.chapters.values()].flat().length} videos</span>
                </div>
                {[...g.chapters.entries()].map(([ch, vids]) => (
                  <div key={ch}>
                    <p className="px-5 pt-3.5 pb-1.5 text-xs font-bold uppercase tracking-wider text-[#078F91]">{ch}</p>
                    <ul className="divide-y divide-[#DFECEB]">
                      {vids.map((v) => (
                        <li key={v._id} className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-2 hover:bg-[#F1FAF9] transition">
                          <button
                            type="button"
                            onClick={() => setModal({ type: 'previewVideo', video: v })}
                            className="h-11 w-16 rounded-xl bg-[#E9F7F6] border border-[#078F91]/25 text-[#078F91] grid place-items-center shrink-0 hover:bg-[#078F91] hover:text-white transition cursor-pointer"
                            title="Preview video"
                          >
                            <Film className="h-5 w-5" />
                          </button>
                          <div className="min-w-[200px] flex-1">
                            <p className="font-semibold text-[#142B38] truncate">{v.title}</p>
                            <p className="text-xs text-[#667984]">
                              {g.course?.title} · {v.chapterTitle} · {duration(v.durationSec)} · {bytes(v.file?.size)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <StatusBadge status={v.status} />
                            <Badge tone="teal">
                              <Users className="h-3 w-3" />
                              {Array.isArray(v.assignedStudents)
                                ? `${v.assignedStudents.length} student${v.assignedStudents.length === 1 ? '' : 's'}`
                                : 'All enrolled'}
                            </Badge>
                            {v.quiz ? (
                              <Badge tone={v.quiz.status === 'published' ? 'green' : 'amber'}>
                                {v.quiz.status === 'published' ? 'Quiz Published' : 'Quiz Draft'}
                              </Badge>
                            ) : (
                              <Badge tone="slate">Quiz Not Added</Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                            <button type="button" className="btn-ghost btn-sm !px-2" title="Preview video" onClick={() => setModal({ type: 'previewVideo', video: v })}>
                              <Eye className="h-4 w-4" />
                            </button>
                            {!v.quiz ? (
                              <button type="button" className="btn-soft btn-sm" onClick={() => setModal({ type: 'quizReview', video: v, initialTab: 'edit' })}>
                                <Plus className="h-3.5 w-3.5" />Add Quiz
                              </button>
                            ) : (
                              <>
                                <button type="button" className="btn-soft btn-sm" onClick={() => setModal({ type: 'quizReview', video: v, initialTab: 'edit' })}>
                                  <ListChecks className="h-3.5 w-3.5" />Edit Quiz
                                </button>
                                <button type="button" className="btn-ghost btn-sm" onClick={() => setModal({ type: 'quizReview', video: v, initialTab: 'preview' })}>
                                  <Eye className="h-3.5 w-3.5" />Preview Quiz
                                </button>
                              </>
                            )}
                            {v.status === 'published' ? (
                              <button type="button" className="btn-ghost btn-sm" onClick={() => act(() => api.post(`/trainer/videos/${v._id}/unpublish`, { independent: true }), 'Video unpublished')}>
                                <EyeOff className="h-3.5 w-3.5" />Unpublish Video
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn-primary btn-sm"
                                onClick={() => {
                                  if (!Array.isArray(v.assignedStudents) || v.assignedStudents.length === 0) {
                                    toast.info('Select at least one student to assign before publishing.');
                                    setModal({ type: 'editVideo', video: v });
                                    return;
                                  }
                                  act(() => api.post(`/trainer/videos/${v._id}/publish`, { independent: true }), 'Video published');
                                }}
                              >
                                <Rocket className="h-3.5 w-3.5" />Publish Video
                              </button>
                            )}
                            <button type="button" className="btn-ghost btn-sm !px-2.5" onClick={() => setModal({ type: 'editVideo', video: v })}>
                              <Pencil className="h-4 w-4" /><span className="hidden sm:inline">Edit</span>
                            </button>
                            <button type="button" className="btn-danger btn-sm !px-2.5" onClick={() => confirmDeleteVideo(v, g.course?.title)}>
                              <Trash2 className="h-4 w-4" /><span className="hidden sm:inline">Delete</span>
                            </button>
                            <Menu width="w-44" trigger={() => <button type="button" className="btn-ghost btn-sm !px-2" aria-label="More options">⋯</button>}>
                              <MenuItem icon={ArrowUp} onClick={() => act(() => api.post(`/trainer/videos/${v._id}/move`, { direction: 'up' }))}>Move earlier</MenuItem>
                              <MenuItem icon={ArrowDown} onClick={() => act(() => api.post(`/trainer/videos/${v._id}/move`, { direction: 'down' }))}>Move later</MenuItem>
                              <MenuItem icon={Trash2} danger onClick={() => confirmDeleteVideo(v, g.course?.title)}>Delete</MenuItem>
                            </Menu>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* MODALS */}
      {modal?.type === 'uploadVideo' && (
        <UploadVideoModal courses={cl} defaultCourse={course} onClose={() => setModal(null)} onDone={reloadAll} />
      )}
      {modal?.type === 'uploadQuiz' && (
        <UploadQuizModal initial={modal.quiz} courses={cl} defaultCourse={course} onClose={() => setModal(null)} onSaved={reloadAll} />
      )}
      {modal?.type === 'quizReview' && (
        <QuizReview videoId={modal.video._id} initialTab={modal.initialTab || 'edit'} onClose={() => setModal(null)} onChanged={reloadAll} />
      )}
      {modal?.type === 'editVideo' && (
        <EditVideo video={modal.video} onClose={() => setModal(null)} onSaved={reloadAll} />
      )}
      {modal?.type === 'associateQuiz' && (
        <AssociateQuizModal quiz={modal.quiz} videos={allVideos} onClose={() => setModal(null)} onSaved={reloadAll} />
      )}
      <Modal open={modal?.type === 'previewVideo'} onClose={() => setModal(null)} size="lg" title={modal?.video?.title} footer={<button className="btn-primary" onClick={() => setModal(null)}>Close</button>}>
        {modal?.type === 'previewVideo' && (
          <div className="space-y-3">
            <video className="w-full rounded-xl bg-black aspect-video shadow-md" controls autoPlay src={mediaUrl(`/api/videos/${modal.video._id}/stream`)} />
            <div className="flex items-center justify-between text-xs text-[#667984] px-1">
              <span>{modal.video.chapterTitle}</span>
              <span>{duration(modal.video.durationSec)} · {bytes(modal.video.file?.size)}</span>
            </div>
          </div>
        )}
      </Modal>
      <Modal open={modal?.type === 'previewQuiz'} onClose={() => setModal(null)} size="xl" title={modal?.quiz?.title} footer={<button className="btn-primary" onClick={() => setModal(null)}>Close</button>}>
        {modal?.type === 'previewQuiz' && (
          modal.quiz.questions?.length ? <QuizPreview questions={modal.quiz.questions} /> : <EmptyState compact title="No questions in this quiz" />
        )}
      </Modal>
    </div>
  );
}
