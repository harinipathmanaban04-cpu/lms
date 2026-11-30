import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Film,
  Trophy,
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  Clock,
  Search,
  Eye,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  RotateCcw,
  Check,
  XCircle,
  Calendar,
  User,
  BookOpen,
  Layers,
  ArrowUpRight,
  AlertCircle,
  FileCode,
  FileSpreadsheet,
  File,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api, download, assetUrl, mediaUrl } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import {
  PageHeader,
  StatCard,
  SolidStatCard,
  SectionCard,
  ProgressBar,
  StatusBadge,
  Badge,
  EmptyState,
  PageLoader,
  ErrorState,
  Modal,
  Avatar,
  Select,
  cx,
} from '../../components/ui.jsx';
import { fmtDate, fmtDateTime, bytes } from '../../utils/format.js';

/* ---------------------------------------------------------------- helpers */
function fileIcon(mime = '', name = '') {
  if (mime.includes('image')) return FileText;
  if (mime.includes('pdf')) return FileText;
  if (mime.includes('spreadsheet') || name.endsWith('.xlsx') || name.endsWith('.csv')) return FileSpreadsheet;
  if (mime.includes('zip') || mime.includes('rar') || name.endsWith('.zip')) return FileCode;
  return File;
}

function getAssignmentStatusTone(status) {
  switch (status) {
    case 'evaluated':
    case 'passed':
      return 'green';
    case 'submitted':
    case 'in_progress':
      return 'blue';
    case 'late_submitted':
    case 'revision_requested':
      return 'amber';
    case 'failed':
    case 'overdue':
      return 'coral';
    default:
      return 'slate';
  }
}

function getAssignmentStatusLabel(status) {
  switch (status) {
    case 'evaluated':
      return 'Evaluated';
    case 'submitted':
      return 'Submitted';
    case 'late_submitted':
      return 'Late Submitted';
    case 'under_review':
      return 'Under Review';
    case 'revision_requested':
      return 'Revision Requested';
    case 'in_progress':
      return 'In Progress';
    case 'overdue':
      return 'Overdue';
    case 'not_started':
      return 'Not Started';
    case 'passed':
      return 'Passed';
    case 'failed':
      return 'Failed';
    default:
      return status?.replace(/_/g, ' ') || 'Unknown';
  }
}

function getResultTone(result) {
  switch (result) {
    case 'passed':
      return 'green';
    case 'failed':
      return 'coral';
    case 'under_review':
      return 'blue';
    case 'revision':
      return 'amber';
    default:
      return 'slate';
  }
}

function getResultLabel(result) {
  switch (result) {
    case 'passed':
      return 'Passed';
    case 'failed':
      return 'Failed';
    case 'under_review':
      return 'Under Review';
    case 'revision':
      return 'Revision';
    case 'not_started':
      return 'Not Started';
    case 'pending':
      return 'Pending';
    default:
      return result || '—';
  }
}

