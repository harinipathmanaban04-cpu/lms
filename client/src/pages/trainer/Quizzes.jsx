import { useEffect, useState, useRef } from 'react';
import {
  Plus,
  Sparkles,
  Rocket,
  EyeOff,
  Pencil,
  Trash2,
  Eye,
  FileText,
  ListChecks,
  Upload,
  Download,
  ExternalLink,
  Users,
  CheckCircle2,
  Clock,
  AlertCircle,
  RotateCcw,
  X,
  LayoutGrid,
  List,
} from 'lucide-react';
import { api, upload, mediaUrl } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import {
  PageHeader,
  SectionCard,
  DataTable,
  Tabs,
  Modal,
  Field,
  Select,
  StatusBadge,
  Badge,
  EmptyState,
  PageLoader,
  Spinner,
  Avatar,
  useConfirm,
  useAction,
  Check2,
  cx,
} from '../../components/ui.jsx';
import { QuestionsEditor, QuizPreview, blankQuestion, validateQuestions, cleanQuestions } from '../../components/QuizEditor.jsx';
import { fmtDateTime, toLocalInput, bytes } from '../../utils/format.js';

/* =========================================================================
   QUIZ EDITOR (WEEKLY QUIZ)
   ========================================================================= */
function WeeklyEditor({ initial, courses, onClose, onSaved }) {
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const [gen, setGen] = useState(false);
  const [genError, setGenError] = useState(null);
  const genRef = useRef(false);
  const [tab, setTab] = useState('settings');
  const [f, setF] = useState({
    courseId: initial?.course?._id || initial?.course || courses[0]?._id || '',
    title: initial?.title || '',
    description: initial?.description || '',
    chapterTitle: initial?.chapterTitle || '',
    week: initial?.week || 1,
    durationMin: initial?.durationMin || 20,
    maxMarks: initial?.maxMarks || 10,
    passMarks: initial?.passMarks || 4,
    maxAttempts: initial?.maxAttempts || 1,
    targetType: initial?.targetType || 'all',
    assignedStudentIds: initial?.assignedStudents?.map((s) => (typeof s === 'object' ? s._id : s)) || [],
    randomizeQuestions: Boolean(initial?.randomizeQuestions),
    displayResultsImmediate: initial?.displayResultsImmediate !== undefined ? Boolean(initial.displayResultsImmediate) : true,
    availableFrom: initial?.availableFrom ? toLocalInput(initial.availableFrom) : '',
    availableTo: initial?.availableTo ? toLocalInput(initial.availableTo) : '',
  });
  const [qs, setQs] = useState(initial?.questions?.map((q) => ({ ...q })) || []);
  const [g, setG] = useState({ topic: '', count: 10, videoIds: [] });
  const [studentSearch, setStudentSearch] = useState('');

  const vids = useApi(() => api.get('/trainer/videos', { course: f.courseId }), [f.courseId]);
  const courseDetail = useApi(() => (f.courseId ? api.get(`/trainer/courses/${f.courseId}`) : Promise.resolve(null)), [f.courseId]);
  const courseStudents = courseDetail.data?.students || [];
  const courseVideos = vids.data?.items || [];
  const chapters = [...new Set(courseVideos.map((v) => v.chapterTitle).filter(Boolean))];

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setBool = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.checked }));
  const published = initial?.status === 'published';

  const toggleStudent = (sid) => {
    setF((s) => ({
      ...s,
      assignedStudentIds: s.assignedStudentIds.includes(sid)
        ? s.assignedStudentIds.filter((x) => x !== sid)
        : [...s.assignedStudentIds, sid],
    }));
  };

  const selectAllStudents = () => {
    setF((s) => ({ ...s, assignedStudentIds: courseStudents.map((st) => st._id) }));
  };

  const deselectAllStudents = () => {
    setF((s) => ({ ...s, assignedStudentIds: [] }));
  };

  const body = () => ({
    title: f.title.trim(),
    description: f.description.trim(),
    chapterTitle: f.chapterTitle.trim(),
    week: Number(f.week),
    durationMin: Number(f.durationMin),
    maxMarks: Number(f.maxMarks),
    passMarks: Number(f.passMarks),
    maxAttempts: Number(f.maxAttempts),
    targetType: f.targetType,
    assignedStudentIds: f.targetType === 'students' ? f.assignedStudentIds : [],
    randomizeQuestions: f.randomizeQuestions,
    displayResultsImmediate: f.displayResultsImmediate,
    availableFrom: f.availableFrom ? new Date(f.availableFrom).toISOString() : null,
    availableTo: f.availableTo ? new Date(f.availableTo).toISOString() : null,
    questions: cleanQuestions(qs, true),
  });

  const check = () => {
    if (f.title.trim().length < 2) return 'Enter a quiz title';
    if (Number(f.passMarks) > Number(f.maxMarks)) return 'Pass marks cannot exceed maximum marks';
    if (f.targetType === 'students' && !f.assignedStudentIds.length) return 'Select at least one student or choose all students';
    return qs.length ? validateQuestions(qs) : '';
  };

  const save = async (publish) => {
    const err = check();
    if (err) return toast.error(err);
    if (publish && !qs.length) return toast.error('Add questions before publishing');
    const r = await run(async () => {
      const res = initial
        ? await api.put(`/trainer/quizzes/${initial._id}`, body())
        : await api.post('/trainer/quizzes/weekly', { courseId: f.courseId, ...body() });
      if (publish) await api.post(`/trainer/quizzes/${res.quiz._id}/publish`);
      return res;
    }, publish ? 'Quiz published to assigned students' : 'Quiz saved as draft');
    if (r) {
      onSaved();
      onClose();
    }
  };

  const generate = async () => {
    if (genRef.current || gen || published) return;
    if (!g.topic.trim() && !g.videoIds.length) {
      toast.error('Enter topic instructions or select at least one lesson');
      return;
    }
    genRef.current = true;
    setGen(true);
    setGenError(null);
    try {
      const r = await api.post('/trainer/quizzes/generate', {
        courseId: f.courseId,
        topic: g.topic,
        count: Number(g.count),
        videoIds: g.videoIds,
      });
      setQs((q) => [...q, ...r.questions.map((x) => ({ ...x }))]);
      toast.success(`${r.questions.length} questions generated successfully. Review them before saving.`);
      setTab('questions');
    } catch (e) {
      const msg = e?.message || 'Failed to generate questions. Please verify your connection or try again.';
      setGenError(msg);
      toast.error(msg);
    } finally {
      genRef.current = false;
      setGen(false);
    }
  };

  const filteredStudents = courseStudents.filter(
    (st) =>
      st.name?.toLowerCase().includes(studentSearch.toLowerCase()) ||
      st.email?.toLowerCase().includes(studentSearch.toLowerCase())
  );

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={initial ? 'Edit weekly quiz' : 'New weekly quiz'}
      footer={
        published ? (
          <button className="btn-primary" onClick={onClose}>Close</button>
        ) : (
          <>
            <button className="btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn-ghost" disabled={busy} onClick={() => save(false)}>Save draft</button>
            <button className="btn-primary" disabled={busy} onClick={() => save(true)}>
              <Rocket className="h-4 w-4" />Publish
            </button>
          </>
        )
      }
    >
      {published && <div className="rounded-xl bg-emerald-50 text-emerald-800 px-4 py-3 text-sm mb-4">Published quizzes are read-only. Unpublish the quiz from the list to edit it.</div>}
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'settings', label: 'Settings' }, { id: 'questions', label: 'Questions', count: qs.length }, { id: 'gemini', label: 'Generate with Gemini' }, { id: 'preview', label: 'Preview' }]} />
      {tab === 'settings' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Course" className="sm:col-span-2">
              <Select value={f.courseId} onChange={set('courseId')} disabled={Boolean(initial)}>
                {courses.map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
              </Select>
            </Field>
            <Field label="Week"><input className="input" type="number" min="1" value={f.week} onChange={set('week')} disabled={published} /></Field>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Quiz title" className="sm:col-span-2">
              <input className="input" value={f.title} onChange={set('title')} disabled={published} placeholder="e.g. Week 1 – Solar fundamentals" />
            </Field>
            <Field label="Chapter / Module (optional)">
              {chapters.length > 0 ? (
                <Select value={f.chapterTitle} onChange={set('chapterTitle')} disabled={published}>
                  <option value="">Select chapter...</option>
                  {chapters.map((ch, i) => <option key={i} value={ch}>{ch}</option>)}
                </Select>
              ) : (
                <input className="input" value={f.chapterTitle} onChange={set('chapterTitle')} disabled={published} placeholder="e.g. Chapter 1" />
              )}
            </Field>
          </div>

          <Field label="Description (optional)">
            <textarea className="input min-h-[60px]" value={f.description} onChange={set('description')} disabled={published} placeholder="Brief description or learning objectives for this quiz..." />
          </Field>

          <div className="grid sm:grid-cols-4 gap-4">
            <Field label="Duration (minutes)"><input className="input" type="number" min="1" value={f.durationMin} onChange={set('durationMin')} disabled={published} /></Field>
            <Field label="Maximum marks"><input className="input" type="number" min="1" value={f.maxMarks} onChange={set('maxMarks')} disabled={published} /></Field>
            <Field label="Pass marks"><input className="input" type="number" min="0" value={f.passMarks} onChange={set('passMarks')} disabled={published} /></Field>
            <Field label="Attempts allowed"><input className="input" type="number" min="1" max="10" value={f.maxAttempts} onChange={set('maxAttempts')} disabled={published} /></Field>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Available from"><input className="input" type="datetime-local" value={f.availableFrom} onChange={set('availableFrom')} disabled={published} /></Field>
            <Field label="Available until"><input className="input" type="datetime-local" value={f.availableTo} onChange={set('availableTo')} disabled={published} /></Field>
          </div>

          {/* Student Targeting */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#526B78] block mb-1.5">Assign Quiz To</label>
            <div className="flex gap-4 mb-2">
              <label className="flex items-center gap-2 text-sm text-[#142C3A] cursor-pointer">
                <input type="radio" name="quizTargetType" checked={f.targetType === 'all'} onChange={() => setF((s) => ({ ...s, targetType: 'all' }))} disabled={published} />
                <span>All enrolled students in course ({courseStudents.length})</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-[#142C3A] cursor-pointer">
                <input type="radio" name="quizTargetType" checked={f.targetType === 'students'} onChange={() => setF((s) => ({ ...s, targetType: 'students' }))} disabled={published} />
                <span>Select specific students ({f.assignedStudentIds.length} selected)</span>
              </label>
            </div>

            {f.targetType === 'students' && (
              <div className="border border-[#DFECEB] rounded-xl p-3 bg-[#F1FAF9] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    className="input text-xs py-1.5 flex-1"
                    placeholder="Search students by name or email..."
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                  />
                  <div className="flex gap-1.5">
                    <button type="button" className="btn-soft btn-sm text-xs py-1" onClick={selectAllStudents} disabled={published}>Select All</button>
                    <button type="button" className="btn-ghost btn-sm text-xs py-1" onClick={deselectAllStudents} disabled={published}>Deselect All</button>
                  </div>
                </div>
                <div className="max-h-36 overflow-y-auto scroll-thin divide-y divide-[#DFECEB] border-t border-[#DFECEB]">
                  {filteredStudents.map((st) => (
                    <label key={st._id} className="flex items-center justify-between py-1.5 px-2 hover:bg-[#E6F5F4] rounded cursor-pointer text-sm text-[#142B38]">
                      <span className="truncate">{st.name} <span className="text-xs text-[#667984]">({st.email})</span></span>
                      <input type="checkbox" checked={f.assignedStudentIds.includes(st._id)} onChange={() => toggleStudent(st._id)} disabled={published} />
                    </label>
                  ))}
                  {!filteredStudents.length && <p className="text-xs text-[#667984] p-2 text-center">No students found.</p>}
                </div>
              </div>
            )}
          </div>

          {/* Additional Options */}
          <div className="flex flex-wrap gap-6 pt-2 border-t border-[#DFECEB]">
            <label className="flex items-center gap-2 text-sm text-[#142B38] cursor-pointer">
              <input type="checkbox" checked={f.randomizeQuestions} onChange={setBool('randomizeQuestions')} disabled={published} className="rounded text-[#078F91]" />
              <span>Randomize question order for each attempt</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-[#142C3A] cursor-pointer">
              <input type="checkbox" checked={f.displayResultsImmediate} onChange={setBool('displayResultsImmediate')} disabled={published} className="rounded text-purple-600" />
              <span>Show score and review immediately after submission</span>
            </label>
          </div>
        </div>
      )}
      {tab === 'questions' && (qs.length ? <QuestionsEditor questions={qs} onChange={setQs} readOnly={published} flexible /> : <EmptyState compact title="No questions yet" text="Write them manually or generate them with Gemini." action={<button className="btn-soft" onClick={() => setQs([blankQuestion()])}><Plus className="h-4 w-4" />Add first question</button>} />)}
      {tab === 'gemini' && (
        <div className="space-y-4 max-w-2xl">
          <p className="text-sm text-slate-600">
            Gemini writes questions from the topic and lesson transcripts. Generated questions can be edited or deleted before saving.
          </p>

          {gen && (
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 flex items-center gap-3 animate-pulse">
              <Spinner className="h-5 w-5 text-primary shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#142C3A]">Gemini is generating your questions...</p>
                <p className="text-xs text-[#647681] mt-0.5">Analyzing topic instructions and selected lesson content. This usually takes just a few seconds.</p>
              </div>
            </div>
          )}

          {genError && !gen && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 p-4 flex items-start justify-between gap-3 text-rose-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-red-800">Question generation failed</p>
                  <p className="text-xs text-red-700 mt-0.5">{genError}</p>
                  <p className="text-xs text-slate-500 mt-1">Your topic and lesson selections have been preserved. You can safely retry.</p>
                </div>
              </div>
              <button
                type="button"
                className="btn-soft text-xs py-1 px-2.5 shrink-0"
                onClick={generate}
              >
                Retry
              </button>
            </div>
          )}

          <Field label="Topic / instructions">
            <textarea
              className="input min-h-[90px]"
              value={g.topic}
              onChange={(e) => {
                setGenError(null);
                setG((s) => ({ ...s, topic: e.target.value }));
              }}
              disabled={gen || published}
              placeholder="e.g. Chapters 1–3: panel types, inverter basics, safety"
            />
          </Field>
          <Field label="Base questions on these lessons (optional)">
            <div className="border border-[#DFECEB] rounded-xl max-h-44 overflow-y-auto scroll-thin divide-y divide-[#DFECEB] bg-white">
              {(vids.data?.items || []).map((v) => (
                <div key={v._id} className="px-3.5 py-2.5 hover:bg-[#E9F7F6]/50 transition">
                  <Check2
                    checked={g.videoIds.includes(v._id)}
                    disabled={gen || published}
                    onChange={(c) => {
                      setGenError(null);
                      setG((s) => ({ ...s, videoIds: c ? [...s.videoIds, v._id] : s.videoIds.filter((x) => x !== v._id) }));
                    }}
                    label={`${v.chapterTitle} — ${v.title}`}
                  />
                </div>
              ))}
              {!vids.data?.items?.length && <p className="p-4 text-sm text-[#667984]">No videos in this course yet.</p>}
            </div>
          </Field>
          <Field label="Number of questions">
            <input
              className="input w-28"
              type="number"
              min="3"
              max="30"
              disabled={gen || published}
              value={g.count}
              onChange={(e) => {
                setGenError(null);
                setG((s) => ({ ...s, count: e.target.value }));
              }}
            />
          </Field>
          <div className="flex items-center gap-3 pt-1">
            <button className="btn-primary" disabled={gen || published} onClick={generate}>
              {gen ? <Spinner className="h-4 w-4 !text-white" /> : <Sparkles className="h-4 w-4" />}
              {gen ? 'Gemini is generating...' : 'Generate questions'}
            </button>
            {gen && <span className="text-xs text-slate-500">Formulating questions...</span>}
          </div>
        </div>
      )}
      {tab === 'preview' && (qs.length ? <QuizPreview questions={qs} /> : <EmptyState compact title="Nothing to preview" />)}
    </Modal>
  );
}

