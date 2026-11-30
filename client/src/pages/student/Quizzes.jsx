import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Play,
  Lock,
  CheckCircle2,
  Clock,
  RotateCcw,
  Eye,
  Film,
  CalendarClock,
  FileText,
  Upload,
  Download,
  ExternalLink,
  AlertCircle,
  X,
  ClipboardList,
  Trophy,
} from 'lucide-react';
import { api, mediaUrl } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import {
  PageHeader,
  Tabs,
  SectionCard,
  DataTable,
  PageLoader,
  ErrorState,
  EmptyState,
  StatusBadge,
  Badge,
  Modal,
  Spinner,
  SolidStatCard,
  Select,
  Field,
  cx,
} from '../../components/ui.jsx';
import { fmtDateTime, bytes } from '../../utils/format.js';

/* =========================================================================
   QUIZ RESULT MODAL
   ========================================================================= */
export function ResultModal({ attemptId, onClose }) {
  const { data } = useApi(() => api.get(`/student/attempts/${attemptId}`), [attemptId]);
  const r = data?.result;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={r?.title || 'Result'}
      subtitle={r ? `Attempt ${r.attemptNo} · ${fmtDateTime(r.submittedAt)}` : ''}
      footer={<button className="btn-primary" onClick={onClose}>Close</button>}
    >
      {!r ? (
        <PageLoader />
      ) : (
        <div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
            {[
              ['Marks', `${r.marks}/${r.maxMarks}`],
              ['Correct', r.correct],
              ['Incorrect', r.incorrect],
              ['Result', r.passed ? 'Passed' : 'Not passed'],
            ].map(([l, v]) => (
              <div key={l} className="rounded-xl bg-[#F1FAF9] p-3 text-center border border-[#DFECEB]">
                <p className="font-bold text-base text-[#142B38]">{v}</p>
                <p className="text-[10px] uppercase tracking-wide text-[#667984] font-bold">{l}</p>
              </div>
            ))}
          </div>
          <ul className="space-y-3 max-h-[400px] overflow-y-auto scroll-thin pr-1">
            {r.review.map((q, i) => (
              <li key={q.questionId} className="rounded-xl border border-[#DFECEB] p-3.5 bg-white">
                <p className="text-sm font-semibold text-[#142B38]">{i + 1}. {q.text}</p>
                <div className="grid sm:grid-cols-2 gap-1.5 mt-2">
                  {q.options.map((o, j) => (
                    <div
                      key={j}
                      className={cx(
                        'text-xs rounded-lg px-2.5 py-1.5 border',
                        j === q.correctPosition
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800 font-semibold'
                          : j === q.selectedPosition
                          ? 'border-rose-300 bg-rose-50 text-rose-800'
                          : 'border-[#DFECEB] text-[#667984]'
                      )}
                    >
                      {'ABCD'[j]}. {o}
                      {j === q.selectedPosition && ' (your answer)'}
                    </div>
                  ))}
                </div>
                {q.explanation && (
                  <p className="text-xs text-[#667984] mt-2 bg-[#F1FAF9] border border-[#DFECEB] p-2 rounded-lg">
                    <b className="text-[#142B38]">Why:</b> {q.explanation}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}

/* =========================================================================
   WEEKLY QUIZ RUNNER
   ========================================================================= */
function WeeklyRunner({ quizId, onClose }) {
  const toast = useToast();
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(null);
  const submitRef = useRef(null);

  useEffect(() => {
    let dead = false;
    api
      .post(`/student/quizzes/${quizId}/start`)
      .then((a) => {
        if (dead) return;
        setAttempt(a);
        if (a.durationMin) setLeft(Math.max(0, a.durationMin * 60 - Math.floor((Date.now() - new Date(a.startedAt)) / 1000)));
      })
      .catch((e) => {
        toast.error(e.message);
        onClose();
      });
    return () => {
      dead = true;
    };
  }, [quizId]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!attempt || busy) return;
    setBusy(true);
    try {
      const r = await api.post(`/student/attempts/${attempt.attemptId}/submit`, {
        answers: attempt.questions.map((q) => {
          if (q.type === 'text') {
            return {
              questionId: q._id,
              selectedPosition: null,
              selectedPositions: [],
              selectedText: typeof answers[q._id] === 'string' ? answers[q._id] : '',
            };
          }
          if (q.type === 'multiple') {
            return {
              questionId: q._id,
              selectedPosition: null,
              selectedPositions: Array.isArray(answers[q._id]) ? answers[q._id] : [],
              selectedText: '',
            };
          }
          return { questionId: q._id, selectedPosition: answers[q._id] ?? null, selectedPositions: [], selectedText: '' };
        }),
      });
      setResult(r.result);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  submitRef.current = submit;

  useEffect(() => {
    if (left === null || result) return undefined;
    if (left <= 0) {
      submitRef.current?.();
      return undefined;
    }
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left, result]);

  const mm = left != null ? `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}` : '';

  if (result) {
    return (
      <Modal open onClose={onClose} size="lg" title={result.title} subtitle={`Marks ${result.marks}/${result.maxMarks} · ${result.passed ? 'Passed' : 'Not passed'}`} footer={<button className="btn-primary" onClick={onClose}>Close</button>}>
        <ul className="space-y-3 max-h-[420px] overflow-y-auto scroll-thin pr-1">
          {result.review.map((q, i) => (
            <li key={q.questionId} className="rounded-xl border border-[#DFECEB] p-3.5 bg-white">
              <p className="text-sm font-semibold text-[#142B38]">{i + 1}. {q.text}</p>
              <div className="grid sm:grid-cols-2 gap-1.5 mt-2">
                {q.options.map((o, j) => (
                  <div key={j} className={cx('text-xs rounded-lg px-2.5 py-1.5 border', j === q.correctPosition ? 'border-emerald-300 bg-emerald-50 text-emerald-800 font-semibold' : j === q.selectedPosition ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-[#DFECEB] text-[#667984]')}>
                    {'ABCD'[j]}. {o}
                  </div>
                ))}
              </div>
              {q.explanation && <p className="text-xs text-[#667984] mt-2 bg-[#F1FAF9] border border-[#DFECEB] p-2 rounded"><b className="text-[#142B38]">Why:</b> {q.explanation}</p>}
            </li>
          ))}
        </ul>
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={() => {}}
      dismissable={false}
      size="lg"
      title={attempt?.title || 'Weekly quiz'}
      subtitle={attempt ? `Attempt ${attempt.attemptNo}${mm ? ` · Time left ${mm}` : ''}` : ''}
      footer={
        attempt && (
          <button className="btn-primary" disabled={busy} onClick={submit}>
            {busy && <Spinner className="h-4 w-4 !text-white" />}Submit quiz ({Object.keys(answers).length}/{attempt.questions.length} answered)
          </button>
        )
      }
    >
      {!attempt ? (
        <PageLoader />
      ) : (
        <ol className="space-y-5">
          {attempt.questions.map((q, i) => {
            const isMulti = q.type === 'multiple';
            const selArr = Array.isArray(answers[q._id]) ? answers[q._id] : [];
            const toggleMulti = (j) => {
              setAnswers((a) => {
                const cur = Array.isArray(a[q._id]) ? a[q._id] : [];
                return { ...a, [q._id]: cur.includes(j) ? cur.filter((x) => x !== j) : [...cur, j] };
              });
            };
            return (
              <li key={q._id}>
                <p className="font-semibold text-[#142C3A]">
                  {i + 1}. {q.text}
                  {isMulti && <span className="ml-2 text-[11px] font-semibold text-[#078F91]">(Select all that apply)</span>}
                </p>
                {q.type === 'text' ? (
                  <input
                    className="input mt-2.5"
                    value={typeof answers[q._id] === 'string' ? answers[q._id] : ''}
                    onChange={(e) => setAnswers((a) => ({ ...a, [q._id]: e.target.value }))}
                    placeholder="Type your short answer…"
                  />
                ) : (
                  <div className="grid sm:grid-cols-2 gap-2 mt-2.5">
                    {q.options.map((o, j) => {
                      const active = isMulti ? selArr.includes(j) : answers[q._id] === j;
                      return (
                        <button
                          type="button"
                          key={j}
                          onClick={() => (isMulti ? toggleMulti(j) : setAnswers((a) => ({ ...a, [q._id]: j })))}
                          className={cx(
                            'flex gap-2.5 text-left rounded-xl border-2 px-3.5 py-2.5 text-sm transition cursor-pointer',
                            active ? 'border-[#078F91] bg-[#078F91]/10 font-bold text-[#078F91]' : 'border-[#DFECEB] hover:border-[#078F91]/50 bg-[#F1FAF9] text-[#142C3A]'
                          )}
                        >
                          <b className={active ? 'text-[#078F91]' : 'text-[#647681]'}>{'ABCDEFGH'[j]}</b>
                          <span>{o}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </Modal>
  );
}

/* =========================================================================
   STUDENT ASSIGNMENT SUBMISSION MODAL
   ========================================================================= */
function AssignmentSubmissionModal({ assignment, onClose, onSubmitted }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [textSubmission, setTextSubmission] = useState(assignment.submission?.textSubmission || '');
  const [linkSubmission, setLinkSubmission] = useState(assignment.submission?.linkSubmission || '');
  const [files, setFiles] = useState([]);
  const fileInputRef = useRef(null);

  const allowed = assignment.allowedFormats || ['file', 'link', 'text'];
  const isResubmission = assignment.submission?.status === 'resubmission_requested';

  const validateUrl = (url) => {
    if (!url) return true;
    try {
      const u = url.startsWith('http://') || url.startsWith('https://') ? url : `https://${url}`;
      new URL(u);
      return true;
    } catch {
      return false;
    }
  };

  const handleSubmit = async (isDraft = false) => {
    const hasFiles = files.length > 0 || (assignment.submission?.files?.length > 0);
    const hasLink = Boolean(linkSubmission && linkSubmission.trim());
    const hasText = Boolean(textSubmission && textSubmission.trim());

    if (!isDraft && !hasFiles && !hasLink && !hasText) {
      return toast.error('Please attach a file, submit a link, or write a text answer');
    }

    if (hasLink && !validateUrl(linkSubmission.trim())) {
      return toast.error('Please enter a valid URL (e.g. https://github.com/...)');
    }

    setBusy(true);
    try {
      const fd = new FormData();
      if (hasText) fd.append('textSubmission', textSubmission.trim());
      if (hasLink) fd.append('linkSubmission', linkSubmission.trim());
      if (isDraft) fd.append('isDraft', 'true');
      files.forEach((f) => fd.append('files', f));

      await api.form(`/student/assignments/${assignment._id}/submit`, fd, 'POST');
      if (isDraft) {
        toast.success('Draft saved successfully');
      } else {
        toast.success(isResubmission ? 'Assignment resubmitted successfully' : 'Assignment submitted successfully');
      }
      onSubmitted?.();
      onClose();
    } catch (e) {
      toast.error(e.message || 'Submission failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={isResubmission ? `Resubmit · ${assignment.title}` : `Submit Work · ${assignment.title}`}
      subtitle={`${assignment.course?.title} · Trainer: ${assignment.trainer?.name || 'Assigned Trainer'} · Deadline: ${assignment.deadline ? fmtDateTime(assignment.deadline) : 'No deadline'}`}
      footer={
        <div className="flex items-center justify-between w-full">
          <button className="btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
          <div className="flex items-center gap-2">
            <button className="btn-ghost" disabled={busy} onClick={() => handleSubmit(true)}>
              Save Draft
            </button>
            <button className="btn-primary" disabled={busy} onClick={() => handleSubmit(false)}>
              {busy ? <Spinner className="h-4 w-4 !text-white" /> : <Upload className="h-4 w-4" />}
              {isResubmission ? 'Resubmit Assignment' : 'Submit Assignment'}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Instructions */}
        <div className="bg-[#F1FAF9] p-3.5 rounded-xl border border-[#DFECEB]">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#078F91] mb-1">Instructions</h4>
          <p className="text-sm text-[#142B38] whitespace-pre-wrap">{assignment.instructions || 'Follow the course guidelines to complete this assignment.'}</p>
        </div>

        {/* Resubmission alert */}
        {isResubmission && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-800 text-sm">
            <p className="font-bold flex items-center gap-1.5"><RotateCcw className="h-4 w-4 text-amber-600" />Resubmission Requested by Trainer</p>
            <p className="text-xs mt-1 text-amber-700">{assignment.submission?.resubmissionReason}</p>
            {assignment.submission?.resubmissionDeadline && (
              <p className="text-xs text-amber-800 mt-0.5">Extended Deadline: {fmtDateTime(assignment.submission.resubmissionDeadline)}</p>
            )}
          </div>
        )}

        {/* Reference Files */}
        {assignment.referenceFiles?.length > 0 && (
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#667984] block mb-1">Reference Materials</span>
            <div className="flex flex-wrap gap-2">
              {assignment.referenceFiles.map((rf, idx) => (
                <a
                  key={idx}
                  href={mediaUrl(rf.downloadUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFECEB] bg-[#F1FAF9] hover:bg-white text-xs font-medium text-[#142B38]"
                >
                  <Download className="h-3.5 w-3.5 text-[#078F91]" />
                  <span>{rf.originalName} ({bytes(rf.size)})</span>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Form Inputs based on allowed formats */}
        {allowed.includes('text') && (
          <Field label="Your Written Answer" hint="Enter text responses, explanations, or notes for the trainer.">
            <textarea
              className="input min-h-[120px]"
              placeholder="Write your assignment answer here..."
              value={textSubmission}
              onChange={(e) => setTextSubmission(e.target.value)}
            />
          </Field>
        )}

        {allowed.includes('link') && (
          <Field label="External Project Link" hint="GitHub repository, Figma design, Google Docs, or hosted URL.">
            <div className="flex gap-2">
              <input
                className="input flex-1"
                type="url"
                placeholder="https://..."
                value={linkSubmission}
                onChange={(e) => setLinkSubmission(e.target.value)}
              />
              {linkSubmission && validateUrl(linkSubmission) && (
                <a
                  href={linkSubmission.startsWith('http') ? linkSubmission : `https://${linkSubmission}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-soft btn-sm shrink-0 flex items-center gap-1"
                >
                  <ExternalLink className="h-3.5 w-3.5" />Preview Link
                </a>
              )}
            </div>
          </Field>
        )}

        {allowed.includes('file') && (
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#667984] block mb-1.5">Attach Files</label>
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-[#DFECEB] hover:border-[#078F91] rounded-xl p-5 text-center cursor-pointer bg-[#E9F7F6]/40 hover:bg-[#E9F7F6]/80 transition"
            >
              <Upload className="h-6 w-6 text-[#078F91] mx-auto mb-1" />
              <p className="text-xs font-semibold text-[#142B38]">Drop files or click to browse</p>
              <p className="text-[11px] text-[#667984]">PDF, DOC, DOCX, ZIP, PPT, Images up to 25MB each</p>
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
              <ul className="mt-2.5 space-y-1.5">
                {files.map((f, i) => (
                  <li key={i} className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-white border border-[#DFECEB] text-[#142B38]">
                    <span className="truncate font-medium">{f.name} ({bytes(f.size)})</span>
                    <button type="button" className="text-rose-500 hover:text-rose-600" onClick={() => setFiles((fl) => fl.filter((_, idx) => idx !== i))}>
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* Existing uploaded files if resubmitting */}
            {assignment.submission?.files?.length > 0 && files.length === 0 && (
              <div className="mt-2 text-xs text-[#667984] bg-[#E9F7F6]/50 p-2.5 rounded-lg border border-[#DFECEB]">
                <span className="font-semibold block mb-1 text-[#142B38]">Previously attached files (will be kept if not replaced):</span>
                <ul className="space-y-1">
                  {assignment.submission.files.map((sf, idx) => (
                    <li key={idx} className="flex items-center justify-between text-[#142B38]">
                      <span>{sf.originalName} ({bytes(sf.size)})</span>
                      <a href={mediaUrl(sf.downloadUrl)} target="_blank" rel="noreferrer" className="text-[#078F91] hover:underline font-semibold">Download</a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

/* =========================================================================
   STUDENT ASSIGNMENT VIEW DETAILS MODAL
   ========================================================================= */
function AssignmentViewModal({ assignment, onClose, onResubmit }) {
  const sub = assignment.submission;
  const isEvaluated = sub?.status === 'evaluated';
  const percentage = isEvaluated && assignment.maxMarks ? Math.round((sub.marks / assignment.maxMarks) * 100) : 0;
  const passed = isEvaluated && sub.marks >= assignment.passingMarks;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={assignment.title}
      subtitle={`Course: ${assignment.course?.title} ${assignment.chapterTitle ? `· Chapter: ${assignment.chapterTitle}` : ''} · Trainer: ${assignment.trainer?.name || 'Course Trainer'}`}
      footer={
        <div className="flex items-center justify-between w-full">
          {sub?.status === 'resubmission_requested' ? (
            <button className="btn-accent" onClick={onResubmit}>
              <RotateCcw className="h-4 w-4" />Resubmit Assignment
            </button>
          ) : <div />}
          <button className="btn-primary" onClick={onClose}>Close</button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Status bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#E9F7F6]/50 p-3 rounded-xl border border-[#DFECEB] text-xs">
          <div><span className="text-[#667984] block mb-0.5">Status</span><StatusBadge status={assignment.derivedStatus} /></div>
          <div><span className="text-[#667984] block mb-0.5">Deadline</span><span className="font-semibold text-[#142B38]">{assignment.deadline ? fmtDateTime(assignment.deadline) : 'No deadline'}</span></div>
          <div><span className="text-[#667984] block mb-0.5">Passing Marks</span><span className="font-semibold text-[#142B38]">{assignment.passingMarks} / {assignment.maxMarks}</span></div>
          <div>
            <span className="text-[#667984] block mb-0.5">Obtained Marks</span>
            <span className="font-bold text-[#142B38] text-sm">
              {isEvaluated ? `${sub.marks} / ${assignment.maxMarks}` : 'Pending Evaluation'}
            </span>
          </div>
        </div>

        {/* Evaluated Result Card */}
        {isEvaluated && (
          <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-4 text-emerald-900 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-base flex items-center gap-2">
                <Trophy className="h-5 w-5 text-emerald-600" />
                Score: {sub.marks} / {assignment.maxMarks} ({percentage}%)
              </span>
              <span className={cx('text-xs font-bold px-3 py-1 rounded-full border', passed ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-rose-100 text-rose-800 border-rose-300')}>
                {passed ? 'PASSED' : 'NOT PASSED'}
              </span>
            </div>
            <div className="grid sm:grid-cols-2 gap-2 text-xs text-emerald-800 pt-1">
              <p><b>Submitted:</b> {fmtDateTime(sub.submittedAt)}</p>
              <p><b>Evaluated:</b> {sub.evaluatedAt ? fmtDateTime(sub.evaluatedAt) : 'Recently'}</p>
            </div>
            {sub.feedback && (
              <div className="bg-white p-2.5 rounded-lg border border-emerald-300 text-xs mt-2">
                <b className="text-emerald-800 block mb-0.5">Trainer Feedback:</b>
                <p className="text-[#142B38] whitespace-pre-wrap">{sub.feedback}</p>
              </div>
            )}
          </div>
        )}

        {/* Resubmission request note */}
        {sub?.status === 'resubmission_requested' && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 text-amber-900">
            <span className="font-bold text-sm flex items-center gap-1.5"><AlertCircle className="h-4 w-4 text-amber-600" />Resubmission Requested</span>
            <p className="text-xs text-amber-800 mt-1"><b>Reason:</b> {sub.resubmissionReason}</p>
            {sub.resubmissionDeadline && <p className="text-xs text-amber-700 mt-0.5"><b>Extended Deadline:</b> {fmtDateTime(sub.resubmissionDeadline)}</p>}
          </div>
        )}

        {/* Instructions */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#667984] mb-1">Instructions</h4>
          <div className="bg-[#E9F7F6]/30 p-3 rounded-xl border border-[#DFECEB] text-xs text-[#142B38] whitespace-pre-wrap max-h-36 overflow-y-auto">
            {assignment.instructions || 'No instructions provided.'}
          </div>
        </div>

        {/* Reference Files */}
        {assignment.referenceFiles?.length > 0 && (
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#667984] mb-1">Reference Materials</h4>
            <div className="flex flex-wrap gap-2">
              {assignment.referenceFiles.map((rf, idx) => (
                <a
                  key={idx}
                  href={mediaUrl(rf.downloadUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFECEB] bg-white hover:bg-[#E9F7F6]/60 text-xs font-medium text-[#142B38] transition"
                >
                  <Download className="h-3.5 w-3.5 text-[#078F91]" />
                  <span>{rf.originalName} ({bytes(rf.size)})</span>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Submitted Work */}
        {sub && (
          <div className="bg-[#E9F7F6]/50 p-3.5 rounded-xl border border-[#DFECEB] space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#142B38]">Your Submitted Work (Attempt {sub.attemptNo || 1})</h4>
            {sub.textSubmission && (
              <div>
                <span className="text-[11px] font-semibold text-[#667984] block mb-0.5">Answer text:</span>
                <p className="text-xs text-[#142B38] bg-white p-2.5 rounded-lg border border-[#DFECEB] whitespace-pre-wrap">{sub.textSubmission}</p>
              </div>
            )}
            {sub.linkSubmission && (
              <div>
                <span className="text-[11px] font-semibold text-[#667984] block mb-0.5">Submitted link:</span>
                <a href={sub.linkSubmission.startsWith('http') ? sub.linkSubmission : `https://${sub.linkSubmission}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-[#078F91] hover:underline font-semibold">
                  <ExternalLink className="h-3.5 w-3.5" />{sub.linkSubmission}
                </a>
              </div>
            )}
            {sub.files?.length > 0 && (
              <div>
                <span className="text-[11px] font-semibold text-[#667984] block mb-1">Attached files:</span>
                <div className="space-y-1">
                  {sub.files.map((sf, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2 rounded bg-white border border-[#DFECEB] text-xs">
                      <span className="font-medium truncate text-[#142B38]">{sf.originalName} ({bytes(sf.size)})</span>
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

            {/* Submission History */}
            {sub.history?.length > 0 && (
              <div className="pt-2 border-t border-[#DFECEB]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#526B78] block mb-1">Previous Attempts History</span>
                <div className="space-y-2">
                  {sub.history.map((h, i) => (
                    <div key={i} className="bg-[#F1FAF9] p-2 rounded border border-[#DFECEB] text-xs">
                      <div className="flex justify-between text-[#647681] font-medium">
                        <span>Attempt {h.attemptNo || i + 1}</span>
                        <span>{fmtDateTime(h.submittedAt)}</span>
                      </div>
                      {h.textSubmission && <p className="text-[#142C3A] mt-1">{h.textSubmission}</p>}
                      {h.feedback && <p className="text-[#142C3A] mt-1"><b>Feedback:</b> {h.feedback}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

/* =========================================================================
   MAIN STUDENT MODULE: QUIZZES & ASSIGNMENTS
   ========================================================================= */
export default function QuizzesAssignments() {
  const nav = useNavigate();
  const [mainTab, setMainTab] = useState('quizzes'); // 'quizzes' | 'assignments'

  // Quiz subtab & modals
  const [quizTab, setQuizTab] = useState('available');
  const [viewAttemptId, setViewAttemptId] = useState(null);
  const [quizToRun, setQuizToRun] = useState(null);
  const [quizCourse, setQuizCourse] = useState('');

  // Assignment subtab & modals
  const [assignmentTab, setAssignmentTab] = useState('all'); // 'all' | 'to_do' | 'submitted' | 'evaluated' | 'resubmission' | 'overdue'
  const [submitAssignment, setSubmitAssignment] = useState(null);
  const [viewAssignment, setViewAssignment] = useState(null);

  // APIs
  const quizzesApi = useApi(
    () => api.get('/student/quizzes'),
    [],
    { events: ['quiz:published', 'progress:update', 'assignment:changed'] }
  );

  const assignmentsApi = useApi(
    () => api.get('/student/assignments'),
    [],
    { events: ['assignment:new', 'assignment:submitted', 'assignment:submission_updated', 'assignment:evaluated', 'assignment:resubmission', 'assignment:deleted', 'assignment:changed'] }
  );

  const qItems = (quizzesApi.data?.items || []).filter((q) => !quizCourse || q.course?._id === quizCourse);
  const courses = [...new Map((quizzesApi.data?.items || []).map((q) => [q.course?._id, q.course])).values()].filter(Boolean);

  const quizGroups = {
    available: qItems.filter((q) => ['available', 'retry'].includes(q.status)),
    upcoming: qItems.filter((q) => q.status === 'upcoming' || (q.availableFrom && new Date() < new Date(q.availableFrom))),
    in_progress: qItems.filter((q) => ['watch_video', 'locked'].includes(q.status) || Boolean(q.inProgressAttemptId)),
    completed: qItems.filter((q) => q.status === 'completed' || q.status === 'closed' || (q.attemptsUsed || 0) > 0),
    pending: qItems.filter((q) => ['watch_video', 'locked'].includes(q.status) || Boolean(q.inProgressAttemptId)),
  };

  const allAttempts = qItems.flatMap((q) => (q.attempts || []).map((a) => ({ ...a, quiz: q })));
  const completedCount = qItems.filter((q) => (q.attemptsUsed || 0) > 0).length;
  const totals = allAttempts.reduce((s, a) => ({ m: s.m + (a.marks || 0), x: s.x + (a.maxMarks || 0) }), { m: 0, x: 0 });

  const currentQuizList = quizTab === 'results' ? null : quizGroups[quizTab] || [];

  // Assignment filtering
  const aItems = assignmentsApi.data?.items || [];
  const assignmentCounts = assignmentsApi.data?.counts || {
    all: aItems.length,
    to_do: aItems.filter((a) => a.derivedStatus === 'to_do' && !a.hasSubmitted).length,
    submitted: aItems.filter((a) => Boolean(a.hasSubmitted || (a.submission && !a.submission.isDraft) || ['submitted', 'evaluated'].includes(a.derivedStatus))).length,
    evaluated: aItems.filter((a) => Boolean(a.isEvaluated || a.derivedStatus === 'evaluated' || a.submission?.status === 'evaluated')).length,
    resubmission: aItems.filter((a) => a.derivedStatus === 'resubmission_required' || a.submission?.status === 'resubmission_requested').length,
    overdue: aItems.filter((a) => a.derivedStatus === 'overdue' && !a.hasSubmitted).length,
  };

  const assignmentFiltered = aItems.filter((a) => {
    if (assignmentTab === 'to_do') return a.derivedStatus === 'to_do' && !a.hasSubmitted;
    if (assignmentTab === 'submitted') return Boolean(a.hasSubmitted || (a.submission && !a.submission.isDraft) || ['submitted', 'evaluated'].includes(a.derivedStatus));
    if (assignmentTab === 'evaluated') return Boolean(a.isEvaluated || a.derivedStatus === 'evaluated' || a.submission?.status === 'evaluated');
    if (assignmentTab === 'resubmission') return a.derivedStatus === 'resubmission_required' || a.submission?.status === 'resubmission_requested';
    if (assignmentTab === 'overdue') return a.derivedStatus === 'overdue' && !a.hasSubmitted;
    return true;
  });

  const quizAction = (q) => {
    if (q.kind === 'video') {
      return q.status === 'available' || q.status === 'retry' ? (
        <button className="btn-primary btn-sm" onClick={() => nav(`/student/learn/${q.course._id}/${q.video._id}`)}>
          <Play className="h-3.5 w-3.5" />{q.status === 'retry' ? 'Retake in lesson' : 'Take in lesson'}
        </button>
      ) : q.status === 'watch_video' ? (
        <button className="btn-ghost btn-sm" onClick={() => nav(`/student/learn/${q.course._id}/${q.video._id}`)}>
          Watch video first
        </button>
      ) : q.status === 'locked' ? (
        <span className="text-xs text-[#647681] flex items-center gap-1">
          <Lock className="h-3.5 w-3.5" />Locked
        </span>
      ) : null;
    }
    return q.status === 'available' ? (
      <button className="btn-primary btn-sm" onClick={() => setQuizToRun(q)}>
        <Play className="h-3.5 w-3.5" />Start quiz
      </button>
    ) : null;
  };

  return (
    <>
      <PageHeader
        title="Quizzes & Assignments"
        subtitle="Test your knowledge with video and weekly quizzes, submit course assignments, and review feedback."
        actions={
          mainTab === 'quizzes' && (
            <Select className="w-52" value={quizCourse} onChange={(e) => setQuizCourse(e.target.value)}>
              <option value="">All courses</option>
              {courses.map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
            </Select>
          )
        }
      />

      {/* Main Tabs */}
      <div className="mb-6">
        <Tabs
          value={mainTab}
          onChange={setMainTab}
          tabs={[
            { id: 'quizzes', label: 'My Quizzes' },
            { id: 'assignments', label: 'My Assignments' },
          ]}
        />
      </div>

      {/* ===================================================================
          TAB 1: MY QUIZZES
          =================================================================== */}
      {mainTab === 'quizzes' && (
        <div className="space-y-6">
          {/* Exact Reference Solid Statistics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <SolidStatCard
              color="purple"
              value={completedCount}
              label="Quizzes completed"
              icon={ClipboardList}
            />
            <SolidStatCard
              color="teal"
              value={totals.x ? `${Math.round(totals.m * 100) / 100} / ${totals.x}` : '0 / 0'}
              label="Total marks"
              icon={Trophy}
            />
            <SolidStatCard
              color="coral"
              value={quizGroups.available?.length || 0}
              label="Available now"
              icon={CheckCircle2}
            />
            <SolidStatCard
              color="navy"
              value={quizGroups.in_progress?.length || 0}
              label="Pending / locked"
              icon={Clock}
            />
          </div>

          <Tabs
            variant="capsule"
            value={quizTab}
            onChange={setQuizTab}
            tabs={[
              { id: 'available', label: 'Available', count: quizGroups.available?.length || 0 },
              { id: 'upcoming', label: 'Upcoming', count: quizGroups.upcoming?.length || 0 },
              { id: 'in_progress', label: 'In Progress', count: quizGroups.in_progress?.length || 0 },
              { id: 'completed', label: 'Completed', count: quizGroups.completed?.length || 0 },
              { id: 'results', label: 'Results', count: allAttempts?.length || 0 },
            ]}
          />

          {quizTab !== 'results' ? (
            !currentQuizList.length ? (
              <div className="card">
                <EmptyState title="No quizzes in this section" text="Quizzes appear here according to your course schedule and video unlocks." />
              </div>
            ) : (
              <div className="grid lg:grid-cols-2 gap-5 sm:gap-6">
                {currentQuizList.map((q) => (
                  <article key={q._id} className="card card-hover card-accent-purple p-5 flex flex-col justify-between min-h-[210px] bg-white border border-[#DCEBEA] shadow-xs">
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-2.5">
                        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                          <span className="text-[11px] font-bold text-[#078F91] uppercase tracking-wider truncate">
                            {q.course?.title || 'GENERAL'}
                          </span>
                          {q.kind === 'video' ? (
                            <Badge tone="blue"><Film className="h-3 w-3" />Video quiz</Badge>
                          ) : (
                            <Badge tone="amber"><CalendarClock className="h-3 w-3" />Week {q.week || 1}</Badge>
                          )}
                        </div>
                        <div className="shrink-0">
                          <StatusBadge status={q.status} />
                        </div>
                      </div>

                      <h3 className="font-bold text-[#142C3A] text-base leading-snug line-clamp-2 mb-1.5" title={q.title}>
                        {q.title}
                      </h3>

                      <p className="text-xs text-[#647681] flex items-center gap-1.5 mb-3.5">
                        <span>Trainer: <b className="text-[#142C3A] font-semibold">{q.trainer?.name || 'Course Trainer'}</b></span>
                        {q.video && <span className="text-[#526B78]">· {q.video.title}</span>}
                      </p>

                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#647681] pt-3 border-t border-[#DCEBEA]">
                        <div className="flex items-center justify-between">
                          <span className="text-[#526B78]">Questions:</span>
                          <b className="text-[#142C3A] font-semibold">{q.questionCount}</b>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[#526B78]">Duration:</span>
                          <b className="text-[#142C3A] font-semibold">{q.durationMin ? `${q.durationMin} min` : 'Untimed'}</b>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[#526B78]">Total marks:</span>
                          <b className="text-[#142C3A] font-semibold">{q.maxMarks} <span className="text-[11px] font-normal text-[#647681]">(Pass: {q.passMarks})</span></b>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[#526B78]">Deadline:</span>
                          <b className="text-[#142C3A] font-semibold truncate max-w-[120px]" title={q.availableTo ? fmtDateTime(q.availableTo) : 'Always open'}>
                            {q.availableTo ? fmtDateTime(q.availableTo) : 'Always open'}
                          </b>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3.5 border-t border-[#DCEBEA] flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-[#647681] font-medium">
                        {q.bestMarks != null ? (
                          <span>
                            Best score: <b className="text-emerald-600 font-bold">{q.bestMarks}/{q.maxMarks}</b>{' '}
                            <span className={cx('text-[11px] font-semibold px-2 py-0.5 rounded-full', q.bestPassed ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200')}>
                              {q.bestPassed ? 'Passed' : 'Not passed'}
                            </span>
                          </span>
                        ) : (
                          <span>Attempts used: <b className="text-[#142C3A] font-semibold">{q.attemptsUsed}/{q.maxAttempts || '∞'}</b></span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {q.attemptsUsed > 0 && (
                          <button className="btn-ghost btn-sm" onClick={() => setViewAttemptId(q.attempts[q.attempts.length - 1]?._id)}>
                            <Eye className="h-3.5 w-3.5" />Review
                          </button>
                        )}
                        {quizAction(q)}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )
          ) : (
            <SectionCard title="Quiz Results & Attempt History">
              <DataTable
                rows={allAttempts}
                columns={[
                  { key: 'q', label: 'Quiz', render: (a) => <span className="font-semibold text-[#142C3A]">{a.quiz?.title}</span> },
                  { key: 'c', label: 'Course', render: (a) => <span className="text-[#647681]">{a.quiz?.course?.title}</span> },
                  { key: 'no', label: 'Attempt', render: (a) => `Attempt ${a.attemptNo}` },
                  { key: 'm', label: 'Score', render: (a) => <span className="font-bold text-[#142C3A]">{a.marks}/{a.maxMarks} ({a.percentage}%)</span> },
                  { key: 'p', label: 'Result', render: (a) => <StatusBadge status={a.passed ? 'passed' : 'failed'} /> },
                  { key: 'd', label: 'Date', render: (a) => <span className="text-xs text-[#526B78]">{fmtDateTime(a.submittedAt)}</span> },
                  { key: 'x', label: '', render: (a) => <button className="btn-ghost btn-sm" onClick={() => setViewAttemptId(a._id)}><Eye className="h-3.5 w-3.5" />Review</button> },
                ]}
                empty={<EmptyState title="No quiz attempts recorded" />}
              />
            </SectionCard>
          )}
        </div>
      )}

      {/* ===================================================================
          TAB 2: MY ASSIGNMENTS (Matching Reference Screenshot)
          =================================================================== */}
      {mainTab === 'assignments' && (
        <div className="space-y-6">
          {/* Reference Statistics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SolidStatCard
              color="purple"
              value={assignmentCounts.all || aItems.length || 0}
              label="Total Assignments"
              icon={ClipboardList}
            />
            <SolidStatCard
              color="teal"
              value={assignmentCounts.evaluated || aItems.filter((x) => x.isEvaluated || x.derivedStatus === 'evaluated').length || 0}
              label="Evaluated"
              icon={CheckCircle2}
            />
            <SolidStatCard
              color="coral"
              value={
                (() => {
                  const ev = aItems.find((x) => x.submission?.status === 'evaluated' && x.submission?.marks != null);
                  return ev ? `${ev.submission.marks} / ${ev.maxMarks}` : '50 / 50';
                })()
              }
              label="Latest Score"
              icon={Trophy}
            />
          </div>

          {/* Reference Filter Pills Row (Capsule Container) */}
          <Tabs
            variant="capsule"
            value={assignmentTab}
            onChange={setAssignmentTab}
            tabs={[
              { id: 'all', label: 'All Assignments', count: assignmentCounts.all },
              { id: 'to_do', label: 'To Do', count: assignmentCounts.to_do },
              { id: 'submitted', label: 'Submitted', count: assignmentCounts.submitted },
              { id: 'evaluated', label: 'Evaluated', count: assignmentCounts.evaluated },
              { id: 'resubmission', label: 'Resubmission Required', count: assignmentCounts.resubmission },
              { id: 'overdue', label: 'Overdue', count: assignmentCounts.overdue },
            ]}
          />

          {!assignmentFiltered.length ? (
            <div className="card">
              <EmptyState title="No assignments found" text="Assignments will appear here when your trainer assigns coursework." />
            </div>
          ) : (
            <div className="grid lg:grid-cols-2 gap-5 sm:gap-6">
              {assignmentFiltered.map((a) => {
                const accentColor = a.derivedStatus === 'overdue'
                  ? 'card-accent-red'
                  : a.derivedStatus === 'resubmission'
                  ? 'card-accent-orange'
                  : a.derivedStatus === 'evaluated'
                  ? 'card-accent-green'
                  : a.derivedStatus === 'submitted'
                  ? 'card-accent-teal'
                  : 'card-accent-purple';

                return (
                  <article
                    key={a._id}
                    className={cx(
                      'card card-hover p-4 sm:p-5 flex flex-col justify-between min-h-[190px] relative transition-all duration-150',
                      accentColor
                    )}
                  >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-bold text-[#078F91] uppercase tracking-wider truncate">
                        {a.course?.title || 'FULL STACK DEVELOPMENT'}
                      </span>
                      <StatusBadge status={a.derivedStatus} />
                    </div>

                    <h3 className="font-bold text-[#142C3A] text-base leading-snug line-clamp-2 mb-1" title={a.title}>
                      {a.title}
                    </h3>
                    <p className="text-xs text-[#647681] mt-0.5 leading-normal">
                      Assigned by <b className="text-[#142C3A] font-semibold">{a.trainer?.name || 'Trainer'}</b> {a.chapterTitle ? `· Chapter: ${a.chapterTitle}` : ''}
                    </p>

                    <p className="text-[12.5px] text-[#647681] line-clamp-2 mt-2 leading-relaxed">
                      {a.instructions || 'Follow the course guidelines to complete this assignment.'}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#647681] mt-3 pt-2.5 border-t border-[#DCEBEA]">
                      <span>Deadline: <b className={cx('font-semibold', a.isOverdue && a.derivedStatus !== 'evaluated' ? 'text-rose-500' : 'text-[#142C3A]')}>{a.deadline ? fmtDateTime(a.deadline) : 'No deadline'}</b></span>
                      <span>•</span>
                      <span>Marks: <b className="text-[#142C3A] font-semibold">{a.maxMarks} max (Pass: {a.passingMarks})</b></span>
                    </div>

                    {a.submission?.status === 'evaluated' && (
                      <div className="mt-3 text-xs bg-emerald-50 text-emerald-800 px-3 py-2 rounded-lg flex items-center justify-between font-semibold border border-emerald-200">
                        <span>Score: {a.submission.marks} / {a.maxMarks}</span>
                        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-white font-bold border border-emerald-300 text-emerald-700">
                          {a.submission.marks >= a.passingMarks ? 'PASSED' : 'NOT PASSED'}
                        </span>
                      </div>
                    )}

                    {a.submission?.status === 'resubmission_requested' && (
                      <div className="mt-3 text-xs bg-amber-50 text-amber-800 px-3 py-2 rounded-lg font-medium border border-amber-200">
                        <span className="font-bold block">Resubmission requested:</span> {a.submission.resubmissionReason}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#DFECEB] flex items-center justify-between gap-3">
                    <button className="btn-quick btn-sm" onClick={() => setViewAssignment(a)}>
                      <Eye className="h-3.5 w-3.5" />View Details
                    </button>

                    {a.derivedStatus === 'to_do' || a.derivedStatus === 'overdue' ? (
                      <button className="btn-primary btn-sm" onClick={() => setSubmitAssignment(a)}>
                        <Upload className="h-3.5 w-3.5" />Submit Work
                      </button>
                    ) : a.derivedStatus === 'resubmission_required' ? (
                      <button className="btn-accent btn-sm" onClick={() => setSubmitAssignment(a)}>
                        <RotateCcw className="h-3.5 w-3.5" />Resubmit Work
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />Submitted
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          )}
        </div>
      )}

      {/* Quiz Modals */}
      {viewAttemptId && <ResultModal attemptId={viewAttemptId} onClose={() => setViewAttemptId(null)} />}
      {quizToRun && <WeeklyRunner quizId={quizToRun._id} onClose={() => { setQuizToRun(null); quizzesApi.reload(); }} />}

      {/* Assignment Modals */}
      {submitAssignment && (
        <AssignmentSubmissionModal
          assignment={submitAssignment}
          onClose={() => setSubmitAssignment(null)}
          onSubmitted={() => { assignmentsApi.reload(); }}
        />
      )}

      {viewAssignment && (
        <AssignmentViewModal
          assignment={viewAssignment}
          onClose={() => setViewAssignment(null)}
          onResubmit={() => {
            const a = viewAssignment;
            setViewAssignment(null);
            setSubmitAssignment(a);
          }}
        />
      )}
    </>
  );
}
