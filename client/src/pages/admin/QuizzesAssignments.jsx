import { useState } from 'react';
import {
  ListChecks,
  FileText,
  Trophy,
  CheckCircle2,
  Clock,
  AlertCircle,
  Eye,
  Download,
  ExternalLink,
  BookOpen,
  GraduationCap,
  Users,
  Search,
  RotateCcw,
  BarChart3,
  Layers,
} from 'lucide-react';
import { api, mediaUrl } from '../../services/api.js';
import { useApi, useDebounce } from '../../hooks/useApi.js';
import {
  PageHeader,
  SectionCard,
  DataTable,
  Tabs,
  Modal,
  Select,
  StatusBadge,
  Badge,
  EmptyState,
  PageLoader,
  ErrorState,
  SolidStatCard,
  Pagination,
  Avatar,
  SearchInput,
  cx,
} from '../../components/ui.jsx';
import { fmtDateTime, fmtDate, bytes } from '../../utils/format.js';

/* ------------------------------------------------ Quiz Attempt Detail Modal */
function AttemptDetailModal({ attemptId, onClose }) {
  const { data, loading } = useApi(
    () => (attemptId ? api.get(`/admin/attempts/${attemptId}`) : Promise.resolve(null)),
    [attemptId]
  );
  const r = data?.result;
  const a = data?.attempt;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={r?.title || 'Quiz Attempt Details'}
      subtitle={a ? `Student: ${a.student?.name} (${a.student?.email}) · Attempt ${a.attemptNo}` : ''}
      footer={<button className="btn-primary" onClick={onClose}>Close</button>}
    >
      {loading || !r ? <PageLoader /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F1FAF9] p-3.5 rounded-xl border border-[#DFECEB]">
            <div className="text-center">
              <p className="text-xs text-[#667984] uppercase font-bold">Marks</p>
              <p className="text-base font-extrabold text-[#142B38]">{r.marks} / {r.maxMarks}</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-[#667984] uppercase font-bold">Percentage</p>
              <p className="text-base font-extrabold text-[#078F91]">{r.percentage}%</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-[#667984] uppercase font-bold">Correct</p>
              <p className="text-base font-extrabold text-emerald-600">{r.correct}</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-[#667984] uppercase font-bold">Result</p>
              <p className={cx('text-base font-extrabold', r.passed ? 'text-emerald-600' : 'text-rose-600')}>
                {r.passed ? 'PASSED' : 'FAILED'}
              </p>
            </div>
          </div>

          <h4 className="font-bold text-sm text-[#142B38] pt-2">Questions & Student Answers</h4>
          <ul className="space-y-3 max-h-[420px] overflow-y-auto scroll-thin pr-1">
            {r.review.map((q, i) => (
              <li key={q.questionId || i} className="rounded-xl border border-[#DFECEB] p-3.5 bg-white">
                <p className="text-sm font-semibold text-[#142B38]">{i + 1}. {q.text}</p>
                <div className="grid sm:grid-cols-2 gap-2 mt-2">
                  {q.options.map((o, j) => {
                    const isCorrect = j === q.correctPosition;
                    const isSelected = j === q.selectedPosition;
                    return (
                      <div
                        key={j}
                        className={cx(
                          'text-xs rounded-lg px-2.5 py-2 border flex items-center justify-between',
                          isCorrect
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 font-medium'
                            : isSelected
                            ? 'border-rose-300 bg-rose-50 text-rose-800'
                            : 'border-[#DFECEB] text-[#667984]'
                        )}
                      >
                        <span><b className="mr-1">{'ABCD'[j]}.</b> {o}</span>
                        {isSelected && <Badge tone={isCorrect ? 'green' : 'red'}>Selected</Badge>}
                        {isCorrect && !isSelected && <Badge tone="green">Correct</Badge>}
                      </div>
                    );
                  })}
                </div>
                {q.explanation && (
                  <p className="text-xs text-[#667984] mt-2 bg-[#F1FAF9] border border-[#DFECEB] p-2 rounded-lg">
                    <b>Explanation:</b> {q.explanation}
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

/* ------------------------------------------------ Quiz Detail Modal */
function QuizDetailModal({ quizId, onClose }) {
  const { data, loading } = useApi(
    () => (quizId ? api.get(`/admin/quizzes/${quizId}/detail`) : Promise.resolve(null)),
    [quizId]
  );
  const q = data?.quiz;
  const attempts = data?.attempts || [];

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={q?.title || 'Quiz Details'}
      subtitle={q ? `Course: ${q.course?.title} ${q.chapterTitle ? `· Chapter: ${q.chapterTitle}` : ''} · Trainer: ${q.trainer?.name}` : ''}
      footer={<button className="btn-primary" onClick={onClose}>Close</button>}
    >
      {loading || !q ? <PageLoader /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F1FAF9] p-3.5 rounded-xl border border-[#DFECEB] text-sm">
            <div>
              <span className="text-xs text-[#667984] block">Type & Status</span>
              <span className="font-semibold capitalize text-[#142B38]">{q.kind} quiz</span> · <StatusBadge status={q.status} />
            </div>
            <div>
              <span className="text-xs text-[#667984] block">Duration & Marks</span>
              <span className="font-semibold text-[#142B38]">{q.durationMin || '—'} mins · {q.passMarks} pass / {q.maxMarks} max</span>
            </div>
            <div>
              <span className="text-xs text-[#667984] block">Target Audience</span>
              <span className="font-semibold text-[#142B38]">
                {q.targetType === 'students' ? `${q.assignedStudents?.length || 0} assigned students` : 'All Enrolled Students'}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#667984] block">Questions & Attempts</span>
              <span className="font-semibold text-[#142B38]">{q.questions?.length || 0} questions · {attempts.length} attempts</span>
            </div>
          </div>

          {q.description && (
            <div className="bg-[#F1FAF9] border border-[#DFECEB] rounded-xl p-3 text-sm text-[#142B38]">
              <span className="text-xs font-bold uppercase text-[#667984] block mb-1">Description</span>
              {q.description}
            </div>
          )}

          <div>
            <h4 className="font-bold text-sm text-[#142B38] mb-2">Quiz Questions ({q.questions?.length || 0})</h4>
            <div className="space-y-3 max-h-80 overflow-y-auto scroll-thin pr-1">
              {(q.questions || []).map((qst, idx) => (
                <div key={qst._id || idx} className="p-3.5 rounded-xl border border-[#DFECEB] bg-white">
                  <div className="flex items-center justify-between text-xs text-[#667984] mb-1">
                    <span className="font-bold text-[#142B38]">Question {idx + 1}</span>
                    <Badge tone="purple">{qst.marks || 1} mark{qst.marks > 1 ? 's' : ''}</Badge>
                  </div>
                  <p className="text-sm font-semibold text-[#142B38] mb-2">{qst.text}</p>
                  <div className="grid sm:grid-cols-2 gap-2 text-xs">
                    {(qst.options || []).map((opt, oIdx) => {
                      const isCorrect = oIdx === qst.correctIndex;
                      return (
                        <div
                          key={oIdx}
                          className={cx(
                            'p-2.5 rounded-lg border flex items-center justify-between',
                            isCorrect ? 'border-emerald-500/40 bg-emerald-50 text-emerald-800 font-semibold' : 'border-[#DFECEB] bg-[#E9F7F6]/40 text-[#667984]'
                          )}
                        >
                          <span><b className="mr-1">{'ABCD'[oIdx]}.</b> {opt}</span>
                          {isCorrect && <Badge tone="green">Correct</Badge>}
                        </div>
                      );
                    })}
                  </div>
                  {qst.explanation && (
                    <p className="text-xs text-[#667984] mt-2 bg-[#E9F7F6]/50 border border-[#DFECEB] p-2 rounded-lg">
                      <b>Explanation:</b> {qst.explanation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {attempts.length > 0 && (
            <div>
              <h4 className="font-bold text-sm text-[#142B38] mb-2">Recent Student Attempts ({attempts.length})</h4>
              <div className="border border-[#DFECEB] rounded-xl overflow-hidden bg-white max-h-48 overflow-y-auto scroll-thin">
                <table className="w-full text-left text-xs text-[#142B38]">
                  <thead className="bg-[#E6F5F4]/60 border-b border-[#DFECEB] text-[#667984] font-bold uppercase sticky top-0">
                    <tr>
                      <th className="p-2.5">Student</th>
                      <th className="p-2.5">Score</th>
                      <th className="p-2.5">Result</th>
                      <th className="p-2.5">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DFECEB]">
                    {attempts.map((att) => (
                      <tr key={att._id} className="hover:bg-[#E9F7F6]/40 transition">
                        <td className="p-2.5 font-medium text-[#142B38]">{att.student?.name}</td>
                        <td className="p-2.5 font-bold text-[#078F91]">{att.marks}/{att.maxMarks} ({att.percentage}%)</td>
                        <td className="p-2.5"><StatusBadge status={att.passed ? 'passed' : 'failed'} /></td>
                        <td className="p-2.5 text-[#667984]">{fmtDateTime(att.submittedAt || att.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------ Assignment Detail Modal */
function AssignmentDetailModal({ assignmentId, onClose }) {
  const { data, loading } = useApi(
    () => (assignmentId ? api.get(`/admin/assignments/${assignmentId}`) : Promise.resolve(null)),
    [assignmentId],
    { events: ['assignment:submitted', 'assignment:submission_updated', 'assignment:evaluated', 'assignment:resubmission'] }
  );
  const a = data?.assignment;
  const submissions = data?.submissions || [];
  const studentMonitoring = data?.studentMonitoring || [];
  const stats = data?.stats || a?.stats;
  const [selectedSub, setSelectedSub] = useState(null);
  const [studentSearch, setStudentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const filteredMonitoring = studentMonitoring.filter((item) => {
    const matchesSearch =
      !studentSearch ||
      item.student?.name?.toLowerCase().includes(studentSearch.toLowerCase()) ||
      item.student?.email?.toLowerCase().includes(studentSearch.toLowerCase());

    if (!matchesSearch) return false;
    if (statusFilter === 'all') return true;
    if (statusFilter === 'pending') return item.status === 'not_submitted';
    if (statusFilter === 'submitted') return Boolean(item.submission);
    if (statusFilter === 'under_review') return item.evaluationStatus === 'under_review' || item.status === 'submitted';
    if (statusFilter === 'evaluated') return item.evaluationStatus === 'evaluated' || item.status === 'evaluated';
    if (statusFilter === 'passed') return Boolean(item.isPassed);
    if (statusFilter === 'failed') return Boolean(item.isFailed);
    if (statusFilter === 'resubmission') return item.status === 'resubmission_requested' || item.evaluationStatus === 'revision_requested';
    if (statusFilter === 'late') return Boolean(item.isLate);
    if (statusFilter === 'overdue') return item.status === 'overdue';
    return true;
  });

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={a?.title || 'Assignment Details'}
      subtitle={a ? `Course: ${a.course?.title} ${a.chapterTitle ? `· Chapter: ${a.chapterTitle}` : ''} · Trainer: ${a.trainer?.name}` : ''}
      footer={<button className="btn-primary" onClick={onClose}>Close</button>}
    >
      {loading || !a ? <PageLoader /> : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-[#E9F7F6]/50 p-3.5 rounded-xl border border-[#DFECEB] text-sm">
            <div><span className="text-xs text-[#667984] block">Status</span><StatusBadge status={a.status} /></div>
            <div><span className="text-xs text-[#667984] block">Created</span><span className="font-semibold text-[#142B38]">{fmtDate(a.createdAt)}</span></div>
            <div><span className="text-xs text-[#667984] block">Deadline</span><span className="font-semibold text-[#142B38]">{a.deadline ? fmtDateTime(a.deadline) : 'No deadline'}</span></div>
            <div><span className="text-xs text-[#667984] block">Marks</span><span className="font-semibold text-[#142B38]">{a.passingMarks} pass / {a.maxMarks} max</span></div>
            <div>
              <span className="text-xs text-[#667984] block">Submissions</span>
              <span className="font-semibold text-[#142B38]">
                {stats?.submittedCount ?? stats?.totalSubmissions ?? submissions.length} / {stats?.assignedStudents ?? studentMonitoring.length}{' '}
                <span className="text-xs text-[#667984] font-normal">({stats?.evaluatedCount ?? stats?.evaluated ?? 0} evaluated)</span>
              </span>
            </div>
          </div>

          {a.description && (
            <div>
              <h4 className="font-bold text-xs uppercase tracking-wider text-[#667984] mb-1">Description</h4>
              <p className="text-sm text-[#142B38] bg-[#E9F7F6]/30 border border-[#DFECEB] rounded-xl p-3">{a.description}</p>
            </div>
          )}

          <div>
            <h4 className="font-bold text-xs uppercase tracking-wider text-[#667984] mb-1">Instructions</h4>
            <div className="bg-[#E9F7F6]/30 border border-[#DFECEB] rounded-xl p-3 text-sm text-[#142B38] whitespace-pre-wrap max-h-36 overflow-y-auto">
              {a.instructions || 'No instructions provided.'}
            </div>
          </div>

          {a.referenceFiles?.length > 0 && (
            <div>
              <h4 className="font-bold text-xs uppercase tracking-wider text-[#667984] mb-1">Reference Files</h4>
              <div className="flex flex-wrap gap-2">
                {a.referenceFiles.map((rf, idx) => (
                  <a
                    key={idx}
                    href={mediaUrl(rf.downloadUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFECEB] bg-white hover:bg-[#E9F7F6]/60 text-xs font-medium text-[#142B38] transition"
                  >
                    <Download className="h-3.5 w-3.5 text-[#078F91]" />
                    <span>{rf.originalName}</span>
                    <span className="text-[#667984]">({bytes(rf.size)})</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Student-wise Monitoring Table */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <h4 className="font-bold text-sm text-[#142B38]">Student Monitoring ({studentMonitoring.length} assigned)</h4>
                <p className="text-xs text-[#667984]">Track submission and evaluation progress for all assigned students.</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Filter student..."
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  className="input text-xs py-1.5 w-36"
                />
                <Select className="w-44 text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="all">All students ({studentMonitoring.length})</option>
                  <option value="pending">Pending ({studentMonitoring.filter((s) => s.status === 'not_submitted').length})</option>
                  <option value="submitted">Submitted ({studentMonitoring.filter((s) => s.submission).length})</option>
                  <option value="under_review">Under Review ({studentMonitoring.filter((s) => s.evaluationStatus === 'under_review' || s.status === 'submitted').length})</option>
                  <option value="evaluated">Evaluated ({studentMonitoring.filter((s) => s.evaluationStatus === 'evaluated' || s.status === 'evaluated').length})</option>
                  <option value="passed">Passed ({studentMonitoring.filter((s) => s.isPassed).length})</option>
                  <option value="failed">Failed ({studentMonitoring.filter((s) => s.isFailed).length})</option>
                  <option value="resubmission">Revision Requested ({studentMonitoring.filter((s) => s.status === 'resubmission_requested' || s.evaluationStatus === 'revision_requested').length})</option>
                  <option value="late">Late Submitted ({studentMonitoring.filter((s) => s.isLate).length})</option>
                  <option value="overdue">Overdue ({studentMonitoring.filter((s) => s.status === 'overdue').length})</option>
                </Select>
              </div>
            </div>

            <div className="border border-[#DFECEB] rounded-xl overflow-hidden bg-white max-h-80 overflow-y-auto scroll-thin">
              <table className="w-full text-left text-xs text-[#142B38]">
                <thead className="bg-[#E6F5F4]/60 border-b border-[#DFECEB] text-[#667984] font-bold uppercase tracking-wider sticky top-0">
                  <tr>
                    <th className="p-3">Student</th>
                    <th className="p-3">Submission Date</th>
                    <th className="p-3 text-center">Attempt</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Marks</th>
                    <th className="p-3">Trainer</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFECEB]">
                  {!filteredMonitoring.length ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-[#667984]">No students match this filter.</td>
                    </tr>
                  ) : (
                    filteredMonitoring.map((row, idx) => (
                      <tr key={row.student?._id || idx} className="hover:bg-[#E9F7F6]/40 transition">
                        <td className="p-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar user={row.student} size={28} />
                            <div>
                              <p className="font-semibold text-[#142B38]">{row.student?.name}</p>
                              <p className="text-[11px] text-[#667984]">{row.student?.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 text-[#667984]">
                          {row.submissionDate ? (
                            <div>
                              <p>{fmtDateTime(row.submissionDate)}</p>
                              {row.isLate && <span className="text-[10px] text-amber-600 font-bold uppercase">Late</span>}
                            </div>
                          ) : (
                            <span className="text-[#667984]/70 italic">Not submitted</span>
                          )}
                        </td>
                        <td className="p-3 text-center font-mono text-[#667984]">
                          {row.attemptNo ? `#${row.attemptNo}` : '—'}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-col gap-1 items-start">
                            <StatusBadge status={row.status} />
                            {row.isPassed && <Badge tone="green">Passed</Badge>}
                            {row.isFailed && <Badge tone="coral">Failed</Badge>}
                          </div>
                        </td>
                        <td className="p-3 font-semibold text-[#142B38]">
                          {row.marks}
                        </td>
                        <td className="p-3 text-[#667984]">
                          {row.trainer}
                        </td>
                        <td className="p-3 text-right">
                          {row.submission ? (
                            <button
                              type="button"
                              className="btn-ghost btn-sm !py-1 !px-2.5 text-[#078F91] font-semibold"
                              onClick={() => setSelectedSub(row.submission)}
                            >
                              <Eye className="h-3.5 w-3.5" />View
                            </button>
                          ) : (
                            <span className="text-[#667984] text-[11px]">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {selectedSub && (
        <Modal
          open
          onClose={() => setSelectedSub(null)}
          size="lg"
          title={`Submission · ${selectedSub.student?.name}`}
          subtitle={`Submitted ${fmtDateTime(selectedSub.submittedAt)} · Attempt ${selectedSub.attemptNo || 1}`}
          footer={<button className="btn-primary" onClick={() => setSelectedSub(null)}>Done</button>}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-[#E9F7F6]/50 p-3 rounded-xl border border-[#DFECEB]">
              <div><span className="text-xs text-[#667984] block">Status</span><StatusBadge status={selectedSub.status} /></div>
              <div><span className="text-xs text-[#667984] block">Marks Awarded</span><span className="font-bold text-base text-[#142B38]">{selectedSub.marks != null ? `${selectedSub.marks} / ${a?.maxMarks}` : 'Pending Evaluation'}</span></div>
            </div>

            {selectedSub.textSubmission && (
              <div>
                <h5 className="text-xs font-bold uppercase text-[#667984] mb-1">Student Answer</h5>
                <div className="bg-[#E9F7F6]/30 border border-[#DFECEB] rounded-xl p-3 text-sm text-[#142B38] whitespace-pre-wrap max-h-48 overflow-y-auto">{selectedSub.textSubmission}</div>
              </div>
            )}

            {selectedSub.linkSubmission && (
              <div>
                <h5 className="text-xs font-bold uppercase text-[#667984] mb-1">External Link</h5>
                <a href={selectedSub.linkSubmission.startsWith('http') ? selectedSub.linkSubmission : `https://${selectedSub.linkSubmission}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[#078F91] hover:underline text-sm font-semibold bg-[#078F91]/10 px-3 py-2 rounded-lg border border-[#078F91]/25">
                  <ExternalLink className="h-4 w-4 text-[#078F91]" />{selectedSub.linkSubmission}
                </a>
              </div>
            )}

            {selectedSub.files?.length > 0 && (
              <div>
                <h5 className="text-xs font-bold uppercase text-[#667984] mb-1">Submitted Files</h5>
                <div className="space-y-1.5">
                  {selectedSub.files.map((sf, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2.5 rounded-lg border border-[#DFECEB] bg-white text-xs text-[#142B38]">
                      <span className="font-medium truncate">{sf.originalName} ({bytes(sf.size)})</span>
                      <div className="flex items-center gap-1.5">
                        <a href={mediaUrl(sf.previewUrl)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm !py-1 cursor-pointer"><Eye className="h-3.5 w-3.5" />Preview</a>
                        <a href={mediaUrl(sf.downloadUrl)} target="_blank" rel="noreferrer" className="btn-soft btn-sm !py-1 cursor-pointer"><Download className="h-3.5 w-3.5" />Download</a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedSub.feedback && (
              <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-xl p-3">
                <h5 className="text-xs font-bold uppercase text-emerald-400 mb-0.5">Trainer Feedback</h5>
                <p className="text-sm text-emerald-200">{selectedSub.feedback}</p>
              </div>
            )}

            {selectedSub.resubmissionReason && (
              <div className="bg-amber-500/15 border border-amber-500/30 rounded-xl p-3">
                <h5 className="text-xs font-bold uppercase text-amber-400 mb-0.5">Resubmission Request</h5>
                <p className="text-sm text-amber-200">{selectedSub.resubmissionReason}</p>
                {selectedSub.resubmissionDeadline && <p className="text-xs text-amber-300 mt-1"><b>New Deadline:</b> {fmtDateTime(selectedSub.resubmissionDeadline)}</p>}
              </div>
            )}

            {selectedSub.history?.length > 0 && (
              <div className="pt-2 border-t border-[#DFECEB]">
                <h5 className="text-xs font-bold uppercase text-[#526B78] mb-1.5">Previous Submission History</h5>
                <div className="space-y-2 max-h-36 overflow-y-auto scroll-thin">
                  {selectedSub.history.map((h, i) => (
                    <div key={i} className="bg-[#F1FAF9] p-2.5 rounded-lg border border-[#DFECEB] text-xs">
                      <div className="flex justify-between font-medium text-[#647681]">
                        <span>Attempt {h.attemptNo || i + 1}</span>
                        <span>{fmtDateTime(h.submittedAt)}</span>
                      </div>
                      {h.marks != null && <p className="text-emerald-700 mt-0.5 font-semibold">Score: {h.marks}</p>}
                      {h.feedback && <p className="text-[#142C3A] mt-0.5"><b>Feedback:</b> {h.feedback}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </Modal>
  );
}

/* ------------------------------------------------ Main Page Component */
export default function QuizzesAssignments() {
  const [activeTab, setActiveTab] = useState('quizzes'); // 'quizzes' | 'assignments'
  const [quizSubTab, setQuizSubTab] = useState('catalog'); // 'catalog' | 'attempts' | 'performance'

  // Quiz Attempt filters
  const [qf, setQf] = useState({ kind: '', course: '', trainer: '', student: '', status: '', from: '', to: '' });
  const [qPage, setQPage] = useState(1);
  const setQ = (k) => (e) => { setQf((s) => ({ ...s, [k]: e.target.value })); setQPage(1); };

  // Quiz Catalog filters
  const [qCatFilter, setQCatFilter] = useState({ course: '', trainer: '', status: '', kind: '' });
  const setQCat = (k) => (e) => setQCatFilter((s) => ({ ...s, [k]: e.target.value }));

  // Assignment filters
  const [af, setAf] = useState({ course: '', trainer: '', status: '', q: '' });
  const dq = useDebounce(af.q);
  const setA = (k) => (e) => setAf((s) => ({ ...s, [k]: e.target.value }));

  // Modals
  const [inspectQuizId, setInspectQuizId] = useState(null);
  const [inspectAttemptId, setInspectAttemptId] = useState(null);
  const [inspectAssignmentId, setInspectAssignmentId] = useState(null);

  // APIs
  const meta = useApi(() => Promise.all([api.get('/admin/courses'), api.get('/admin/trainers')]), []);
  const quizStats = useApi(() => api.get('/admin/quizzes/stats'), [], { events: ['quiz:submitted', 'quiz:published'] });
  const quizCatalog = useApi(
    () => api.get('/admin/quizzes/catalog', qCatFilter),
    [JSON.stringify(qCatFilter)],
    { events: ['quiz:published', 'quiz:submitted'] }
  );
  const quizAttempts = useApi(
    () => api.get('/admin/quizzes', { ...qf, page: qPage, limit: 15 }),
    [JSON.stringify(qf), qPage],
    { events: ['quiz:submitted'] }
  );

  const assignments = useApi(
    () => api.get('/admin/assignments', { ...af, q: dq }),
    [af.course, af.trainer, af.status, dq],
    { events: ['assignment:published', 'assignment:submitted', 'assignment:submission_updated', 'assignment:evaluated', 'assignment:resubmission', 'assignment:deleted', 'assignment:changed'] }
  );

  const qData = quizAttempts.data;
  const qStats = quizStats.data?.stats;
  const cPerf = quizStats.data?.coursePerformance || [];
  const tPerf = quizStats.data?.trainerPerformance || [];
  const aData = assignments.data;
  const aStats = aData?.stats;

  return (
    <>
      <PageHeader
        title="Quizzes & Assignments"
        subtitle="Comprehensive central monitoring for all quizzes, student attempts, course assignments, and evaluations."
      />

      <div className="mb-6 inline-flex">
        <Tabs
          variant="capsule"
          containerClassName="mb-0"
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            { id: 'quizzes', label: 'Quiz Monitoring' },
            { id: 'assignments', label: 'Assignment Monitoring' },
          ]}
        />
      </div>

      {/* ------------------------------------------------ TAB 1: QUIZ MONITORING */}
      {activeTab === 'quizzes' && (
        <div className="space-y-6">
          {/* Top KPI row - 4 Solid Style Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <SolidStatCard
              color="purple"
              value={qStats?.totalQuizzes ?? '…'}
              label="Total Quizzes"
              hint={`${qStats?.publishedQuizzes ?? 0} pub · ${qStats?.draftQuizzes ?? 0} draft`}
              icon={ListChecks}
            />
            <SolidStatCard
              color="teal"
              value={qStats?.totalAttempts ?? '…'}
              label="Total Attempts"
              hint={`${qStats?.avgScore ?? 0}% avg score`}
              icon={Clock}
            />
            <SolidStatCard
              color="coral"
              value={qStats?.completedAttempts ?? '…'}
              label="Completed"
              hint={`${qStats?.passRate ?? 0}% pass rate`}
              icon={CheckCircle2}
            />
            <SolidStatCard
              color="navy"
              value={qStats?.pendingAttempts ?? '…'}
              label="Pending"
              hint="Awaiting submission"
              icon={RotateCcw}
            />
          </div>

          {/* Sub Navigation */}
          <div className="flex border-b border-[#DCEBEA] gap-2 mb-5">
            <button
              type="button"
              onClick={() => setQuizSubTab('catalog')}
              className={cx(
                'px-4 py-2 text-sm font-semibold border-b-2 transition -mb-px flex items-center gap-2 cursor-pointer',
                quizSubTab === 'catalog'
                  ? 'border-[#078F91] text-[#078F91] font-bold'
                  : 'border-transparent text-[#647681] hover:text-[#142C3A] hover:border-[#DCEBEA]'
              )}
            >
              <BookOpen className="h-4 w-4" />
              All Quizzes ({quizCatalog.data?.items?.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setQuizSubTab('attempts')}
              className={cx(
                'px-4 py-2 text-sm font-semibold border-b-2 transition -mb-px flex items-center gap-2 cursor-pointer',
                quizSubTab === 'attempts'
                  ? 'border-[#078F91] text-[#078F91] font-bold'
                  : 'border-transparent text-[#647681] hover:text-[#142C3A] hover:border-[#DCEBEA]'
              )}
            >
              <Clock className="h-4 w-4" />
              Attempt History ({qData?.total || 0})
            </button>
            <button
              type="button"
              onClick={() => setQuizSubTab('performance')}
              className={cx(
                'px-4 py-2 text-sm font-semibold border-b-2 transition -mb-px flex items-center gap-2 cursor-pointer',
                quizSubTab === 'performance'
                  ? 'border-[#078F91] text-[#078F91] font-bold'
                  : 'border-transparent text-[#647681] hover:text-[#142C3A] hover:border-[#DCEBEA]'
              )}
            >
              <BarChart3 className="h-4 w-4" />
              Course & Trainer Performance
            </button>
          </div>

          {/* SUB-VIEW 1: QUIZ CATALOG */}
          {quizSubTab === 'catalog' && (
            <div className="space-y-4">
              <div className="card p-3.5 flex flex-wrap gap-3">
                <Select className="w-48" value={qCatFilter.course} onChange={setQCat('course')}>
                  <option value="">All courses</option>
                  {(meta.data?.[0].items || []).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
                </Select>
                <Select className="w-48" value={qCatFilter.trainer} onChange={setQCat('trainer')}>
                  <option value="">All trainers</option>
                  {(meta.data?.[1].items || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                </Select>
                <Select className="w-36" value={qCatFilter.kind} onChange={setQCat('kind')}>
                  <option value="">All types</option>
                  <option value="weekly">Weekly quiz</option>
                  <option value="video">Video quiz</option>
                </Select>
                <Select className="w-36" value={qCatFilter.status} onChange={setQCat('status')}>
                  <option value="">All status</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </Select>
              </div>

              <SectionCard accent="purple" title="Quizzes Catalog" subtitle="All quizzes created across courses and chapters.">
                <DataTable
                  loading={quizCatalog.loading}
                  rows={quizCatalog.data?.items}
                  columns={[
                    {
                      key: 'q',
                      label: 'Quiz Title & Kind',
                      render: (q) => (
                        <div>
                          <p className="font-semibold text-[#142C3A]">{q.title}</p>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <Badge tone={q.kind === 'video' ? 'blue' : 'amber'}>{q.kind} quiz</Badge>
                            {q.chapterTitle && <span className="text-[11px] text-[#647681]">· {q.chapterTitle}</span>}
                          </div>
                        </div>
                      ),
                    },
                    {
                      key: 'c',
                      label: 'Course & Trainer',
                      render: (q) => (
                        <div>
                          <p className="font-semibold text-[#142C3A]">{q.course?.title || '—'}</p>
                          <p className="text-xs text-[#647681]">Trainer: {q.trainer?.name || '—'}</p>
                        </div>
                      ),
                    },
                    {
                      key: 'qd',
                      label: 'Questions & Duration',
                      render: (q) => (
                        <div className="text-xs">
                          <span className="font-semibold text-[#142C3A]">{q.questionCount} Questions</span>
                          <span className="text-[#647681] block">{q.durationMin ? `${q.durationMin} mins` : 'No timer'}</span>
                        </div>
                      ),
                    },
                    {
                      key: 'm',
                      label: 'Marks',
                      render: (q) => (
                        <div className="text-xs">
                          <span className="font-bold text-[#142C3A]">{q.passMarks} pass / {q.maxMarks} max</span>
                        </div>
                      ),
                    },
                    {
                      key: 'aud',
                      label: 'Audience',
                      render: (q) => (
                        <Badge tone={q.targetType === 'students' ? 'amber' : 'green'}>
                          {q.targetType === 'students' ? `${q.assignedStudentsCount} students` : 'All Enrolled'}
                        </Badge>
                      ),
                    },
                    {
                      key: 'att',
                      label: 'Student Attempts',
                      render: (q) => (
                        <div className="text-xs">
                          <span className="font-bold text-[#142C3A]">{q.attempts} attempts</span>
                          <span className="text-[#647681] block">Avg: {q.avgScore}%</span>
                        </div>
                      ),
                    },
                    {
                      key: 'st',
                      label: 'Status',
                      render: (q) => <StatusBadge status={q.status} />,
                    },
                    {
                      key: 'act',
                      label: '',
                      render: (q) => (
                        <button
                          type="button"
                          className="btn-soft btn-sm"
                          onClick={() => setInspectQuizId(q._id)}
                        >
                          <Eye className="h-3.5 w-3.5" />Inspect
                        </button>
                      ),
                    },
                  ]}
                  empty={<EmptyState title="No quizzes found" text="Quizzes created by trainers will appear here." />}
                />
              </SectionCard>
            </div>
          )}

          {/* SUB-VIEW 2: ATTEMPTS HISTORY */}
          {quizSubTab === 'attempts' && (
            <div className="space-y-4">
              <div className="card p-3.5 grid sm:grid-cols-3 lg:grid-cols-7 gap-3">
                <Select value={qf.kind} onChange={setQ('kind')}>
                  <option value="">All quiz types</option>
                  <option value="video">Video quiz</option>
                  <option value="weekly">Weekly quiz</option>
                </Select>
                <Select value={qf.course} onChange={setQ('course')}>
                  <option value="">All courses</option>
                  {(meta.data?.[0].items || []).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
                </Select>
                <Select value={qf.trainer} onChange={setQ('trainer')}>
                  <option value="">All trainers</option>
                  {(meta.data?.[1].items || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                </Select>
                <Select value={qf.student} onChange={setQ('student')}>
                  <option value="">All students</option>
                  {(qData?.students || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                </Select>
                <Select value={qf.status} onChange={setQ('status')}>
                  <option value="">Any status</option>
                  <option value="completed">Completed</option>
                  <option value="in_progress">In progress</option>
                </Select>
                <input type="date" className="input" value={qf.from} onChange={setQ('from')} aria-label="From date" />
                <input type="date" className="input" value={qf.to} onChange={setQ('to')} aria-label="To date" />
              </div>

              <SectionCard accent="orange" title="Quiz Attempts History" subtitle="Live student quiz attempts with real-time scoring and inspection.">
                <DataTable
                  loading={quizAttempts.loading}
                  rows={qData?.items}
                  columns={[
                    { key: 's', label: 'Student', render: (r) => <div className="flex items-center gap-2.5 min-w-[150px]"><Avatar user={r.student} size={30} /><span className="font-semibold text-[#142C3A]">{r.student?.name}</span></div> },
                    { key: 'c', label: 'Course', render: (r) => <div><p className="font-semibold text-[#142C3A]">{r.course}</p><p className="text-xs text-[#647681]">Trainer: {r.trainer}</p></div> },
                    { key: 'q', label: 'Quiz', render: (r) => <div><p className="font-semibold text-[#142C3A]">{r.quizTitle}</p><Badge tone={r.quizType === 'video' ? 'blue' : 'amber'}>{r.quizType} · attempt {r.attemptNo}</Badge></div> },
                    { key: 't', label: 'Questions', render: (r) => <span className="font-medium text-[#142C3A]">{r.correct}/{r.totalQuestions} correct</span> },
                    { key: 'm', label: 'Score', render: (r) => <span className="font-bold text-[#142C3A]">{r.marks}/{r.maxMarks} ({r.percentage}%)</span> },
                    { key: 'p', label: 'Result', render: (r) => (r.status === 'Completed' ? <StatusBadge status={r.passed ? 'passed' : 'failed'} /> : <Badge tone="purple">In progress</Badge>) },
                    { key: 'd', label: 'Date', render: (r) => <span className="text-xs text-[#526B78] font-medium">{fmtDateTime(r.date)}</span> },
                    { key: 'act', label: '', render: (r) => <button className="btn-ghost btn-sm" onClick={() => setInspectAttemptId(r._id)}><Eye className="h-3.5 w-3.5" />Review</button> },
                  ]}
                  empty={<EmptyState title="No quiz attempts found" text="Attempts will show here as students complete quizzes." />}
                />
                {qData && <Pagination page={qData.page} pages={qData.pages} total={qData.total} onPage={setQPage} label="attempts" />}
              </SectionCard>
            </div>
          )}

          {/* SUB-VIEW 3: PERFORMANCE */}
          {quizSubTab === 'performance' && (
            <div className="grid lg:grid-cols-2 gap-6">
              <SectionCard accent="purple" title="Course-wise Quiz Performance" subtitle="Aggregated quiz activity across active courses.">
                <DataTable
                  rows={cPerf}
                  columns={[
                    { key: 't', label: 'Course', render: (c) => <div><p className="font-semibold text-[#142C3A]">{c.title}</p><p className="text-xs text-[#647681]">Trainer: {c.trainer}</p></div> },
                    { key: 'q', label: 'Quizzes', render: (c) => <span className="text-xs font-semibold text-[#142C3A]">{c.publishedQuizzes} / {c.totalQuizzes}</span> },
                    { key: 'att', label: 'Attempts', render: (c) => <span className="font-bold text-[#142C3A]">{c.attempts}</span> },
                    { key: 'avg', label: 'Avg Score', render: (c) => <span className="font-bold text-[#704181]">{c.avgScore}%</span> },
                    { key: 'pr', label: 'Pass Rate', render: (c) => <span className="font-bold text-emerald-600">{c.passRate}%</span> },
                  ]}
                  empty={<EmptyState title="No course performance data" text="Data will appear as quizzes are attempted." />}
                />
              </SectionCard>

              <SectionCard accent="blue" title="Trainer-wise Quiz Performance" subtitle="Quiz creation and student performance by trainer.">
                <DataTable
                  rows={tPerf}
                  columns={[
                    { key: 'tr', label: 'Trainer', render: (t) => <p className="font-semibold text-[#142C3A]">{t.name}</p> },
                    { key: 'c', label: 'Courses', render: (t) => <span className="text-xs font-medium text-[#647681]">{t.coursesCount}</span> },
                    { key: 'q', label: 'Quizzes', render: (t) => <span className="text-xs font-semibold text-[#142C3A]">{t.totalQuizzes}</span> },
                    { key: 'att', label: 'Student Attempts', render: (t) => <span className="font-bold text-[#142C3A]">{t.attempts}</span> },
                    { key: 'avg', label: 'Avg Score', render: (t) => <span className="font-bold text-[#704181]">{t.avgScore}%</span> },
                    { key: 'pr', label: 'Pass Rate', render: (t) => <span className="font-bold text-emerald-600">{t.passRate}%</span> },
                  ]}
                  empty={<EmptyState title="No trainer performance data" text="Data will appear as trainers create quizzes." />}
                />
              </SectionCard>
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------ TAB 2: ASSIGNMENT MONITORING */}
      {activeTab === 'assignments' && (
        <div className="space-y-6">
          {/* Top KPI row - 6 Solid Style Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            <SolidStatCard
              color="purple"
              value={aStats?.totalAssignments ?? '…'}
              label="Total Assignments"
              icon={FileText}
            />
            <SolidStatCard
              color="teal"
              value={aStats?.pendingSubmissions ?? '…'}
              label="Pending"
              icon={Clock}
            />
            <SolidStatCard
              color="coral"
              value={aStats?.submittedAssignments ?? '…'}
              label="Submitted"
              icon={CheckCircle2}
            />
            <SolidStatCard
              color="navy"
              value={aStats?.evaluatedAssignments ?? '…'}
              label="Evaluated"
              icon={Trophy}
            />
            <SolidStatCard
              color="coral"
              value={aStats?.overdueAssignments ?? '…'}
              label="Overdue"
              icon={AlertCircle}
            />
            <SolidStatCard
              color="purple"
              value={aStats?.resubmissionRequests ?? '…'}
              label="Resubmission"
              icon={RotateCcw}
            />
          </div>

          {/* Filter Bar */}
          <div className="card p-3.5 flex flex-wrap gap-3">
            <SearchInput
              className="flex-1 min-w-[200px]"
              value={af.q}
              onChange={(v) => setAf((s) => ({ ...s, q: v }))}
              placeholder="Search assignment title..."
            />
            <Select className="w-44" value={af.course} onChange={setA('course')}>
              <option value="">All courses</option>
              {(meta.data?.[0].items || []).map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}
            </Select>
            <Select className="w-44" value={af.trainer} onChange={setA('trainer')}>
              <option value="">All trainers</option>
              {(meta.data?.[1].items || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </Select>
            <Select className="w-36" value={af.status} onChange={setA('status')}>
              <option value="">All status</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
            </Select>
          </div>

          {/* Assignments List */}
          <SectionCard accent="purple" title="Course Assignments" subtitle="Trainer-assigned coursework, submission progress, and evaluations.">
            <DataTable
              loading={assignments.loading}
              rows={aData?.items}
              columns={[
                {
                  key: 't',
                  label: 'Assignment',
                  render: (a) => (
                    <div>
                      <p className="font-semibold text-[#142C3A]">{a.title}</p>
                      <p className="text-xs text-[#647681]">
                        {a.course?.title} {a.chapterTitle ? `· Chapter: ${a.chapterTitle}` : ''}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'tr',
                  label: 'Trainer',
                  render: (a) => <span className="text-xs font-semibold text-[#142C3A]">{a.trainer?.name || '—'}</span>,
                },
                {
                  key: 'aud',
                  label: 'Target',
                  render: (a) => (
                    <Badge tone={a.targetType === 'students' ? 'amber' : 'green'}>
                      {a.targetType === 'students' ? `${a.stats?.assignedStudents || 0} students` : 'All Enrolled'}
                    </Badge>
                  ),
                },
                {
                  key: 'd',
                  label: 'Deadline',
                  render: (a) => <span className="text-xs text-[#526B78] font-medium">{a.deadline ? fmtDateTime(a.deadline) : 'No deadline'}</span>,
                },
                {
                  key: 'm',
                  label: 'Marks',
                  render: (a) => <span className="font-semibold text-[#142C3A]">{a.passingMarks} pass / {a.maxMarks} max</span>,
                },
                {
                  key: 'sub',
                  label: 'Submissions',
                  render: (a) => (
                    <span className="font-bold text-[#142C3A]">
                      {a.stats?.totalSubmissions || 0} / {a.stats?.assignedStudents || 0}{' '}
                      <span className="text-xs text-[#647681] font-normal">({a.stats?.evaluated || 0} evaluated)</span>
                    </span>
                  ),
                },
                { key: 'st', label: 'Status', render: (a) => <StatusBadge status={a.status} /> },
                {
                  key: 'act',
                  label: '',
                  render: (a) => (
                    <button
                      type="button"
                      className="btn-soft btn-sm"
                      onClick={() => setInspectAssignmentId(a._id)}
                    >
                      <Eye className="h-3.5 w-3.5" />Monitor Assignment
                    </button>
                  ),
                },
              ]}
              empty={<EmptyState title="No assignments found" text="Assignments will appear once trainers create and publish them." />}
            />
          </SectionCard>
        </div>
      )}

      {/* Inspect modals */}
      {inspectQuizId && <QuizDetailModal quizId={inspectQuizId} onClose={() => setInspectQuizId(null)} />}
      {inspectAttemptId && <AttemptDetailModal attemptId={inspectAttemptId} onClose={() => setInspectAttemptId(null)} />}
      {inspectAssignmentId && <AssignmentDetailModal assignmentId={inspectAssignmentId} onClose={() => setInspectAssignmentId(null)} />}
    </>
  );
}