/* =========================================================================
   ASSIGNMENT EDITOR (CREATE / EDIT)
   ========================================================================= */
function AssignmentEditor({ initial, courses, onClose, onSaved }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [courseId, setCourseId] = useState(initial?.course?._id || initial?.course || courses[0]?._id || '');
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [chapterTitle, setChapterTitle] = useState(initial?.chapterTitle || '');
  const [instructions, setInstructions] = useState(initial?.instructions || '');
  const [deadline, setDeadline] = useState(initial?.deadline ? toLocalInput(initial.deadline) : '');
  const [maxMarks, setMaxMarks] = useState(initial?.maxMarks || 100);
  const [passingMarks, setPassingMarks] = useState(initial?.passingMarks || 40);
  const [targetType, setTargetType] = useState(initial?.targetType || 'all');
  const [assignedStudentIds, setAssignedStudentIds] = useState(
    initial?.assignedStudents?.map((s) => (typeof s === 'object' ? s._id : s)) || []
  );
  const [allowedFormats, setAllowedFormats] = useState(initial?.allowedFormats || ['file', 'link', 'text']);
  const [allowResubmission, setAllowResubmission] = useState(
    initial?.allowResubmission !== undefined ? Boolean(initial.allowResubmission) : true
  );
  const [allowLateSubmission, setAllowLateSubmission] = useState(Boolean(initial?.allowLateSubmission));
  const [studentSearch, setStudentSearch] = useState('');
  const [files, setFiles] = useState([]);
  const fileInputRef = useRef(null);

  // Load students and videos for selected course
  const courseDetail = useApi(() => (courseId ? api.get(`/trainer/courses/${courseId}`) : Promise.resolve(null)), [courseId]);
  const vids = useApi(() => (courseId ? api.get('/trainer/videos', { course: courseId }) : Promise.resolve(null)), [courseId]);
  const courseStudents = courseDetail.data?.students || [];
  const chapters = [...new Set((vids.data?.items || []).map((v) => v.chapterTitle).filter(Boolean))];

  const toggleFormat = (f) => {
    setAllowedFormats((prev) => (prev.includes(f) ? (prev.length > 1 ? prev.filter((x) => x !== f) : prev) : [...prev, f]));
  };

  const toggleStudent = (sid) => {
    setAssignedStudentIds((prev) => (prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]));
  };

  const selectAllStudents = () => {
    setAssignedStudentIds(courseStudents.map((st) => st._id));
  };

  const deselectAllStudents = () => {
    setAssignedStudentIds([]);
  };

  const handleSave = async (publish = false) => {
    if (!title.trim()) return toast.error('Assignment title is required');
    if (!courseId) return toast.error('Select a course');
    if (Number(passingMarks) > Number(maxMarks)) return toast.error('Passing marks cannot exceed maximum marks');
    if (targetType === 'students' && !assignedStudentIds.length) return toast.error('Select at least one student or choose all students');

    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('courseId', courseId);
      fd.append('title', title.trim());
      fd.append('description', description.trim());
      fd.append('chapterTitle', chapterTitle.trim());
      fd.append('instructions', instructions.trim());
      if (deadline) fd.append('deadline', new Date(deadline).toISOString());
      fd.append('maxMarks', String(maxMarks));
      fd.append('passingMarks', String(passingMarks));
      fd.append('targetType', targetType);
      fd.append('allowedFormats', allowedFormats.join(','));
      fd.append('assignedStudentIds', JSON.stringify(assignedStudentIds));
      fd.append('allowResubmission', String(allowResubmission));
      fd.append('allowLateSubmission', String(allowLateSubmission));
      files.forEach((f) => fd.append('files', f));

      let res;
      if (initial?._id) {
        res = await api.form(`/trainer/assignments/${initial._id}`, fd, 'PUT');
      } else {
        res = await api.form('/trainer/assignments', fd, 'POST');
      }

      if (publish && res?.assignment?._id) {
        await api.post(`/trainer/assignments/${res.assignment._id}/publish`);
        toast.success('Assignment published to students');
      } else {
        toast.success(initial?._id ? 'Assignment updated' : 'Assignment saved as draft');
      }

      onSaved();
      onClose();
    } catch (e) {
      toast.error(e.message || 'Failed to save assignment');
    } finally {
      setBusy(false);
    }
  };

  const filteredStudents = courseStudents.filter(
    (st) =>
      st.name?.toLowerCase().includes(studentSearch.toLowerCase()) ||
      st.email?.toLowerCase().includes(studentSearch.toLowerCase())
  );

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={initial ? 'Edit Assignment' : 'Create New Assignment'}
      footer={
        <>
          <button className="btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="btn-ghost" disabled={busy} onClick={() => handleSave(false)}>
            {busy ? <Spinner className="h-4 w-4" /> : null}Save Draft
          </button>
          <button className="btn-primary" disabled={busy} onClick={() => handleSave(true)}>
            {busy ? <Spinner className="h-4 w-4 !text-white" /> : <Rocket className="h-4 w-4" />}Publish
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid sm:grid-cols-3 gap-4">
          <Field label="Course" className="sm:col-span-2">
            <Select value={courseId} onChange={(e) => setCourseId(e.target.value)} disabled={Boolean(initial)}>
              {courses.map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
            </Select>
          </Field>
          <Field label="Chapter / Lesson (optional)">
            {chapters.length > 0 ? (
              <Select value={chapterTitle} onChange={(e) => setChapterTitle(e.target.value)}>
                <option value="">Select chapter...</option>
                {chapters.map((ch, i) => <option key={i} value={ch}>{ch}</option>)}
              </Select>
            ) : (
              <input className="input" placeholder="e.g. Chapter 1" value={chapterTitle} onChange={(e) => setChapterTitle(e.target.value)} />
            )}
          </Field>
        </div>

        <Field label="Assignment Title">
          <input className="input" placeholder="e.g. Design a Solar Power Plant Layout" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>

        <Field label="Short Description (optional)">
          <textarea className="input min-h-[50px]" placeholder="Brief summary of the assignment task..." value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>

        <Field label="Detailed Instructions & Guidelines" hint="Explain the objective, requirements, and evaluation rubric.">
          <textarea className="input min-h-[110px]" placeholder="Provide step-by-step instructions for students..." value={instructions} onChange={(e) => setInstructions(e.target.value)} />
        </Field>

        <div className="grid sm:grid-cols-3 gap-4">
          <Field label="Submission Deadline">
            <input className="input" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </Field>
          <Field label="Maximum Marks">
            <input className="input" type="number" min="1" value={maxMarks} onChange={(e) => setMaxMarks(Number(e.target.value))} />
          </Field>
          <Field label="Passing Marks">
            <input className="input" type="number" min="0" value={passingMarks} onChange={(e) => setPassingMarks(Number(e.target.value))} />
          </Field>
        </div>

        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-[#526B78] block mb-1.5">Allowed Submission Formats</label>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm text-[#142C3A] cursor-pointer">
              <input type="checkbox" checked={allowedFormats.includes('file')} onChange={() => toggleFormat('file')} className="rounded text-purple-600" />
              <span>Enable File Upload (PDF, DOCX, ZIP, Images)</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-[#142C3A] cursor-pointer">
              <input type="checkbox" checked={allowedFormats.includes('link')} onChange={() => toggleFormat('link')} className="rounded text-purple-600" />
              <span>Enable External Link (GitHub, Figma, Docs)</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-[#142C3A] cursor-pointer">
              <input type="checkbox" checked={allowedFormats.includes('text')} onChange={() => toggleFormat('text')} className="rounded text-purple-600" />
              <span>Enable Text Answer</span>
            </label>
          </div>
        </div>

        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-[#526B78] block mb-1.5">Assign To</label>
          <div className="flex gap-4 mb-2">
            <label className="flex items-center gap-2 text-sm text-[#142C3A] cursor-pointer">
              <input type="radio" name="targetType" checked={targetType === 'all'} onChange={() => setTargetType('all')} />
              <span>All students in course ({courseStudents.length})</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-[#142C3A] cursor-pointer">
              <input type="radio" name="targetType" checked={targetType === 'students'} onChange={() => setTargetType('students')} />
              <span>Select specific students ({assignedStudentIds.length} selected)</span>
            </label>
          </div>

          {targetType === 'students' && (
            <div className="border border-[#DFECEB] rounded-xl p-3 bg-[#F1FAF9] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  className="input text-xs py-1.5 flex-1"
                  placeholder="Search students by name or email..."
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                />
                <div className="flex gap-1.5">
                  <button type="button" className="btn-soft btn-sm text-xs py-1" onClick={selectAllStudents}>Select All</button>
                  <button type="button" className="btn-ghost btn-sm text-xs py-1" onClick={deselectAllStudents}>Deselect All</button>
                </div>
              </div>
              <div className="max-h-40 overflow-y-auto scroll-thin divide-y divide-[#DFECEB] border-t border-[#DFECEB]">
                {filteredStudents.map((st) => (
                  <label key={st._id} className="flex items-center justify-between py-1.5 px-2 hover:bg-[#E6F5F4] rounded cursor-pointer text-sm text-[#142B38]">
                    <span className="truncate">{st.name} <span className="text-xs text-[#667984]">({st.email})</span></span>
                    <input type="checkbox" checked={assignedStudentIds.includes(st._id)} onChange={() => toggleStudent(st._id)} />
                  </label>
                ))}
                {!filteredStudents.length && <p className="text-xs text-[#667984] p-2 text-center">No students found.</p>}
              </div>
            </div>
          )}
        </div>

        {/* Resubmission & Late Settings */}
        <div className="flex flex-wrap gap-6 pt-2 border-t border-[#DFECEB]">
          <label className="flex items-center gap-2 text-sm text-[#142B38] cursor-pointer">
            <input type="checkbox" checked={allowResubmission} onChange={(e) => setAllowResubmission(e.target.checked)} className="rounded text-[#078F91]" />
            <span>Allow resubmission if requested by trainer</span>
          </label>
          <label className="flex items-center gap-2 text-sm text-[#142C3A] cursor-pointer">
            <input type="checkbox" checked={allowLateSubmission} onChange={(e) => setAllowLateSubmission(e.target.checked)} className="rounded text-purple-600" />
            <span>Allow late submissions after deadline</span>
          </label>
        </div>

        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-[#667984] block mb-1.5">Reference / Attachment Files</label>
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-[#DFECEB] hover:border-[#078F91] rounded-xl p-4 text-center cursor-pointer bg-[#E9F7F6]/40 hover:bg-[#E9F7F6]/80 transition"
          >
            <Upload className="h-5 w-5 text-[#078F91] mx-auto mb-1" />
            <p className="text-xs font-semibold text-[#142B38]">Click to upload reference files or templates</p>
            <p className="text-[11px] text-[#667984]">PDF, DOC, ZIP up to 25MB</p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="sr-only"
              onChange={(e) => {
                setFiles((prev) => [...prev, ...Array.from(e.target.files || [])]);
                e.target.value = '';
              }}
            />
          </div>

          {files.length > 0 && (
            <ul className="mt-2 space-y-1">
              {files.map((f, i) => (
                <li key={i} className="flex items-center justify-between text-xs p-2 rounded-lg bg-white border border-[#DFECEB] text-[#142B38]">
                  <span className="truncate">{f.name} ({bytes(f.size)})</span>
                  <button type="button" className="text-rose-500 hover:text-rose-600" onClick={() => setFiles((fl) => fl.filter((_, idx) => idx !== i))}><X className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          )}

          {initial?.referenceFiles?.length > 0 && (
            <div className="mt-2 text-xs text-slate-500">
              <span className="font-semibold block mb-1">Existing files:</span>
              <ul className="space-y-1">
                {initial.referenceFiles.map((rf, idx) => (
                  <li key={idx} className="flex items-center gap-2 text-[#142C3A]">
                    <FileText className="h-3.5 w-3.5 text-[#078F91]" />
                    <span>{rf.originalName} ({bytes(rf.size)})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* =========================================================================
   SUBMISSION REVIEWS & EVALUATION MODAL
   ========================================================================= */
function SubmissionsReviewModal({ assignmentId, onClose, onEvaluated }) {
  const toast = useToast();
  const [subFilter, setSubFilter] = useState('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedSub, setSelectedSub] = useState(null);
  const [evalMode, setEvalMode] = useState('evaluate'); // 'evaluate' | 'resubmit'
  const [marks, setMarks] = useState('');
  const [feedback, setFeedback] = useState('');
  const [resubmitReason, setResubmitReason] = useState('');
  const [newDeadline, setNewDeadline] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, loading, reload } = useApi(
    () => api.get(`/trainer/assignments/${assignmentId}/submissions`),
    [assignmentId],
    { events: ['assignment:submitted', 'assignment:submission_updated', 'assignment:evaluated', 'assignment:resubmission'] }
  );

  const assignment = data?.assignment;
  const submissions = data?.submissions || [];
  const studentMonitoring = data?.studentMonitoring || [];

  const monitoringList = studentMonitoring.length
    ? studentMonitoring
    : submissions.map((sub) => ({
        student: sub.student,
        submissionDate: sub.submittedAt,
        status: sub.status,
        evaluationStatus: sub.status === 'evaluated' ? 'evaluated' : sub.status === 'resubmission_requested' ? 'revision_requested' : 'under_review',
        marks: sub.status === 'evaluated' ? `${sub.marks} / ${assignment?.maxMarks}` : 'Pending',
        numericMarks: sub.marks,
        attemptNo: sub.attemptNo || 1,
        feedback: sub.feedback || '',
        evaluatedAt: sub.evaluatedAt,
        submission: sub,
      }));

  const openEvaluation = (sub) => {
    setSelectedSub(sub);
    setMarks(sub.marks != null ? String(sub.marks) : '');
    setFeedback(sub.feedback || '');
    setResubmitReason(sub.resubmissionReason || '');
    setNewDeadline(sub.resubmissionDeadline ? toLocalInput(sub.resubmissionDeadline) : '');
    setEvalMode(sub.status === 'resubmission_requested' ? 'resubmit' : 'evaluate');
  };

  const handleEvaluate = async () => {
    if (!selectedSub) return;
    if (evalMode === 'evaluate') {
      const numMarks = Number(marks);
      if (isNaN(numMarks) || numMarks < 0) return toast.error('Enter valid obtained marks');
      if (numMarks > (assignment?.maxMarks || 100)) return toast.error(`Marks cannot exceed maximum marks (${assignment?.maxMarks})`);
    }
    if (evalMode === 'resubmit' && !resubmitReason.trim()) {
      return toast.error('Please specify a reason for the resubmission request');
    }

    setBusy(true);
    try {
      const payload = {
        status: evalMode === 'evaluate' ? 'evaluated' : 'resubmission_requested',
        marks: evalMode === 'evaluate' ? Number(marks) : undefined,
        feedback: feedback.trim(),
        resubmissionReason: evalMode === 'resubmit' ? resubmitReason.trim() : undefined,
        resubmissionDeadline: evalMode === 'resubmit' && newDeadline ? new Date(newDeadline).toISOString() : null,
      };

      await api.post(`/trainer/assignments/submissions/${selectedSub._id}/evaluate`, payload);
      toast.success(evalMode === 'evaluate' ? 'Evaluation published to student' : 'Resubmission request sent');
      reload();
      onEvaluated?.();
      setSelectedSub(null);
    } catch (e) {
      toast.error(e.message || 'Evaluation failed');
    } finally {
      setBusy(false);
    }
  };

  const filtered = monitoringList.filter((m) => {
    const q = studentSearch.trim().toLowerCase();
    const matchSearch =
      !q ||
      m.student?.name?.toLowerCase().includes(q) ||
      m.student?.email?.toLowerCase().includes(q);
    if (!matchSearch) return false;

    if (subFilter === 'pending') return m.status === 'submitted' || m.evaluationStatus === 'under_review';
    if (subFilter === 'evaluated') return m.status === 'evaluated' || m.evaluationStatus === 'evaluated';
    if (subFilter === 'resubmit') return m.status === 'resubmission_requested' || m.evaluationStatus === 'revision_requested';
    if (subFilter === 'unsubmitted') return m.status === 'not_submitted';
    if (subFilter === 'overdue') return m.status === 'overdue';
    return true;
  });

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={`Submissions · ${assignment?.title || 'Assignment'}`}
      subtitle={`${assignment?.course?.title} · Max marks: ${assignment?.maxMarks} · Passing: ${assignment?.passingMarks}`}
      footer={<button className="btn-primary" onClick={onClose}>Close</button>}
    >
      {loading || !assignment ? (
        <PageLoader />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
            <Tabs
              className="mb-0"
              value={subFilter}
              onChange={setSubFilter}
              tabs={[
                { id: 'all', label: 'All Students', count: monitoringList.length },
                { id: 'pending', label: 'Needs Evaluation', count: monitoringList.filter((s) => s.status === 'submitted' || s.evaluationStatus === 'under_review').length },
                { id: 'evaluated', label: 'Evaluated', count: monitoringList.filter((s) => s.status === 'evaluated' || s.evaluationStatus === 'evaluated').length },
                { id: 'resubmit', label: 'Resubmissions', count: monitoringList.filter((s) => s.status === 'resubmission_requested' || s.evaluationStatus === 'revision_requested').length },
                { id: 'unsubmitted', label: 'Not Submitted', count: monitoringList.filter((s) => s.status === 'not_submitted').length },
              ]}
            />
            <input
              type="text"
              placeholder="Search student..."
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              className="input text-xs py-1.5 w-44"
            />
          </div>

          {!filtered.length ? (
            <div className="p-8 text-center text-[#667984] border border-dashed border-[#DFECEB] rounded-xl">
              No students match this filter.
            </div>
          ) : (
            <div className="divide-y divide-[#DFECEB] border border-[#DFECEB] rounded-xl overflow-hidden bg-white max-h-[380px] overflow-y-auto scroll-thin">
              {filtered.map((item, idx) => (
                <div key={item.student?._id || idx} className="p-3.5 hover:bg-[#E9F7F6]/50 flex items-center justify-between gap-3 transition">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar user={item.student} size={32} />
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[#142B38] truncate">{item.student?.name}</p>
                      <p className="text-xs text-[#667984] truncate">
                        {item.student?.email}
                        {item.submissionDate ? ` · Submitted ${fmtDateTime(item.submissionDate)} (Attempt ${item.attemptNo || 1})` : ' · Awaiting submission'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge status={item.status} />
                    {item.status === 'evaluated' && (
                      <span className="font-bold text-xs text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-300">
                        {item.marks}
                      </span>
                    )}
                    {item.submission ? (
                      <button className="btn-primary btn-sm" onClick={() => openEvaluation(item.submission)}>
                        <Eye className="h-3.5 w-3.5" />Review & Grade
                      </button>
                    ) : (
                      <span className="text-xs text-[#667984] italic px-2">Not submitted</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Review & Evaluate Dialog */}
      {selectedSub && (
        <Modal
          open
          onClose={() => setSelectedSub(null)}
          size="lg"
          title={`Evaluate · ${selectedSub.student?.name}`}
          subtitle={`Attempt ${selectedSub.attemptNo || 1} · Submitted ${fmtDateTime(selectedSub.submittedAt)}`}
          footer={
            <>
              <button className="btn-ghost" disabled={busy} onClick={() => setSelectedSub(null)}>Cancel</button>
              <button className="btn-primary" disabled={busy} onClick={handleEvaluate}>
                {busy ? <Spinner className="h-4 w-4 !text-white" /> : null}Save Evaluation
              </button>
            </>
          }
        >
          <div className="space-y-4">
            {/* Student work previews */}
            <div className="bg-[#E9F7F6]/50 p-3.5 rounded-xl border border-[#DFECEB] space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#078F91]">Student Submission</h4>
              {selectedSub.textSubmission && (
                <div>
                  <span className="text-[11px] font-semibold text-[#667984] block">Text Answer:</span>
                  <div className="bg-white p-2.5 rounded-lg border border-[#DFECEB] text-xs text-[#142B38] whitespace-pre-wrap max-h-36 overflow-y-auto">
                    {selectedSub.textSubmission}
                  </div>
                </div>
              )}

              {selectedSub.linkSubmission && (
                <div>
                  <span className="text-[11px] font-semibold text-[#667984] block">Submitted Link:</span>
                  <a
                    href={selectedSub.linkSubmission.startsWith('http') ? selectedSub.linkSubmission : `https://${selectedSub.linkSubmission}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-[#078F91] hover:underline font-semibold"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />{selectedSub.linkSubmission}
                  </a>
                </div>
              )}

              {selectedSub.files?.length > 0 && (
                <div>
                  <span className="text-[11px] font-semibold text-[#667984] block mb-1">Attached Files:</span>
                  <div className="space-y-1">
                    {selectedSub.files.map((sf, idx) => (
                      <div key={idx} className="flex items-center justify-between p-2 rounded bg-white border border-[#DFECEB] text-xs text-[#142B38]">
                        <span className="font-medium truncate">{sf.originalName} ({bytes(sf.size)})</span>
                        <div className="flex items-center gap-1.5">
                          <a href={mediaUrl(sf.previewUrl)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm !py-1">
                            <Eye className="h-3 w-3" />Preview
                          </a>
                          <a href={mediaUrl(sf.downloadUrl)} target="_blank" rel="noreferrer" className="btn-soft btn-sm !py-1">
                            <Download className="h-3 w-3" />Download
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Previous Submission History */}
              {selectedSub.history?.length > 0 && (
                <div className="pt-2 border-t border-[#DFECEB]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#667984] block mb-1.5">Submission History ({selectedSub.history.length} previous attempts)</span>
                  <div className="space-y-2 max-h-48 overflow-y-auto scroll-thin">
                    {selectedSub.history.map((h, hIdx) => (
                      <div key={hIdx} className="bg-white p-2.5 rounded-lg border border-[#DFECEB] text-xs space-y-1">
                        <div className="flex items-center justify-between text-[#667984] font-medium">
                          <span>Attempt {h.attemptNo || hIdx + 1}</span>
                          <span>{fmtDateTime(h.submittedAt)}</span>
                        </div>
                        {h.textSubmission && <p className="text-[#142B38] bg-[#E9F7F6]/50 p-1.5 rounded">{h.textSubmission}</p>}
                        {h.linkSubmission && (
                          <a href={h.linkSubmission.startsWith('http') ? h.linkSubmission : `https://${h.linkSubmission}`} target="_blank" rel="noreferrer" className="text-[#078F91] underline block truncate">
                            {h.linkSubmission}
                          </a>
                        )}
                        {h.files?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {h.files.map((hf, fIdx) => (
                              <a key={fIdx} href={mediaUrl(hf.downloadUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] bg-[#E9F7F6]/50 hover:bg-[#E9F7F6] px-2 py-0.5 rounded text-[#142B38] border border-[#DFECEB]">
                                <Download className="h-2.5 w-2.5" />{hf.originalName}
                              </a>
                            ))}
                          </div>
                        )}
                        {h.marks != null && <p className="text-emerald-700 font-semibold">Previous Marks: {h.marks} / {assignment?.maxMarks}</p>}
                        {h.feedback && <p className="text-[#667984]"><b>Previous Feedback:</b> {h.feedback}</p>}
                        {h.resubmissionReason && <p className="text-amber-700"><b>Resubmission Reason:</b> {h.resubmissionReason}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Evaluation Form */}
            <div>
              <div className="flex gap-4 border-b border-[#DFECEB] pb-2 mb-3">
                <button
                  type="button"
                  className={cx('text-sm font-semibold pb-1 transition', evalMode === 'evaluate' ? 'text-[#078F91] border-b-2 border-[#078F91]' : 'text-[#647681] hover:text-[#142C3A]')}
                  onClick={() => setEvalMode('evaluate')}
                >
                  Award Marks & Feedback
                </button>
                <button
                  type="button"
                  className={cx('text-sm font-semibold pb-1 transition', evalMode === 'resubmit' ? 'text-[#F15B35] border-b-2 border-[#F15B35]' : 'text-[#647681] hover:text-[#142C3A]')}
                  onClick={() => setEvalMode('resubmit')}
                >
                  Request Resubmission
                </button>
              </div>

              {evalMode === 'evaluate' ? (
                <div className="space-y-3">
                  <Field label={`Marks (out of ${assignment?.maxMarks})`}>
                    <input
                      className="input w-36"
                      type="number"
                      min="0"
                      max={assignment?.maxMarks}
                      value={marks}
                      onChange={(e) => setMarks(e.target.value)}
                      placeholder="e.g. 85"
                    />
                  </Field>
                  <Field label="Feedback for Student">
                    <textarea
                      className="input min-h-[90px]"
                      placeholder="Write constructive feedback, strengths, and areas for improvement..."
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                    />
                  </Field>
                </div>
              ) : (
                <div className="space-y-3">
                  <Field label="Reason for Resubmission Request" hint="Explain what needs improvement or what was missing.">
                    <textarea
                      className="input min-h-[90px]"
                      placeholder="e.g. Incomplete calculations on Section 2. Please revise and resubmit..."
                      value={resubmitReason}
                      onChange={(e) => setResubmitReason(e.target.value)}
                    />
                  </Field>
                  <Field label="New Submission Deadline (optional)">
                    <input
                      className="input"
                      type="datetime-local"
                      value={newDeadline}
                      onChange={(e) => setNewDeadline(e.target.value)}
                    />
                  </Field>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

/* =========================================================================
   QUIZ ATTEMPTS & RESULTS MODAL (FOR TRAINER)
   ========================================================================= */
function QuizAttemptsModal({ quizId, onClose }) {
  const { data, loading } = useApi(() => api.get(`/trainer/quizzes/${quizId}/attempts`), [quizId]);
  const quiz = data?.quiz;
  const attempts = data?.attempts || [];

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={`Student Attempts · ${quiz?.title || 'Quiz'}`}
      subtitle={`${quiz?.course?.title || ''} · ${attempts.length} attempts recorded`}
      footer={<button className="btn-primary" onClick={onClose}>Close</button>}
    >
      {loading ? (
        <PageLoader />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#E9F7F6]/50 p-3.5 rounded-xl border border-[#DFECEB] text-center">
            <div>
              <p className="text-xs text-[#667984] font-bold uppercase">Total Attempts</p>
              <p className="text-xl font-bold text-[#142B38]">{attempts.length}</p>
            </div>
            <div>
              <p className="text-xs text-[#667984] font-bold uppercase">Passed</p>
              <p className="text-xl font-bold text-emerald-600">{attempts.filter((a) => a.passed).length}</p>
            </div>
            <div>
              <p className="text-xs text-[#667984] font-bold uppercase">Pass Rate</p>
              <p className="text-xl font-bold text-[#078F91]">
                {attempts.length ? Math.round((attempts.filter((a) => a.passed).length / attempts.length) * 100) : 0}%
              </p>
            </div>
          </div>

          <div className="divide-y divide-[#DFECEB] border border-[#DFECEB] rounded-xl overflow-hidden bg-white max-h-[380px] overflow-y-auto scroll-thin">
            {!attempts.length ? (
              <div className="p-8 text-center text-[#667984]">No attempts submitted by students yet.</div>
            ) : (
              attempts.map((att) => (
                <div key={att._id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-[#E9F7F6]/50 transition">
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-full bg-[#078F91]/15 text-[#078F91] font-bold grid place-items-center text-xs shrink-0 border border-[#078F91]/25">
                      {att.student?.name?.[0] || 'S'}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#142B38]">{att.student?.name}</p>
                      <p className="text-xs text-[#667984]">
                        {att.student?.email} · Attempt {att.attemptNo} · {fmtDateTime(att.submittedAt || att.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={cx(
                        'text-xs font-bold px-2.5 py-1 rounded-full border',
                        att.passed ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                      )}
                    >
                      {att.marks} / {att.maxMarks} ({att.percentage}%) · {att.passed ? 'PASSED' : 'FAILED'}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

/* =========================================================================
   MAIN TRAINER MODULE: QUIZZES & ASSIGNMENTS
   ========================================================================= */
export default function QuizzesAssignments() {
  const toast = useToast();
  const confirm = useConfirm();
  const [mainTab, setMainTab] = useState('quizzes'); // 'quizzes' | 'assignments'

  // Quiz states
  const [quizKind, setQuizKind] = useState('weekly'); // 'weekly' | 'video'
  const [editor, setEditor] = useState(null);
  const [preview, setPreview] = useState(null);
  const [quizAttemptsId, setQuizAttemptsId] = useState(null);

  // Assignment states
  const [assignmentCourse, setAssignmentCourse] = useState('');
  const [assignmentTab, setAssignmentTab] = useState('all');
  const [assignmentView, setAssignmentView] = useState('cards'); // 'cards' | 'table'
  const [assignmentEditor, setAssignmentEditor] = useState(null); // null | {}
  const [reviewAssignmentId, setReviewAssignmentId] = useState(null);

  // Data fetching
  const courses = useApi(() => api.get('/trainer/courses'), []);
  const cl = courses.data?.items || [];

  const quizzes = useApi(
    () => api.get('/trainer/quizzes', { kind: quizKind }),
    [quizKind],
    { events: ['quiz:submitted', 'quiz:generation', 'quiz:published'] }
  );

  const assignments = useApi(
    () => api.get('/trainer/assignments', { course: assignmentCourse }),
    [assignmentCourse],
    { events: ['assignment:published', 'assignment:submitted', 'assignment:submission_updated', 'assignment:evaluated', 'assignment:resubmission', 'assignment:deleted', 'assignment:changed'] }
  );

  const actQuiz = async (fn, ok) => {
    try {
      await fn();
      toast.success(ok);
      quizzes.reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const actAssignment = async (fn, ok) => {
    try {
      await fn();
      toast.success(ok);
      assignments.reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const openQuiz = async (q) => {
    try {
      const r = await api.get(`/trainer/quizzes/${q._id}`);
      if (q.kind === 'weekly') setEditor(r.quiz);
      else setPreview(r.quiz);
    } catch (e) {
      toast.error(e.message);
    }
  };

  const deleteAssignment = async (a) => {
    if (
      await confirm({
        title: `Delete “${a.title}”?`,
        message: 'This will permanently remove the assignment, all reference files, and all student submissions.',
        confirmLabel: 'Delete assignment',
        tone: 'danger',
      })
    ) {
      actAssignment(() => api.del(`/trainer/assignments/${a._id}`), 'Assignment deleted');
    }
  };

  return (
    <>
      <PageHeader
        title="Quizzes & Assignments"
        subtitle="Manage weekly quizzes, lesson video quizzes, coursework assignments, and evaluate student submissions."
        actions={
          mainTab === 'quizzes' ? (
            quizKind === 'weekly' && (
              <button className="btn-primary" disabled={!cl.length} onClick={() => setEditor({})}>
                <Plus className="h-4 w-4" />New weekly quiz
              </button>
            )
          ) : (
            <button className="btn-primary" disabled={!cl.length} onClick={() => setAssignmentEditor({})}>
              <Plus className="h-4 w-4" />New Assignment
            </button>
          )
        }
      />

      {/* Main Mode Tabs */}
      <div className="mb-6 inline-flex">
        <Tabs
          variant="capsule"
          containerClassName="mb-0"
          value={mainTab}
          onChange={setMainTab}
          tabs={[
            { id: 'quizzes', label: 'Quiz Management' },
            { id: 'assignments', label: 'Assignment Management' },
          ]}
        />
      </div>

      {/* ===================================================================
          TAB 1: QUIZ MANAGEMENT
          =================================================================== */}
      {mainTab === 'quizzes' && (
        <div className="space-y-5">
          <Tabs
            variant="capsule"
            value={quizKind}
            onChange={setQuizKind}
            tabs={[
              { id: 'weekly', label: 'Weekly quizzes' },
              { id: 'video', label: 'Video quizzes' },
            ]}
          />

          <SectionCard className="card-accent-purple">
            <DataTable
              loading={quizzes.loading}
              rows={quizzes.data?.items}
              columns={[
                {
                  key: 't',
                  label: 'Quiz',
                  render: (q) => (
                    <div className="min-w-[200px]">
                      <p className="font-semibold text-[#142C3A]">{q.title}</p>
                      <p className="text-xs text-[#647681]">
                        {q.course?.title}
                        {q.video ? ` · ${q.video.chapterTitle}` : q.week ? ` · Week ${q.week}` : ''}
                      </p>
                    </div>
                  ),
                },
                { key: 'q', label: 'Questions', render: (q) => <span className="font-medium text-[#142C3A]">{q.questionCount}</span> },
                ...(quizKind === 'weekly'
                  ? [
                      { key: 'm', label: 'Marks / pass', render: (q) => <span className="font-medium text-[#142C3A]">{q.maxMarks} / {q.passMarks}</span> },
                      { key: 'd', label: 'Duration', render: (q) => <span className="font-medium text-[#142C3A]">{q.durationMin} min</span> },
                      {
                        key: 'w',
                        label: 'Window',
                        render: (q) =>
                          q.availableFrom || q.availableTo ? (
                            <span className="text-xs text-[#526B78]">
                              {q.availableFrom ? fmtDateTime(q.availableFrom) : 'Now'} → {q.availableTo ? fmtDateTime(q.availableTo) : 'Open'}
                            </span>
                          ) : (
                            <span className="text-xs text-[#526B78]">Always open</span>
                          ),
                      },
                    ]
                  : []),
                { key: 's', label: 'Status', render: (q) => <StatusBadge status={q.status} /> },
                {
                  key: 'a',
                  label: 'Attempts',
                  render: (q) => (
                    <div>
                      <span className="font-medium text-[#142C3A]">
                        {q.attempts} <span className="text-[#647681] font-normal">({q.passedAttempts} passed)</span>
                      </span>
                      {q.attempts > 0 && (
                        <div className="mt-1">
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-400 hover:text-teal-300 hover:underline"
                            onClick={() => setQuizAttemptsId(q._id)}
                          >
                            <Users className="h-3 w-3" />View Results ({q.attempts})
                          </button>
                        </div>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'x',
                  label: '',
                  render: (q) => (
                    <div className="flex gap-1.5">
                      <button className="btn-ghost btn-sm" onClick={() => openQuiz(q)}>
                        {q.kind === 'weekly' ? (
                          <>
                            <Pencil className="h-3.5 w-3.5" />
                            {q.status === 'published' ? 'View' : 'Edit'}
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />Preview
                          </>
                        )}
                      </button>
                      {q.status === 'published' ? (
                        <button className="btn-ghost btn-sm" onClick={() => actQuiz(() => api.post(`/trainer/quizzes/${q._id}/unpublish`), 'Unpublished')}>
                          <EyeOff className="h-3.5 w-3.5" />Unpublish
                        </button>
                      ) : (
                        <button
                          className="btn-primary btn-sm"
                          disabled={q.kind === 'video' && q.questionCount !== 5}
                          onClick={() => actQuiz(() => api.post(`/trainer/quizzes/${q._id}/publish`), 'Published')}
                        >
                          <Rocket className="h-3.5 w-3.5" />Publish
                        </button>
                      )}
                      {q.kind === 'weekly' && (
                        <button
                          className="btn-danger btn-sm !px-2"
                          aria-label="Delete quiz"
                          onClick={async () => {
                            if (
                              await confirm({
                                title: `Delete “${q.title}”?`,
                                message: 'All student attempts for this quiz will be permanently deleted.',
                                confirmLabel: 'Delete',
                                tone: 'danger',
                              })
                            ) {
                              actQuiz(() => api.del(`/trainer/quizzes/${q._id}`), 'Quiz deleted');
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
              empty={
                <EmptyState
                  title={quizKind === 'weekly' ? 'No weekly quizzes yet' : 'No video quizzes yet'}
                  text={
                    quizKind === 'video'
                      ? 'Upload lesson videos on Videos & Quizzes. A quiz is generated for each.'
                      : 'Create a weekly quiz manually or generate questions using Gemini.'
                  }
                />
              }
            />
          </SectionCard>
        </div>
      )}

      {/* ===================================================================
          TAB 2: ASSIGNMENT MANAGEMENT
          =================================================================== */}
      {mainTab === 'assignments' && (() => {
        const allAssignments = assignments.data?.items || [];
        const now = new Date();
        const filteredAssignments = allAssignments.filter((a) => {
          if (assignmentTab === 'published') return a.status === 'published';
          if (assignmentTab === 'draft') return a.status === 'draft';
          if (assignmentTab === 'pending') return (a.stats?.pendingReview || 0) > 0;
          if (assignmentTab === 'submitted') return (a.stats?.totalSubmissions || 0) > 0;
          if (assignmentTab === 'evaluated') return (a.stats?.evaluated || 0) > 0 && (a.stats?.pendingReview || 0) === 0;
          if (assignmentTab === 'overdue') return a.deadline && now > new Date(a.deadline) && (a.stats?.totalSubmissions || 0) < (a.stats?.assignedStudents || 0);
          return true;
        });

        return (
          <div className="space-y-5">
            {/* Status Tabs and Course Filter */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 mb-5 sm:mb-6">
              <div className="min-w-0 max-w-full overflow-x-auto no-scrollbar flex items-center">
                <Tabs
                  variant="capsule"
                  containerClassName="mb-0 py-0"
                  value={assignmentTab}
                  onChange={setAssignmentTab}
                  tabs={[
                    { id: 'all', label: 'All', count: allAssignments.length },
                    { id: 'published', label: 'Published', count: allAssignments.filter((a) => a.status === 'published').length },
                    { id: 'draft', label: 'Draft', count: allAssignments.filter((a) => a.status === 'draft').length },
                    { id: 'pending', label: 'Pending Submissions', count: allAssignments.filter((a) => (a.stats?.pendingReview || 0) > 0).length },
                    { id: 'submitted', label: 'Submitted', count: allAssignments.filter((a) => (a.stats?.totalSubmissions || 0) > 0).length },
                    { id: 'evaluated', label: 'Evaluated', count: allAssignments.filter((a) => (a.stats?.evaluated || 0) > 0 && (a.stats?.pendingReview || 0) === 0).length },
                    { id: 'overdue', label: 'Overdue', count: allAssignments.filter((a) => a.deadline && now > new Date(a.deadline) && (a.stats?.totalSubmissions || 0) < (a.stats?.assignedStudents || 0)).length },
                  ]}
                />
              </div>

              <div className="flex items-center gap-2.5 shrink-0 self-start lg:self-center w-full lg:w-auto">
                <div className="h-[42px] inline-flex items-center p-1 bg-white border border-[#DFECEB] rounded-xl shadow-xs shrink-0 box-border">
                  <button
                    type="button"
                    className={cx(
                      'h-full px-2.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center justify-center',
                      assignmentView === 'cards' ? 'bg-[#078F91]/15 text-[#078F91]' : 'text-[#667984] hover:text-[#142B38]'
                    )}
                    onClick={() => setAssignmentView('cards')}
                    title="Cards view"
                    aria-label="Cards view"
                  >
                    <LayoutGrid className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    className={cx(
                      'h-full px-2.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center justify-center',
                      assignmentView === 'table' ? 'bg-[#078F91]/15 text-[#078F91]' : 'text-[#667984] hover:text-[#142B38]'
                    )}
                    onClick={() => setAssignmentView('table')}
                    title="Table view"
                    aria-label="Table view"
                  >
                    <List className="h-4 w-4" />
                  </button>
                </div>
                <Select
                  className="flex-1 lg:w-56 !min-h-[42px] h-[42px] rounded-xl bg-white text-xs font-semibold text-[#142C3A] border-[#DFECEB] shadow-xs"
                  value={assignmentCourse}
                  onChange={(e) => setAssignmentCourse(e.target.value)}
                >
                  <option value="">All courses</option>
                  {cl.map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
                </Select>
              </div>
            </div>

            {/* Assignments View (Cards or Table) */}
            {assignmentView === 'cards' ? (
              !filteredAssignments.length ? (
                <div className="card card-accent-teal p-6">
                  <EmptyState
                    title="No assignments match this filter"
                    text="Create assignments with instructions, deadlines, and reference files, or switch tabs."
                    action={
                      cl.length ? (
                        <button className="btn-primary" onClick={() => setAssignmentEditor({})}>
                          <Plus className="h-4 w-4" />Create Assignment
                        </button>
                      ) : null
                    }
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 sm:gap-6">
                  {filteredAssignments.map((a) => {
                    const isOverdue = a.deadline && now > new Date(a.deadline) && (a.stats?.totalSubmissions || 0) < (a.stats?.assignedStudents || 0);
                    const isPendingReview = (a.stats?.pendingReview || 0) > 0;
                    const isEvaluated = (a.stats?.evaluated || 0) > 0 && !isPendingReview;
                    const accentColor = isOverdue
                      ? 'card-accent-red'
                      : isPendingReview
                      ? 'card-accent-orange'
                      : isEvaluated
                      ? 'card-accent-green'
                      : a.status === 'published'
                      ? 'card-accent-purple'
                      : 'card-accent-teal';

                    return (
                      <article
                        key={a._id}
                        className={cx(
                          'card card-hover p-4 sm:p-5 flex flex-col justify-between min-h-[220px] relative transition-all duration-150',
                          accentColor
                        )}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className="text-[11px] font-bold text-[#078F91] uppercase tracking-wider truncate">
                              {a.course?.title || 'Course Assignment'}
                            </span>
                            <StatusBadge status={a.status} />
                          </div>

                          <h3 className="font-bold text-[#142C3A] text-base leading-snug tracking-tight line-clamp-2 mb-1" title={a.title}>
                            {a.title}
                          </h3>

                          <p className="text-xs text-[#647681] mt-1 leading-normal">
                            {a.chapterTitle ? `Chapter: ${a.chapterTitle} · ` : ''}
                            {a.targetType === 'all' ? 'All students assigned' : `${a.assignedStudents?.length || 0} students assigned`}
                          </p>

                          {a.instructions && (
                            <p className="text-[12.5px] text-[#647681] line-clamp-2 mt-2 leading-relaxed">
                              {a.instructions}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#647681] mt-3 pt-2.5 border-t border-[#DCEBEA]">
                            <span>
                              Deadline: <b className={cx('font-semibold', isOverdue ? 'text-rose-500' : 'text-[#142C3A]')}>{a.deadline ? fmtDateTime(a.deadline) : 'No deadline'}</b>
                            </span>
                            <span>•</span>
                            <span>
                              Marks: <b className="text-[#142C3A] font-semibold">{a.passingMarks} pass / {a.maxMarks} max</b>
                            </span>
                          </div>

                          <div className="mt-3 text-xs bg-[#E9F7F6]/50 px-3 py-2 rounded-xl flex items-center justify-between font-medium border border-[#DFECEB]">
                            <span className="font-bold text-[#142C3A]">
                              {a.stats?.totalSubmissions || 0} / {a.stats?.assignedStudents || 0} submitted
                            </span>
                            <div className="flex items-center gap-2 text-[11px]">
                              {isPendingReview && (
                                <span className="text-amber-500 font-bold">
                                  {a.stats.pendingReview} pending
                                </span>
                              )}
                              <span className="text-emerald-600 font-bold">
                                {a.stats?.evaluated || 0} graded
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-[#DCEBEA] flex flex-wrap items-center justify-between gap-2">
                          <button className="btn-quick btn-sm" onClick={() => setReviewAssignmentId(a._id)}>
                            <Users className="h-3.5 w-3.5" />
                            Submissions ({a.stats?.totalSubmissions || 0})
                          </button>
                          <div className="flex items-center gap-1.5">
                            <button className="btn-ghost btn-sm" onClick={() => setAssignmentEditor(a)}>
                              <Pencil className="h-3.5 w-3.5" />Edit
                            </button>
                            {a.status === 'published' ? (
                              <button className="btn-ghost btn-sm text-[#647681]" onClick={() => actAssignment(() => api.post(`/trainer/assignments/${a._id}/unpublish`), 'Unpublished')}>
                                <EyeOff className="h-3.5 w-3.5" />Unpublish
                              </button>
                            ) : (
                              <button className="btn-primary btn-sm" onClick={() => actAssignment(() => api.post(`/trainer/assignments/${a._id}/publish`), 'Published')}>
                                <Rocket className="h-3.5 w-3.5" />Publish
                              </button>
                            )}
                            <button className="btn-danger btn-sm !px-2" onClick={() => deleteAssignment(a)} aria-label="Delete">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )
            ) : (
              <SectionCard className="card-accent-orange" accent="orange">
                <DataTable
                  loading={assignments.loading}
                  rows={filteredAssignments}
                  columns={[
                    {
                      key: 't',
                      label: 'Assignment',
                      render: (a) => (
                        <div className="min-w-[200px]">
                          <p className="font-semibold text-[#142C3A]">{a.title}</p>
                          <p className="text-xs text-[#647681]">
                            {a.course?.title}
                            {a.chapterTitle ? ` · ${a.chapterTitle}` : ''} · {a.targetType === 'all' ? 'All students' : `${a.assignedStudents?.length || 0} students`}
                          </p>
                        </div>
                      ),
                    },
                    {
                      key: 'd',
                      label: 'Deadline',
                      render: (a) => <span className="text-xs text-[#526B78]">{a.deadline ? fmtDateTime(a.deadline) : 'No deadline'}</span>,
                    },
                    {
                      key: 'm',
                      label: 'Marks',
                      render: (a) => <span className="text-sm font-semibold text-[#142C3A]">{a.passingMarks} pass / {a.maxMarks} max</span>,
                    },
                    {
                      key: 's',
                      label: 'Submissions',
                      render: (a) => (
                        <div>
                          <span className="font-bold text-sm text-[#142C3A]">
                            {a.stats?.totalSubmissions || 0} / {a.stats?.assignedStudents || 0}
                          </span>
                          <div className="flex gap-2 text-[11px] text-[#647681] mt-0.5">
                            <span className="text-amber-600 font-semibold">{a.stats?.pendingReview || 0} pending</span>
                            <span>·</span>
                            <span className="text-emerald-600 font-semibold">{a.stats?.evaluated || 0} graded</span>
                          </div>
                        </div>
                      ),
                    },
                    { key: 'st', label: 'Status', render: (a) => <StatusBadge status={a.status} /> },
                    {
                      key: 'act',
                      label: '',
                      render: (a) => (
                        <div className="flex items-center gap-1.5">
                          <button className="btn-soft btn-sm" onClick={() => setReviewAssignmentId(a._id)}>
                            <Users className="h-3.5 w-3.5" />Submissions ({a.stats?.totalSubmissions || 0})
                          </button>
                          <button className="btn-ghost btn-sm" onClick={() => setAssignmentEditor(a)}>
                            <Pencil className="h-3.5 w-3.5" />Edit
                          </button>
                          {a.status === 'published' ? (
                            <button className="btn-ghost btn-sm" onClick={() => actAssignment(() => api.post(`/trainer/assignments/${a._id}/unpublish`), 'Unpublished')}>
                              <EyeOff className="h-3.5 w-3.5" />Unpublish
                            </button>
                          ) : (
                            <button className="btn-primary btn-sm" onClick={() => actAssignment(() => api.post(`/trainer/assignments/${a._id}/publish`), 'Published')}>
                              <Rocket className="h-3.5 w-3.5" />Publish
                            </button>
                          )}
                          <button className="btn-danger btn-sm !px-2" onClick={() => deleteAssignment(a)} aria-label="Delete">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ),
                    },
                  ]}
                  empty={
                    <EmptyState
                      title="No assignments match this filter"
                      text="Create assignments with instructions, deadlines, and reference files, or switch tabs."
                      action={
                        cl.length ? (
                          <button className="btn-primary" onClick={() => setAssignmentEditor({})}>
                            <Plus className="h-4 w-4" />Create Assignment
                          </button>
                        ) : null
                      }
                    />
                  }
                />
              </SectionCard>
            )}
          </div>
        );
      })()}

      {/* Quiz Modals */}
      {editor && <WeeklyEditor initial={editor._id ? editor : null} courses={cl} onClose={() => setEditor(null)} onSaved={quizzes.reload} />}
      <Modal open={Boolean(preview)} onClose={() => setPreview(null)} size="lg" title={preview?.title} subtitle="Video quizzes are edited from Videos & Quizzes" footer={<button className="btn-primary" onClick={() => setPreview(null)}>Close</button>}>
        {preview && <QuizPreview questions={preview.questions} />}
      </Modal>
      {quizAttemptsId && <QuizAttemptsModal quizId={quizAttemptsId} onClose={() => setQuizAttemptsId(null)} />}

      {/* Assignment Modals */}
      {assignmentEditor && (
        <AssignmentEditor
          initial={assignmentEditor._id ? assignmentEditor : null}
          courses={cl}
          onClose={() => setAssignmentEditor(null)}
          onSaved={assignments.reload}
        />
      )}

      {reviewAssignmentId && (
        <SubmissionsReviewModal
          assignmentId={reviewAssignmentId}
          onClose={() => setReviewAssignmentId(null)}
          onEvaluated={assignments.reload}
        />
      )}
    </>
  );
}