/* ---------------------------------------------------------------- ASSIGNMENT DETAILS MODAL */
function AssignmentDetailsModal({ assignment, onClose }) {
  const toast = useToast();
  if (!assignment) return null;

  const a = assignment;
  const sub = a.submission;
  const isEvaluated = a.isEvaluated;
  const hasReferenceFiles = (a.referenceFiles || []).length > 0;
  const hasSubmissionFiles = (sub?.files || []).length > 0;
  const hasHistory = (a.history || []).length > 0;

  const handleDownload = async (url, fallbackName) => {
    try {
      const apiPath = url.startsWith('/api/') ? url.slice(4) : url;
      await download(apiPath, null, fallbackName);
      toast.success('Download started');
    } catch (e) {
      toast.error(e.message || 'Download failed');
    }
  };

  const openPreview = (url) => {
    window.open(mediaUrl(url), '_blank', 'noopener,noreferrer');
  };

  return (
    <Modal
      open={Boolean(a)}
      onClose={onClose}
      title={a.title}
      subtitle={`${a.course?.title || 'Course'} · Assigned by ${a.trainer?.name || 'Trainer'}`}
      size="xl"
      footer={
        <div className="flex items-center justify-between w-full">
          <div className="text-xs text-[#647681] flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-[#647681]" />
            <span>Assigned: {fmtDate(a.assignedDate)}</span>
            {a.deadline && (
              <>
                <span className="text-[#647681]">·</span>
                <span>Deadline: {fmtDateTime(a.deadline)}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {(a.status === 'revision_requested' || a.status === 'not_started' || a.status === 'in_progress') && (
              <Link
                to="/student/quizzes?tab=assignments"
                className="btn-primary btn-sm flex items-center gap-1.5"
                onClick={onClose}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Go to Submit Work
              </Link>
            )}
            <button onClick={onClose} className="btn-secondary btn-sm">
              Close
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Score & Evaluation Overview Card */}
        <div className="rounded-2xl border border-[#DFECEB] bg-[#F1FAF9] p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className={cx(
                  'h-12 w-12 rounded-2xl grid place-items-center shadow-sm shrink-0',
                  isEvaluated
                    ? a.isPassed
                    ? 'bg-emerald-500 text-white'
                    : 'bg-rose-500 text-white'
                  : a.status === 'revision_requested'
                  ? 'bg-amber-500 text-white'
                  : 'bg-purple-600 text-white'
                )}
              >
                {isEvaluated ? (
                  a.isPassed ? (
                    <Check className="h-6 w-6 stroke-[2.5]" />
                  ) : (
                    <XCircle className="h-6 w-6 stroke-[2.5]" />
                  )
                ) : a.status === 'revision_requested' ? (
                  <RotateCcw className="h-6 w-6" />
                ) : (
                  <Clock className="h-6 w-6" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-[#142C3A]">
                    {isEvaluated
                      ? `${a.obtainedMarks} / ${a.maxMarks} Marks`
                      : a.status === 'revision_requested'
                      ? 'Revision Requested'
                      : sub
                      ? 'Submitted for Review'
                      : 'Not Submitted Yet'}
                  </h3>
                  <Badge tone={getAssignmentStatusTone(a.status)}>
                    {getAssignmentStatusLabel(a.status)}
                  </Badge>
                  {isEvaluated && (
                    <Badge tone={a.isPassed ? 'green' : 'coral'}>
                      {a.isPassed ? 'PASSED' : 'NOT PASSED'}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[#647681] mt-0.5">
                  Passing requirement: {a.passingMarks} / {a.maxMarks} marks (
                  {Math.round(((a.passingMarks || 40) / (a.maxMarks || 100)) * 100)}%)
                  {isEvaluated && a.percentage != null && ` · Scored: ${a.percentage}%`}
                </p>
              </div>
            </div>

            {/* Quick Metrics */}
            <div className="flex items-center gap-4 text-right">
              <div>
                <p className="text-[11px] font-semibold text-[#526B78] uppercase tracking-wider">
                  Submission Date
                </p>
                <p className="text-xs font-bold text-[#142C3A]">
                  {a.submissionDate ? fmtDateTime(a.submissionDate) : 'Not submitted'}
                </p>
              </div>
              <div className="h-8 w-px bg-[#DFECEB]" />
              <div>
                <p className="text-[11px] font-semibold text-[#526B78] uppercase tracking-wider">
                  Attempt No
                </p>
                <p className="text-xs font-bold text-[#142C3A]">#{a.attemptNo || 1}</p>
              </div>
            </div>
          </div>

          {/* Progress bar if evaluated */}
          {isEvaluated && a.percentage != null && (
            <div className="mt-4 pt-3.5 border-t border-[#DFECEB]">
              <div className="flex justify-between items-center text-xs font-semibold mb-1">
                <span className="text-[#647681]">Score Percentage</span>
                <span className={a.isPassed ? 'text-emerald-700' : 'text-rose-700'}>
                  {a.percentage}%
                </span>
              </div>
              <ProgressBar
                value={a.percentage}
                tone={a.isPassed ? 'brand' : 'coral'}
                height="h-2.5"
              />
            </div>
          )}
        </div>

        {/* Revision Requested Callout Box */}
        {a.resubmissionReason && (
          <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-bold text-amber-900">
                  Revision Requested by Trainer
                </h4>
                <p className="text-xs text-amber-800 mt-1 whitespace-pre-wrap leading-relaxed">
                  {a.resubmissionReason}
                </p>
                {a.resubmissionDeadline && (
                  <p className="text-xs font-semibold text-amber-700 mt-2">
                    Resubmission Deadline: {fmtDateTime(a.resubmissionDeadline)}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Trainer Feedback / Evaluation Section */}
        {isEvaluated && (
          <div className="rounded-xl border border-[#DFECEB] p-4 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-[#DFECEB] pb-2.5 mb-3">
              <div className="flex items-center gap-2.5">
                <Avatar
                  user={a.trainer}
                  name={a.evaluator?.name || a.trainer?.name}
                  size={32}
                />
                <div>
                  <h4 className="text-xs font-bold text-[#142C3A]">
                    Evaluation & Feedback
                  </h4>
                  <p className="text-[11px] text-[#647681]">
                    Evaluated by {a.evaluator?.name || a.trainer?.name || 'Trainer'}
                    {a.evaluatedAt && ` on ${fmtDateTime(a.evaluatedAt)}`}
                  </p>
                </div>
              </div>
              <Badge tone="green">Verified Evaluation</Badge>
            </div>
            {a.feedback ? (
              <div className="text-xs text-[#142C3A] whitespace-pre-wrap leading-relaxed bg-[#F1FAF9] p-3 rounded-lg border border-[#DFECEB]">
                {a.feedback}
              </div>
            ) : (
              <p className="text-xs text-[#647681] italic">No written feedback provided.</p>
            )}
          </div>
        )}

        {/* Instructions & Reference Materials */}
        <div className="rounded-xl border border-[#DFECEB] p-4 bg-white shadow-xs space-y-3">
          <h4 className="text-xs font-bold text-[#142C3A] uppercase tracking-wider flex items-center gap-1.5">
            <BookOpen className="h-4 w-4 text-[#704181]" />
            Assignment Instructions & Brief
          </h4>
          {a.description && (
            <p className="text-xs text-[#142C3A] leading-relaxed">{a.description}</p>
          )}
          {a.instructions && (
            <div className="text-xs text-[#142C3A] whitespace-pre-wrap leading-relaxed bg-[#F1FAF9] p-3 rounded-lg border border-[#DFECEB]">
              {a.instructions}
            </div>
          )}

          {/* Reference Files */}
          {hasReferenceFiles && (
            <div className="mt-3 pt-3 border-t border-[#DFECEB]">
              <p className="text-xs font-bold text-[#142C3A] mb-2">Reference Files / Attachments</p>
              <div className="grid sm:grid-cols-2 gap-2">
                {a.referenceFiles.map((f, i) => {
                  const Icon = fileIcon(f.mime, f.originalName);
                  return (
                    <div
                      key={i}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-[#DFECEB] bg-[#F1FAF9] hover:bg-[#E6F5F4] transition"
                    >
                      <div className="flex items-center gap-2 min-w-0 mr-2">
                        <Icon className="h-4 w-4 text-[#704181] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#142C3A] truncate">
                            {f.originalName || `File ${i + 1}`}
                          </p>
                          <p className="text-[10px] text-[#647681]">{bytes(f.size)}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openPreview(f.previewUrl)}
                          className="p-1 rounded text-[#647681] hover:text-[#078F91] hover:bg-[#E6F5F4]"
                          title="Preview"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(f.downloadUrl, f.originalName)}
                          className="p-1 rounded text-[#647681] hover:text-[#078F91] hover:bg-[#E6F5F4]"
                          title="Download"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Student's Submission Content */}
        <div className="rounded-xl border border-[#DFECEB] p-4 bg-white shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-[#DFECEB] pb-2">
            <h4 className="text-xs font-bold text-[#142C3A] uppercase tracking-wider flex items-center gap-1.5">
              <FileCheck2 className="h-4 w-4 text-emerald-600" />
              Your Submitted Work
            </h4>
            <span className="text-[11px] text-[#647681]">
              {a.submissionDate ? `Submitted ${fmtDateTime(a.submissionDate)}` : 'No submission recorded'}
            </span>
          </div>

          {!sub ? (
            <EmptyState compact title="No submission yet" text="You have not submitted work for this assignment." />
          ) : (
            <div className="space-y-3">
              {/* External Link */}
              {sub.linkSubmission && (
                <div>
                  <label className="text-[11px] font-semibold text-[#526B78] uppercase">External Project / Code Link</label>
                  <a
                    href={sub.linkSubmission.startsWith('http') ? sub.linkSubmission : `https://${sub.linkSubmission}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[#078F91] hover:underline break-all"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    {sub.linkSubmission}
                  </a>
                </div>
              )}

              {/* Text Submission */}
              {sub.textSubmission && (
                <div>
                  <label className="text-[11px] font-semibold text-[#526B78] uppercase">Written Response</label>
                  <div className="mt-1 text-xs text-[#142C3A] whitespace-pre-wrap leading-relaxed bg-[#F1FAF9] p-3 rounded-lg border border-[#DFECEB] font-mono">
                    {sub.textSubmission}
                  </div>
                </div>
              )}

              {/* Submitted Files */}
              {hasSubmissionFiles && (
                <div>
                  <label className="text-[11px] font-semibold text-[#526B78] uppercase">Attached Files</label>
                  <div className="mt-1.5 grid sm:grid-cols-2 gap-2">
                    {sub.files.map((f, i) => {
                      const Icon = fileIcon(f.mime, f.originalName);
                      return (
                        <div
                          key={i}
                          className="flex items-center justify-between p-2.5 rounded-lg border border-[#DFECEB] bg-[#F1FAF9] hover:bg-[#E6F5F4] transition"
                        >
                          <div className="flex items-center gap-2 min-w-0 mr-2">
                            <Icon className="h-4 w-4 text-emerald-600 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-[#142C3A] truncate">
                                {f.originalName || `Submission File ${i + 1}`}
                              </p>
                              <p className="text-[10px] text-[#647681]">{bytes(f.size)}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openPreview(f.previewUrl)}
                              className="p-1 rounded text-[#647681] hover:text-[#078F91] hover:bg-[#E6F5F4]"
                              title="Preview"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownload(f.downloadUrl, f.originalName)}
                              className="p-1 rounded text-[#647681] hover:text-[#078F91] hover:bg-[#E6F5F4]"
                              title="Download"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Resubmission History */}
        {hasHistory && (
          <div className="rounded-xl border border-[#DFECEB] p-4 bg-white shadow-xs">
            <h4 className="text-xs font-bold text-[#142C3A] uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <RotateCcw className="h-4 w-4 text-[#647681]" />
              Previous Attempt History ({a.history.length})
            </h4>
            <div className="space-y-3">
              {a.history.map((h, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-[#DFECEB] bg-[#F1FAF9] p-3 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#142C3A]">
                      Attempt #{h.attemptNo || i + 1}
                    </span>
                    <span className="text-[#647681]">{fmtDateTime(h.submittedAt)}</span>
                  </div>
                  {h.marks != null && (
                    <p className="font-semibold text-[#142C3A]">
                      Score: {h.marks} marks ·{' '}
                      <span className="text-[#647681] font-normal">
                        Feedback: {h.feedback || '—'}
                      </span>
                    </p>
                  )}
                  {h.resubmissionReason && (
                    <p className="text-amber-800 bg-amber-50 p-2 rounded border border-amber-200">
                      Revision note: {h.resubmissionReason}
                    </p>
                  )}
                  {h.textSubmission && (
                    <p className="text-[#647681] font-mono text-[11px] line-clamp-2">
                      {h.textSubmission}
                    </p>
                  )}
                  {h.linkSubmission && (
                    <a
                      href={h.linkSubmission}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#078F91] hover:underline block truncate"
                    >
                      {h.linkSubmission}
                    </a>
                  )}
                  {(h.files || []).length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {h.files.map((f, fi) => (
                        <button
                          key={fi}
                          type="button"
                          onClick={() => handleDownload(f.downloadUrl, f.originalName)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-[#DFECEB] text-[11px] text-[#142C3A] hover:bg-[#E6F5F4] transition"
                        >
                          <Download className="h-3 w-3" />
                          {f.originalName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- MAIN PERFORMANCE COMPONENT */
export default function Performance() {
  const [courseFilter, setCourseFilter] = useState('');
  const [assignmentSearch, setAssignmentSearch] = useState('');
  const [assignmentStatusTab, setAssignmentStatusTab] = useState('all');
  const [selectedAssignment, setSelectedAssignment] = useState(null);

  const { data, error, reload, loading } = useApi(
    () => api.get('/student/performance'),
    [],
    {
      events: [
        'assignment:evaluated',
        'assignment:new',
        'assignment:resubmission',
        'progress:update',
        'quiz:submitted',
      ],
    }
  );

  const coursesList = data?.courses || [];
  const assignmentsList = data?.assignments || [];
  const trendList = data?.trend || [];
  const summary = data?.summary || {
    overallProgress: { percentage: 0, completedVideos: 0, totalVideos: 0 },
    quizAverage: { avgPct: 0, attempts: 0, passed: 0, failed: 0 },
    assignmentAverage: { avgPct: null, evaluated: 0, totalAssigned: 0 },
    totalMarks: { obtained: 0, max: 0, percentage: 0 },
    passedFailed: {
      totalPassed: 0,
      totalFailed: 0,
      passedQuizzes: 0,
      failedQuizzes: 0,
      passedAssignments: 0,
      failedAssignments: 0,
    },
    assignmentStatus: { pending: 0, submitted: 0, evaluated: 0, revisionRequested: 0 },
  };

  // Overall completion status: 'Complete' | 'In Progress' | 'Pending'
  const overallStatus = useMemo(() => {
    const totalVideos = summary.overallProgress.totalVideos || 0;
    const completedVideos = summary.overallProgress.completedVideos || 0;
    const isVideoDone = totalVideos > 0 && completedVideos >= totalVideos;
    const totalAssignments = summary.assignmentAverage.totalAssigned || 0;
    const evaluatedAssignments = summary.assignmentAverage.evaluated || 0;
    const isAssignDone = totalAssignments > 0 ? evaluatedAssignments >= totalAssignments : true;
    const hasPendingAssignments =
      (summary.assignmentStatus.pending || 0) > 0 || (summary.assignmentStatus.submitted || 0) > 0;

    if (isVideoDone && isAssignDone && !hasPendingAssignments) {
      return 'Complete';
    }
    if (completedVideos > 0 || evaluatedAssignments > 0 || summary.quizAverage.attempts > 0 || hasPendingAssignments) {
      return 'In Progress';
    }
    return 'Pending';
  }, [summary]);

  // Filtered courses
  const filteredCourses = useMemo(() => {
    if (!courseFilter) return coursesList;
    return coursesList.filter((c) => String(c.courseId) === String(courseFilter));
  }, [coursesList, courseFilter]);

  // Filtered assignments
  const filteredAssignments = useMemo(() => {
    return assignmentsList.filter((a) => {
      // Course filter
      if (courseFilter && String(a.course?._id) !== String(courseFilter)) return false;

      // Status tab filter
      if (assignmentStatusTab === 'evaluated' && !a.isEvaluated) return false;
      if (
        assignmentStatusTab === 'submitted' &&
        (a.status !== 'submitted' && a.status !== 'late_submitted' && a.result !== 'under_review')
      )
        return false;
      if (assignmentStatusTab === 'revision' && a.status !== 'revision_requested') return false;
      if (
        assignmentStatusTab === 'pending' &&
        (a.status !== 'not_started' && a.status !== 'in_progress')
      )
        return false;
      if (assignmentStatusTab === 'overdue' && a.status !== 'overdue') return false;

      // Search keyword filter
      if (assignmentSearch.trim()) {
        const q = assignmentSearch.toLowerCase();
        const matchTitle = a.title?.toLowerCase().includes(q);
        const matchCourse = a.course?.title?.toLowerCase().includes(q);
        const matchTrainer = a.trainer?.name?.toLowerCase().includes(q);
        if (!matchTitle && !matchCourse && !matchTrainer) return false;
      }

      return true;
    });
  }, [assignmentsList, courseFilter, assignmentStatusTab, assignmentSearch]);

  // Chart data for Marks by Course
  const marksChartData = useMemo(() => {
    return (filteredCourses.length ? filteredCourses : coursesList).map((c) => ({
      name: c.title?.length > 18 ? `${c.title.slice(0, 16)}…` : c.title,
      fullName: c.title,
      'Quiz Marks': c.quizObtained || 0,
      'Quiz Max': c.quizMax || 0,
      'Assignment Marks': c.assignmentObtained || 0,
      'Assignment Max': c.assignmentMax || 0,
      'Total Obtained': c.totalObtained || 0,
      'Total Max': c.totalMax || 0,
      overallPct: c.overallCoursePct || 0,
    }));
  }, [filteredCourses, coursesList]);

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader label="Loading performance analytics…" />;

  return (
    <>
      <PageHeader
        title="My Performance"
        subtitle="Comprehensive overview of your course progress, quiz scores, assignment evaluations, and marks."
        actions={
          <div className="flex items-center gap-2">
            <Select
              className="w-48 text-xs font-medium"
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              aria-label="Filter performance by course"
            >
              <option value="">All enrolled courses</option>
              {coursesList.map((c) => (
                <option key={c.courseId} value={c.courseId}>
                  {c.title}
                </option>
              ))}
            </Select>
            <button
              onClick={reload}
              disabled={loading}
              className="btn-secondary btn-sm flex items-center gap-1.5"
              title="Refresh performance data"
            >
              <RefreshCw className={cx('h-3.5 w-3.5', loading && 'animate-spin')} />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      {/* ------------------------------------------------------------- 1. FOUR PERFORMANCE SUMMARY CARDS (Exact Reference Style) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {/* Card 1: Video Completion - Purple */}
        <SolidStatCard
          color="purple"
          value={`${summary.overallProgress.percentage}%`}
          label="Video Completion"
          hint={`${summary.overallProgress.completedVideos} of ${summary.overallProgress.totalVideos} videos watched`}
          icon={Film}
        />

        {/* Card 2: Quiz Completion - Teal */}
        <SolidStatCard
          color="teal"
          value={summary.quizAverage.passed ? `${summary.quizAverage.passed} Passed` : `${summary.quizAverage.avgPct}%`}
          label="Quiz Completion"
          hint={`${summary.quizAverage.attempts} attempts · ${summary.quizAverage.avgPct}% avg score`}
          icon={Trophy}
        />

        {/* Card 3: Assignment Completion - Coral */}
        <SolidStatCard
          color="coral"
          value={
            summary.assignmentAverage.totalAssigned
              ? `${summary.assignmentAverage.evaluated}/${summary.assignmentAverage.totalAssigned}`
              : '0/0'
          }
          label="Assignment Completion"
          hint={`${summary.assignmentAverage.evaluated} evaluated of ${summary.assignmentAverage.totalAssigned || 1} assigned`}
          icon={ClipboardList}
        />

        {/* Card 4: Overall Status - Navy */}
        <SolidStatCard
          color="navy"
          value={overallStatus}
          label="Overall Status"
          hint={`${summary.totalMarks.percentage}% combined performance`}
          icon={Award}
        />
      </div>

      {/* ------------------------------------------------------------- 2. COURSE-WISE PERFORMANCE & QUIZ TREND */}
      <div className="grid lg:grid-cols-2 gap-6 mb-6">
        {/* Course-wise Performance */}
        <SectionCard
          title="Course-wise Performance"
          accent="purple"
          subtitle="Progress, quiz average, assignment performance, and marks by course."
          bodyClass="p-5"
        >
          {!filteredCourses.length ? (
            <EmptyState compact title="No enrolled courses" text="You are not enrolled in any courses yet." />
          ) : (
            <ul className="space-y-4">
              {filteredCourses.map((c) => (
                <li
                  key={c.courseId}
                  className="p-4 rounded-xl border border-[#DFECEB] bg-white hover:border-[#078F91] transition-all shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3 mb-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-[#142C3A] text-sm truncate">{c.title}</h3>
                        {c.code && (
                          <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[#F1FAF9] text-[#704181] border border-[#DFECEB]">
                            {c.code}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#647681] mt-0.5">
                        {c.completedVideos}/{c.totalVideos} videos completed · {c.progressPct}% video progress
                      </p>
                    </div>
                    <Badge
                      tone={
                        c.finalResult === 'passed'
                          ? 'green'
                          : c.finalResult === 'failed'
                          ? 'coral'
                          : 'blue'
                      }
                    >
                      {c.finalResult === 'passed'
                        ? 'Passed'
                        : c.finalResult === 'failed'
                        ? 'Failed'
                        : 'In Progress'}
                    </Badge>
                  </div>

                  {/* Video Progress Bar */}
                  <div className="mb-3">
                    <ProgressBar value={c.progressPct} showLabel height="h-2" />
                  </div>

                  {/* Assessment Metrics Breakdown Grid */}
                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#DFECEB] text-xs">
                    <div className="rounded-lg bg-[#F1FAF9] border border-[#DFECEB] p-2.5">
                      <p className="text-[10px] font-semibold text-[#704181] uppercase">Quiz Avg</p>
                      <p className="text-sm font-bold text-[#142C3A] mt-0.5">{c.quizAvgPct}%</p>
                      <p className="text-[11px] text-[#647681]">
                        {c.quizObtained} / {c.quizMax} marks
                      </p>
                    </div>

                    <div className="rounded-lg bg-[#F1FAF9] border border-[#DFECEB] p-2.5">
                      <p className="text-[10px] font-semibold text-[#704181] uppercase">Assignment Avg</p>
                      <p className="text-sm font-bold text-[#142C3A] mt-0.5">
                        {c.assignmentAvgPct != null ? `${c.assignmentAvgPct}%` : 'N/A'}
                      </p>
                      <p className="text-[11px] text-[#647681]">
                        {c.assignmentObtained} / {c.assignmentMax} marks
                      </p>
                    </div>

                    <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5">
                      <p className="text-[10px] font-semibold text-emerald-800 uppercase">Total Marks</p>
                      <p className="text-sm font-bold text-emerald-900 mt-0.5">
                        {c.totalObtained} / {c.totalMax}
                      </p>
                      <p className="text-[11px] text-emerald-700 font-semibold">
                        {c.overallCoursePct}% overall
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        {/* Quiz Score Trend */}
        <SectionCard
          title="Quiz Score Trend"
          accent="green"
          subtitle="Score percentage across all submitted quiz attempts."
          bodyClass="px-3 pb-4 pt-2 h-[340px] flex flex-col justify-center"
        >
          {!trendList.length ? (
            <EmptyState compact title="No quiz attempts yet" text="Take quizzes in your courses to track your performance trend." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={trendList.map((t, i) => ({ ...t, n: i + 1 }))}
                margin={{ left: -15, right: 15, top: 10, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#DFECEB" vertical={false} />
                <XAxis
                  dataKey="n"
                  tickLine={false}
                  axisLine={{ stroke: '#DFECEB' }}
                  label={{ value: 'Attempt #', position: 'insideBottom', offset: -2, fontSize: 11, fill: '#94a3b8' }}
                />
                <YAxis
                  domain={[0, 100]}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}%`}
                  fontSize={11}
                  fill="#94a3b8"
                />
                <Tooltip
                  formatter={(v, name, item) => [
                    `${v}% (${item.payload.marks}/${item.payload.maxMarks} marks)`,
                    'Score',
                  ]}
                  labelFormatter={(n, items) => {
                    const item = items?.[0]?.payload;
                    return item ? `${item.title || `Attempt ${n}`} · ${fmtDate(item.date)}` : `Attempt ${n}`;
                  }}
                  contentStyle={{
                    borderRadius: '8px',
                    borderColor: '#DFECEB',
                    backgroundColor: '#FFFFFF',
                    color: '#f1f5f9',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                  }}
                />
                <Line
                  dataKey="percentage"
                  name="Score"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#3b82f6', strokeWidth: 1.5, stroke: '#ffffff' }}
                  activeDot={{ r: 6, fill: '#1d4ed8' }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </SectionCard>
      </div>

      {/* ------------------------------------------------------------- 3. MARKS BY COURSE BREAKDOWN */}
      <SectionCard
        title="Marks by Course Breakdown"
        accent="teal"
        subtitle="Comparative assessment of Quiz Marks vs. Assignment Marks across your courses."
        className="mb-6"
        bodyClass="p-5"
      >
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-[280px]">
            {!marksChartData.length ? (
              <EmptyState compact title="No course assessment data" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={marksChartData} margin={{ left: -15, right: 10, top: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      borderColor: '#e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Bar
                    dataKey="Quiz Marks"
                    name="Quiz Marks"
                    fill="#3b82f6"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="Assignment Marks"
                    name="Assignment Marks"
                    fill="#818cf8"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="Total Obtained"
                    name="Total Obtained"
                    fill="#10b981"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="overflow-x-auto rounded-xl border border-[#DFECEB] bg-[#F1FAF9]">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#E6F5F4] border-b border-[#DFECEB] text-[#087B80] font-bold text-left uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-3">Course</th>
                    <th className="py-2.5 px-2 text-right">Quizzes</th>
                    <th className="py-2.5 px-2 text-right">Assignments</th>
                    <th className="py-2.5 px-2 text-right">Total</th>
                    <th className="py-2.5 px-3 text-center">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFECEB] font-medium">
                  {filteredCourses.map((c) => (
                    <tr key={c.courseId} className="hover:bg-[#F1FAF9] transition-colors">
                      <td className="py-2.5 px-3 font-semibold text-[#142C3A] max-w-[130px] truncate" title={c.title}>
                        {c.title}
                      </td>
                      <td className="py-2.5 px-2 text-right text-[#647681]">
                        {c.quizObtained}/{c.quizMax}
                      </td>
                      <td className="py-2.5 px-2 text-right text-[#647681]">
                        {c.assignmentObtained}/{c.assignmentMax}
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold text-[#142C3A]">
                        {c.totalObtained}/{c.totalMax}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <Badge
                          tone={
                            c.finalResult === 'passed'
                              ? 'green'
                              : c.finalResult === 'failed'
                              ? 'coral'
                              : 'blue'
                          }
                        >
                          {c.finalResult === 'passed'
                            ? 'Pass'
                            : c.finalResult === 'failed'
                            ? 'Fail'
                            : 'In Progress'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* ------------------------------------------------------------- 4. ASSIGNMENT PERFORMANCE SECTION */}
      <SectionCard
        title="Assignment Performance"
        accent="orange"
        subtitle="Individual assignment submissions, scores, status, and trainer evaluations."
        className="mb-6"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-44 sm:w-56">
              <Search className="h-3.5 w-3.5 text-[#647681] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                className="input input-sm pl-8 text-xs"
                placeholder="Search assignments…"
                value={assignmentSearch}
                onChange={(e) => setAssignmentSearch(e.target.value)}
              />
            </div>
          </div>
        }
        bodyClass="p-0"
      >
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1 px-5 pt-3 pb-2 border-b border-[#DFECEB] overflow-x-auto scroll-thin text-xs">
          {[
            { id: 'all', label: 'All', count: assignmentsList.length },
            { id: 'evaluated', label: 'Evaluated', count: summary.assignmentStatus.evaluated },
            { id: 'submitted', label: 'Submitted / Review', count: summary.assignmentStatus.submitted },
            { id: 'revision', label: 'Revision Required', count: summary.assignmentStatus.revisionRequested },
            { id: 'pending', label: 'Pending', count: summary.assignmentStatus.pending },
            { id: 'overdue', label: 'Overdue', count: assignmentsList.filter((a) => a.status === 'overdue').length },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setAssignmentStatusTab(tab.id)}
              className={cx(
                'px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap flex items-center gap-1.5',
                assignmentStatusTab === tab.id
                  ? 'bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white shadow-sm'
                  : 'text-[#647681] hover:text-[#142C3A] hover:bg-[#F1FAF9]'
              )}
            >
              <span>{tab.label}</span>
              {tab.count != null && (
                <span
                  className={cx(
                    'text-[10px] px-1.5 py-0.2 rounded-full font-bold',
                    assignmentStatusTab === tab.id
                      ? 'bg-white/20 text-white'
                      : 'bg-[#F1FAF9] text-[#647681]'
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Assignments Table */}
        {!filteredAssignments.length ? (
          <div className="p-8">
            <EmptyState
              compact
              title="No assignments found"
              text={
                assignmentSearch || assignmentStatusTab !== 'all' || courseFilter
                  ? 'No assignments match the selected filters.'
                  : 'No assignments have been assigned to your courses yet.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-xs">
              <thead>
                <tr className="bg-[#E6F5F4] border-b border-[#DFECEB] text-[#087B80] font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4 text-left">Assignment</th>
                  <th className="py-3 px-3 text-left">Course & Trainer</th>
                  <th className="py-3 px-3 text-left">Due Date</th>
                  <th className="py-3 px-3 text-left">Submitted</th>
                  <th className="py-3 px-3 text-right">Max</th>
                  <th className="py-3 px-3 text-right">Marks</th>
                  <th className="py-3 px-3 text-right">Score</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-center">Result</th>
                  <th className="py-3 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFECEB]">
                {filteredAssignments.map((a) => (
                  <tr key={a._id} className="hover:bg-[#F1FAF9] transition-colors">
                    {/* Title */}
                    <td className="py-3 px-4 font-semibold text-[#142C3A]">
                      <div className="max-w-[200px]">
                        <p className="truncate font-bold text-[#142C3A]" title={a.title}>
                          {a.title}
                        </p>
                        {a.chapterTitle && (
                          <p className="text-[10px] text-[#647681] truncate">{a.chapterTitle}</p>
                        )}
                      </div>
                    </td>

                    {/* Course & Trainer */}
                    <td className="py-3 px-3 text-[#647681]">
                      <div className="max-w-[170px]">
                        <p className="truncate font-medium text-[#142C3A]" title={a.course?.title}>
                          {a.course?.title || '—'}
                        </p>
                        <p className="text-[10px] text-[#647681] truncate">
                          Trainer: {a.trainer?.name || '—'}
                        </p>
                      </div>
                    </td>

                    {/* Due Date */}
                    <td className="py-3 px-3 text-[#647681] whitespace-nowrap">
                      {a.deadline ? fmtDate(a.deadline) : 'No deadline'}
                    </td>

                    {/* Submission Date */}
                    <td className="py-3 px-3 text-[#647681] whitespace-nowrap">
                      {a.submissionDate ? fmtDate(a.submissionDate) : '—'}
                    </td>

                    {/* Max Marks */}
                    <td className="py-3 px-3 text-right font-medium text-[#647681]">
                      {a.maxMarks}
                    </td>

                    {/* Obtained Marks */}
                    <td className="py-3 px-3 text-right font-bold text-[#142C3A]">
                      {a.obtainedMarks != null ? a.obtainedMarks : '—'}
                    </td>

                    {/* Percentage */}
                    <td className="py-3 px-3 text-right font-semibold">
                      {a.percentage != null ? (
                        <span
                          className={cx(
                            a.isPassed ? 'text-emerald-700' : 'text-rose-700'
                          )}
                        >
                          {a.percentage}%
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>

                    {/* Status Badge */}
                    <td className="py-3 px-3 text-center">
                      <Badge tone={getAssignmentStatusTone(a.status)}>
                        {getAssignmentStatusLabel(a.status)}
                      </Badge>
                    </td>

                    {/* Result Badge */}
                    <td className="py-3 px-3 text-center">
                      <Badge tone={getResultTone(a.result)}>
                        {getResultLabel(a.result)}
                      </Badge>
                    </td>

                    {/* Action: View Details */}
                    <td className="py-3 px-4 text-center">
                      <button
                        onClick={() => setSelectedAssignment(a)}
                        className="btn-soft btn-xs inline-flex items-center gap-1 font-semibold text-[#078F91] hover:text-[#087B80]"
                        title="View assignment details and evaluation"
                      >
                        <Eye className="h-3 w-3" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* ------------------------------------------------------------- 5. QUIZ ATTEMPT HISTORY */}
      <SectionCard
        title="Quiz Attempt History"
        subtitle="Chronological log of completed video quizzes and weekly assessments."
        bodyClass="p-0"
      >
        {!trendList.length ? (
          <div className="p-8">
            <EmptyState compact title="No quiz attempts recorded" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-xs">
              <thead>
                <tr className="bg-[#E6F5F4] border-b border-[#DFECEB] text-[#087B80] font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4 text-left">Quiz</th>
                  <th className="py-3 px-3 text-left">Type</th>
                  <th className="py-3 px-3 text-center">Attempt</th>
                  <th className="py-3 px-3 text-right">Marks</th>
                  <th className="py-3 px-3 text-right">Score</th>
                  <th className="py-3 px-3 text-center">Result</th>
                  <th className="py-3 px-4 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFECEB]">
                {[...trendList].reverse().map((t, i) => (
                  <tr key={i} className="hover:bg-[#F1FAF9] transition-colors">
                    <td className="py-2.5 px-4 font-semibold text-[#142C3A]">{t.title}</td>
                    <td className="py-2.5 px-3 capitalize text-[#647681]">{t.kind}</td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-[#704181]">#{t.attemptNo}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-[#142C3A]">
                      {t.marks} / {t.maxMarks}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold">
                      <span className={t.passed ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                        {t.percentage}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={t.passed ? 'passed' : 'failed'} />
                    </td>
                    <td className="py-2.5 px-4 text-right text-[#647681]">{fmtDate(t.date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Assignment Details & Results Modal */}
      {selectedAssignment && (
        <AssignmentDetailsModal
          assignment={selectedAssignment}
          onClose={() => setSelectedAssignment(null)}
        />
      )}
    </>
  );
}
