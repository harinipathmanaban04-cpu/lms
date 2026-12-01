import { useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Play,
  PlayCircle,
  CheckCircle2,
  Lock,
  Award,
} from 'lucide-react';
import { api } from '../../services/api.js';
import { useApi } from '../../hooks/useApi.js';
import {
  PageLoader,
  ErrorState,
  EmptyState,
  ProgressBar,
  Select,
  cx,
} from '../../components/ui.jsx';
import { ResultModal } from './Quizzes.jsx';
import { duration } from '../../utils/format.js';

/* -------------------------------------------------------------------------
   Course Curriculum Section with Exact 2-Column Video Layout
   ------------------------------------------------------------------------- */
function CourseSection({ course, statusFilter, onReviewQuiz }) {
  const navigate = useNavigate();
  const { data, loading } = useApi(
    () => api.get(`/student/courses/${course._id}`),
    [course._id],
    { events: ['video:published', 'video:deleted', 'quiz:published', 'progress:update', 'quiz:submitted', 'assignment:changed'] }
  );

  const chapters = data?.chapters || [];
  const totalVideos = data?.totalVideos ?? course.totalVideos ?? 0;
  const completedVideos = data?.completedVideos ?? course.completedVideos ?? 0;
  const progressPct = data?.progressPct ?? course.progressPct ?? 0;

  if (loading && !data) {
    return (
      <div className="card p-8 bg-white border border-[#DFECEB] text-center shadow-xs">
        <PageLoader />
      </div>
    );
  }

  return (
    <article className="card card-accent-purple bg-white p-6 sm:p-7 rounded-[16px] border border-[#DFECEB] text-[#142B38] shadow-xs">
      {/* Course Heading Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DFECEB]">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-[#142B38] tracking-tight">
            {course.title}
          </h2>
          <p className="text-xs sm:text-sm text-[#667984] mt-0.5">
            {completedVideos}/{totalVideos} videos completed
          </p>
        </div>
        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25">
          {Math.round(progressPct)}% Completed
        </span>
      </div>

      {/* Chapters & Lessons */}
      {!chapters.length ? (
        <div className="py-8">
          <EmptyState compact title="No published lessons in this course yet" />
        </div>
      ) : (
        <div className="mt-5 space-y-6">
          {chapters.map((ch, chIdx) => {
            const filteredVideos = ch.videos.filter((v) => {
              if (statusFilter === 'completed') return v.passed;
              if (statusFilter === 'locked') return v.locked;
              return true;
            });

            if (!filteredVideos.length && statusFilter !== 'all') return null;

            return (
              <div key={ch.title || chIdx} className="space-y-4">
                {/* Chapter Heading Strip */}
                <div className="bg-[#F1FAF9] px-4 py-2.5 rounded-lg border border-[#DFECEB]">
                  <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#078F91]">
                    CHAPTER {chIdx + 1} · {ch.title}
                  </span>
                </div>

                {/* Videos List in Chapter */}
                <div className="space-y-4">
                  {filteredVideos.map((v) => {
                    const passScore = 4;
                    const maxScore = 5;

                    return (
                      <div
                        key={v._id}
                        className={cx(
                          'p-4 sm:p-5 rounded-[14px] border border-[#DFECEB] bg-white flex flex-col sm:flex-row gap-5 items-stretch transition-all duration-150',
                          v.locked ? 'opacity-70 bg-[#F1FAF9]' : 'hover:border-[#078F91]/50 hover:shadow-xs'
                        )}
                      >
                        {/* LEFT SIDE: VIDEO THUMBNAIL (Reduced Compact Size) */}
                        <div
                          onClick={() => {
                            if (!v.locked) navigate(`/student/learn/${course._id}/${v._id}`);
                          }}
                          className={cx(
                            'relative w-full sm:w-[220px] md:w-[240px] lg:w-[250px] h-[135px] sm:h-[142px] bg-[#1E202E] rounded-xl overflow-hidden shrink-0 flex flex-col justify-between p-2.5 select-none border border-slate-700/60 shadow-inner group',
                            v.locked ? 'cursor-not-allowed' : 'cursor-pointer'
                          )}
                        >
                          {/* Top-left Status Badge */}
                          <div className="relative z-10 flex items-center justify-between">
                            {v.passed ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-200 shadow-xs">
                                <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                Completed
                              </span>
                            ) : v.locked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#F1FAF9] text-[#667984] shadow-xs border border-[#DFECEB]">
                                <Lock className="h-3 w-3" />
                                Locked
                              </span>
                            ) : v.assessmentPending ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-xs">
                                Video Completed – Assessment Pending
                              </span>
                            ) : v.watchCompleted && v.hasQuiz ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-cyan-50 text-cyan-700 border border-cyan-200 shadow-xs">
                                Quiz Available
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25 shadow-xs">
                                <PlayCircle className="h-3 w-3" />
                                In Progress
                              </span>
                            )}
                          </div>

                          {/* Code Preview Background Mockup matching screenshot visual */}
                          <div className="absolute inset-0 pt-7 px-2.5 font-mono text-[9px] leading-tight text-slate-400 space-y-0.5 opacity-65 pointer-events-none overflow-hidden">
                            <p className="text-pink-400">&lt;html&gt;</p>
                            <p className="text-slate-400 pl-1.5">&lt;body charset="utf-8"&gt;</p>
                            <p className="text-blue-300 pl-3">&lt;body charset="content"&gt;</p>
                            <p className="text-amber-200 pl-4.5">&lt;main charset="nl"&gt;</p>
                            <p className="text-emerald-400 pl-6">&lt;link page="all" /&gt;</p>
                            <p className="text-purple-300 pl-6">&lt;title&gt;Project&lt;/title&gt;</p>
                            <p className="text-cyan-300 pl-6">&lt;h1 name="test"&gt;</p>
                            <p className="text-slate-300 pl-7">&lt;p&gt;Animation code&lt;/p&gt;</p>
                            <p className="text-pink-400 pl-1.5">&lt;/body&gt;</p>
                            <p className="text-pink-400">&lt;/html&gt;</p>
                          </div>

                          {/* Centered Circular Play Button */}
                          <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/35 transition">
                            <span className={cx(
                              'h-10 w-10 rounded-full grid place-items-center shadow-lg transition-transform',
                              v.locked
                                ? 'bg-slate-700/80 text-slate-400'
                                : 'bg-gradient-to-r from-[#078F91] to-[#FF704B] text-white group-hover:scale-110 shadow-[0_4px_16px_rgba(7,143,145,0.4)]'
                            )}>
                              {v.locked ? (
                                <Lock className="h-4 w-4" />
                              ) : (
                                <Play className="h-4 w-4 fill-current ml-0.5" />
                              )}
                            </span>
                          </div>

                          {/* Bottom-right Duration */}
                          <div className="relative z-10 self-end">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-black/75 text-white tabular-nums">
                              {duration(v.durationSec)}
                            </span>
                          </div>
                        </div>

                        {/* RIGHT SIDE: VIDEO DETAILS & ACTIONS */}
                        <div className="flex-1 flex flex-col justify-between py-0.5 min-w-0">
                          <div>
                            <h3 className="text-[15px] sm:text-[16.5px] font-bold text-[#142B38] leading-snug tracking-tight">
                              {v.title}
                            </h3>

                            {/* Badges Row: Quiz Passed & Pass Mark */}
                            <div className="flex flex-wrap items-center gap-2 mt-2.5">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[#E9F7F6] text-[#078F91] border border-[#078F91]/25">
                                Quiz Passed: {v.passed ? (v.bestScore != null ? `${v.bestScore}/${maxScore}` : `${passScore}/${maxScore}`) : `0/${maxScore}`}
                              </span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[#F6EEFA] text-[#704181] border border-[#704181]/25">
                                Pass Mark: {passScore}/{maxScore}
                              </span>
                            </div>

                            {/* Progress bar with percentage */}
                            <div className="mt-3 flex items-center gap-3">
                              <div className="flex-1 h-1.5 rounded-full bg-[#DFECEB] overflow-hidden">
                                <div
                                  className="h-full bg-gradient-to-r from-[#078F91] to-[#FF704B] rounded-full transition-all duration-500"
                                  style={{ width: `${v.passed ? 100 : v.watchedPct || 0}%` }}
                                />
                              </div>
                              <span className="text-xs font-bold text-[#142B38] tabular-nums shrink-0">
                                {v.passed ? '100%' : `${Math.round(v.watchedPct || 0)}%`}
                              </span>
                            </div>
                          </div>

                          {/* Action Buttons */}
                          <div className="mt-3.5 pt-2 flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              disabled={v.locked}
                              onClick={() => navigate(`/student/learn/${course._id}/${v._id}`)}
                              className="btn-quick text-xs font-semibold inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl shadow-xs"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              {v.passed ? 'Rewatch Video' : v.watchedPct ? 'Resume Video' : 'Watch Video'}
                            </button>

                            {v.hasQuiz && (
                              <button
                                type="button"
                                disabled={v.locked}
                                onClick={() => onReviewQuiz(v, course._id)}
                                className="btn-soft text-xs font-semibold inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#DFECEB] shadow-xs"
                              >
                                <Award className="h-3.5 w-3.5" />
                                {v.passed ? 'Review Quiz' : 'Take Quiz'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

/* =========================================================================
   MAIN STUDENT "MY VIDEOS" PAGE COMPONENT
   ========================================================================= */
export default function MyVideos() {
  const navigate = useNavigate();
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'completed' | 'locked'
  const [reviewAttemptId, setReviewAttemptId] = useState(null);

  // Fetch all student courses
  const coursesApi = useApi(() => api.get('/student/courses'), [], {
    events: ['video:published', 'video:deleted', 'quiz:published', 'progress:update', 'quiz:submitted', 'assignment:changed'],
  });

  const courses = coursesApi.data?.items || [];

  // Active course selection
  const currentCourse = useMemo(() => {
    if (!courses.length) return null;
    if (selectedCourseId) {
      return courses.find((c) => String(c._id) === String(selectedCourseId)) || courses[0];
    }
    return courses[0];
  }, [courses, selectedCourseId]);

  // Handler to open quiz review modal
  const handleReviewQuiz = async (video, courseId) => {
    try {
      const res = await api.get(`/student/videos/${video._id}`);
      if (res?.attempts?.length > 0) {
        // Open the highest score or latest attempt
        const bestAttempt = res.attempts.reduce((prev, curr) => (curr.marks > prev.marks ? curr : prev));
        setReviewAttemptId(bestAttempt._id);
      } else {
        // If not attempted yet, navigate directly to lesson
        navigate(`/student/learn/${courseId}/${video._id}`);
      }
    } catch {
      navigate(`/student/learn/${courseId}/${video._id}`);
    }
  };

  if (coursesApi.error && !coursesApi.data) {
    return <ErrorState message={coursesApi.error} onRetry={coursesApi.reload} />;
  }

  if (coursesApi.loading && !coursesApi.data) {
    return <PageLoader />;
  }

  return (
    <div className="space-y-6">
      {/* ---------------------------------------------------------------
          PAGE HEADER: Title, Description, Course Dropdown & Filter Pills
          --------------------------------------------------------------- */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#142B38] tracking-tight">
            My Videos
          </h1>
          <p className="text-sm text-[#667984] mt-1 leading-normal max-w-2xl">
            Videos unlock one by one: pass each video's quiz (4 out of 5) to move on.
          </p>
        </div>

        {/* Right-side Controls: Course Dropdown + Filter Capsule */}
        <div className="flex flex-wrap items-center gap-3 self-start md:self-center">
          <Select
            className="w-48 sm:w-56 h-[42px] min-h-[42px] bg-white rounded-xl border-[#DFECEB] text-xs font-semibold text-[#142B38] shadow-xs"
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
          >
            <option value="">All Courses</option>
            {courses.map((c) => (
              <option key={c._id} value={c._id}>
                {c.title}
              </option>
            ))}
          </Select>

          {/* Filter Capsule: All, Completed, Locked */}
          <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#DFECEB] rounded-full shadow-xs whitespace-nowrap min-h-[42px]">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={cx(
                'px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer',
                statusFilter === 'all'
                  ? 'bg-[#E9F7F6] text-[#078F91] font-bold'
                  : 'text-[#667984] hover:text-[#142B38]'
              )}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('completed')}
              className={cx(
                'px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer',
                statusFilter === 'completed'
                  ? 'bg-[#E9F7F6] text-[#078F91] font-bold'
                  : 'text-[#667984] hover:text-[#142B38]'
              )}
            >
              Completed
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('locked')}
              className={cx(
                'px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer',
                statusFilter === 'locked'
                  ? 'bg-[#E9F7F6] text-[#078F91] font-bold'
                  : 'text-[#667984] hover:text-[#142B38]'
              )}
            >
              Locked
            </button>
          </div>
        </div>
      </div>

      {/* ---------------------------------------------------------------
          MAIN CONTENT AREA: Clean Full-Width Video Learning Section
          --------------------------------------------------------------- */}
      {!courses.length ? (
        <div className="card p-8 bg-white border border-[#DFECEB] text-center shadow-xs">
          <EmptyState
            title="No courses assigned yet"
            text="Videos will appear once your administrator assigns you to a course."
          />
        </div>
      ) : (
        <div className="space-y-6">
          {selectedCourseId ? (
            currentCourse && (
              <CourseSection
                key={currentCourse._id}
                course={currentCourse}
                statusFilter={statusFilter}
                onReviewQuiz={handleReviewQuiz}
              />
            )
          ) : (
            courses.map((c) => (
              <CourseSection
                key={c._id}
                course={c}
                statusFilter={statusFilter}
                onReviewQuiz={handleReviewQuiz}
              />
            ))
          )}
        </div>
      )}

      {/* Quiz Review Modal */}
      {reviewAttemptId && (
        <ResultModal
          attemptId={reviewAttemptId}
          onClose={() => setReviewAttemptId(null)}
        />
      )}
    </div>
  );
}