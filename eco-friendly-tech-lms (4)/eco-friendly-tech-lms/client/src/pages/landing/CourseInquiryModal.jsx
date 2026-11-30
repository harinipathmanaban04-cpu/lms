import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BRAND } from './landingData.js';
import { COURSES_CATALOG } from './coursesData.js';

export default function CourseInquiryModal({ modalState, onClose }) {
  const [selectedSlug, setSelectedSlug] = useState(
    modalState?.courseSlug || COURSES_CATALOG[0].slug
  );

  useEffect(() => {
    if (modalState?.courseSlug) {
      setSelectedSlug(modalState.courseSlug);
    }
  }, [modalState]);

  useEffect(() => {
    if (!modalState) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalState, onClose]);

  if (!modalState) return null;

  const isSignUpMode = modalState.mode === 'signup';
  const activeCourse =
    COURSES_CATALOG.find((c) => c.slug === selectedSlug) || COURSES_CATALOG[0];

  const subjectText = isSignUpMode
    ? `New Student Enrollment & LMS Account Request: ${activeCourse.title}`
    : `Course Inquiry: ${activeCourse.title}`;

  const waMessage = isSignUpMode
    ? `Hello ECO FRIENDLY TECH SOLUTIONS, I would like to enroll in ${activeCourse.title} and activate a LearningHub LMS student account.`
    : `Hello ECO FRIENDLY TECH SOLUTIONS, please share batch schedule and syllabus details for ${activeCourse.title}.`;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0F3B44]/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inquiry-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg rounded-2xl border border-[#D3E2E0] bg-white p-6 shadow-2xl sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E3EAE4] bg-[#F5F9F8] text-[#0F3B44] transition-colors hover:bg-[#E3F4F2]"
          aria-label="Close enrollment dialog"
        >
          <X className="h-4 w-4" />
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E3F4F2] px-3 py-1 text-xs font-semibold text-[#0A646C]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{isSignUpMode ? 'Enrollment & LMS Onboarding' : 'Course Enquiry'}</span>
        </span>

        <h3
          id="inquiry-modal-title"
          className="mt-3 font-display text-2xl font-bold text-[#0F3B44]"
        >
          {isSignUpMode ? 'Activate Your LearningHub Account' : `Enquire About ${activeCourse.title}`}
        </h3>

        <p className="mt-2.5 text-sm leading-relaxed text-[#4A6670]">
          {isSignUpMode
            ? 'Student and trainer LMS credentials are created centrally upon admission to keep cohorts secure. Choose your course below to reach our admissions desk directly.'
            : 'Reach out directly to our Tiruchirappalli training team for upcoming cohort timings, practical lab schedules, and fee details.'}
        </p>

        {/* Course Selector */}
        <div className="mt-5">
          <label
            htmlFor="inquiry-course-select"
            className="block text-xs font-bold uppercase tracking-wider text-[#0F3B44]"
          >
            Select Program Track
          </label>
          <select
            id="inquiry-course-select"
            value={selectedSlug}
            onChange={(e) => setSelectedSlug(e.target.value)}
            className="mt-2 w-full rounded-xl border border-[#CBDCDA] bg-[#F5F9F8] px-3.5 py-2.5 text-sm font-medium text-[#0F3B44] focus:border-[#0E7C86] focus:outline-none"
          >
            {COURSES_CATALOG.map((course) => (
              <option key={course.slug} value={course.slug}>
                {course.title} ({course.category})
              </option>
            ))}
          </select>
        </div>

        {/* Direct Verified Actions */}
        <div className="mt-6 flex flex-wrap gap-3">
          <a
            href={`${BRAND.whatsappHref}?text=${encodeURIComponent(waMessage)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#0E7C86] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0A646C]"
          >
            <MessageCircle className="h-4 w-4" />
            <span>WhatsApp Admissions</span>
          </a>

          <a
            href={`${BRAND.emailHref}?subject=${encodeURIComponent(subjectText)}`}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-[#CBDCDA] bg-white px-5 py-3 text-sm font-semibold text-[#0F3B44] transition-colors hover:border-[#0E7C86] hover:text-[#0A646C]"
          >
            <Mail className="h-4 w-4" />
            <span>Email</span>
          </a>

          <a
            href={BRAND.phoneHref}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-[#CBDCDA] bg-white px-4 py-3 text-sm font-semibold text-[#0F3B44] transition-colors hover:border-[#0E7C86] hover:text-[#0A646C]"
          >
            <Phone className="h-4 w-4 text-[#0A646C]" />
            <span>Call</span>
          </a>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-[#E3EEEC] pt-4 text-xs text-[#4A6670]">
          <span>Already have LMS login details?</span>
          <Link
            to="/login"
            onClick={onClose}
            className="inline-flex items-center gap-1 font-semibold text-[#0A646C] hover:text-[#0F3B44]"
          >
            <span>Login</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
