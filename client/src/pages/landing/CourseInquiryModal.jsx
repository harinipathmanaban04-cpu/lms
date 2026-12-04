import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BRAND } from './landingData.js';
import { COURSES_CATALOG } from './coursesData.js';
import { api } from '../../services/api.js';

const inputCls =
  'mt-1.5 w-full rounded-xl border border-[#CBDCDA] bg-[#F5F9F8] px-3.5 py-2.5 text-sm text-[#0F3B44] placeholder:text-[#7A949B] transition-all hover:border-[#0E7C86]/60 focus:border-[#0E7C86] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#16B5AA]/15';
const labelCls = 'block text-xs font-semibold uppercase tracking-wider text-[#0F3B44]';

const DURATION_OPTIONS = [
  {
    id: '30-day',
    title: '30-Day Course',
    note: 'Certificate Only',
    Icon: Clock,
  },
  {
    id: '3-month',
    title: '3-Month Course',
    note: 'Certificate + Placement Support',
    Icon: Briefcase,
  },
];

export default function CourseInquiryModal({ modalState, onClose }) {
  const [selectedSlug, setSelectedSlug] = useState(
    modalState?.courseSlug || COURSES_CATALOG[0].slug
  );
  const [durationId, setDurationId] = useState('3-month');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [enquiryId, setEnquiryId] = useState('');
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (modalState) {
      setSelectedSlug(modalState.courseSlug || COURSES_CATALOG[0].slug);
      setSubmitted(false);
      setSubmitError('');
      setEnquiryId('');
      submitLockRef.current = false;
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
  const activeDuration =
    DURATION_OPTIONS.find((d) => d.id === durationId) || DURATION_OPTIONS[1];

  const subjectText = isSignUpMode
    ? `Course Enrollment Request: ${activeCourse.title} (${activeDuration.title})`
    : `Course Enquiry: ${activeCourse.title} (${activeDuration.title})`;

  const detailsLines = [
    isSignUpMode
      ? `Hello ${BRAND.companyName}, I would like to enroll in ${activeCourse.title}.`
      : `Hello ${BRAND.companyName}, I would like to enquire about ${activeCourse.title}.`,
    `Program Option: ${activeDuration.title} — ${activeDuration.note}`,
    `Name: ${name.trim()}`,
    `Phone: ${phone.trim()}`,
    `Email: ${email.trim()}`,
    message.trim() ? `Notes: ${message.trim()}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || submitLockRef.current) return;

    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanEmail = email.trim();
    const cleanMessage = message.trim();

    if (cleanName.length < 2) {
      setSubmitError('Please enter your full name.');
      return;
    }
    if (!/^[0-9+()\-\s]{6,30}$/.test(cleanPhone)) {
      setSubmitError('Please enter a valid phone or WhatsApp number.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSubmitError('Please enter a valid email address.');
      return;
    }
    if (!activeDuration?.title || !activeCourse?.title) {
      setSubmitError('Please select a program duration and course track.');
      return;
    }

    submitLockRef.current = true;
    setSubmitError('');
    setSubmitting(true);
    try {
      const res = await api.post('/enquiries', {
        fullName: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        programDuration: `${activeDuration.title} (${activeDuration.note})`,
        courseTrack: activeCourse.title,
        message: cleanMessage,
      });
      if (!res?.ok || !res?.enquiry?.enquiryId) {
        throw new Error(res?.message || 'Could not confirm enquiry storage. Please try again.');
      }
      setEnquiryId(res.enquiry.enquiryId);
      setSubmitted(true);
    } catch (err) {
      setSubmitError(err?.message || 'Could not submit your enquiry. Please try again.');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0F3B44]/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inquiry-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#D9E6E4] bg-white p-6 shadow-[0_25px_60px_-15px_rgba(15,59,68,0.35)] sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-5 top-5 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D9E6E4] bg-[#F8FBFA] text-[#4A6670] transition-colors hover:border-[#0E7C86] hover:text-[#0F3B44]"
          aria-label="Close enrollment dialog"
        >
          <X className="h-4 w-4" />
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F5F4] px-3 py-1 text-xs font-semibold text-[#0A646C]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{isSignUpMode ? 'Enrollment Form' : 'Course Enquiry'}</span>
        </span>

        <h3
          id="inquiry-modal-title"
          className="mt-2.5 pr-8 font-display text-xl font-bold text-[#0F3B44] sm:text-2xl"
        >
          {isSignUpMode ? `Enroll in ${activeCourse.title}` : `Enquire About ${activeCourse.title}`}
        </h3>

        <p className="mt-1 text-sm leading-relaxed text-[#4A6670]">
          {isSignUpMode
            ? 'Fill in your contact details to request enrollment and receive batch timings & fees.'
            : 'Share your contact details and our admissions team will reach out with batch schedules.'}
        </p>

        {submitted ? (
          <div className="mt-5 rounded-xl border border-[#CEEBE9] bg-[#F1FAF9] p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#078F91]" />
              <div>
                <h4 className="font-display text-base font-bold text-[#0F3B44]">
                  Thank you, {name.trim()}!
                </h4>
                <p className="mt-1 text-sm text-[#4A6670]">
                  Your enquiry for{' '}
                  <span className="font-semibold text-[#0F3B44]">{activeCourse.title}</span> ({activeDuration.title}) has been received
                  {enquiryId ? <> (Ref: <span className="font-semibold text-[#0F3B44]">{enquiryId}</span>)</> : null}.
                  Our admissions team will contact you shortly. You can also message us directly:
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <a
                href={`${BRAND.whatsappHref}?text=${encodeURIComponent(detailsLines)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#0E7C86] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0A646C]"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Send via WhatsApp</span>
              </a>
              <a
                href={`${BRAND.emailHref}?subject=${encodeURIComponent(subjectText)}&body=${encodeURIComponent(detailsLines)}`}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#CBDCDA] bg-white px-5 py-2.5 text-sm font-semibold text-[#0F3B44] transition-colors hover:border-[#0E7C86] hover:text-[#0A646C]"
              >
                <Mail className="h-4 w-4" />
                <span>Send Email</span>
              </a>
            </div>

            <button
              type="button"
              onClick={() => setSubmitted(false)}
              className="mt-4 text-xs font-semibold text-[#0A646C] hover:underline"
            >
              Edit details
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {/* Program Duration */}
            <div>
              <span className={labelCls}>Select Program Duration *</span>
              <div className="mt-1.5 grid grid-cols-2 gap-3">
                {DURATION_OPTIONS.map(({ id, title, note, Icon }) => {
                  const selected = durationId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setDurationId(id)}
                      className={`flex flex-col justify-between rounded-xl px-3.5 py-2.5 text-left transition-all ${
                        selected
                          ? 'border-2 border-[#0E7C86] bg-[#F1FAF9]'
                          : 'border border-[#D9E6E4] bg-white hover:border-[#9DD7D4]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-[#0F3B44]">
                          <Icon className={`h-3.5 w-3.5 ${selected ? 'text-[#0E7C86]' : 'text-[#667984]'}`} />
                          {title}
                        </span>
                        {selected && <Award className="h-3.5 w-3.5 text-[#0E7C86]" />}
                      </div>
                      <span className="mt-0.5 block text-[11px] font-medium text-[#4A6670]">{note}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="enroll-name" className={labelCls}>
                  Full Name *
                </label>
                <input
                  id="enroll-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="enroll-phone" className={labelCls}>
                  Phone / WhatsApp *
                </label>
                <input
                  id="enroll-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="enroll-email" className={labelCls}>
                  Email Address *
                </label>
                <input
                  id="enroll-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="inquiry-course-select" className={labelCls}>
                  Course Track *
                </label>
                <select
                  id="inquiry-course-select"
                  value={selectedSlug}
                  onChange={(e) => setSelectedSlug(e.target.value)}
                  className={inputCls}
                >
                  {COURSES_CATALOG.map((course) => (
                    <option key={course.slug} value={course.slug}>
                      {course.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="enroll-message" className={labelCls}>
                Message (Optional)
              </label>
              <textarea
                id="enroll-message"
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Preferred batch timing or any questions..."
                className={inputCls}
              />
            </div>

            {submitError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {submitError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#0E7C86] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0A646C] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span>{submitting ? 'Submitting...' : isSignUpMode ? 'Submit Enrollment' : 'Submit Enquiry'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href={BRAND.phoneHref}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#CBDCDA] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F3B44] transition-colors hover:border-[#0E7C86] hover:text-[#0A646C]"
              >
                <Phone className="h-4 w-4 text-[#0A646C]" />
                <span>Call</span>
              </a>
            </div>
          </form>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-[#E3EEEC] pt-3.5 text-xs text-[#4A6670]">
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
